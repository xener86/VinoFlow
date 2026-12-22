// Choix des trois bouteilles du soir à partir des accords préparés (fonctions
// pures, sans IA) : la plus sûre, celle à ouvrir maintenant, une autre idée.
import { createHash } from 'node:crypto';
import { classifyWine } from '../notifications/classify.js';
import { zonedParts } from '../notifications/schedule.js';

export const MIN_SCORE = 2;

const MATURITY = { PRET: 3, SE_REFERME: 3, GARDE: 1, DEPASSEE: 0 };

// Goûts réduits à aimé / neutre / pas aimé : assez pour départager deux bons
// accords, sans figer toujours le même vin en tête.
const tasteSign = (wine, profile) => {
  if (!profile) return 0;
  const grapes = wine.grapeVarieties || [];
  const sum = (profile.regions?.[wine.region] || 0) + (profile.types?.[wine.type] || 0)
    + grapes.reduce((n, g) => n + (profile.grapes?.[g] || 0), 0);
  return Math.sign(sum);
};

const compareBy = (...keys) => (a, b) => {
  for (const key of keys) {
    const x = key(a);
    const y = key(b);
    if (x !== y) return x > y ? -1 : 1;
  }
  return 0;
};

/**
 * @param {Array<{wine, score, reason, family}>} rows accords préparés (une ligne par vin et famille)
 * @returns {Array<{slot: 'sure'|'now'|'other', wine, score, reason, family, tasteFirst}>}
 */
export const choosePicks = (rows, { tasteProfile = null, now = new Date(), tz } = {}) => {
  const p = zonedParts(now, tz);
  // Départage qui change chaque jour, stable dans la journée.
  const daily = (id) => createHash('sha1').update(`${p.year}-${p.month}-${p.day}|${id}`).digest('hex');
  const best = new Map();
  for (const row of rows) {
    if (row.score < MIN_SCORE || (row.wine.inventoryCount ?? 0) <= 0) continue;
    const draw = daily(`${row.wine.id}|${row.family}`);
    const cur = best.get(row.wine.id);
    if (cur && (cur.score > row.score || (cur.score === row.score && cur.draw >= draw))) continue;
    const state = classifyWine(row.wine, { now, tz })?.state ?? null;
    best.set(row.wine.id, { ...row, draw, state, maturity: MATURITY[state] ?? 2, taste: tasteSign(row.wine, tasteProfile) });
  }
  const all = [...best.values()];
  const ranked = all.filter((c) => c.state !== 'DEPASSEE')
    .sort(compareBy((c) => c.score, (c) => c.maturity, (c) => c.taste, (c) => c.draw));

  const picks = [];
  const take = (slot, c) => {
    if (!c) return;
    picks.push({ slot, wine: c.wine, score: c.score, reason: c.reason, family: c.family, tasteFirst: c.state === 'DEPASSEE' });
  };
  const free = (c) => !picks.some((x) => x.wine.id === c.wine.id);

  const sure = ranked[0];
  take('sure', sure);
  take('now', all.filter((c) => free(c) && (c.state === 'SE_REFERME' || c.state === 'DEPASSEE'))
    .sort(compareBy((c) => c.score, (c) => c.maturity, (c) => c.taste, (c) => c.draw))[0]);
  if (sure) {
    const others = ranked.filter((c) => free(c) && (c.wine.type !== sure.wine.type || c.wine.region !== sure.wine.region));
    take('other', others.find((c) => c.wine.type !== sure.wine.type && c.score === others[0].score) ?? others[0]);
  }
  return picks;
};
