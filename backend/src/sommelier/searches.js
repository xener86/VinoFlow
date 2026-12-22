// Historique des recherches d'accord (propre au compte) : plat demandé, vins
// proposés et, pour un accord IA, de quoi le rouvrir sans nouvel appel.
import { pool, withTransaction } from '../db.js';
import { normalizeDish } from './cache.js';
import { compactPairing } from './conversations.js';

const SLOTS = ['safe', 'personal', 'creative'];

const pickedWines = async (picks) => {
  const chosen = SLOTS.filter((slot) => picks?.[slot]?.wine_id).map((slot) => ({ slot, wineId: picks[slot].wine_id }));
  if (!chosen.length) return [];
  const { rows } = await pool.query('SELECT id, name, producer, vintage FROM wines WHERE id::text = ANY($1)', [chosen.map((c) => c.wineId)]);
  const byId = new Map(rows.map((w) => [w.id, w]));
  return chosen.filter((c) => byId.has(c.wineId)).map((c) => ({ ...c, label: labelOf(byId.get(c.wineId)) }));
};

const labelOf = (w) => [w.producer, w.name, w.vintage].filter(Boolean).join(' ');

/**
 * Le même plat redemandé dans l'heure (bouteilles immédiates puis accord IA,
 * « Régénérer ») met à jour sa ligne ; un accord IA n'est jamais remplacé par
 * des bouteilles immédiates.
 */
const save = async ({ userId, dish, source, wines, pairing }) => {
  const label = String(dish).trim().replace(/\s+/g, ' ').slice(0, 500);
  const normalized = normalizeDish(label);
  await withTransaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sommelier_searches:${userId}:${normalized}`]);
    const { rows } = await db.query(`
      SELECT id, source FROM sommelier_searches
       WHERE user_id = $1 AND dish_normalized = $2 AND created_at > now() - interval '1 hour'
       ORDER BY created_at DESC LIMIT 1`, [userId, normalized]);
    if (!rows[0]) {
      await db.query(
        `INSERT INTO sommelier_searches (user_id, dish, dish_normalized, source, wines, pairing) VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, label, normalized, source, JSON.stringify(wines), pairing && JSON.stringify(pairing)]
      );
    } else if (rows[0].source === 'ia' && source !== 'ia') {
      await db.query('UPDATE sommelier_searches SET created_at = now() WHERE id = $1', [rows[0].id]);
    } else {
      await db.query(
        'UPDATE sommelier_searches SET source = $2, wines = $3, pairing = $4, created_at = now() WHERE id = $1',
        [rows[0].id, source, JSON.stringify(wines), pairing && JSON.stringify(pairing)]
      );
    }
  });
};

// L'historique est accessoire : une panne ne doit jamais priver de l'accord.
const quietly = async (work) => {
  try { await work(); } catch (error) { console.warn('Historique des accords non enregistré :', error.message); }
};

export const recordPairing = ({ userId, dish, result }) => quietly(async () => {
  if (!userId) return;
  await save({ userId, dish, source: 'ia', wines: await pickedWines(result?.picks), pairing: compactPairing(result) });
});

export const recordQuick = ({ userId, dish, result }) => quietly(async () => {
  if (!userId || !result?.ready || result.surprise) return;
  const wines = result.picks.map((p) => ({
    slot: p.slot, wineId: p.wineId, label: labelOf({ producer: p.producer, name: p.wine, vintage: p.vintage }),
  }));
  await save({ userId, dish, source: 'immediat', wines, pairing: null });
});

const rowSearch = (r) => ({
  id: r.id, dish: r.dish, source: r.source, wines: r.wines, hasPairing: r.has_pairing, createdAt: r.created_at,
});

export const listSearches = async (userId, limit = 20) => {
  const { rows } = await pool.query(`
    SELECT id, dish, source, wines, pairing IS NOT NULL AS has_pairing, created_at
      FROM sommelier_searches WHERE user_id = $1
     ORDER BY created_at DESC LIMIT $2`, [userId, limit]);
  return rows.map(rowSearch);
};

export const getSearch = async (userId, id) => {
  const { rows } = await pool.query(
    'SELECT *, pairing IS NOT NULL AS has_pairing FROM sommelier_searches WHERE id = $1 AND user_id = $2', [id, userId]);
  return rows[0] ? { ...rowSearch(rows[0]), pairing: rows[0].pairing } : null;
};

export const deleteSearch = async (userId, id) =>
  (await pool.query('DELETE FROM sommelier_searches WHERE id = $1 AND user_id = $2', [id, userId])).rowCount > 0;
