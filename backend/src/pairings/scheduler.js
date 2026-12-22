// File de nuit des accords préparés : entre 1 h et 6 h (NOTIFY_TZ), un vin à la
// fois, au plus PAIRINGS_NIGHTLY_LIMIT par nuit. Chaque vin est réservé en base
// avant l'appel IA (verrou consultatif + pairings_next_check_at) : ni double
// traitement, ni reprise en boucle d'un vin en échec.
import { withTransaction } from '../db.js';
import { availableEngine } from '../enrichment/engines.js';
import { loadInventory } from '../services/inventory.js';
import { classifyWine } from '../notifications/classify.js';
import { notifyTz, zonedParts } from '../notifications/schedule.js';
import { RETRY_MS, fingerprint, preparePairings } from './service.js';

const LOCK_KEY = 74_206_006;
const START_HOUR = 1;
const END_HOUR = 6;
const DAY_MS = 86_400_000;
const nightlyLimit = () => Number(process.env.PAIRINGS_NIGHTLY_LIMIT ?? 60);
const tickMinutes = () => Number(process.env.PAIRINGS_TICK_MINUTES || 15);

let running = false;
let timer = null;

export const inNightWindow = (date, tz = notifyTz()) => {
  const { hour } = zonedParts(date, tz);
  return hour >= START_HOUR && hour < END_HOUR;
};

const age = (wine, now) => now.getTime() - new Date(wine.createdAt ?? 0).getTime();

/** Vins à préparer, dans l'ordre : ajouts de la semaine, fenêtre qui se referme, reste, fiches modifiées. */
export const dueWines = (inventory, { now, tz }) => {
  const rank = (w) => {
    if (w.pairingsFingerprint) return 3;
    if (age(w, now) < 7 * DAY_MS) return 0;
    return ['SE_REFERME', 'DEPASSEE'].includes(classifyWine(w, { now, tz })?.state) ? 1 : 2;
  };
  return inventory
    .filter((w) => (w.inventoryCount ?? 0) > 0)
    .filter((w) => !w.pairingsNextCheckAt || new Date(w.pairingsNextCheckAt) <= now)
    // Laisse d'abord passer l'enrichissement d'un vin tout neuf (deux jours au plus).
    .filter((w) => w.enrichmentStatus || age(w, now) > 2 * DAY_MS)
    .filter((w) => w.pairingsFingerprint !== fingerprint(w))
    .map((w) => ({ w, r: rank(w) }))
    .sort((a, b) => a.r - b.r || age(a.w, now) - age(b.w, now))
    .map(({ w }) => w);
};

/** Réserve le prochain vin de la nuit, ou null (rien à faire, plafond atteint). */
export const claimNext = async ({ now, tz }) => withTransaction(async (client) => {
  await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
  const { rows: [{ n }] } = await client.query('SELECT count(*)::int AS n FROM wines WHERE pairings_at > $1', [new Date(now.getTime() - RETRY_MS)]);
  if (n >= nightlyLimit()) return null;
  const [wine] = dueWines(await loadInventory(), { now, tz });
  if (!wine) return null;
  await client.query('UPDATE wines SET pairings_at = $2, pairings_next_check_at = $3 WHERE id = $1', [wine.id, now, new Date(now.getTime() + RETRY_MS)]);
  return wine.id;
});

/** Traite les vins dus jusqu'à la fin de la fenêtre, du plafond ou de la liste. */
export const runNight = async ({ clock = () => new Date(), tz = notifyTz(), prepare = preparePairings } = {}) => {
  if (running) return { skipped: true };
  running = true;
  const done = { ok: 0, failed: 0 };
  try {
    while (inNightWindow(clock(), tz)) {
      const wineId = await claimNext({ now: clock(), tz });
      if (!wineId) break;
      const result = await prepare(wineId, { now: clock() });
      done[result.ok ? 'ok' : 'failed'] += 1;
    }
  } finally {
    running = false;
  }
  if (done.ok || done.failed) console.log(`[accords] nuit : ${done.ok} vin(s) préparé(s), ${done.failed} échec(s)`);
  return done;
};

export const startPairingsScheduler = () => {
  if (timer || process.env.PAIRINGS_ENABLED === 'false') return false;
  const engine = availableEngine();
  if (!engine) {
    console.log('🍽️ Accords de nuit désactivés (aucun moteur : CLAUDE_CODE_OAUTH_TOKEN ou ANTHROPIC_API_KEY)');
    return false;
  }
  const tick = () => runNight().catch((e) => console.warn('[accords] file de nuit :', e.message));
  timer = setInterval(tick, tickMinutes() * 60 * 1000);
  timer.unref?.();
  setTimeout(tick, 120 * 1000).unref?.();
  console.log(`🍽️ Accords de nuit : moteur ${engine}, de ${START_HOUR} h à ${END_HOUR} h (${notifyTz()}), ${nightlyLimit()} vins/nuit max`);
  return true;
};
