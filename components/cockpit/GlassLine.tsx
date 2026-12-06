// Verre Riedel Veloce conseillé pour un vin (fiche, accord du soir).
import React from 'react';
import { Wine as WineIcon } from 'lucide-react';
import type { GlassAdvice } from '../../types';

/** Rien si le serveur ne renvoie pas de conseil (version plus ancienne). */
export const GlassLine: React.FC<{ glass?: GlassAdvice | null; detailed?: boolean; className?: string }> = ({ glass, detailed = false, className = '' }) => {
  if (!glass) return null;
  return (
    <p className={`text-sm text-stone-600 flex items-start gap-1.5 ${className}`}>
      <WineIcon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-stone-400" />
      <span>
        {glass.name ? (
          <>Verre <strong className="font-medium text-stone-800">{glass.name}</strong></>
        ) : (
          <>Aucun de vos verres ne convient — idéal : <strong className="font-medium text-stone-800">{glass.ideal.name}</strong></>
        )}
        {glass.name && glass.isFallback && <span className="text-stone-500"> (à défaut du {glass.ideal.name})</span>}
        {detailed && <span className="text-stone-500"> · {glass.reason}</span>}
      </span>
    </p>
  );
};
