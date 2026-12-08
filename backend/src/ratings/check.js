// Contrôles d'une note proposée par la recherche (fonctions pures). Une note
// n'est retenue que si la phrase citée la contient vraiment : la note, la
// médaille, la source, et un mot propre au vin. Le serveur vérifie ensuite que
// la phrase figure telle quelle dans la page (verifySources, mode strict).
import { normalizeText } from '../enrichment/verify.js';
import { producerKey, cuveeKey } from '../enrichment/normalize.js';
import { AWARD_LABELS, AWARD_PATTERNS, REJECTED_DOMAINS, sourceByKey } from './sources.js';

const SCORE_RANGES = { 3: [0, 3], 20: [10, 20], 100: [70, 100] };
const STAR_WORDS = { 0: 'zero', 1: 'une', 2: 'deux', 3: 'trois' };
// Mots trop courants pour rattacher une phrase à un vin précis.
const GENERIC = new Set([
  'domaine', 'chateau', 'clos', 'cuvee', 'maison', 'vin', 'vins', 'blanc', 'rouge', 'rose', 'grand', 'cru', 'premier',
  'vieille', 'vigne', 'reserve', 'tradition', 'brut', 'cave', 'famille', 'fils', 'vignoble', 'selection', 'les', 'des',
]);

const words = (s) => ` ${normalizeText(s)} `;
const hasWord = (text, word) => text.includes(` ${normalizeText(word)} `);
// Nom de source : mot entier, ou (6 lettres et plus) collé à d'autres mots
// comme dans « WineSpectator.com », « JancisRobinson.com ».
const namesSource = (text, keyword) => {
  const k = normalizeText(keyword);
  return hasWord(text, k) || (k.length >= 6 && !k.includes(' ') && text.replace(/ /g, '').includes(k));
};

export const domainOf = (url) => {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
};

const onDomain = (domain, list) => Boolean(domain) && list.some((d) => domain === d || domain.endsWith(`.${d}`));

/** Le nombre figure-t-il dans la phrase, comme nombre entier (92, 17,5, 17.5) ? */
export const quoteHasScore = (quote, score, scaleMax) => {
  if (scaleMax === 3) {
    const t = words(quote);
    if (score === 0) return /\b(0 etoile|zero etoile|vin cite|cite)\b/.test(t);
    return new RegExp(`\\b(${score}|${STAR_WORDS[score]}) etoiles?\\b`).test(t) || String(quote).includes('★'.repeat(score));
  }
  const [int, dec] = String(score).split('.');
  const number = dec ? `${int}[.,]${dec}` : `${int}(?:[.,]0)?`;
  return new RegExp(`(?<![\\d.,])${number}(?![\\d]|[.,]\\d)`).test(String(quote));
};

/** Mots distinctifs du vin (producteur, cuvée, nom), sans les mots génériques. */
export const wineTokens = (wine) => {
  const raw = [producerKey(wine.producer), cuveeKey(wine.cuvee), cuveeKey(wine.name)].join(' ');
  return [...new Set(raw.split(' ').filter((w) => w.length >= 4 && !GENERIC.has(w) && !/^\d+$/.test(w)))];
};

const formatScore = (n) => String(n).replace('.', ',');

export const ratingLabel = ({ score, scaleMax, award }) => {
  const parts = [];
  if (score != null && scaleMax === 3) parts.push(score === 0 ? 'Vin cité' : `${score} étoile${score > 1 ? 's' : ''}`);
  else if (score != null) parts.push(`${formatScore(score)}/${scaleMax}`);
  if (award) parts.push(AWARD_LABELS[award]);
  return parts.join(' · ');
};

export const dedupeKey = (r) => [
  r.source === 'autre-concours' ? `${r.source}:${normalizeText(r.sourceLabel)}` : r.source, r.edition ?? '', r.ratedVintage ?? '', r.award ?? '', r.score ?? ''].join('|');

const validWineVintage = (v) => Number.isInteger(v) && v > 1800;

/** Même millésime ; un vin sans millésime noté sans millésime compte aussi. */
export const sameVintage = (wineVintage, ratedVintage) => (validWineVintage(wineVintage)
  ? ratedVintage === wineVintage
  : ratedVintage == null);

/**
 * @param {object} raw - note telle que renvoyée par le moteur (snake_case)
 * @param {object} wine - fiche (camelCase)
 * @param {{ now?: Date, heading?: string }} [options] - heading : titre de la page relue (<title>, <h1>)
 * @returns {{ ok: true, rating: object } | { ok: false, reason: string }}
 */
export const checkRating = (raw, wine, { now = new Date(), heading = '' } = {}) => {
  const src = sourceByKey(raw?.source);
  if (!src) return { ok: false, reason: 'source hors catalogue' };
  const domain = domainOf(raw.url);
  if (!domain) return { ok: false, reason: 'URL invalide' };
  if (onDomain(domain, REJECTED_DOMAINS)) return { ok: false, reason: 'site refusé' };
  const quote = String(raw.quote || '').trim();
  const quoteWords = normalizeText(quote).split(' ').filter(Boolean).length;
  if (quoteWords < 4 || quoteWords > 60) return { ok: false, reason: 'phrase citée trop courte ou trop longue' };
  const text = words(quote);

  // Distinction (coup de cœur, médaille) : admise pour cette source et écrite dans la phrase.
  let award = raw.award ?? null;
  if (award && (!src.awards.includes(award) || !AWARD_PATTERNS[award].test(text))) award = null;

  // Note chiffrée : échelle admise, valeur plausible, écrite dans la phrase.
  let score = raw.score == null ? null : Number(raw.score);
  let scaleMax = raw.scale_max == null ? null : Number(raw.scale_max);
  if (score != null) {
    const range = SCORE_RANGES[scaleMax];
    const halfPoints = Number.isInteger(score * 2);
    const valid = src.scales.includes(scaleMax) && range && score >= range[0] && score <= range[1]
      && (scaleMax === 3 ? Number.isInteger(score) : halfPoints) && quoteHasScore(quote, score, scaleMax);
    if (!valid) { score = null; scaleMax = null; }
  } else {
    scaleMax = null;
  }
  if (score == null && !award) return { ok: false, reason: 'ni note ni distinction retrouvée dans la phrase' };

  // La phrase (ou la page de la source elle-même) doit nommer la source.
  const ownSite = onDomain(domain, src.domains);
  if (!ownSite && !src.keywords.some((k) => namesSource(text, k))) return { ok: false, reason: 'source non nommée dans la phrase' };

  // Un mot propre au vin dans la phrase, l'adresse ou le titre de la page ;
  // l'édition et le millésime sont lus aux mêmes endroits.
  const tokens = wineTokens(wine);
  const where = `${text} ${words(raw.url)} ${words(heading)}`;
  if (tokens.length && !tokens.some((t) => where.includes(` ${t} `) || where.includes(` ${t}s `))) {
    return { ok: false, reason: 'le vin n’est nommé ni dans la phrase, ni dans l’adresse, ni dans le titre de la page' };
  }

  const year = now.getUTCFullYear();
  const edition = Number.isInteger(raw.edition) && raw.edition >= 1950 && raw.edition <= year + 1 && hasWord(where, String(raw.edition))
    ? raw.edition : null;
  const ratedVintage = Number.isInteger(raw.rated_vintage) && raw.rated_vintage >= 1900 && raw.rated_vintage <= year
    && hasWord(where, String(raw.rated_vintage)) ? raw.rated_vintage : null;
  const exactVintage = sameVintage(wine.vintage, ratedVintage);

  const sourceLabel = src.key === 'autre-concours'
    ? String(raw.source_name || '').trim().slice(0, 80) || src.label
    : src.label;
  const rating = {
    kind: src.kind,
    source: src.key,
    sourceLabel,
    score,
    scaleMax,
    award,
    label: ratingLabel({ score, scaleMax, award }),
    edition,
    ratedVintage,
    exactVintage,
    url: raw.url,
    quote,
    citedBy: src.kind === 'CRITIQUE' && !ownSite ? domain : null,
  };
  rating.dedupeKey = dedupeKey(rating);
  return { ok: true, rating };
};
