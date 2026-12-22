import type { OcrResult, Wine, WineType } from '../types';
import { parseFreeText } from './findExisting';
import { ocrToAddText } from './labelImage';

// Champs retenus à l'ajout d'un vin. Priorité : ce que l'utilisateur a saisi,
// puis la photo (tant que le texte vient d'elle), puis l'IA. Un millésime que
// personne n'a tapé ni lu reste vide : l'IA et l'année en cours n'en inventent pas.

interface Sources {
  text: string;
  analysis: Partial<Wine> | null;
  label: OcrResult | null;
  prefill: Partial<Wine>;
  /** Texte de départ de la page : au-delà, le pré-remplissage ne compte plus. */
  initialText: string;
  /** Couleur touchée par l'utilisateur, sinon null. */
  pickedType: WineType | null;
  /** Producteur tapé par l'utilisateur (même effacé), sinon null. */
  typedProducer: string | null;
}

const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** L'IA peut nettoyer le nom tapé, pas y ajouter un mot. */
const isCleanup = (name: string | undefined, typed: string) => {
  const known = new Set(words(typed));
  const proposed = words(name || '');
  return proposed.length > 0 && proposed.every(w => known.has(w));
};

export const resolveWineFields = ({ text, analysis, label, prefill, initialText, pickedType, typedProducer }: Sources) => {
  const parsed = parseFreeText(text);
  const photo = label && text.trim() === ocrToAddText(label) ? label : null;
  const start = text === initialText ? prefill : {};
  const aiVintage = analysis?.vintage && words(text).includes(String(analysis.vintage)) ? analysis.vintage : null;
  return {
    name: (photo ? photo.name || photo.cuvee || photo.appellation || parsed.name
      : isCleanup(analysis?.name, parsed.name) ? analysis!.name! : parsed.name).trim(),
    vintage: (photo ? photo.vintage : parsed.vintage ?? start.vintage ?? aiVintage) ?? null,
    type: pickedType ?? photo?.type ?? start.type ?? analysis?.type ?? null,
    producer: (typedProducer ?? (photo?.producer || start.producer || analysis?.producer || '')).trim(),
  };
};

export const saveLabel = (vintage: number | null, qty: number) =>
  ['Créer la fiche', vintage ? null : 'sans millésime', `${qty} btl`].filter(Boolean).join(' · ');
