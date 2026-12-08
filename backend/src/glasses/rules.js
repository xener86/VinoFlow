// Conseil de verre : quel verre Riedel Veloce pour quel vin.
// Règles pures (aucun appel IA, aucune base) : type du vin, puis cépage
// dominant, puis appellation ou région, puis couleur seule. Quand le verre
// idéal n'est pas dans le placard, on prend le premier remplaçant possédé.

export const GLASSES = [
  { id: 'CABERNET_MERLOT', name: 'Cabernet/Merlot', use: 'Rouges corsés et tanniques' },
  { id: 'PINOT_NEBBIOLO', name: 'Pinot Noir/Nebbiolo', use: 'Rouges fins à acidité marquée' },
  { id: 'SYRAH', name: 'Syrah/Shiraz', use: 'Rouges du Rhône et du Sud' },
  { id: 'CHARDONNAY', name: 'Chardonnay', use: 'Blancs amples' },
  { id: 'RIESLING', name: 'Riesling', use: 'Blancs vifs et aromatiques' },
  { id: 'SAUVIGNON', name: 'Sauvignon Blanc', use: 'Blancs frais et herbacés' },
  { id: 'ROSE', name: 'Rosé', use: 'Rosés' },
  { id: 'CHAMPAGNE', name: 'Champagne', use: 'Effervescents' },
];

export const GLASS_IDS = GLASSES.map((g) => g.id);
const BY_ID = new Map(GLASSES.map((g) => [g.id, g]));

// Remplaçants, du plus proche au plus éloigné.
export const FALLBACKS = {
  CABERNET_MERLOT: ['SYRAH', 'PINOT_NEBBIOLO'],
  PINOT_NEBBIOLO: ['SYRAH', 'CABERNET_MERLOT'],
  SYRAH: ['CABERNET_MERLOT', 'PINOT_NEBBIOLO'],
  CHARDONNAY: ['SAUVIGNON', 'RIESLING', 'PINOT_NEBBIOLO'],
  RIESLING: ['SAUVIGNON', 'CHARDONNAY', 'CHAMPAGNE'],
  SAUVIGNON: ['RIESLING', 'CHARDONNAY', 'CHAMPAGNE'],
  ROSE: ['SAUVIGNON', 'RIESLING', 'CHARDONNAY', 'CHAMPAGNE'],
  CHAMPAGNE: ['RIESLING', 'SAUVIGNON', 'CHARDONNAY'],
};

const STYLE = {
  CABERNET_MERLOT: 'rouge corsé et tannique',
  PINOT_NEBBIOLO: 'rouge fin à acidité marquée',
  SYRAH: 'rouge du Rhône ou du Sud',
  CHARDONNAY: 'blanc ample',
  RIESLING: 'blanc vif et aromatique',
  SAUVIGNON: 'blanc frais et herbacé',
};

export const normalize = (value) => String(value ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Cépages : le premier motif trouvé dans le nom normalisé l'emporte.
// L'ordre compte (« sauvignon » après « cabernet sauvignon », « pinot noir » avant « pinot »).
const RED_GRAPES = [
  ['PINOT_NEBBIOLO', ['pinot noir', 'pinot nero', 'spatburgunder', 'nebbiolo', 'gamay', 'poulsard', 'ploussard', 'trousseau', 'pineau d aunis', 'grolleau', 'pinot meunier', 'meunier', 'barbera', 'dolcetto']],
  ['SYRAH', ['syrah', 'shiraz', 'grenache', 'garnacha', 'mourvedre', 'monastrell', 'carignan', 'cinsault', 'cinsaut', 'mondeuse', 'pinotage', 'zinfandel', 'primitivo', 'counoise', 'marselan']],
  ['CABERNET_MERLOT', ['cabernet', 'merlot', 'malbec', 'cot', 'tannat', 'petit verdot', 'carmenere', 'touriga', 'tempranillo', 'aragonez', 'tinta roriz', 'sangiovese', 'fer servadou', 'braucol', 'negrette', 'alicante']],
];
const WHITE_GRAPES = [
  ['RIESLING', ['riesling', 'gewurztraminer', 'muscat', 'sylvaner', 'pinot gris', 'pinot blanc', 'auxerrois', 'chenin', 'gruner', 'albarino', 'alvarinho', 'loureiro', 'altesse', 'roussette', 'jacquere', 'manseng', 'furmint', 'scheurebe', 'klevener']],
  ['CHARDONNAY', ['chardonnay', 'viognier', 'marsanne', 'roussanne', 'savagnin', 'semillon', 'grenache blanc', 'grenache gris', 'clairette', 'bourboulenc', 'macabeu', 'maccabeu']],
  ['SAUVIGNON', ['sauvignon', 'colombard', 'melon', 'muscadet', 'aligote', 'verdejo', 'vermentino', 'rolle', 'picpoul', 'ugni', 'romorantin']],
];

// Lieux (appellation, puis région) : du plus précis au plus large dans chaque liste.
const RED_PLACES = [
  ['PINOT_NEBBIOLO', ['bourgogne', 'burgundy', 'beaune', 'nuits', 'marsannay', 'gevrey', 'pommard', 'volnay', 'mercurey', 'givry', 'beaujolais', 'morgon', 'fleurie', 'moulin a vent', 'brouilly', 'jura', 'arbois', 'alsace', 'sancerre', 'cheverny', 'roannaise', 'forez', 'auvergne', 'savoie', 'piemont', 'piemonte', 'barolo', 'barbaresco', 'langhe', 'champagne']],
  ['SYRAH', ['rhone', 'hermitage', 'cote rotie', 'saint joseph', 'cornas', 'chateauneuf', 'gigondas', 'vacqueyras', 'ventoux', 'luberon', 'languedoc', 'roussillon', 'minervois', 'corbieres', 'faugeres', 'saint chinian', 'pic saint loup', 'cevennes', 'provence', 'bandol', 'corse', 'maury', 'collioure', 'alentejo', 'barossa']],
  ['CABERNET_MERLOT', ['bordeaux', 'medoc', 'pauillac', 'margaux', 'saint julien', 'saint estephe', 'listrac', 'moulis', 'graves', 'pessac', 'saint emilion', 'pomerol', 'fronsac', 'blaye', 'bourg', 'castillon', 'sud ouest', 'cahors', 'madiran', 'bergerac', 'pecharmant', 'gaillac', 'fronton', 'mendoza', 'uco', 'chinon', 'bourgueil', 'saumur', 'anjou', 'touraine', 'loire', 'napa', 'western cape', 'stellenbosch', 'douro', 'dao', 'rioja', 'ribera', 'toscane', 'toscana', 'chianti']],
];
const WHITE_PLACES = [
  ['SAUVIGNON', ['sancerre', 'pouilly fume', 'menetou', 'quincy', 'reuilly', 'touraine', 'cheverny', 'saint bris', 'muscadet', 'gascogne', 'entre deux mers', 'bordeaux', 'graves', 'pessac', 'marlborough', 'rueda']],
  ['CHARDONNAY', ['chablis', 'bourgogne', 'burgundy', 'beaune', 'meursault', 'puligny', 'chassagne', 'marsannay', 'macon', 'pouilly fuisse', 'saint veran', 'rully', 'montagny', 'jura', 'arbois', 'rhone', 'condrieu', 'hermitage', 'saint joseph', 'chateauneuf', 'languedoc', 'roussillon', 'provence', 'limoux', 'champagne']],
  ['RIESLING', ['alsace', 'mosel', 'rheingau', 'rheinhessen', 'pfalz', 'baden', 'nahe', 'wachau', 'savennieres', 'vouvray', 'montlouis', 'anjou', 'saumur', 'chaume', 'layon', 'jasnieres', 'loire', 'savoie', 'jurancon', 'vinho verde', 'rias baixas', 'sud ouest']],
];

const matchIn = (text, table) => {
  if (!text) return null;
  const padded = ` ${text} `;
  for (const [glass, patterns] of table) {
    const hit = patterns.find((p) => padded.includes(` ${p} `) || padded.includes(` ${p}s `));
    if (hit) return glass;
  }
  return null;
};

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Verre idéal dans la gamme entière : { id, basis, reason }. */
export const idealGlass = (wine = {}) => {
  const type = String(wine.type || '').toUpperCase();
  if (type === 'SPARKLING') return { id: 'CHAMPAGNE', basis: 'TYPE', reason: 'Effervescent' };
  if (type === 'ROSE') return { id: 'ROSE', basis: 'TYPE', reason: 'Rosé' };
  if (type === 'DESSERT') return { id: 'RIESLING', basis: 'TYPE', reason: 'Liquoreux : verre à blanc aromatique' };
  if (type === 'FORTIFIED') return { id: 'RIESLING', basis: 'TYPE', reason: 'Vin muté : pas de verre Veloce dédié, verre à blanc aromatique par défaut' };

  const isWhite = type === 'WHITE';
  const grapeTable = isWhite ? WHITE_GRAPES : RED_GRAPES;
  const placeTable = isWhite ? WHITE_PLACES : RED_PLACES;

  // Cépage dominant = le premier cité qui est connu des règles.
  const grapes = Array.isArray(wine.grapeVarieties) ? wine.grapeVarieties : [];
  for (const grape of grapes) {
    const id = matchIn(normalize(grape), grapeTable);
    if (id) return { id, basis: 'GRAPE', reason: `${cap(String(grape).trim())} : ${STYLE[id]}` };
  }
  // Un nom de vin cite souvent le cépage (« Riesling Les Terrasses », « Pinotage »).
  const fromName = matchIn(normalize(`${wine.name || ''} ${wine.cuvee || ''}`), grapeTable);
  if (fromName) return { id: fromName, basis: 'GRAPE', reason: `Cépage cité dans le nom : ${STYLE[fromName]}` };

  for (const [field, basis] of [['appellation', 'APPELLATION'], ['name', 'APPELLATION'], ['region', 'REGION']]) {
    const id = matchIn(normalize(wine[field]), placeTable);
    if (id) {
      const place = field === 'name' ? (wine.appellation || wine.name) : wine[field];
      return { id, basis, reason: `${String(place).trim()} : ${STYLE[id]}` };
    }
  }

  return isWhite
    ? { id: 'CHARDONNAY', basis: 'COLOR', reason: 'Blanc sans cépage ni région reconnus' }
    : { id: 'CABERNET_MERLOT', basis: 'COLOR', reason: 'Rouge sans cépage ni région reconnus' };
};

const ref = (id) => ({ id, name: BY_ID.get(id).name });

/**
 * Verre conseillé parmi ceux possédés.
 * `owned` : liste d'identifiants ; `null`/absent = gamme complète (réglage jamais fait).
 * Renvoie { id, name, ideal: {id,name}, isFallback, basis, reason } ; `id`/`name`
 * valent null si aucun verre possédé ne convient.
 */
export const recommendGlass = (wine, owned = null) => {
  const ideal = idealGlass(wine);
  const has = (id) => owned == null || owned.includes(id);
  const chosen = [ideal.id, ...FALLBACKS[ideal.id]].find(has) ?? null;
  return {
    id: chosen,
    name: chosen ? BY_ID.get(chosen).name : null,
    ideal: ref(ideal.id),
    isFallback: chosen !== ideal.id,
    basis: ideal.basis,
    reason: ideal.reason,
  };
};

/** Liste d'identifiants valide, sans doublon, dans l'ordre de la gamme ; null si invalide. */
export const sanitizeOwned = (value) => {
  if (!Array.isArray(value) || value.some((id) => !GLASS_IDS.includes(id))) return null;
  return GLASS_IDS.filter((id) => value.includes(id));
};
