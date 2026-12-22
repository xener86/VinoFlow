// Accords préparés : un appel IA par vin la nuit (preparePairings), puis lecture
// immédiate le soir, sans IA (quickPicks).
import { createHash } from 'node:crypto';
import { pool, withTransaction } from '../db.js';
import { convertKeysToCamelCase } from '../utils/case.js';
import { availableEngine, runEngine } from '../enrichment/engines.js';
import { loadInventory } from '../services/inventory.js';
import { loadLocations } from '../notifications/newsletter.js';
import { notifyTz } from '../notifications/schedule.js';
import { getTasteProfile } from '../sommelier/tasteProfile.js';
import { DISH_FAMILIES, FAMILY_BY_KEY, isSurprise, matchDish } from './families.js';
import { choosePicks } from './choose.js';
import { MAX_FAMILIES, PAIRINGS_SCHEMA, PAIRINGS_SYSTEM_PROMPT, buildPairingsPrompt } from './prompt.js';

const TIMEOUT_MS = 3 * 60 * 1000;
export const RETRY_MS = 12 * 3_600_000; // un échec de la nuit est retenté la nuit suivante

const SENSORY = ['body', 'acidity', 'tannin', 'sweetness', 'alcohol'];

/** Empreinte de ce que lit l'IA (fiche et liste des familles). */
export const fingerprint = (wine) => createHash('sha1').update(JSON.stringify([
  wine.name, wine.producer, wine.cuvee, wine.vintage, wine.type, wine.appellation, wine.region, wine.country,
  wine.grapeVarieties, wine.aromaProfile, SENSORY.map((k) => wine.sensoryProfile?.[k] ?? null), wine.peakStart, wine.peakEnd,
  DISH_FAMILIES.map((f) => f.key),
].map((v) => v ?? null))).digest('hex');

/** Garde les accords valides : famille connue, une seule fois, note 1 à 3, raison non vide. */
export const cleanPairings = (raw) => {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).flatMap((p) => {
    const reason = String(p?.reason ?? '').trim().slice(0, 400);
    if (!FAMILY_BY_KEY.has(p?.family) || seen.has(p.family) || ![1, 2, 3].includes(p.score) || !reason) return [];
    seen.add(p.family);
    return [{ family: p.family, score: p.score, reason }];
  }).slice(0, MAX_FAMILIES);
};

/**
 * Prépare les accords d'un vin. Ne lève pas ; en cas d'échec, les accords déjà
 * enregistrés restent en place.
 */
export const preparePairings = async (wineId, { engine = availableEngine(), runner, now = new Date() } = {}) => {
  try {
    if (!engine) throw new Error('Aucun moteur disponible');
    const { rows } = await pool.query('SELECT * FROM wines WHERE id = $1', [wineId]);
    if (!rows[0]) return { ok: false, error: 'Vin introuvable' };
    const wine = convertKeysToCamelCase(rows[0]);
    const { data } = await runEngine(engine, buildPairingsPrompt(wine, { currentYear: now.getUTCFullYear() }), {
      runner, schema: PAIRINGS_SCHEMA, systemPrompt: PAIRINGS_SYSTEM_PROMPT, task: 'pairings', timeoutMs: TIMEOUT_MS, webTools: false,
    });
    if (!Array.isArray(data?.pairings)) throw new Error('Réponse sans accords');
    const pairings = cleanPairings(data.pairings);
    if (data.pairings.length && !pairings.length) throw new Error('Aucun accord valide dans la réponse');
    await withTransaction(async (client) => {
      await client.query('DELETE FROM wine_pairings WHERE wine_id = $1', [wineId]);
      for (const p of pairings) {
        await client.query('INSERT INTO wine_pairings (wine_id, family, score, reason) VALUES ($1, $2, $3, $4)', [wineId, p.family, p.score, p.reason]);
      }
      await client.query(
        'UPDATE wines SET pairings_fingerprint = $2, pairings_at = $3, pairings_next_check_at = NULL WHERE id = $1',
        [wineId, fingerprint(wine), now]
      );
    });
    return { ok: true, count: pairings.length };
  } catch (error) {
    console.warn(`[accords] vin ${wineId} : ${error.message}`);
    await pool.query('UPDATE wines SET pairings_at = $2, pairings_next_check_at = $3 WHERE id = $1', [wineId, now, new Date(now.getTime() + RETRY_MS)])
      .catch((e) => console.warn('[accords] échec non enregistré :', e.message));
    return { ok: false, error: error.message };
  }
};

/**
 * Trois bouteilles pour un plat, sans appel IA. `ready: false` : plat non
 * reconnu ou aucun bon accord préparé, l'accord IA prend le relais.
 */
export const quickPicks = async ({ dish, userId = null, now = new Date(), tz = notifyTz() }) => {
  const surprise = isSurprise(dish);
  const family = surprise ? null : matchDish(dish);
  if (!surprise && !family) return { ready: false, surprise, family: null, picks: [] };

  const [inventory, { rows }, tasteProfile] = await Promise.all([
    loadInventory(),
    pool.query('SELECT wine_id, family, score, reason FROM wine_pairings WHERE $1::text IS NULL OR family = $1', [family?.key ?? null]),
    userId ? getTasteProfile(pool, userId) : null,
  ]);
  const inStock = inventory.filter((w) => (w.inventoryCount ?? 0) > 0);
  const byId = new Map(inStock.map((w) => [w.id, w]));
  const candidates = rows.filter((r) => byId.has(r.wine_id) && FAMILY_BY_KEY.has(r.family))
    .map((r) => ({ wine: byId.get(r.wine_id), family: r.family, score: r.score, reason: r.reason }));
  const picks = choosePicks(candidates, { tasteProfile, now, tz });
  const locations = picks.length ? await loadLocations() : new Map();
  return {
    ready: picks.length > 0,
    surprise,
    family: family && { key: family.key, label: family.label },
    coverage: { prepared: inStock.filter((w) => w.pairingsFingerprint).length, inStock: inStock.length },
    picks: picks.map(({ slot, wine, score, reason, family: key, tasteFirst }) => ({
      slot, wineId: wine.id, wine: [wine.name, wine.cuvee !== wine.name ? wine.cuvee : null].filter(Boolean).join(' '),
      producer: wine.producer ?? null, vintage: wine.vintage || null, type: wine.type ?? null,
      score, reason, dish: FAMILY_BY_KEY.get(key).label, tasteFirst, location: locations.get(wine.id) ?? null,
    })),
  };
};
