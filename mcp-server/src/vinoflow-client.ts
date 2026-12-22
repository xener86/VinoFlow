/**
 * HTTP client for the VinoFlow backend API
 */
import type { WineRating } from './tools/ratings.js';

const API_URL = process.env.VINOFLOW_API_URL || 'http://localhost:3100/api';
// Recommandé : un compte du foyer. Le client se connecte, garde la session en
// mémoire et la renouvelle tout seul (access token 15 min + refresh token).
const EMAIL = process.env.VINOFLOW_EMAIL || '';
const PASSWORD = process.env.VINOFLOW_PASSWORD || '';
// Ancien mode : jeton d'accès fixe. Il expire désormais au bout de 15 minutes.
const STATIC_TOKEN = process.env.VINOFLOW_AUTH_TOKEN || '';

let accessToken = STATIC_TOKEN;
let refreshToken = '';

async function authRequest(path: string, body: unknown): Promise<boolean> {
    const response = await fetch(`${API_URL}/auth${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!response.ok) return false;
    const data = await response.json() as { access_token: string; refresh_token: string };
    accessToken = data.access_token;
    refreshToken = data.refresh_token;
    return true;
}

async function login(): Promise<void> {
    if (!EMAIL || !PASSWORD) return;
    if (!(await authRequest('/login', { email: EMAIL, password: PASSWORD }))) {
        throw new Error('Connexion VinoFlow impossible : vérifiez VINOFLOW_EMAIL / VINOFLOW_PASSWORD.');
    }
}

// Renouvelle la session : refresh token d'abord, sinon nouvelle connexion.
async function renewSession(): Promise<boolean> {
    if (refreshToken && (await authRequest('/refresh', { refresh_token: refreshToken }))) return true;
    if (EMAIL && PASSWORD) {
        await login();
        return true;
    }
    return false;
}

const headers = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(accessToken ? { 'Authorization': `Bearer ${accessToken}` } : {})
});

async function fetchJSON<T>(path: string, options?: RequestInit): Promise<T> {
    if (!accessToken) await login();

    const send = () => fetch(`${API_URL}${path}`, {
        ...options,
        headers: { ...headers(), ...options?.headers }
    });

    let response = await send();
    if (response.status === 401 && (await renewSession())) {
        response = await send();
    }

    if (!response.ok) {
        const text = await response.text();
        // Express répond « Cannot POST /api/… » quand la route n'existe pas : backend
        // plus ancien que ce serveur MCP.
        if (response.status === 404 && /Cannot (GET|POST|PUT|PATCH|DELETE) /.test(text)) {
            throw new Error(`Cette fonction n'est pas disponible sur ce serveur VinoFlow (mettre à jour le backend) : ${options?.method || 'GET'} ${path}`);
        }
        throw new Error(`API ${response.status}: ${text}`);
    }

    if (response.status === 204) return null as T;
    return response.json();
}

/** Appel générique à l'API (corps sérialisé en JSON). */
export async function apiRequest<T = any>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    return fetchJSON<T>(path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

// --- Types (mirroring frontend types) ---

export interface Wine {
    glass?: { id: string | null; name: string | null; ideal: { id: string; name: string }; isFallback: boolean; reason: string };
    id: string;
    name: string;
    cuvee?: string;
    parcel?: string;
    producer: string;
    vintage: number | null;
    region: string;
    appellation?: string;
    country: string;
    type: string;
    grapeVarieties: string[];
    format: string;
    sensoryDescription: string;
    aromaProfile: string[];
    tastingNotes: string;
    suggestedFoodPairings: string[];
    producerHistory: string;
    enrichedByAi: boolean;
    isFavorite: boolean;
    createdAt: string;
    updatedAt: string;
    /** Notes des guides, médailles, critiques (GET /wines et /wines/:id). */
    ratings?: WineRating[];
}

export interface Bottle {
    id: string;
    wineId: string;
    location: { rackId: string; x: number; y: number } | string;
    isConsumed: boolean;
    consumedDate?: string;
    purchaseDate?: string;
}

export interface Rack {
    id: string;
    name: string;
    width: number;
    height: number;
    type: 'SHELF' | 'BOX';
}

export interface JournalEntry {
    id: string;
    date: string;
    type: string;
    wineName: string;
    wineVintage?: number;
    quantity?: number;
    description?: string;
}

export interface CellarWine extends Wine {
    inventoryCount: number;
    bottles: Bottle[];
}

// --- API Functions ---

export async function getWines(): Promise<Wine[]> {
    return fetchJSON<Wine[]>('/wines');
}

export async function getBottles(): Promise<Bottle[]> {
    return fetchJSON<Bottle[]>('/bottles');
}

export async function getInventory(): Promise<CellarWine[]> {
    const [wines, bottles] = await Promise.all([getWines(), getBottles()]);

    return wines.map(wine => {
        const wineBottles = bottles.filter(b => b.wineId === wine.id && !b.isConsumed);
        return {
            ...wine,
            inventoryCount: wineBottles.length,
            bottles: wineBottles
        };
    });
}

export async function getWineById(id: string): Promise<CellarWine | null> {
    try {
        const wine = await fetchJSON<Wine>(`/wines/${id}`);
        const bottles = await fetchJSON<Bottle[]>(`/bottles?wineId=${id}`);
        const active = bottles.filter(b => !b.isConsumed);
        return { ...wine, inventoryCount: active.length, bottles: active };
    } catch {
        return null;
    }
}

export async function getRacks(): Promise<Rack[]> {
    return fetchJSON<Rack[]>('/racks');
}

export async function searchWines(query: string): Promise<CellarWine[]> {
    const inventory = await getInventory();
    const q = query.toLowerCase();
    return inventory.filter(w =>
        (w.name || '').toLowerCase().includes(q) ||
        (w.producer || '').toLowerCase().includes(q) ||
        (w.region || '').toLowerCase().includes(q) ||
        (w.cuvee && w.cuvee.toLowerCase().includes(q)) ||
        (w.appellation && w.appellation.toLowerCase().includes(q)) ||
        (w.grapeVarieties || []).some(g => g.toLowerCase().includes(q)) ||
        // Millésime nul (vin sans millésime) : rien à comparer, sans planter.
        (w.vintage != null && String(w.vintage).includes(q))
    );
}

export async function addWine(wine: Partial<Wine>, quantity: number = 1): Promise<string> {
    const newWine: Wine = {
        id: crypto.randomUUID(),
        name: wine.name || 'Vin Inconnu',
        producer: wine.producer || '',
        // Sans millésime : null, jamais l'année en cours.
        vintage: wine.vintage ?? null,
        region: wine.region || '',
        country: wine.country || 'France',
        type: wine.type || 'RED',
        grapeVarieties: wine.grapeVarieties || [],
        format: wine.format || '750ml',
        sensoryDescription: wine.sensoryDescription || '',
        aromaProfile: wine.aromaProfile || [],
        tastingNotes: wine.tastingNotes || '',
        suggestedFoodPairings: wine.suggestedFoodPairings || [],
        producerHistory: wine.producerHistory || '',
        enrichedByAi: wine.enrichedByAi || false,
        isFavorite: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        personalNotes: [],
        sensoryProfile: { body: 50, acidity: 50, tannin: 50, sweetness: 0, alcohol: 50, flavors: [] },
        ...wine
    } as Wine;

    // L'identifiant est attribué par le serveur (celui généré ici est ignoré) : on
    // rattache les bouteilles au vin réellement créé.
    const created = await fetchJSON<Wine>('/wines', { method: 'POST', body: JSON.stringify(newWine) });
    const wineId = created?.id || newWine.id;

    for (let i = 0; i < quantity; i++) {
        await fetchJSON('/bottles', {
            method: 'POST',
            body: JSON.stringify({
                wineId,
                location: 'Non trié',
                purchaseDate: new Date().toISOString(),
                isConsumed: false,
                addedByUserId: 'mcp-server'
            })
        });
    }

    if (quantity > 0) {
        await fetchJSON('/history', {
            method: 'POST',
            body: JSON.stringify({
                type: 'IN',
                wineId,
                wineName: newWine.name,
                wineVintage: newWine.vintage,
                quantity,
                description: `Ajout de ${quantity} bouteille(s) (MCP)`,
            })
        });
    }

    return wineId;
}

export async function consumeBottle(wineId: string, bottleId?: string): Promise<boolean> {
    if (!bottleId) {
        const bottles = await fetchJSON<Bottle[]>(`/bottles?wineId=${wineId}`);
        const available = bottles.find(b => !b.isConsumed);
        if (!available) return false;
        bottleId = available.id;
    }

    await fetchJSON(`/bottles/${bottleId}`, {
        method: 'PUT',
        body: JSON.stringify({ isConsumed: true, consumedDate: new Date().toISOString() })
    });
    // Sortie au journal, comme l'app : bilans, newsletter et passerelle MenuFlow s'y fient.
    const wine = await fetchJSON<Wine | null>(`/wines/${wineId}`).catch(() => null);
    await fetchJSON('/history', {
        method: 'POST',
        body: JSON.stringify({
            type: 'OUT',
            wineId,
            wineName: wine?.name || 'Vin inconnu',
            wineVintage: wine?.vintage,
            quantity: 1,
            description: `Consommation - ${wine?.name || 'Vin'} ${wine?.vintage || ''}`.trim(),
        })
    });
    return true;
}

export async function getCellarJournal(limit: number = 50): Promise<JournalEntry[]> {
    const entries = await fetchJSON<JournalEntry[]>('/history');
    return entries
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, limit);
}

export function formatCellarContextForFair(inventory: CellarWine[], stats: {
    totalWines: number;
    totalBottles: number;
    byType: Record<string, number>;
    byRegion: Record<string, number>;
    favorites: number;
    unsorted: number;
}): string {
    const typeLabels: Record<string, string> = {
        RED: 'Rouge', WHITE: 'Blanc', ROSE: 'Rosé', SPARKLING: 'Pétillant', DESSERT: 'Dessert', FORTIFIED: 'Fortifié'
    };

    const typeBreakdown = Object.entries(stats.byType)
        .sort((a, b) => b[1] - a[1])
        .map(([t, c]) => `${typeLabels[t] || t}: ${c}`)
        .join(', ');

    const regionBreakdown = Object.entries(stats.byRegion)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([r, c]) => `${r}: ${c}`)
        .join(', ');

    const producers = [...new Set(inventory.map(w => w.producer))].sort();
    const appellations = [...new Set(inventory.filter(w => w.appellation).map(w => w.appellation!))].sort();
    const grapes = [...new Set(inventory.flatMap(w => w.grapeVarieties))].sort();

    // Identify weaknesses (underrepresented types or regions)
    const weaknesses: string[] = [];
    const typeEntries = Object.entries(stats.byType);
    const totalBottles = stats.totalBottles;
    if (!typeEntries.find(([t]) => t === 'WHITE') || (stats.byType['WHITE'] || 0) < totalBottles * 0.1) {
        weaknesses.push('Peu de blancs');
    }
    if (!typeEntries.find(([t]) => t === 'SPARKLING') || (stats.byType['SPARKLING'] || 0) < 2) {
        weaknesses.push('Peu de pétillants/champagnes');
    }
    if (!typeEntries.find(([t]) => t === 'ROSE') || (stats.byType['ROSE'] || 0) < 2) {
        weaknesses.push('Peu de rosés');
    }

    return [
        `## Profil de la Cave`,
        `- **${stats.totalWines} vins**, **${stats.totalBottles} bouteilles**`,
        `- **Types:** ${typeBreakdown}`,
        `- **Régions (top 15):** ${regionBreakdown}`,
        `- **Producteurs connus (${producers.length}):** ${producers.slice(0, 20).join(', ')}${producers.length > 20 ? '...' : ''}`,
        `- **Appellations:** ${appellations.slice(0, 20).join(', ')}${appellations.length > 20 ? '...' : ''}`,
        `- **Cépages:** ${grapes.slice(0, 15).join(', ')}${grapes.length > 15 ? '...' : ''}`,
        weaknesses.length > 0 ? `- **Faiblesses identifiées:** ${weaknesses.join(', ')}` : '',
    ].filter(Boolean).join('\n');
}

// ──────────────────────────────────────────
// Sommelier v2 — pairing
// ──────────────────────────────────────────

export interface SommelierPick {
    wine_id: string;
    reason: string;
    service_temp_c: number | null;
    decant_minutes: number;
}

export interface SommelierResult {
    criteria: any;
    candidates: { wine_id: string; score: number }[];
    picks: {
        safe: SommelierPick | null;
        personal: SommelierPick | null;
        creative: SommelierPick | null;
        global_advice: string;
        alternatives?: { wine_id: string; reason: string }[];
    };
    cave_size: number;
    cave_after_filter: number;
    no_match?: boolean;
}

export async function sommelierPair(dish: string, context?: any): Promise<SommelierResult> {
    return fetchJSON<SommelierResult>('/sommelier/pair', {
        method: 'POST',
        body: JSON.stringify({ dish, context }),
    });
}

export async function sommelierReversePair(wineId: string): Promise<{ suggestions: any[]; global_advice: string }> {
    return fetchJSON('/sommelier/reverse-pair', {
        method: 'POST',
        body: JSON.stringify({ wineId }),
    });
}

export async function sommelierMenu(dishes: string[]): Promise<{ courses: any[] }> {
    return fetchJSON('/sommelier/menu', {
        method: 'POST',
        body: JSON.stringify({ dishes }),
    });
}

export async function sommelierExplain(dish: string, wineId: string): Promise<{ explanation: string }> {
    return fetchJSON('/sommelier/explain', {
        method: 'POST',
        body: JSON.stringify({ dish, wineId }),
    });
}

export async function sommelierCompare(dish: string, wineAId: string, wineBId: string): Promise<any> {
    return fetchJSON('/sommelier/compare', {
        method: 'POST',
        body: JSON.stringify({ dish, wineAId, wineBId }),
    });
}

export async function sommelierVertical(producer: string): Promise<{ wines: any[]; note: string }> {
    return fetchJSON('/sommelier/vertical', {
        method: 'POST',
        body: JSON.stringify({ producer }),
    });
}

// ──────────────────────────────────────────
// Proactive insights
// ──────────────────────────────────────────

export async function getDrinkBeforeAlerts(horizonMonths = 12): Promise<{ count: number; alerts: any[] }> {
    return fetchJSON(`/sommelier/alerts/drink-before?horizonMonths=${horizonMonths}`);
}

export async function getPurchaseSuggestions(): Promise<{ count: number; suggestions: any[] }> {
    return fetchJSON('/sommelier/purchase-suggestions');
}

export async function getAgingRecommendations(): Promise<{ count: number; recommendations: any[] }> {
    return fetchJSON('/wines/aging-recommendations');
}

export async function getCellarProjection(yearsAhead = 5): Promise<any> {
    return fetchJSON(`/cellar/projection?yearsAhead=${yearsAhead}`);
}

export async function getCellarBudget(months = 12): Promise<any> {
    return fetchJSON(`/cellar/budget?months=${months}`);
}

export async function findDuplicates(): Promise<{ count: number; groups: any[] }> {
    return fetchJSON('/wines/duplicates');
}

export async function auditWines(): Promise<{ count: number; wines: any[] }> {
    return fetchJSON('/wines/audit');
}

export async function enrichAromas(limit = 50): Promise<any> {
    return fetchJSON('/wines/enrich-aromas', {
        method: 'POST',
        body: JSON.stringify({ onlyMissing: true, limit }),
    });
}

export async function refreshPeaks(force = false, limit = 50): Promise<any> {
    return fetchJSON('/wines/refresh-peaks', {
        method: 'POST',
        body: JSON.stringify({ onlyMissing: !force, force, limit }),
    });
}

export interface PeakUpdate {
    wineId: string;
    peakStart: number;
    peakEnd: number;
    reasoning?: string;
    confidence?: 'HIGH' | 'MEDIUM' | 'LOW';
}

export async function bulkSetPeaks(updates: PeakUpdate[]): Promise<any> {
    return fetchJSON('/wines/bulk-set-peaks', {
        method: 'POST',
        body: JSON.stringify({ updates, source: 'AI', confidence: 'HIGH' }),
    });
}

// ──────────────────────────────────────────
// Original stats
// ──────────────────────────────────────────

export async function getCellarStats(): Promise<{
    totalWines: number;
    totalBottles: number;
    byType: Record<string, number>;
    byRegion: Record<string, number>;
    favorites: number;
    unsorted: number;
}> {
    const inventory = await getInventory();
    const allBottles = inventory.flatMap(w => w.bottles);

    const byType: Record<string, number> = {};
    const byRegion: Record<string, number> = {};
    let favorites = 0;
    let unsorted = 0;

    for (const wine of inventory) {
        const count = wine.inventoryCount;
        byType[wine.type] = (byType[wine.type] || 0) + count;
        byRegion[wine.region] = (byRegion[wine.region] || 0) + count;
        if (wine.isFavorite) favorites++;
        unsorted += wine.bottles.filter(b => {
            if (typeof b.location === 'string') return b.location === 'Non trié';
            if (typeof b.location === 'object' && b.location !== null) return (b.location as any).label === 'Non trié';
            return false;
        }).length;
    }

    return {
        totalWines: inventory.length,
        totalBottles: allBottles.length,
        byType,
        byRegion,
        favorites,
        unsorted
    };
}
