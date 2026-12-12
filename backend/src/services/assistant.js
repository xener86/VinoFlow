// Assistant de saisie : identification d'un vin pendant la frappe. Cet appel se
// faisait depuis le navigateur (services/geminiService.ts, clés en localStorage) ;
// il passe désormais par
// aiService (modèles par tâche, repli fournisseur, journal des coûts).

import { generateJson } from './aiService.js';
import { WINE_IDENTIFY_SCHEMA } from '../sommelier/schemas.js';

const ANTI_HALLUCINATION = `RÈGLES STRICTES :
- Si tu n'es PAS certain d'une information, mets null (ou une liste vide) plutôt que d'inventer.
- "confidence" reflète ta certitude globale : HIGH = vin connu et vérifié, MEDIUM = probable mais non confirmé, LOW = hypothèse sur peu d'indices.
- Ne complète JAMAIS les cépages ou l'appellation sans source fiable.
- Mieux vaut un JSON incomplet qu'un JSON avec des données inventées.`;

const clean = (s, max = 500) => String(s ?? '').trim().slice(0, max);

export const identifyWine = async ({ name, vintage, hint }) => {
  const label = clean(name, 200);
  const year = Number.isInteger(vintage) ? ` (${vintage})` : '';
  const extra = clean(hint);
  const result = await generateJson('identify-wine', {
    system: `Tu es expert en vin. À partir d'une saisie libre, identifie le vin (producteur, cuvée, lieu-dit/climat, appellation, millésime, couleur) et décris-le EN FRANÇAIS. Profil sensoriel sur 0-100.\n\n${ANTI_HALLUCINATION}`,
    user: `Vin : "${label}"${year}${extra && extra !== label ? `\nSaisie complète : ${extra}` : ''}`,
    schema: WINE_IDENTIFY_SCHEMA,
  });
  return { ...result, enrichedByAi: true, aiConfidence: result.confidence || 'MEDIUM' };
};
