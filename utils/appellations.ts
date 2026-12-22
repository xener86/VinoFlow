import type { WineType } from '../types';

// Appellation lue dans le nom du vin (ou dans sa région quand celle-ci en est
// une). Les régions trop larges (Bordeaux, Bourgogne, Alsace…) ne suffisent pas :
// elles passent par la recherche web. Rien n'est enregistré sans validation.

const LIST = `
Chablis|Chablis Grand Cru|Petit Chablis|Saint-Bris|Irancy|Marsannay|Fixin|Gevrey-Chambertin|Morey-Saint-Denis|Chambolle-Musigny|Vougeot|Clos de Vougeot|Vosne-Romanée|Nuits-Saint-Georges|Ladoix|Aloxe-Corton|Pernand-Vergelesses|Savigny-lès-Beaune|Chorey-lès-Beaune|Beaune|Pommard|Volnay|Monthelie|Auxey-Duresses|Saint-Romain|Meursault|Puligny-Montrachet|Chassagne-Montrachet|Saint-Aubin|Santenay|Maranges|Rully|Mercurey|Givry|Montagny|Bouzeron|Mâcon-Villages|Pouilly-Fuissé|Pouilly-Vinzelles|Pouilly-Loché|Saint-Véran|Viré-Clessé|Crémant de Bourgogne|Bourgogne Aligoté|Bourgogne Hautes-Côtes de Beaune|Bourgogne Hautes-Côtes de Nuits|Côte de Beaune-Villages|Côte de Nuits-Villages|Coteaux Bourguignons|Corton|Corton-Charlemagne|Montrachet|Chambertin|Échezeaux
Beaujolais-Villages|Brouilly|Côte de Brouilly|Chénas|Chiroubles|Fleurie|Juliénas|Morgon|Moulin-à-Vent|Régnié|Saint-Amour
Médoc|Haut-Médoc|Margaux|Pauillac|Saint-Julien|Saint-Estèphe|Listrac-Médoc|Moulis-en-Médoc|Pessac-Léognan|Graves|Sauternes|Barsac|Cérons|Loupiac|Sainte-Croix-du-Mont|Pomerol|Lalande-de-Pomerol|Saint-Émilion|Saint-Émilion Grand Cru|Montagne-Saint-Émilion|Lussac-Saint-Émilion|Puisseguin-Saint-Émilion|Saint-Georges-Saint-Émilion|Fronsac|Canon-Fronsac|Bordeaux Supérieur|Entre-Deux-Mers|Blaye Côtes de Bordeaux|Castillon Côtes de Bordeaux|Francs Côtes de Bordeaux|Cadillac Côtes de Bordeaux|Côtes de Bourg|Crémant de Bordeaux
Bergerac|Monbazillac|Pécharmant|Cahors|Madiran|Pacherenc du Vic-Bilh|Jurançon|Irouléguy|Gaillac|Fronton|Buzet|Marcillac|Côtes de Duras|Côtes du Marmandais
Sancerre|Pouilly-Fumé|Menetou-Salon|Quincy|Reuilly|Châteaumeillant|Côte Roannaise|Côtes du Forez|Saint-Pourçain|Cheverny|Cour-Cheverny|Touraine|Touraine Amboise|Touraine Azay-le-Rideau|Touraine Chenonceaux|Vouvray|Montlouis-sur-Loire|Chinon|Bourgueil|Saint-Nicolas-de-Bourgueil|Saumur|Saumur-Champigny|Saumur Puy-Notre-Dame|Coteaux de Saumur|Crémant de Loire|Anjou|Anjou Villages|Anjou Villages Brissac|Savennières|Savennières Roche-aux-Moines|Coulée de Serrant|Coteaux du Layon|Coteaux de l'Aubance|Bonnezeaux|Chaume|Quarts de Chaume|Quarts de Chaume Grand Cru|Muscadet|Muscadet Sèvre et Maine|Jasnières|Coteaux du Loir|Coteaux du Vendômois|Fiefs Vendéens
Côte-Rôtie|Condrieu|Château-Grillet|Saint-Joseph|Cornas|Saint-Péray|Hermitage|Crozes-Hermitage|Côtes du Rhône|Côtes du Rhône Villages|Châteauneuf-du-Pape|Gigondas|Vacqueyras|Beaumes-de-Venise|Muscat de Beaumes-de-Venise|Rasteau|Cairanne|Vinsobres|Lirac|Tavel|Ventoux|Luberon|Costières de Nîmes|Grignan-les-Adhémar|Duché d'Uzès|Clairette de Die
Bandol|Cassis|Palette|Bellet|Côtes de Provence|Coteaux d'Aix-en-Provence|Coteaux Varois en Provence|Les Baux-de-Provence|Ajaccio|Patrimonio
Pic Saint-Loup|Terrasses du Larzac|La Clape|Picpoul de Pinet|Faugères|Saint-Chinian|Minervois|Minervois-La Livinière|Corbières|Corbières-Boutenac|Fitou|Limoux|Crémant de Limoux|Cabardès|Malepère|Côtes du Roussillon|Côtes du Roussillon Villages|Collioure|Banyuls|Banyuls Grand Cru|Maury|Maury Sec|Rivesaltes|Muscat de Rivesaltes|Muscat de Frontignan
Arbois|Arbois-Pupillin|Château-Chalon|L'Étoile|Côtes du Jura|Crémant du Jura|Macvin du Jura|Roussette de Savoie|Bugey|Seyssel|Crépy
Crémant d'Alsace|Coteaux Champenois|Rosé des Riceys|Vin de France
Barolo|Barbaresco|Barbera d'Asti|Barbera d'Alba|Chianti|Chianti Classico|Brunello di Montalcino|Bolgheri|Valpolicella|Amarone della Valpolicella|Soave|Prosecco|Etna|Rioja|Ribera del Duero|Priorat|Rías Baixas|Rueda|Bierzo|Jerez|Vinho Verde|Douro|Dão|Bairrada|Porto|Madeira|Mosel|Rheingau|Tokaj|Stellenbosch|Swartland
`.split(/[|\n]/).map(s => s.trim()).filter(Boolean);

const ALIASES: Record<string, string> = {
  'hautes cotes de beaune': 'Bourgogne Hautes-Côtes de Beaune',
  'hautes cotes de nuits': 'Bourgogne Hautes-Côtes de Nuits',
  'roche aux moines': 'Savennières Roche-aux-Moines',
  'mont de milieu': 'Chablis Premier Cru',
  'listrac': 'Listrac-Médoc',
  'moulis': 'Moulis-en-Médoc',
  'premieres cotes de blaye': 'Blaye Côtes de Bordeaux',
};

// Appellations d'une seule couleur : un nom de cuvée trompeur est écarté.
const WHITE_ONLY = new Set(['Chablis', 'Chablis Grand Cru', 'Petit Chablis', 'Pouilly-Fumé', 'Pouilly-Fuissé', 'Condrieu', 'Vouvray', 'Savennières', 'Savennières Roche-aux-Moines', 'Muscadet', 'Muscadet Sèvre et Maine', 'Roussette de Savoie', 'Quincy', 'Château-Chalon', 'Jasnières']);
const RED_ONLY = new Set(['Morgon', 'Fleurie', 'Brouilly', 'Côte de Brouilly', 'Moulin-à-Vent', 'Pomerol', 'Cahors', 'Madiran', 'Pommard', 'Volnay', 'Cornas', 'Côte-Rôtie', 'Margaux', 'Pauillac', 'Saint-Émilion', 'Saint-Émilion Grand Cru', 'Pécharmant', 'Listrac-Médoc', 'Haut-Médoc', 'Médoc']);

const PREMIER_CRU = new Set(['Chablis', 'Marsannay', 'Fixin', 'Gevrey-Chambertin', 'Morey-Saint-Denis', 'Chambolle-Musigny', 'Vougeot', 'Vosne-Romanée', 'Nuits-Saint-Georges', 'Ladoix', 'Aloxe-Corton', 'Pernand-Vergelesses', 'Savigny-lès-Beaune', 'Beaune', 'Pommard', 'Volnay', 'Monthelie', 'Auxey-Duresses', 'Meursault', 'Puligny-Montrachet', 'Chassagne-Montrachet', 'Saint-Aubin', 'Santenay', 'Maranges', 'Rully', 'Mercurey', 'Givry', 'Montagny']);

const norm = (s: string) => ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').replace(/\b1er\b/g, 'premier').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').trim()} `;

const ENTRIES = [
  ...LIST.map(label => ({ label, key: norm(label) })),
  ...Object.entries(ALIASES).map(([k, label]) => ({ label, key: norm(k) })),
].sort((a, b) => b.key.length - a.key.length);

const allowed = (label: string, type?: string | null) =>
  !(WHITE_ONLY.has(label) && type === 'RED') && !(RED_ONLY.has(label) && (type === 'WHITE' || type === 'SPARKLING'));

const read = (text: string, type?: string | null): string | null => {
  const hay = norm(text);
  const hit = ENTRIES.find(e => hay.includes(e.key));
  if (!hit || !allowed(hit.label, type)) return null;
  return PREMIER_CRU.has(hit.label) && hay.includes(' premier cru ') ? `${hit.label} Premier Cru` : hit.label;
};

interface Source { name?: string | null; cuvee?: string | null; region?: string | null; type?: WineType | string | null }
export interface AppellationGuess { appellation: string; from: 'nom' | 'region' }

export const guessAppellation = ({ name, cuvee, region, type }: Source): AppellationGuess | null => {
  const fromName = read([name, cuvee].filter(Boolean).join(' · '), type);
  if (fromName) return { appellation: fromName, from: 'nom' };
  const fromRegion = region ? read(region, type) : null;
  if (fromRegion) return { appellation: fromRegion, from: 'region' };
  if (region && norm(region).includes(' champagne ') && type === 'SPARKLING') return { appellation: 'Champagne', from: 'region' };
  return null;
};

export const KNOWN_APPELLATIONS = [...new Set([...LIST, 'Champagne', 'Alsace', 'Bordeaux', 'Bourgogne', 'Beaujolais', 'Savoie', 'Languedoc'])].sort((a, b) => a.localeCompare(b, 'fr'));
