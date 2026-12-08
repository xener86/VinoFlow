// File des notes (guides, médailles, critiques) : un vin à la fois, demandes
// manuelles en tête (hors plafond), au plus RATINGS_DAILY_LIMIT vins planifiés
// par jour, verrou consultatif Postgres contre les doubles planifications.
import { pool } from '../db.js';
import { availableEngine } from '../enrichment/engines.js';
import { rateWine } from './service.js';

const LOCK_KEY = 74_206_005;
const tickMinutes = () => Number(process.env.RATINGS_TICK_MINUTES || 60);
const dailyLimit = () => Number(process.env.RATINGS_DAILY_LIMIT ?? 10);

let rater = (wineId) => rateWine(wineId);
const state = { queue: [], running: null, timer: null, day: null, processedToday: 0 };

const today = () => new Date().toISOString().slice(0, 10);
const resetDayIfNeeded = () => {
  if (state.day !== today()) {
    state.day = today();
    state.processedToday = 0;
  }
};

export const requestRatings = (wineId, trigger = 'manual') => {
  if (state.running?.wineId !== wineId && !state.queue.some((j) => j.wineId === wineId)) {
    const job = { wineId, trigger };
    if (trigger === 'manual') state.queue.splice(state.queue.filter((j) => j.trigger === 'manual').length, 0, job);
    else state.queue.push(job);
  }
  setImmediate(work);
  return { queued: true, position: state.queue.findIndex((j) => j.wineId === wineId) + 1 };
};

const work = async () => {
  if (state.running || state.queue.length === 0) return;
  resetDayIfNeeded();
  const next = state.queue[0];
  if (next.trigger !== 'manual' && state.processedToday >= dailyLimit()) return;
  state.queue.shift();
  state.running = next;
  try {
    await rater(next.wineId);
  } catch (error) {
    console.error('[notes] erreur inattendue :', error.message);
  } finally {
    if (next.trigger !== 'manual') state.processedToday++;
    state.running = null;
    setImmediate(work);
  }
};

export const scheduleDue = async () => {
  resetDayIfNeeded();
  const room = dailyLimit() - state.processedToday - state.queue.filter((j) => j.trigger !== 'manual').length;
  if (room <= 0) return 0;
  const client = await pool.connect();
  try {
    const { rows: [{ locked }] } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LOCK_KEY]);
    if (!locked) return 0;
    try {
      const { rows } = await client.query(
        `SELECT w.id FROM wines w
          WHERE (w.ratings_next_check_at IS NULL OR w.ratings_next_check_at <= now())
            AND EXISTS (SELECT 1 FROM bottles b WHERE b.wine_id = w.id AND NOT b.is_consumed)
          ORDER BY w.ratings_next_check_at NULLS FIRST, w.created_at
          LIMIT $1`,
        [room]
      );
      rows.forEach((r) => requestRatings(r.id, 'scheduled'));
      return rows.length;
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    }
  } finally {
    client.release();
  }
};

export const startRatingsScheduler = () => {
  if (state.timer || process.env.RATINGS_ENABLED === 'false') return false;
  const engine = availableEngine();
  if (!engine) {
    console.log('🏅 Notes des guides désactivées (aucun moteur : CLAUDE_CODE_OAUTH_TOKEN ou ANTHROPIC_API_KEY)');
    return false;
  }
  const tick = () => scheduleDue().catch((e) => console.warn('[notes] planification :', e.message));
  state.timer = setInterval(tick, tickMinutes() * 60 * 1000);
  state.timer.unref?.();
  setTimeout(tick, 90 * 1000).unref?.();
  console.log(`🏅 Notes des guides : moteur ${engine}, toutes les ${tickMinutes()} min, ${dailyLimit()} vins/jour max`);
  return true;
};

export const getRatingsQueueStatus = () => {
  resetDayIfNeeded();
  return {
    engine: availableEngine(),
    running: state.running,
    queue: state.queue.map((j) => ({ wineId: j.wineId, trigger: j.trigger })),
    processedToday: state.processedToday,
    dailyLimit: dailyLimit(),
  };
};

// Pour les tests.
export const _resetRatingsState = () => {
  state.queue = [];
  state.running = null;
  state.processedToday = 0;
  state.day = today();
};
export const _setRater = (fn) => { rater = fn; };
