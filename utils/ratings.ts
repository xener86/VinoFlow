// Affichage compact des notes des guides, médailles et critiques d'un vin.
import type { WineRating, WineRatingAward } from '../types';

const AWARD_SHORT: Record<WineRatingAward, string> = {
  COUP_DE_COEUR: 'Coup de cœur',
  BEST_IN_SHOW: 'Best in Show',
  PLATINE: 'Platine',
  GRAND_OR: 'Grand or',
  OR: 'Or',
  ARGENT: 'Argent',
  BRONZE: 'Bronze',
};

/** Valeur courte : ★★, 92/100, 17,5/20, Or, Coup de cœur. */
export const ratingValue = (r: Pick<WineRating, 'score' | 'scaleMax' | 'award'>): string => {
  const parts: string[] = [];
  if (r.score != null && r.scaleMax === 3) parts.push(r.score === 0 ? 'cité' : '★'.repeat(r.score));
  else if (r.score != null) parts.push(`${String(r.score).replace('.', ',')}/${r.scaleMax}`);
  if (r.award) parts.push(AWARD_SHORT[r.award]);
  return parts.join(' · ');
};

/** Pastille : « Hachette ★★ · 2024 », « Mâcon Or · 2023 ». */
export const ratingChip = (r: WineRating): string => {
  const edition = r.edition ? ` · ${r.edition}` : '';
  const vintage = r.exactVintage ? '' : r.ratedVintage ? ` (mill. ${r.ratedVintage})` : ' (mill. ?)';
  return `${r.sourceShort} ${ratingValue(r)}${edition}${vintage}`;
};

/** Infobulle : tout ce qu'on sait de la note et d'où elle vient. */
export const ratingTitle = (r: WineRating): string => [
  `${r.sourceLabel} : ${r.label}`,
  r.edition ? `${r.kind === 'GUIDE' ? 'Édition' : 'Année'} ${r.edition}` : null,
  r.exactVintage ? 'Ce millésime' : r.ratedVintage ? `Note du millésime ${r.ratedVintage}` : 'Millésime non précisé par la source',
  r.citedBy ? `Citée par ${r.citedBy}` : null,
  r.origin === 'USER' ? 'Saisie à la main' : null,
].filter(Boolean).join('\n');
