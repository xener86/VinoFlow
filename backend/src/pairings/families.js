// Familles de plats des accords préparés la nuit, et reconnaissance locale (sans
// IA) d'un plat tapé le soir. La reconnaissance est volontairement stricte : un
// mot inconnu (« poulet aux morilles ») ou deux familles à la fois rendent null,
// et l'accord IA prend le relais. Mieux vaut attendre qu'un mauvais rapprochement.

const f = (key, label, ...synonyms) => ({ key, label, synonyms });

export const DISH_FAMILIES = [
  // Apéritif et entrées
  f('aperitif', 'Apéritif', 'apéritif', 'apéro', 'apéro dînatoire', 'gougères', 'tapas'),
  f('charcuterie', 'Charcuterie', 'charcuterie', 'plateau de charcuterie', 'planche de charcuterie', 'jambon cru', 'saucisson', 'rillettes', 'pâté en croûte', 'terrine', 'terrine de campagne'),
  f('foie-gras', 'Foie gras', 'foie gras', 'terrine de foie gras'),
  f('foie-gras-poele', 'Foie gras poêlé', 'foie gras poêlé', 'escalope de foie gras'),
  f('huitres', 'Huîtres', 'huîtres'),
  f('fruits-de-mer', 'Fruits de mer', 'fruits de mer', 'plateau de fruits de mer', 'crevettes', 'langoustines', 'crabe', 'tourteau', 'bulots', 'gambas'),
  f('homard', 'Homard et langouste', 'homard', 'langouste'),
  f('saint-jacques', 'Noix de Saint-Jacques', 'saint-jacques', 'noix de saint-jacques', 'coquilles saint-jacques'),
  f('moules', 'Moules marinières', 'moules', 'moules marinières', 'moules frites'),
  f('saumon-fume', 'Saumon fumé', 'saumon fumé', 'truite fumée'),
  f('escargots', 'Escargots', 'escargots', 'escargots de bourgogne'),
  f('asperges', 'Asperges', 'asperges'),
  f('salade-chevre', 'Salade de chèvre chaud', 'salade de chèvre chaud', 'chèvre chaud'),
  f('salade-composee', 'Salade composée', 'salade composée', 'salade niçoise', 'salade césar', 'salade'),
  f('soupe', 'Soupe de légumes', 'soupe', 'soupe de légumes', 'velouté', 'velouté de légumes', 'soupe de potiron', 'velouté de potiron'),
  f('quiche', 'Quiche et tarte salée', 'quiche', 'quiche lorraine', 'tarte salée', 'tarte aux poireaux', 'pissaladière'),
  f('oeufs', 'Œufs et omelette', 'omelette', 'œufs', 'œufs brouillés', 'tortilla'),
  // Poissons
  f('poisson-cru', 'Poisson cru et sushis', 'sushis', 'sashimis', 'makis', 'ceviche', 'tartare de saumon', 'tartare de thon', 'tartare de poisson', 'poké'),
  f('poisson-blanc', 'Poisson blanc grillé ou vapeur', 'poisson', 'poisson blanc', 'poisson grillé', 'cabillaud', 'bar', 'daurade', 'dorade', 'lieu', 'merlu', 'sole', 'sole meunière', 'turbot', 'lotte'),
  f('poisson-creme', 'Poisson au beurre blanc ou à la crème', 'poisson beurre blanc', 'cabillaud beurre blanc', 'sandre beurre blanc', 'poisson à la crème', 'blanquette de poisson'),
  f('saumon', 'Saumon et truite', 'saumon', 'saumon grillé', 'pavé de saumon', 'truite', 'truite aux amandes'),
  f('poisson-grille-gras', 'Thon, sardines et maquereaux', 'thon', 'thon grillé', 'sardines', 'sardines grillées', 'maquereau'),
  f('bouillabaisse', 'Bouillabaisse et soupe de poisson', 'bouillabaisse', 'soupe de poisson', 'soupe de poissons'),
  // Volailles et viandes blanches
  f('volaille-rotie', 'Volaille rôtie', 'poulet', 'poulet rôti', 'pintade', 'pintade rôtie', 'chapon', 'dinde', 'volaille', 'volaille rôtie', 'coquelet'),
  f('volaille-creme', 'Volaille à la crème', 'poulet à la crème', 'volaille à la crème', 'poulet aux champignons', 'vol-au-vent'),
  f('coq-au-vin', 'Coq au vin', 'coq au vin'),
  f('canard', 'Canard', 'canard', 'magret', 'magret de canard', 'canard rôti'),
  f('confit-canard', 'Confit de canard', 'confit de canard', 'canard confit'),
  f('canard-fruits', 'Canard aux fruits', 'canard à l’orange', 'magret au miel', 'magret aux figues', 'magret aux cerises'),
  f('lapin', 'Lapin', 'lapin', 'lapin à la moutarde'),
  f('porc-roti', 'Porc rôti', 'porc', 'rôti de porc', 'côte de porc', 'filet mignon', 'filet mignon de porc', 'travers de porc'),
  f('veau', 'Veau rôti', 'veau', 'rôti de veau', 'côte de veau', 'escalope de veau'),
  f('blanquette', 'Blanquette de veau', 'blanquette', 'blanquette de veau'),
  f('saucisses', 'Saucisses et andouillette', 'saucisses', 'saucisse purée', 'andouillette', 'boudin noir', 'saucisse aux lentilles', 'petit salé aux lentilles'),
  // Viandes rouges, gibier, plats mijotés
  f('boeuf-grille', 'Bœuf grillé', 'entrecôte', 'côte de bœuf', 'steak', 'steak frites', 'bavette', 'bœuf grillé', 'onglet', 'faux-filet', 'pavé de bœuf'),
  f('boeuf-roti', 'Rôti et filet de bœuf', 'rôti de bœuf', 'filet de bœuf', 'rosbif', 'bœuf wellington', 'tournedos'),
  f('boeuf-mijote', 'Bœuf mijoté', 'bœuf bourguignon', 'bourguignon', 'daube', 'daube de bœuf', 'bœuf aux carottes', 'joue de bœuf', 'joues de bœuf', 'carbonade'),
  f('pot-au-feu', 'Pot-au-feu', 'pot-au-feu', 'potée'),
  f('tartare-boeuf', 'Tartare de bœuf', 'tartare', 'tartare de bœuf', 'steak tartare', 'carpaccio de bœuf'),
  f('burger', 'Burger', 'burger', 'hamburger', 'cheeseburger'),
  f('agneau', 'Agneau rôti', 'agneau', 'gigot', 'gigot d’agneau', 'côtelettes d’agneau', 'carré d’agneau', 'épaule d’agneau', 'souris d’agneau', 'agneau de pré-salé', 'navarin d’agneau', 'navarin'),
  f('gibier', 'Gibier', 'gibier', 'chevreuil', 'sanglier', 'cerf', 'biche', 'civet', 'civet de sanglier', 'civet de lièvre', 'lièvre', 'faisan', 'perdrix'),
  f('barbecue', 'Barbecue', 'barbecue', 'grillades', 'brochettes', 'merguez'),
  f('cassoulet', 'Cassoulet', 'cassoulet'),
  f('choucroute', 'Choucroute', 'choucroute', 'choucroute garnie', 'baeckeoffe'),
  f('hachis', 'Hachis parmentier et légumes farcis', 'hachis parmentier', 'parmentier', 'tomates farcies', 'légumes farcis', 'moussaka'),
  // Pâtes, riz, végétal
  f('pates-tomate', 'Pâtes à la sauce tomate', 'pâtes bolognaise', 'pâtes à la bolognaise', 'spaghetti bolognaise', 'bolognaise', 'lasagnes', 'pâtes à la tomate', 'pâtes sauce tomate'),
  f('pates-creme', 'Pâtes à la crème', 'pâtes carbonara', 'pâtes à la carbonara', 'spaghetti carbonara', 'carbonara', 'pâtes à la crème', 'gratin de pâtes'),
  f('pizza', 'Pizza', 'pizza', 'pizza margherita', 'pizza reine'),
  f('risotto', 'Risotto', 'risotto', 'risotto au parmesan'),
  f('champignons', 'Champignons et risotto aux champignons', 'champignons', 'risotto aux champignons', 'cèpes', 'poêlée de champignons'),
  f('truffe', 'Plats à la truffe', 'truffe', 'risotto à la truffe', 'pâtes à la truffe', 'œufs à la truffe', 'omelette aux truffes'),
  f('legumes', 'Légumes et cuisine végétarienne', 'ratatouille', 'gratin de légumes', 'légumes rôtis', 'tian de légumes', 'gratin dauphinois'),
  // Cuisines du monde
  f('curry', 'Curry', 'curry', 'curry de poulet', 'curry de légumes', 'curry de crevettes', 'curry d’agneau', 'poulet tikka', 'poulet tikka masala'),
  f('asiatique', 'Cuisine asiatique', 'bo bun', 'pad thaï', 'nems', 'wok', 'canard laqué', 'porc au caramel', 'raviolis chinois', 'ramen'),
  f('couscous-tajine', 'Couscous et tajine', 'couscous', 'tajine', 'tagine', 'tajine d’agneau', 'tagine d’agneau', 'tajine de poulet', 'tagine de poulet'),
  f('paella', 'Paella', 'paella'),
  f('epice-mexicain', 'Chili et cuisine mexicaine', 'chili', 'chili con carne', 'tacos', 'fajitas'),
  // Fromages
  f('fromage-chevre', 'Fromage de chèvre', 'fromage de chèvre', 'fromages de chèvre', 'chèvre', 'crottin de chavignol'),
  f('fromage-dur', 'Comté et pâtes pressées', 'comté', 'fromage à pâte dure', 'beaufort', 'gruyère', 'cantal', 'parmesan'),
  f('fromage-mou', 'Camembert, brie et pâtes molles', 'camembert', 'brie', 'époisses', 'munster', 'reblochon'),
  f('fromage-bleu', 'Fromage bleu', 'roquefort', 'bleu', 'fromage bleu', 'gorgonzola', 'stilton', 'bleu d’auvergne'),
  f('plateau-fromages', 'Plateau de fromages', 'fromage', 'plateau de fromages'),
  f('fromage-fondu', 'Raclette, fondue et tartiflette', 'raclette', 'fondue', 'fondue savoyarde', 'tartiflette', 'mont d’or'),
  // Desserts
  f('chocolat', 'Dessert au chocolat', 'chocolat', 'fondant au chocolat', 'moelleux au chocolat', 'gâteau au chocolat', 'mousse au chocolat', 'bûche au chocolat'),
  f('dessert-fruits', 'Dessert aux fruits', 'tarte aux fruits', 'tarte aux fraises', 'fraises', 'salade de fruits', 'tarte aux abricots', 'clafoutis'),
  f('dessert-pommes', 'Tarte Tatin et desserts aux pommes', 'tarte tatin', 'tarte aux pommes', 'crumble aux pommes'),
  f('dessert-citron', 'Tarte au citron', 'tarte au citron', 'tarte citron meringuée'),
  f('dessert-creme', 'Crème brûlée et desserts à la crème', 'crème brûlée', 'crème caramel', 'galette des rois', 'paris-brest'),
];

export const FAMILY_BY_KEY = new Map(DISH_FAMILIES.map((x) => [x.key, x]));

// Mots sans effet sur l'accord : liaison, moment, convives, cuisson banale, garniture.
const NEUTRAL_WORDS = `a au aux avec d de des du en et l la le les un une on est sera pour ce cet cette c mon ma mes nos notre
  soir midi diner dejeuner repas demain lundi mardi mercredi jeudi vendredi samedi dimanche week end
  deux trois quatre six amis famille invites maison fermier fermiere bon bonne beau belle petit petite
  four grille grillee poele poelee roti rotie plancha herbes thym romarin frites puree riz haricots verts verte pommes terre`;

const singular = (w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w);
const words = (text) => String(text ?? '').toLowerCase().replace(/œ/g, 'oe')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/).filter(Boolean).map(singular);

const NEUTRAL = new Set(words(NEUTRAL_WORDS));

const SYNONYMS = DISH_FAMILIES.flatMap((family) => family.synonyms.map((s) => ({ family, tokens: words(s) })));

const spansOf = (tokens, needle) => {
  const spans = [];
  for (let i = 0; i + needle.length <= tokens.length; i++) {
    if (needle.every((t, k) => tokens[i + k] === t)) spans.push([i, i + needle.length]);
  }
  return spans;
};

/** Famille d'un plat tapé librement, ou null (inconnu, ambigu, précision non comprise). */
export const matchDish = (text) => {
  const tokens = words(text);
  const hits = SYNONYMS.flatMap(({ family, tokens: needle }) => spansOf(tokens, needle).map(([from, to]) => ({ family, from, to })));
  // « tartare de saumon » l'emporte sur « tartare » et « saumon ».
  const kept = hits.filter((h) => !hits.some((o) => o.from <= h.from && o.to >= h.to && o.to - o.from > h.to - h.from));
  if (new Set(kept.map((h) => h.family.key)).size !== 1) return null;
  const understood = tokens.every((t, i) => NEUTRAL.has(t) || kept.some((h) => i >= h.from && i < h.to));
  return understood ? kept[0].family : null;
};

/** Demande sans plat : champ vide ou « surprise-moi ». */
export const isSurprise = (text) => ['', 'surprise', 'surprise moi', 'surprend moi', 'surprenez moi'].includes(words(text).join(' '));
