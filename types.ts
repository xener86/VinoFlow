// types.ts - Fichier complet avec les corrections

export interface Wine {
  id: string;
  name: string;
  cuvee?: string;
  parcel?: string;
  producer: string;
  /** null : vin sans millésime. */
  vintage: number | null;
  region: string;
  appellation?: string;
  country: string;
  type: WineType;
  grapeVarieties: string[];
  format: string;
  personalNotes: string[];
  sensoryDescription: string;
  aromaProfile: string[];
  tastingNotes: string;
  suggestedFoodPairings: string[];
  producerHistory: string;
  enrichedByAi: boolean;
  aiConfidence?: 'HIGH' | 'MEDIUM' | 'LOW';
  isFavorite: boolean;
  sensoryProfile: SensoryProfile;
  createdAt: string;
  updatedAt: string;
  // Aroma profile provenance (sommelier v2)
  aromaConfidence?: 'HIGH' | 'MEDIUM' | 'LOW' | null;
  aromaSource?: 'AI' | 'USER' | 'TASTING' | 'COMMUNITY' | 'CONSENSUS' | null;
  aromaVerifiedAt?: string | null;
  aromaVerifiedBy?: string | null;
  aromaProvider?: string | null;
  // Peak drinking window — optionally stored by AI/USER on the backend
  peakStart?: number;
  peakEnd?: number;
  peakSource?: 'AI' | 'USER' | 'COMMUNITY' | 'NAIVE';
  peakConfidence?: 'HIGH' | 'MEDIUM' | 'LOW' | null;
  peakReasoning?: string | null;
  peakComputedAt?: string | null;
  // Enrichissement sourcé : niveau atteint, sources vérifiées, état
  enrichmentBasis?: EnrichmentLevel | null;
  enrichmentSources?: EnrichmentSource[] | null;
  enrichmentStatus?: 'ok' | 'needs_review' | 'error' | null;
  peakVerifiedBy?: string | null;
  // Verre Riedel Veloce conseillé (calculé par le serveur, absent sur un serveur plus ancien)
  glass?: GlassAdvice;
  // Notes des guides, médailles, critiques (GET /wines), chacune avec sa source
  ratings?: WineRating[];
}

export type WineRatingKind = 'GUIDE' | 'CONCOURS' | 'CRITIQUE';
export type WineRatingAward = 'COUP_DE_COEUR' | 'BEST_IN_SHOW' | 'PLATINE' | 'GRAND_OR' | 'OR' | 'ARGENT' | 'BRONZE';

export interface WineRating {
  id: number;
  wineId: string;
  kind: WineRatingKind;
  source: string;
  sourceLabel: string;
  sourceShort: string;
  score: number | null;
  scaleMax: number | null; // 3 = étoiles Hachette
  award: WineRatingAward | null;
  label: string;
  edition: number | null;
  ratedVintage: number | null;
  exactVintage: boolean;
  url: string | null;
  quote: string | null;
  citedBy: string | null;
  origin: 'AI' | 'USER';
}

export type GlassId = 'CABERNET_MERLOT' | 'PINOT_NEBBIOLO' | 'SYRAH' | 'CHARDONNAY' | 'RIESLING' | 'SAUVIGNON' | 'ROSE' | 'CHAMPAGNE';
/** `id`/`name` : verre à sortir parmi ceux possédés (null si aucun ne convient) ; `ideal` : verre idéal de la gamme. */
export interface GlassAdvice {
  id: GlassId | null;
  name: string | null;
  ideal: { id: GlassId; name: string };
  isFallback: boolean;
  basis: 'TYPE' | 'GRAPE' | 'APPELLATION' | 'REGION' | 'COLOR';
  reason: string;
}
export interface GlassSettings { catalog: { id: GlassId; name: string; use: string }[]; owned: GlassId[]; configured: boolean; }

export interface Bottle {
  id: string;
  wineId: string;
  location: BottleLocation | string;
  addedByUserId: string;
  purchaseDate?: string;
  purchasePrice?: number;
  isConsumed: boolean;
  consumedDate?: string;
  giftedTo?: string;
  giftOccasion?: string;
  createdAt?: string;
}

export interface WishlistItem {
  id: string;
  name: string;
  producer?: string;
  region?: string;
  appellation?: string;
  type?: WineType;
  vintage?: number;
  notes?: string;
  source?: string;
  estimatedPrice?: number;
  priority?: 'HIGH' | 'MEDIUM' | 'LOW';
  addedAt: string;
}

export interface BottleLocation {
  rackId: string;
  x: number;
  y: number;
}

export interface CellarWine extends Wine {
  inventoryCount: number;
  bottles: Bottle[];
}

export interface Rack {
  id: string;
  name: string;
  width: number;
  height: number;
  type: 'SHELF' | 'BOX';
  sortOrder?: number;
  createdAt?: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  type: 'IN' | 'OUT' | 'MOVE' | 'GIFT' | 'NOTE';
  wineId?: string;
  wineName: string;
  wineVintage?: number;
  quantity?: number;
  description?: string;
  fromLocation?: string;
  toLocation?: string;
  recipient?: string;
  occasion?: string;
  note?: string;
  userId?: string;
  forDinner?: boolean | null;
}

// Note de dégustation telle que renvoyée par /api/tasting-notes (table
// tasting_notes), plus deux champs dérivés par storageService.getTastingNotes.
export interface TastingNote {
  id: string;
  wineId: string;
  date: string;
  overallRating: number | null; // 0-5 étoiles
  visualNotes: unknown;
  noseNotes: unknown;
  palateNotes: unknown;
  generalNotes: string | null; // texte libre, ou JSON de la dégustation express
  occasion: string | null;
  companions: string | null;
  createdAt: string;
  updatedAt: string;
  // Dérivés
  rating: number | null; // = overallRating
  notes: string; // phrase libre de la dégustation express, sinon generalNotes
}

// Corps de POST /api/tasting-notes.
export interface NewTastingNote {
  wineId: string;
  date?: string;
  overallRating?: number | null;
  visualNotes?: unknown;
  noseNotes?: unknown;
  palateNotes?: unknown;
  generalNotes?: string | null;
  occasion?: string | null;
  companions?: string | null;
}

export interface SensoryProfile {
  body: number;
  acidity: number;
  tannin: number;
  sweetness: number;
  alcohol: number;
  flavors: string[];
}

export type WineType = 'RED' | 'WHITE' | 'ROSE' | 'SPARKLING' | 'DESSERT' | 'FORTIFIED';

export enum SpiritType {
  WHISKY = 'WHISKY',
  GIN = 'GIN',
  VODKA = 'VODKA',
  RUM = 'RUM',
  TEQUILA = 'TEQUILA',
  COGNAC = 'COGNAC',
  VERMOUTH = 'VERMOUTH',
  LIQUEUR = 'LIQUEUR',
  BITTER = 'BITTER',
  OTHER = 'OTHER'
}

export interface Spirit {
  id: string;
  name: string;
  category: SpiritType;
  distillery: string;
  region?: string;
  country?: string;
  age?: string;
  caskType?: string;
  abv: number;
  format: number;
  description: string;
  producerHistory: string;
  tastingNotes: string;
  aromaProfile: string[];
  suggestedCocktails: string[];
  culinaryPairings: string[];
  enrichedByAi: boolean;
  addedAt: string;
  isOpened: boolean;
  inventoryLevel: number;
  isLuxury: boolean;
}

export interface CocktailIngredient {
  name: string;
  amount: number;
  unit: 'ml' | 'cl' | 'oz' | 'dash' | 'spoon' | 'piece';
  optional: boolean;
}

export interface CocktailRecipe {
  id: string;
  name: string;
  category: 'CLASSIC' | 'MODERN' | 'TIKI' | 'SOUR' | 'HIGHBALL' | 'NON_ALCOHOLIC';
  baseSpirit?: string;
  ingredients: CocktailIngredient[];
  instructions: string[];
  glassType: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  prepTime: number;
  imageUrl?: string;
  source: 'API' | 'MANUAL' | 'AI';
  tags: string[];
  isFavorite: boolean;
}

// Clés IA saisies dans les Réglages : envoyées au serveur, qui les utilise en
// secours de ses propres clés (ALLOW_CLIENT_AI_KEYS). Aucun appel IA ne part du navigateur.
export interface AIConfig {
  keys: {
    gemini?: string;
    claude?: string;
  };
}

// ─── Enrichissement sourcé (cascade de recherche web) ───
export type EnrichmentLevel = 'EXACT' | 'AUTRE_MILLESIME' | 'PRODUCTEUR' | 'APPELLATION' | 'REGLES';

export interface EnrichmentSource {
  url: string;
  title?: string;
  excerpt?: string;
  level?: EnrichmentLevel;
  vintage?: number | null;
  check?: 'verified' | 'not_found' | 'unreachable';
  domain?: string | null;
}

export interface EnrichmentCandidate {
  producer?: string | null;
  cuvee?: string | null;
  location?: string | null;
  evidence?: string | null;
  url?: string | null;
}

export interface EnrichmentLogEntry {
  id: number;
  created_at: string;
  engine: string;
  trigger: string;
  ok: boolean;
  basis: EnrichmentLevel | null;
  changes: Record<string, any> | null;
  error: string | null;
  reverted_at: string | null;
}

export interface WineEnrichment {
  basis: EnrichmentLevel | null;
  basisLabel: string | null;
  sources: EnrichmentSource[];
  enrichedAt: string | null;
  nextCheckAt: string | null;
  status: 'ok' | 'needs_review' | 'error' | null;
  candidates: EnrichmentCandidate[];
  hint: string | null;
  error: string | null;
  inProgress: boolean;
  queuePosition: number | null;
  log: EnrichmentLogEntry[];
}

// Lecture d'étiquette (POST /api/wines/extract-from-image, OCR_SCHEMA côté serveur).
export interface OcrResult {
  producer: string | null;
  name: string | null;
  cuvee: string | null;
  vintage: number | null;
  region: string | null;
  appellation: string | null;
  country: string | null;
  type: WineType | null;
  abv: number | null;
  format: string | null;
  grape_varieties: string[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  notes: string | null;
}
// ─── Import CSV (POST /api/import/csv) ───
export interface CsvPeak { start: number; end: number }
export interface CsvImportPlan {
  updates: { line: number; wineId: string; label: string; changes: { field: string; before: unknown; after: unknown }[] }[];
  peaks: { line: number; wineId: string; label: string; before: CsvPeak | null; after: CsvPeak | null }[];
  prices: { line: number; wineId: string; label: string; price: number; bottleCount: number }[];
  creates: { line: number; label: string; peak: CsvPeak | null; price: number | null; bottles: number }[];
  unchanged: number;
  errors: { line: number; message: string }[];
  warnings: { line: number; message: string }[];
  changeCount: number;
  planHash: string;
}
export interface CsvImportApplied { updated: number; peaks: number; pricedBottles: number; created: number; createdBottles: number }
// ─── Notifications (alertes « à boire avant » + newsletter) ───
export type NotificationChannel = 'gotify' | 'email';
export type NewsletterFrequency = 'off' | 'weekly' | 'monthly';

export interface NotificationSettings {
  emailEnabled: boolean;
  gotifyEnabled: boolean;
  gotifyUrl: string | null;
  gotifyTokenSet: boolean;
  alertsEnabled: boolean;
  alertReady: boolean;
  alertClosing: boolean;
  alertPast: boolean;
  horizonMonths: number;
  newsletterFrequency: NewsletterFrequency;
  newsletterWeekday: number;
  newsletterHour: number;
  newsletterAi: boolean;
  lastNewsletterAt: string | null;
}

export interface NotificationLogEntry {
  kind: 'alert' | 'newsletter' | 'test';
  channel: NotificationChannel;
  ok: boolean;
  error: string | null;
  summary: string | null;
  sentAt: string;
}

export interface NotificationSettingsResponse extends NotificationSettings {
  email: string;
  mailConfigured: boolean;
  aiConfigured: boolean;
  recent: NotificationLogEntry[];
}

export type NotificationSettingsPatch = Partial<Omit<NotificationSettings, 'gotifyTokenSet' | 'lastNewsletterAt'>> & {
  gotifyToken?: string | null;
};

export interface NewsletterPreview { subject: string; html: string; markdown: string; }

// ─── Passerelle MenuFlow ───
export interface MenuflowStatus { configured: boolean; lastSyncAt: string | null; lastError: string | null; }
export interface TonightWine { wineId: string; wine: string; vintage: number | null; reason?: string | null; location?: string | null; glass?: GlassAdvice; }
export type TonightResponse =
  | { configured: false }
  | {
      configured: true;
      dinner: { date: string; title: string; verdicts: { author: string; rating: string }[] } | null;
      suggested: TonightWine | null;
      opened: TonightWine[];
    };

// ─── Accords préparés la nuit ───
export interface QuickPick {
  slot: 'sure' | 'now' | 'other'; wineId: string; wine: string; producer: string | null; vintage: number | null; type: WineType | null;
  score: number; reason: string; dish: string; tasteFirst: boolean; location: string | null;
}
/** `ready: false` : plat non reconnu ou aucun bon accord préparé → accord IA. */
export interface QuickPicksResponse {
  ready: boolean; surprise: boolean; family: { key: string; label: string } | null;
  coverage?: { prepared: number; inStock: number }; picks: QuickPick[];
}

// ─── Valeur de la cave ───
/** `value` est null tant qu'aucune bouteille en cave n'a de cote à cette date. */
export interface CellarValuePoint { month: string; invested: number; value: number | null; estimatedPurchase: number; }
export interface ValueMover { wineId: string; name: string; vintage: number | null; price: number; avgPurchase: number; gainPerBottle: number; gainTotal: number; }
export interface CellarValue {
  series: CellarValuePoint[];
  today: { invested: number; estimatedPurchase: number; value: number; gain: number; gainPct: number | null };
  coverage: { bottles: number; withPrice: number; withValuation: number };
  movers: { up: ValueMover[]; down: ValueMover[] };
}
export interface ValuationSource { url: string; title: string; quote: string; price_eur: number; format_ml: number; status: 'verified' | 'not_found' | 'unreachable'; counted?: boolean; }
export interface WineValuation {
  id: number; wineId: string; valuedAt: string; priceEur: number; lowEur: number | null; highEur: number | null;
  basis: 'EXACT' | 'AUTRE_MILLESIME' | 'USER'; basisVintage: number | null; sources: ValuationSource[]; engine: string | null; note: string | null;
}
export interface WineValuations { latest: WineValuation | null; history: WineValuation[]; status: 'OK' | 'NONE' | 'ERROR' | null; nextCheckAt: string | null; }
export interface MissingPriceRow { wineId: string; name: string; cuvee: string | null; vintage: number | null; format: string | null; missing: number; suggestedPrice: number | null; }
// ─── Partage public ───
export interface PublicShareWine {
  position: number; dish: string | null; name: string | null; cuvee: string | null; producer: string | null;
  vintage: number | null; type: WineType | null; appellation: string | null; region: string | null; country: string | null;
  grapeVarieties: string[]; sensoryDescription: string | null; aromaProfile: string[]; suggestedFoodPairings: string[];
  tastings: { date: string | null; rating: number | null; comment: string | null }[];
}
export interface PublicShare { kind: 'WINE' | 'DINNER'; title: string | null; date: string | null; wines: PublicShareWine[] }
export interface ShareLink { id: string; token: string; kind: 'WINE' | 'DINNER'; url: string; revokedAt?: string | null }
export interface ShareSummary {
  id: string; token: string; kind: 'WINE' | 'DINNER'; title: string | null; dinnerDate: string | null;
  wineName: string | null; wineVintage: number | null; itemCount: number; createdAt: string;
  revokedAt: string | null; viewCount: number; lastViewedAt: string | null;
}
export interface DinnerShareDetail {
  id: string; token: string; title: string; dinnerDate: string | null; revokedAt: string | null;
  items: { wineId: string; dish: string | null; name: string; producer: string | null; vintage: number | null }[];
}
export interface DinnerShareInput { title: string; date?: string | null; items: { wineId: string; dish?: string | null }[] }

// « Mettre au propre » (GET /api/tidy)
export interface AppellationSuggestion {
  wineId: string;
  status: 'FOUND' | 'NONE' | 'ERROR';
  appellation: string | null;
  /** La phrase citée a été retrouvée dans la page et nomme l'appellation. */
  verified: boolean;
  url: string | null;
  quote: string | null;
  note: string | null;
}
export interface TidySearchStatus {
  engine: string | null;
  running: boolean;
  done: number;
  total: number;
  /** Raison d'un arrêt anticipé (abonnement épuisé, réseau…). */
  stopped: string | null;
  batchSize: number;
}
export interface TidyState { suggestions: AppellationSuggestion[]; dismissed: string[]; search: TidySearchStatus }
