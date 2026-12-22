// Sommelier unique : un seul appel qui lit toute la cave en stock et choisit.
// Même prompt et même schéma quel que soit le moteur : Claude Code sur
// l'abonnement d'abord, puis l'API (tâche 'pair' : Claude, sinon Gemini).
//
// Pas de présélection par score : elle comparait les arômes mot à mot et ne
// montrait à l'IA qu'une poignée de vins, toujours les mêmes.
import { generateStructured, isProviderConfigured } from '../services/aiService.js';
import { claudeCodeAvailable, runClaudeCode } from '../enrichment/engines.js';
import { applyConstraints } from './constraints.js';
import { getPeakWindow } from './peakWindow.js';
import { PAIR_SCHEMA } from './schemas.js';

// Le proxy coupe à 60 s : il faut laisser le temps au repli de répondre.
export const CLAUDE_CODE_PAIR_TIMEOUT_MS = 35_000;

const SYSTEM = `Vous êtes un sommelier français. Vous conseillez à partir de la cave personnelle de l'utilisateur, donnée en entier. Vous ne proposez QUE des vins de cette liste, désignés par leur numéro.

Démarche : analysez le plat (produit principal, sauce, cuisson, épices, intensité), puis parcourez toute la cave avant de choisir.

- "rationale" : l'analyse du plat et le profil de vin recherché, en 2 phrases.
- "safe" : l'accord classique, le plus sûr.
- "personal" : le meilleur accord selon les goûts connus de l'utilisateur ; sans goûts connus, un bon accord d'un autre style que "safe".
- "creative" : plus audacieux, mais défendable.
- "alternatives" : 0 à 5 autres vins qui vont vraiment avec le plat, du meilleur au moins bon, une phrase chacun.
- "global_advice" : un conseil court de service.

Règles :
- Trois vins différents. Mettez null plutôt qu'un accord médiocre.
- La justesse de l'accord prime. À accord égal, préférez un vin à son apogée ou à boire vite à un vin encore en garde.
- N'ouvrez pas une grande bouteille sur un plat tout simple si un vin plus modeste convient aussi bien.
- "reason" : 2 phrases concrètes sur le mécanisme de l'accord, à partir de ce que dit la fiche. N'inventez aucun fait sur le domaine ou la cuvée.
- Température de service en °C, carafage en minutes (0 si inutile ; prudence avec un vieux vin).
- Texte simple, sans numéro de vin ni markdown.`;

const wineLine = (w, i) => {
  const s = w.sensoryProfile || {};
  return [
    i + 1,
    [w.producer, w.name, w.cuvee && w.cuvee !== w.name ? w.cuvee : null, w.vintage].filter(Boolean).join(' '),
    w.type || '?',
    [w.appellation, w.region].filter(Boolean).join(', ') || '?',
    (w.grapeVarieties || []).join(', ') || '?',
    (w.aromaProfile || []).slice(0, 5).join(', ') || '?',
    ['body', 'acidity', 'tannin', 'sweetness'].map((k) => s[k] ?? '?').join('/'),
    getPeakWindow(w)?.status || '?',
  ].join(' | ');
};

const feedbackLines = (feedback, rating, label) => feedback.filter((f) => f.rating === rating).slice(0, 5)
  .map((f) => `${label} : « ${f.dish} » avec ${f.wine_label || 'un vin'}`);

export const buildPairPrompt = ({ inventory, dish, tasteProfile = null, userFeedback = [] }) => {
  const inStock = inventory.filter((w) => (w.inventoryCount ?? 0) > 0);
  const user = [
    `Cave en stock (${inStock.length} vins) — n° | vin | couleur | origine | cépages | arômes | corps/acidité/tanins/sucre sur 100 | apogée`,
    ...inStock.map(wineLine),
    '',
    tasteProfile ? `Goûts (positif = apprécié) : ${JSON.stringify({ regions: tasteProfile.regions, grapes: tasteProfile.grapes, types: tasteProfile.types })}` : null,
    ...feedbackLines(userFeedback, 'UP', 'A aimé'),
    ...feedbackLines(userFeedback, 'DOWN', "N'a pas aimé"),
    `Plat : ${dish}`,
  ].filter((l) => l !== null).join('\n');
  return { system: SYSTEM, user, inStock };
};

/** Alternatives : ids valides, hors des 3 choix, sans doublon, 5 au plus. */
export const validateAlternatives = (raw, validIds, picks) => {
  const taken = new Set([picks.safe, picks.personal, picks.creative].filter(Boolean).map((p) => p.wine_id));
  const out = [];
  for (const alt of Array.isArray(raw) ? raw : []) {
    const id = alt?.wine_id;
    if (!id || !validIds.has(id) || taken.has(id)) continue;
    taken.add(id);
    out.push({ wine_id: id, reason: String(alt.reason || '') });
    if (out.length === 5) break;
  }
  return out;
};

/** Numéros → vrais identifiants ; numéro inconnu ou vin déjà choisi : écarté. */
export const resolvePicks = (raw, inStock) => {
  const taken = new Set();
  const idOf = (n) => inStock[Number(n) - 1]?.id ?? null;
  const resolve = (p) => {
    const id = p && idOf(p.wine_id);
    if (!id || taken.has(id)) return null;
    taken.add(id);
    return { wine_id: id, reason: String(p.reason || ''), service_temp_c: p.service_temp_c ?? null, decant_minutes: p.decant_minutes ?? 0 };
  };
  const base = { safe: resolve(raw?.safe), personal: resolve(raw?.personal), creative: resolve(raw?.creative) };
  const alternatives = (raw?.alternatives || []).map((a) => ({ ...a, wine_id: idOf(a?.wine_id) }));
  return {
    ...base,
    global_advice: String(raw?.global_advice || ''),
    alternatives: validateAlternatives(alternatives, new Set(inStock.map((w) => w.id)), base),
  };
};

/** Moteur retenu : SOMMELIER_ENGINE = auto (défaut) | claude-code | api. */
export const sommelierEngine = (wanted = process.env.SOMMELIER_ENGINE) =>
  ((wanted || 'auto').toLowerCase() !== 'api' && claudeCodeAvailable() ? 'claude-code' : 'api');

const hasPick = (picks) => Boolean(picks.safe || picks.personal || picks.creative);

/**
 * @returns {Promise<{ criteria, candidates, picks, critique, fromCache, cave_size, cave_after_filter, engine }>}
 */
export const pairFromCellar = async ({ inventory, dish, constraints = null, tasteProfile = null, userFeedback = [] }) => {
  const all = inventory.filter((w) => (w.inventoryCount ?? 0) > 0);
  const { system, user, inStock } = buildPairPrompt({
    inventory: constraints ? applyConstraints(all, constraints) : all, dish, tasteProfile, userFeedback,
  });
  const result = (data, engine) => ({
    criteria: data?.rationale ? { rationale: data.rationale } : null,
    candidates: [],
    picks: resolvePicks(data, inStock),
    critique: null,
    fromCache: null,
    cave_size: all.length,
    cave_after_filter: inStock.length,
    engine,
  });
  if (inStock.length === 0) {
    return { ...result({ global_advice: 'Aucun vin de votre cave ne correspond à cette demande.' }, null), no_match: true };
  }

  if (sommelierEngine() === 'claude-code') {
    try {
      const { data } = await runClaudeCode(user, {
        schema: PAIR_SCHEMA, systemPrompt: system, replaceSystem: true, effort: 'low',
        task: 'pair', webTools: false, timeoutMs: CLAUDE_CODE_PAIR_TIMEOUT_MS,
      });
      const paired = result(data, 'claude-code');
      if (!hasPick(paired.picks)) throw new Error('aucun vin de la cave dans la réponse');
      return paired;
    } catch (error) {
      if (!isProviderConfigured('claude') && !isProviderConfigured('gemini')) throw error;
      console.warn('[sommelier] Claude Code en échec, repli API :', error.message);
    }
  }
  const { data, provider } = await generateStructured('pair', { system, user, schema: PAIR_SCHEMA });
  return result(data, provider);
};

/** Menu : un accord par plat ; le vin retenu pour un plat n'est pas reproposé aux suivants. */
export const pairMenu = async ({ inventory, dishes, tasteProfile = null, userFeedback = [] }) => {
  if (!Array.isArray(dishes) || dishes.length === 0) throw new Error('dishes must be a non-empty array');
  const used = new Set();
  const courses = [];
  for (const dish of dishes) {
    const course = await pairFromCellar({ inventory: inventory.filter((w) => !used.has(w.id)), dish, tasteProfile, userFeedback });
    if (course.picks.safe) used.add(course.picks.safe.wine_id);
    courses.push({ dish, ...course });
  }
  return { courses };
};
