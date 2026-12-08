// Notes des guides, médailles et critiques d'un vin : une ligne de pastilles
// discrètes sous le nom ; chaque pastille mène à sa source.
import React from 'react';
import { Award } from 'lucide-react';
import type { WineRating } from '../../types';
import { ratingChip, ratingTitle } from '../../utils/ratings';

const MAX_CHIPS = 4;

export const WineRatings: React.FC<{ ratings?: WineRating[]; className?: string }> = ({ ratings, className = '' }) => {
  if (!ratings || ratings.length === 0) return null;
  // Déjà triées par le serveur (millésime exact, guides, concours, critiques, édition récente).
  const shown = ratings.slice(0, MAX_CHIPS);
  const more = ratings.slice(MAX_CHIPS);
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`} aria-label="Notes des guides et médailles">
      <Award className="w-3.5 h-3.5 text-amber-600" aria-hidden />
      {shown.map((r) => {
        const tone = r.exactVintage
          ? 'bg-amber-50 text-amber-900 border-amber-200'
          : 'bg-stone-50 text-stone-500 border-stone-200';
        const cls = `mono text-[10px] tracking-wide px-2 py-0.5 rounded border whitespace-nowrap ${tone}`;
        return r.url ? (
          <a key={r.id} href={r.url} target="_blank" rel="noopener noreferrer" title={ratingTitle(r)} className={`${cls} hover:border-amber-400`}>
            {ratingChip(r)}
          </a>
        ) : (
          <span key={r.id} title={ratingTitle(r)} className={cls}>{ratingChip(r)}</span>
        );
      })}
      {more.length > 0 && (
        <span className="mono text-[10px] text-stone-500" title={more.map(ratingChip).join('\n')}>+{more.length}</span>
      )}
    </div>
  );
};
