// Catalogue des sources de notes acceptées. Seules ces sources sont rangées :
// une note d'ailleurs (Vivino, CellarTracker, forum…) est ignorée.
//
// - keywords : au moins un doit figurer dans la phrase citée (texte normalisé,
//   mots entiers), sauf si la page est sur le site de la source elle-même ;
//   c'est ce qui rattache la note à sa source.
// - scales : échelles admises (3 = étoiles Hachette, 20, 100) ; [] = médaille seule.
// - domains : sites de la source elle-même ; une note de critique lue ailleurs
//   est « citée par » le site qui la reprend.

export const KINDS = ['GUIDE', 'CONCOURS', 'CRITIQUE'];

export const AWARDS = ['COUP_DE_COEUR', 'BEST_IN_SHOW', 'PLATINE', 'GRAND_OR', 'OR', 'ARGENT', 'BRONZE'];

export const AWARD_LABELS = {
  COUP_DE_COEUR: 'Coup de cœur',
  BEST_IN_SHOW: 'Best in Show',
  PLATINE: 'Médaille de platine',
  GRAND_OR: "Grande médaille d'or",
  OR: "Médaille d'or",
  ARGENT: "Médaille d'argent",
  BRONZE: 'Médaille de bronze',
};

// Mots qui doivent figurer dans la phrase citée pour chaque distinction (texte normalisé).
export const AWARD_PATTERNS = {
  COUP_DE_COEUR: /\bcoups? de coeur\b/,
  BEST_IN_SHOW: /\bbest in show\b/,
  PLATINE: /\b(platine|platinum)\b/,
  GRAND_OR: /\b(grand(e)? (medaille )?d or|grand or|double gold)\b/,
  OR: /\b(medailles? d or|medailles? or|d or|gold)\b/,
  ARGENT: /\b(argent|silver)\b/,
  BRONZE: /\bbronze\b/,
};

const source = (key, label, kind, { scales = [], awards = [], keywords, domains = [], short }) => ({
  key, label, kind, scales, awards, keywords, domains, short: short || label,
});

const MEDALS = ['BEST_IN_SHOW', 'PLATINE', 'GRAND_OR', 'OR', 'ARGENT', 'BRONZE'];

export const SOURCES = [
  // Guides
  source('hachette', 'Guide Hachette des Vins', 'GUIDE', {
    scales: [3], awards: ['COUP_DE_COEUR'], keywords: ['hachette'], domains: ['hachette-vins.com'], short: 'Hachette',
  }),
  source('rvf', 'La Revue du vin de France', 'GUIDE', {
    scales: [20, 100], keywords: ['rvf', 'revue du vin de france'], domains: ['larvf.com'], short: 'RVF',
  }),
  source('bettane-desseauve', 'Bettane+Desseauve', 'GUIDE', {
    scales: [20, 100], keywords: ['bettane', 'desseauve', 'b d'], domains: ['mybettanedesseauve.fr'], short: 'Bettane+Desseauve',
  }),
  source('gault-millau', 'Gault&Millau', 'GUIDE', {
    scales: [20, 100], keywords: ['gault', 'millau'], domains: ['gaultmillau.com'], short: 'Gault&Millau',
  }),
  source('gilbert-gaillard', 'Gilbert & Gaillard', 'GUIDE', {
    scales: [100], awards: MEDALS, keywords: ['gilbert', 'gaillard'], domains: ['gilbertgaillard.com'], short: 'Gilbert & Gaillard',
  }),
  // Critiques (sites payants : la note est presque toujours citée par un caviste ou le domaine)
  source('parker', 'Robert Parker Wine Advocate', 'CRITIQUE', {
    scales: [100], keywords: ['parker', 'advocate', 'rp', 'wa'], domains: ['robertparker.com'], short: 'Parker',
  }),
  source('wine-spectator', 'Wine Spectator', 'CRITIQUE', {
    scales: [100], keywords: ['spectator', 'ws'], domains: ['winespectator.com'], short: 'Wine Spectator',
  }),
  source('vinous', 'Vinous', 'CRITIQUE', {
    scales: [100], keywords: ['vinous', 'galloni'], domains: ['vinous.com'], short: 'Vinous',
  }),
  source('jancis-robinson', 'Jancis Robinson', 'CRITIQUE', {
    scales: [20], keywords: ['jancis', 'robinson', 'jr'], domains: ['jancisrobinson.com'], short: 'Jancis Robinson',
  }),
  source('james-suckling', 'James Suckling', 'CRITIQUE', {
    scales: [100], keywords: ['suckling', 'js'], domains: ['jamessuckling.com'], short: 'Suckling',
  }),
  source('decanter', 'Decanter', 'CRITIQUE', {
    scales: [100], keywords: ['decanter'], domains: ['decanter.com'], short: 'Decanter',
  }),
  source('jeb-dunnuck', 'Jeb Dunnuck', 'CRITIQUE', {
    scales: [100], keywords: ['dunnuck', 'jd'], domains: ['jebdunnuck.com'], short: 'Dunnuck',
  }),
  source('wine-enthusiast', 'Wine Enthusiast', 'CRITIQUE', {
    scales: [100], keywords: ['enthusiast'], domains: ['wineenthusiast.com'], short: 'Wine Enthusiast',
  }),
  // Concours
  source('cga', 'Concours Général Agricole', 'CONCOURS', {
    awards: MEDALS, keywords: ['agricole', 'cga'], domains: ['concours-agricole.com', 'concours-general-agricole.fr'], short: 'Concours Général Agricole',
  }),
  source('macon', 'Concours des Grands Vins de France (Mâcon)', 'CONCOURS', {
    awards: MEDALS, keywords: ['macon', 'grands vins de france'], domains: ['concours-des-vins.com'], short: 'Mâcon',
  }),
  source('lyon', 'Concours International de Lyon', 'CONCOURS', {
    awards: MEDALS, keywords: ['lyon'], domains: ['concoursinternationaldelyon.com'], short: 'Lyon',
  }),
  source('bruxelles', 'Concours Mondial de Bruxelles', 'CONCOURS', {
    awards: MEDALS, keywords: ['bruxelles', 'brussels'], domains: ['concoursmondial.com'], short: 'Bruxelles',
  }),
  source('decanter-wwa', 'Decanter World Wine Awards', 'CONCOURS', {
    scales: [100], awards: MEDALS, keywords: ['decanter', 'dwwa'], domains: ['awards.decanter.com'], short: 'Decanter WWA',
  }),
  source('iwc', 'International Wine Challenge', 'CONCOURS', {
    awards: MEDALS, keywords: ['iwc', 'international wine challenge'], domains: ['internationalwinechallenge.com'], short: 'IWC',
  }),
  source('vignerons-independants', 'Concours des Vignerons Indépendants', 'CONCOURS', {
    awards: MEDALS, keywords: ['independants'], domains: ['vigneron-independant.com'], short: 'Vignerons Indépendants',
  }),
  source('feminalise', 'Feminalise', 'CONCOURS', {
    awards: MEDALS, keywords: ['feminalise'], domains: ['feminalise.com'], short: 'Feminalise',
  }),
  // Autre concours (régional…) : le nom écrit sur la page sert d'étiquette ; la
  // phrase doit contenir le mot « concours ».
  source('autre-concours', 'Autre concours', 'CONCOURS', {
    awards: MEDALS, keywords: ['concours', 'competition', 'challenge', 'awards'], short: 'Concours',
  }),
];

export const SOURCE_KEYS = SOURCES.map((s) => s.key);
export const sourceByKey = (key) => SOURCES.find((s) => s.key === key) || null;

/** Sites de notes communautaires ou de revente de données : jamais une source. */
export const REJECTED_DOMAINS = ['vivino.com', 'cellartracker.com', 'wine-searcher.com', 'pinterest.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'youtube.com'];
