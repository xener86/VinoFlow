import React, { useMemo } from 'react';
import type { CellarWine } from '../../types';
import { knownProducer } from '../../utils/producers';

/** « Déjà en cave sous un autre nom » : évite une nouvelle orthographe du même producteur. */
export const KnownProducerHint: React.FC<{ typed: string; wines: CellarWine[]; onUse: (name: string) => void }> = ({ typed, wines, onUse }) => {
  const known = useMemo(() => knownProducer(typed || '', wines), [typed, wines]);
  if (!known) return null;
  return (
    <p className="text-xs text-stone-600 !mt-1.5">
      Déjà en cave : « {known} » ·{' '}
      <button type="button" onClick={() => onUse(known)} className="underline text-wine-700 py-1">Utiliser ce nom</button>
    </p>
  );
};
