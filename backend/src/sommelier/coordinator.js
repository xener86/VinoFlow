// Accords à partir d'un vin (plats suggérés) et explication d'un accord.
// L'accord d'un plat ou d'un menu est dans cellarPairing.js.
import { generateText, generateJson } from '../services/aiService.js';
import { DISHES_SCHEMA } from './schemas.js';

/**
 * Phase 7.1 — Reverse pairing: given a wine, suggest dishes.
 */
export const suggestDishesForWine = async (wine) => {
  const SYSTEM = `Tu es un sommelier. À partir d'un vin précis, suggère 5 plats qui s'accorderont magnifiquement avec, en variant les types (entrée, plat, dessert, fromage, casual). Pour chaque plat, explique en 1 phrase pourquoi.

Structure de la réponse:
{
  "suggestions": [
    { "dish": "...", "type": "entrée|plat|dessert|fromage|casual", "reason": "..." }
  ],
  "global_advice": "Conseil sur le service du vin"
}`;
  const user = `Vin: ${wine.producer || ''} ${wine.name || ''} ${wine.cuvee || ''} ${wine.vintage || ''}\nType: ${wine.type}\nRégion: ${wine.region || '?'}\nArômes: ${(wine.aromaProfile || []).join(', ') || '?'}\nProfil: corps ${wine.sensoryProfile?.body ?? '?'}, acidité ${wine.sensoryProfile?.acidity ?? '?'}, tanin ${wine.sensoryProfile?.tannin ?? '?'}`;
  return generateJson('argue', { system: SYSTEM, user, schema: DISHES_SCHEMA });
};

/**
 * Phase 13.1 — Mode "explique-moi" : génère une explication pédagogique
 * pour l'accord (mécanisme, contraste, complémentarité).
 */
export const explainPairing = async (dish, wine, criteria) => {
  const SYSTEM = `Tu es un sommelier pédagogue. Explique en 3-4 paragraphes courts pourquoi ce vin va avec ce plat. Aborde:
1. Le mécanisme principal (contraste, complémentarité, pont aromatique, accord territorial...)
2. Les axes spécifiques qui s'alignent (acidité du vin / gras du plat, etc.)
3. Les pièges évités (pourquoi pas autre chose)
4. Conseil pratique de service

Texte clair en français, pas de jargon obscur, ton chaleureux.`;
  const user = `Plat: ${dish}\n\nVin: ${wine.producer || ''} ${wine.name || ''} ${wine.cuvee || ''} ${wine.vintage || ''} (${wine.type}, ${wine.region || '?'})\n\nProfil idéal extrait du plat: ${JSON.stringify(criteria?.wine_profile || {})}`;
  return generateText('argue', { system: SYSTEM, user });
};
