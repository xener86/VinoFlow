// Appellation d'un vin par recherche web, avec citation vérifiée. Le résultat
// est une proposition (appellation_suggestions) : la fiche n'est jamais modifiée ici.
import { pool } from '../db.js';
import { availableEngine, runEngine } from '../enrichment/engines.js';
import { normalizeText, verifySources } from '../enrichment/verify.js';
import { schemaHelpers } from '../sommelier/schemas.js';
import { serializeWine } from '../utils/wine.js';

const { str, bool, nullable, enumOf, obj } = schemaHelpers;

export const APPELLATION_SCHEMA = obj({
  status: enumOf('FOUND', 'NOT_FOUND'),
  appellation: nullable(str),
  url: nullable(str),
  quote: nullable(str),
  conflict: bool,
  note: str,
});

export const APPELLATION_SYSTEM_PROMPT = `Tu es documentaliste du vin. Tu cherches l'appellation officielle d'un vin précis d'une cave personnelle, à partir de pages web vérifiables.
- appellation : le nom exact porté par CETTE cuvée, dans CETTE couleur (« Haut-Médoc », « Savennières Roche-aux-Moines », « Vin de France », « IGP Côtes de Gascogne »…), sans « AOC », « AOP » ni millésime. La même maison produit souvent sous plusieurs appellations : ne déduis rien du seul domaine ni de la région.
- Un vin nature ou atypique est souvent en « Vin de France » : vérifie.
- quote : une phrase ou une ligne COPIÉE MOT POUR MOT depuis la page, qui nomme l'appellation ; url : cette page. N'invente ni l'une ni l'autre.
- Un autre millésime de la même cuvée convient : dis-le dans note.
- conflict : true si une autre page donne une autre appellation pour cette cuvée, ou si tu doutes que la page parle bien d'elle ; dis pourquoi dans note.
- Sans page qui le dise pour cette cuvée : status NOT_FOUND, appellation null. Ne devine jamais.
- Trois recherches au plus. note : une phrase courte, en français.`;

export const buildAppellationPrompt = (wine) => [
  `Producteur : ${wine.producer || 'inconnu'}`,
  `Vin : ${[wine.name, wine.cuvee !== wine.name ? wine.cuvee : null].filter(Boolean).join(' / ')}`,
  `Millésime : ${wine.vintage || 'non millésimé ou inconnu'}`,
  `Couleur : ${wine.type || 'inconnue'}`,
  `Région saisie (peut être fausse) : ${[wine.region, wine.country].filter(Boolean).join(', ') || 'inconnue'}`,
  wine.grapeVarieties?.length ? `Cépages saisis : ${wine.grapeVarieties.join(', ')}` : null,
].filter(Boolean).join('\n');

const cleanAppellation = (value) => String(value || '')
  .replace(/^(appellation|a\.?o\.?[cp]\.?)\s+/i, '').replace(/\s+(a\.?o\.?[cp]\.?|contr[ôo]l[ée]e|prot[ée]g[ée]e)$/i, '').trim().slice(0, 200);

const save = (wineId, s) => pool.query(
  `INSERT INTO appellation_suggestions (wine_id, status, appellation, verified, url, quote, note, searched_at)
   VALUES ($1, $2, $3, $4, $5, $6, $7, now())
   ON CONFLICT (wine_id) DO UPDATE SET status = EXCLUDED.status, appellation = EXCLUDED.appellation, verified = EXCLUDED.verified,
     url = EXCLUDED.url, quote = EXCLUDED.quote, note = EXCLUDED.note, searched_at = now()`,
  [wineId, s.status, s.appellation ?? null, s.verified === true, s.url ?? null, s.quote ?? null, s.note ?? null]);

/** Réponse du modèle → proposition. Vérifiée si la phrase citée est dans la page, nomme l'appellation, et qu'aucune source ne la contredit. */
export const toSuggestion = async (data, { fetchPage } = {}) => {
  const appellation = cleanAppellation(data?.appellation);
  if (data?.status !== 'FOUND' || !appellation) return { status: 'NONE', note: data?.note || null };
  const url = /^https?:\/\//.test(data.url || '') ? data.url : null;
  let quoted = false;
  if (url && data.quote) {
    const [checked] = await verifySources([{ url, excerpt: data.quote }], { strict: true, ...(fetchPage ? { fetchPage } : {}) });
    quoted = checked.check === 'verified' && ` ${normalizeText(data.quote)} `.includes(` ${normalizeText(appellation)} `);
  }
  // Une phrase non retrouvée n'est pas montrée comme une citation.
  return { status: 'FOUND', appellation, verified: quoted && data.conflict !== true, url, quote: quoted ? data.quote : null, note: data.note || null };
};

/** Ne lève pas : l'échec est enregistré et peut être relancé. */
export const searchAppellation = async (wineId, { engine = availableEngine(), runner, fetchPage, dryRun = false } = {}) => {
  const { rows } = await pool.query('SELECT * FROM wines WHERE id = $1', [wineId]);
  if (!rows[0]) return { status: 'ERROR', note: 'Vin introuvable' };
  try {
    if (!engine) throw new Error('Aucun moteur de recherche disponible');
    const { data } = await runEngine(engine, buildAppellationPrompt(serializeWine(rows[0])), {
      runner, schema: APPELLATION_SCHEMA, systemPrompt: APPELLATION_SYSTEM_PROMPT, task: 'appellation', timeoutMs: 3 * 60_000, effort: 'low',
    });
    const suggestion = await toSuggestion(data, { fetchPage });
    if (!dryRun) await save(wineId, suggestion);
    return suggestion;
  } catch (error) {
    const failed = { status: 'ERROR', note: error.message.slice(0, 300) };
    if (!dryRun) await save(wineId, failed).catch((e) => console.warn('[appellations] échec non enregistré :', e.message));
    return failed;
  }
};

// ─── File : un vin à la fois, lancée à la main ──────────────────────────────
export const BATCH_SIZE = 40;
const MAX_ERRORS_IN_A_ROW = 2; // abonnement épuisé, réseau coupé : inutile d'insister
let searcher = (id) => searchAppellation(id);
const state = { queue: [], running: null, done: 0, total: 0, errors: 0, stopped: null };

const work = async () => {
  if (state.running || !state.queue.length) return;
  state.running = state.queue.shift();
  let result;
  try {
    result = await searcher(state.running);
  } catch (error) {
    result = { status: 'ERROR', note: error.message };
  }
  state.running = null;
  state.done++;
  state.errors = result?.status === 'ERROR' ? state.errors + 1 : 0;
  if (state.errors >= MAX_ERRORS_IN_A_ROW && state.queue.length) {
    state.stopped = result.note || 'erreur';
    state.queue = [];
  }
  setImmediate(work);
};

export const searchStatus = () => ({
  engine: availableEngine(), running: Boolean(state.running) || state.queue.length > 0,
  done: state.done, total: state.total, stopped: state.stopped, batchSize: BATCH_SIZE,
});

/** Vins demandés, en cave, sans appellation et pas encore cherchés (ou en échec). */
export const startSearch = async (ids) => {
  if (state.running || state.queue.length) return searchStatus();
  const { rows } = await pool.query(
    `SELECT w.id FROM wines w LEFT JOIN appellation_suggestions s ON s.wine_id = w.id
      WHERE w.id = ANY($1::uuid[]) AND COALESCE(btrim(w.appellation), '') = '' AND (s.wine_id IS NULL OR s.status = 'ERROR')
        AND EXISTS (SELECT 1 FROM bottles b WHERE b.wine_id = w.id AND NOT COALESCE(b.is_consumed, false))
      ORDER BY s.searched_at NULLS FIRST, w.created_at LIMIT $2`, [ids, BATCH_SIZE]);
  // Un second clic pendant la requête ne lance pas deux files.
  if (state.running || state.queue.length) return searchStatus();
  Object.assign(state, { queue: rows.map((r) => r.id), done: 0, total: rows.length, errors: 0, stopped: null });
  setImmediate(work);
  return searchStatus();
};

export const stopSearch = () => {
  state.total -= state.queue.length;
  state.queue = [];
  return searchStatus();
};

export const listSuggestions = async () => {
  const { rows } = await pool.query(
    'SELECT wine_id AS "wineId", status, appellation, verified, url, quote, note FROM appellation_suggestions');
  return rows;
};

// Pour les tests.
export const _setSearcher = (fn) => { searcher = fn; };
export const _resetSearch = () => Object.assign(state, { queue: [], running: null, done: 0, total: 0, errors: 0, stopped: null });
