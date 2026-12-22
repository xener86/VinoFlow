// Prompt et schéma de la préparation des accords d'un vin (sans recherche web).
import { schemaHelpers } from '../sommelier/schemas.js';
import { DISH_FAMILIES } from './families.js';

const { str, int, arr, enumOf, obj } = schemaHelpers;

export const MAX_FAMILIES = 12;

export const PAIRINGS_SCHEMA = obj({
  pairings: arr(obj({
    family: enumOf(...DISH_FAMILIES.map((f) => f.key)),
    score: int,
    reason: str,
  })),
});

export const PAIRINGS_SYSTEM_PROMPT = `Tu es un sommelier français. Pour un vin précis, choisis dans une liste fermée les familles de plats qui lui vont vraiment.

- 0 à ${MAX_FAMILIES} familles, de la meilleure à la moins bonne. Mieux vaut cinq accords justes que douze tièdes.
- score : 3 = accord remarquable, 2 = bon accord, 1 = possible sans plus. Réserve 3 à quelques familles.
- Juge ce vin-là : couleur, corps, acidité, tanins, sucre, âge. Un vieux millésime demande des plats plus délicats qu'un vin jeune.
- reason : une phrase courte en français, concrète, qui dit pourquoi le vin et le plat s'entendent. N'invente aucun fait sur le domaine ou la cuvée.
- N'utilise que les clés de la liste. N'effectue aucune recherche.`;

const list = (values) => (Array.isArray(values) && values.length ? values.join(', ') : 'inconnus');

export const buildPairingsPrompt = (wine, { currentYear }) => {
  const s = wine.sensoryProfile || {};
  return [
    `Vin : ${[wine.producer, wine.name, wine.cuvee !== wine.name ? wine.cuvee : null, wine.vintage || 'non millésimé'].filter(Boolean).join(' · ')}`,
    `Type : ${wine.type || 'inconnu'}`,
    `Origine : ${[wine.appellation, wine.region, wine.country].filter(Boolean).join(', ') || 'inconnue'}`,
    `Cépages : ${list(wine.grapeVarieties)}`,
    `Arômes : ${list(wine.aromaProfile)}`,
    `Profil sur 100 : corps ${s.body ?? '?'}, acidité ${s.acidity ?? '?'}, tanins ${s.tannin ?? '?'}, sucre ${s.sweetness ?? '?'}, alcool ${s.alcohol ?? '?'}`,
    `Apogée : ${wine.peakStart && wine.peakEnd ? `${wine.peakStart}-${wine.peakEnd}` : 'inconnue'} (nous sommes en ${currentYear})`,
    '',
    'Familles de plats :',
    ...DISH_FAMILIES.map((f) => `- ${f.key} : ${f.label}`),
  ].join('\n');
};
