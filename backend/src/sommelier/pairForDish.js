// Accord mets-vin sur la cave, avec cache 24 h par compte. Partagé par
// POST /sommelier/pair, la passerelle MenuFlow (conseil par dîner) et « Une
// autre idée ». Le choix lui-même est dans cellarPairing.js.
import { pool } from '../db.js';
import { loadInventory } from '../services/inventory.js';
import { pairFromCellar } from './cellarPairing.js';
import { getTasteProfile } from './tasteProfile.js';
import { computeCaveHash, getResultCache, setResultCache } from './cache.js';

const loadUserFeedback = async (userId) => {
  const fb = await pool.query(`
    SELECT pf.dish, pf.rating, pf.category, w.name || ' ' || COALESCE(w.vintage::text, '') AS wine_label
      FROM pairing_feedback pf
      LEFT JOIN wines w ON w.id = pf.wine_id
     WHERE pf.user_id = $1
     ORDER BY pf.created_at DESC
     LIMIT 30
  `, [userId]);
  return fb.rows;
};

export const pairForDish = async ({ dish, context = {}, userId = null, skipCache = false, exclude = [], inventory: provided } = {}) => {
  const excluded = new Set(exclude);
  const inventory = (provided ?? await loadInventory()).filter((w) => !excluded.has(w.id));
  const inStock = inventory.filter((w) => (w.inventoryCount ?? 0) > 0);

  // Le cache ne bloque jamais l'accord. Un accord sous contraintes ou avec des
  // vins exclus n'y entre pas.
  const cacheable = Boolean(userId) && excluded.size === 0 && Object.keys(context || {}).length === 0;
  const cacheKey = `cave:${computeCaveHash(inStock)}`;
  if (cacheable && !skipCache) {
    const cached = await getResultCache(pool, dish, cacheKey, userId)
      .catch((e) => { console.warn('Lecture du cache des accords impossible :', e.message); return null; });
    if (cached) return { ...cached, fromCache: 'level2' };
  }

  const userFeedback = userId ? await loadUserFeedback(userId) : [];
  const tasteProfile = userId ? await getTasteProfile(pool, userId) : null;
  const result = await pairFromCellar({ inventory, dish, constraints: context?.constraints, tasteProfile, userFeedback });

  const { safe, personal, creative } = result.picks;
  if (cacheable && (safe || personal || creative)) {
    await setResultCache(pool, dish, cacheKey, userId, result)
      .catch((e) => console.warn('Écriture du cache des accords impossible :', e.message));
  }
  return result;
};

export const pickInStock = (result, inventoryById) => {
  const p = result?.picks;
  if (!p) return null;
  for (const pick of [p.safe, p.personal, p.creative, ...(p.alternatives || [])]) {
    if (pick?.wine_id && (inventoryById.get(pick.wine_id)?.inventoryCount ?? 0) > 0) {
      return { wine_id: pick.wine_id, reason: pick.reason || null };
    }
  }
  return null;
};
