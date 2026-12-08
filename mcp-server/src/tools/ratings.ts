// Notes des guides (Hachette…), médailles de concours et notes de critiques.
// Chaque note garde sa source et son lien ; aucune n'est inventée.
import { z } from 'zod';
import { apiRequest } from '../vinoflow-client.js';
import { Server, text, safe } from './shared.js';

export interface WineRating {
    id: number;
    kind: 'GUIDE' | 'CONCOURS' | 'CRITIQUE';
    source: string;
    sourceLabel: string;
    sourceShort: string;
    score: number | null;
    scaleMax: number | null;
    award: string | null;
    label: string;
    edition: number | null;
    ratedVintage: number | null;
    exactVintage: boolean;
    url: string | null;
    citedBy: string | null;
    origin: 'AI' | 'USER';
}

interface RatingsResponse { ratings: WineRating[]; status: string | null; checkedAt: string | null; nextCheckAt: string | null }

/** « Hachette 2 étoiles (édition 2024) — https://… » ; précise l'autre millésime et la source de deuxième main. */
export const ratingLine = (r: WineRating) => {
    const details = [
        r.edition ? `${r.kind === 'GUIDE' ? 'edition' : ''} ${r.edition}`.trim() : null,
        !r.exactVintage ? (r.ratedVintage ? `vintage ${r.ratedVintage}` : 'vintage not stated') : null,
        r.citedBy ? `cited by ${r.citedBy}` : null,
        r.origin === 'USER' ? 'entered by hand' : null,
    ].filter(Boolean);
    return `- ${r.sourceShort} ${r.label}${details.length ? ` (${details.join(', ')})` : ''}${r.url ? ` — ${r.url}` : ''}`;
};

export const ratingsBlock = (ratings: WineRating[] | undefined) => (
    ratings && ratings.length ? ratings.map(ratingLine).join('\n') : 'None found yet.'
);

const SOURCE_KEYS = [
    'hachette', 'rvf', 'bettane-desseauve', 'gault-millau', 'gilbert-gaillard',
    'parker', 'wine-spectator', 'vinous', 'jancis-robinson', 'james-suckling', 'decanter', 'jeb-dunnuck', 'wine-enthusiast',
    'cga', 'macon', 'lyon', 'bruxelles', 'decanter-wwa', 'iwc', 'vignerons-independants', 'feminalise', 'autre-concours',
] as const;
const AWARDS = ['COUP_DE_COEUR', 'BEST_IN_SHOW', 'PLATINE', 'GRAND_OR', 'OR', 'ARGENT', 'BRONZE'] as const;

export const registerRatings = (server: Server) => {
    server.tool(
        'get_wine_ratings',
        'Guide ratings (Guide Hachette stars, RVF, Bettane+Desseauve…), competition medals and critic scores of a wine, each with its source link; whether the rating is for this exact vintage',
        { wine_id: z.string() },
        safe(async ({ wine_id }) => {
            const r = await apiRequest<RatingsResponse>('GET', `/wines/${wine_id}/ratings`);
            const state = r.status === 'NONE' ? 'Searched: nothing verifiable found.'
                : r.status === 'ERROR' ? 'Last search failed.'
                    : r.status == null ? 'Never searched.' : null;
            return text([
                ratingsBlock(r.ratings),
                state,
                r.checkedAt ? `Last search: ${r.checkedAt.slice(0, 10)}${r.nextCheckAt ? ` · next: ${r.nextCheckAt.slice(0, 10)}` : ''}` : null,
            ].filter(Boolean).join('\n'));
        }),
    );

    server.tool(
        'refresh_wine_ratings',
        'Queue a sourced web search for the guide ratings, medals and critic scores of a wine (only ratings whose sentence is found on the page are kept)',
        { wine_id: z.string() },
        safe(async ({ wine_id }) => {
            const r = await apiRequest<{ position: number }>('POST', `/wines/${wine_id}/ratings/refresh`, {});
            return text(`Ratings search queued (position ${r.position}). Check get_wine_ratings in a few minutes.`);
        }),
    );

    server.tool(
        'add_wine_rating',
        'Record a guide rating, medal or critic score by hand (e.g. read on the bottle or in the printed guide). Stars: score 0-3 with scale_max 3; points: scale_max 20 or 100; a medal alone: award only',
        {
            wine_id: z.string(),
            source: z.enum(SOURCE_KEYS),
            source_name: z.string().optional().describe('Name of the competition when source is autre-concours'),
            score: z.number().optional(),
            scale_max: z.union([z.literal(3), z.literal(20), z.literal(100)]).optional(),
            award: z.enum(AWARDS).optional(),
            edition: z.number().int().optional().describe('Year of the guide edition or competition'),
            rated_vintage: z.number().int().optional(),
            url: z.string().url().optional(),
        },
        safe(async ({ wine_id, source, source_name, score, scale_max, award, edition, rated_vintage, url }) => {
            const r = await apiRequest<WineRating>('POST', `/wines/${wine_id}/ratings`, {
                source, sourceName: source_name ?? null, score: score ?? null, scaleMax: scale_max ?? null, award: award ?? null,
                edition: edition ?? null, ratedVintage: rated_vintage ?? null, url: url ?? null,
            });
            return text(`Rating recorded: ${r.sourceShort} ${r.label}.`);
        }),
    );
};
