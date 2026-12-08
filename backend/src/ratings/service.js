// Passe « notes » : recherche web, contrôle de chaque note (check.js),
// vérification stricte de la phrase dans la page, enregistrement. Une note
// saisie (USER) n'est jamais écrasée ; une note écartée (hidden) ne revient pas.
import { pool } from '../db.js';
import { convertKeysToCamelCase } from '../utils/case.js';
import { availableEngine, runEngine } from '../enrichment/engines.js';
import { verifySources } from '../enrichment/verify.js';
import { addMonths } from '../valuation/compute.js';
import { RATINGS_SCHEMA } from './schema.js';
import { RATINGS_SYSTEM_PROMPT, buildRatingsPrompt } from './prompt.js';
import { checkRating, dedupeKey, domainOf, ratingLabel, sameVintage } from './check.js';
import { AWARDS, sourceByKey } from './sources.js';

const RECHECK_MONTHS = { OK: 12, NONE: 6 };
const KIND_ORDER = { GUIDE: 0, CONCOURS: 1, CRITIQUE: 2 };

const setStatus = (wineId, status, now, nextCheckAt) => pool.query(
  'UPDATE wines SET ratings_status = $2, ratings_checked_at = $3, ratings_next_check_at = $4 WHERE id = $1',
  [wineId, status, now, nextCheckAt]
);

/** Ordre d'affichage : millésime exact d'abord, puis guides, concours, critiques, édition récente. */
export const sortRatings = (list) => [...list].sort((a, b) => (
  (Number(b.exactVintage) - Number(a.exactVintage))
  || (KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
  || ((b.edition ?? 0) - (a.edition ?? 0))
  || ((b.score ?? 0) / (b.scaleMax || 1) - (a.score ?? 0) / (a.scaleMax || 1))
));

const toRating = (row) => {
  const r = convertKeysToCamelCase(row);
  return {
    ...r,
    id: Number(r.id),
    score: r.score == null ? null : Number(r.score),
    scaleMax: r.scaleMax == null ? null : Number(r.scaleMax),
    sourceShort: sourceByKey(r.source)?.short || r.sourceLabel,
  };
};

/** Notes visibles de plusieurs vins : Map wineId → liste triée. */
export const ratingsForWines = async (wineIds) => {
  const map = new Map();
  if (!wineIds.length) return map;
  const { rows } = await pool.query(
    'SELECT * FROM wine_ratings WHERE wine_id = ANY($1::uuid[]) AND NOT hidden', [wineIds]
  );
  for (const row of rows) {
    const r = toRating(row);
    if (!map.has(r.wineId)) map.set(r.wineId, []);
    map.get(r.wineId).push(r);
  }
  for (const [id, list] of map) map.set(id, sortRatings(list));
  return map;
};

export const getRatings = async (wineId) => {
  const [ratings, wine] = await Promise.all([
    pool.query('SELECT * FROM wine_ratings WHERE wine_id = $1 AND NOT hidden', [wineId]),
    pool.query('SELECT ratings_status, ratings_checked_at, ratings_next_check_at FROM wines WHERE id = $1', [wineId]),
  ]);
  const w = wine.rows[0] || {};
  return {
    ratings: sortRatings(ratings.rows.map(toRating)),
    status: w.ratings_status ?? null,
    checkedAt: w.ratings_checked_at ?? null,
    nextCheckAt: w.ratings_next_check_at ?? null,
  };
};

const upsert = async (wineId, r, { origin, engine, now }) => {
  const { rows } = await pool.query(
    `INSERT INTO wine_ratings (wine_id, kind, source, source_label, score, scale_max, award, label, edition, rated_vintage,
       exact_vintage, url, quote, cited_by, origin, engine, dedupe_key, found_at, checked_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
     ON CONFLICT (wine_id, dedupe_key) DO UPDATE SET
       url = EXCLUDED.url, quote = EXCLUDED.quote, cited_by = EXCLUDED.cited_by, engine = EXCLUDED.engine,
       exact_vintage = EXCLUDED.exact_vintage, checked_at = EXCLUDED.checked_at
     WHERE wine_ratings.origin = 'AI' OR EXCLUDED.origin = 'USER'
     RETURNING *`,
    [wineId, r.kind, r.source, r.sourceLabel, r.score, r.scaleMax, r.award, r.label, r.edition, r.ratedVintage,
      r.exactVintage, r.url, r.quote, r.citedBy, origin, engine, r.dedupeKey, now]
  );
  return rows[0] ? toRating(rows[0]) : null;
};

/**
 * Cherche les notes d'un vin. Ne lève pas : l'échec est noté sur la fiche.
 * @returns {Promise<{ok, status, saved?, rejected?, note?, error?}>}
 */
export const rateWine = async (wineId, { engine = availableEngine(), runner, fetchPage, now = new Date(), dryRun = false } = {}) => {
  const { rows } = await pool.query('SELECT * FROM wines WHERE id = $1', [wineId]);
  if (!rows[0]) return { ok: false, status: 'ERROR', error: 'Vin introuvable' };
  const wine = convertKeysToCamelCase(rows[0]);
  if (!engine) return { ok: false, status: 'ERROR', error: 'Aucun moteur de recherche disponible' };

  let result;
  try {
    result = await runEngine(engine, buildRatingsPrompt(wine, { currentYear: now.getUTCFullYear() }), {
      runner, schema: RATINGS_SCHEMA, systemPrompt: RATINGS_SYSTEM_PROMPT, task: 'ratings',
    });
  } catch (error) {
    if (!dryRun) await setStatus(wineId, 'ERROR', now, new Date(now.getTime() + 7 * 86_400_000));
    return { ok: false, status: 'ERROR', error: error.message };
  }

  const data = result.data || {};
  const rejected = [];
  const reject = (raw, reason) => rejected.push({ source: raw?.source, url: raw?.url, quote: raw?.quote, reason });
  const proposed = data.status === 'FOUND' ? (data.ratings || []) : [];
  // 1. La phrase doit figurer telle quelle (bornée aux mots) dans la page ; on
  //    garde le titre de la page, qui nomme souvent le vin et le millésime.
  const withQuote = [];
  for (const raw of proposed) {
    if (domainOf(raw?.url) && String(raw?.quote || '').trim()) withQuote.push(raw);
    else reject(raw, 'adresse ou phrase manquante');
  }
  const checked = await verifySources(
    withQuote.map((raw) => ({ ...raw, excerpt: raw.quote })),
    { strict: true, withHeading: true, ...(fetchPage ? { fetchPage } : {}) },
  );
  // 2. Contrôles de la note : source, note ou médaille et vin nommés.
  const verified = [];
  for (const c of checked) {
    const { excerpt, check, domain, heading, ...raw } = c;
    if (check !== 'verified') { reject(raw, check === 'unreachable' ? 'page inaccessible' : 'phrase absente de la page'); continue; }
    const r = checkRating(raw, wine, { now, heading });
    if (r.ok) verified.push(r.rating);
    else reject(raw, r.reason);
  }
  // Une même distinction lue sur deux pages : une seule ligne (la première).
  const unique = [...new Map(verified.map((r) => [r.dedupeKey, r])).values()];

  if (dryRun) return { ok: true, status: unique.length ? 'OK' : 'NONE', ratings: unique, rejected, note: data.note || null, engine: result.engine };

  // Une saisie (USER) l'emporte sur la même note trouvée, même si la saisie ne
  // précise ni l'édition ni le millésime.
  const { rows: manual } = await pool.query("SELECT * FROM wine_ratings WHERE wine_id = $1 AND origin = 'USER'", [wineId]);
  const coveredByUser = (r) => manual.map(toRating).some((u) => u.source === r.source && u.score === r.score && u.award === r.award
    && (u.ratedVintage == null || u.ratedVintage === r.ratedVintage) && (u.edition == null || u.edition === r.edition));
  const saved = [];
  for (const r of unique) {
    if (coveredByUser(r)) continue;
    const s = await upsert(wineId, r, { origin: 'AI', engine: result.engine, now });
    if (s) saved.push(s);
  }
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM wine_ratings WHERE wine_id = $1 AND NOT hidden', [wineId]);
  const status = n > 0 ? 'OK' : 'NONE';
  await setStatus(wineId, status, now, addMonths(now, RECHECK_MONTHS[status]));
  return { ok: true, status, saved: saved.length, rejected, note: data.note || null };
};

/** Validation d'une saisie manuelle ; renvoie la note normalisée ou une erreur lisible. */
export const parseManualRating = (body, { now = new Date() } = {}) => {
  const src = sourceByKey(body?.source);
  if (!src) return { error: 'Source inconnue' };
  const award = body.award ?? null;
  if (award !== null && (!AWARDS.includes(award) || !src.awards.includes(award))) return { error: 'Distinction non admise pour cette source' };
  let score = body.score ?? null;
  let scaleMax = body.scaleMax ?? null;
  if (score !== null) {
    if (typeof score !== 'number' || !Number.isFinite(score) || !src.scales.includes(scaleMax) || score < 0 || score > scaleMax) {
      return { error: 'Note invalide pour cette source' };
    }
    if (scaleMax === 3 && !Number.isInteger(score)) return { error: 'Étoiles : nombre entier de 0 à 3' };
  } else {
    scaleMax = null;
  }
  if (score === null && award === null) return { error: 'Note ou distinction attendue' };
  const year = now.getUTCFullYear();
  const yearOrNull = (v, min) => (v == null ? null : Number.isInteger(v) && v >= min && v <= year + 1 ? v : undefined);
  const edition = yearOrNull(body.edition, 1950);
  const ratedVintage = yearOrNull(body.ratedVintage, 1900);
  if (edition === undefined || ratedVintage === undefined) return { error: 'Année invalide' };
  const url = body.url ? String(body.url) : null;
  if (url && !domainOf(url)) return { error: 'Adresse invalide (http ou https)' };
  const sourceLabel = src.key === 'autre-concours' ? String(body.sourceName || '').trim().slice(0, 80) || src.label : src.label;
  const rating = {
    kind: src.kind, source: src.key, sourceLabel, score, scaleMax, award,
    label: ratingLabel({ score, scaleMax, award }), edition, ratedVintage, url, quote: null, citedBy: null,
  };
  rating.dedupeKey = dedupeKey(rating);
  return { rating };
};

export const saveManualRating = async (wineId, rating, { now = new Date() } = {}) => {
  const { rows } = await pool.query('SELECT vintage FROM wines WHERE id = $1', [wineId]);
  const vintage = rows[0]?.vintage;
  const exactVintage = sameVintage(vintage, rating.ratedVintage);
  // Une saisie remplace la note trouvée pour la même distinction, et la ré-affiche.
  await pool.query('DELETE FROM wine_ratings WHERE wine_id = $1 AND dedupe_key = $2', [wineId, rating.dedupeKey]);
  const saved = await upsert(wineId, { ...rating, exactVintage }, { origin: 'USER', engine: null, now });
  await pool.query("UPDATE wines SET ratings_status = 'OK' WHERE id = $1", [wineId]);
  return saved;
};

/** Écarte une note : une saisie est supprimée, une note trouvée est masquée (elle ne reviendra pas). */
export const removeRating = async (wineId, ratingId) => {
  const { rows } = await pool.query('SELECT origin FROM wine_ratings WHERE id = $1 AND wine_id = $2', [ratingId, wineId]);
  if (!rows[0]) return false;
  if (rows[0].origin === 'USER') await pool.query('DELETE FROM wine_ratings WHERE id = $1', [ratingId]);
  else await pool.query('UPDATE wine_ratings SET hidden = true WHERE id = $1', [ratingId]);
  return true;
};
