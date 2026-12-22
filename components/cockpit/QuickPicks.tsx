import React, { useState } from 'react';
import { GlassWater, Loader2, MapPin, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button, MonoLabel, WineLink } from './primitives';
import { useToast } from './feedback';
import { useOpenBottleConfirm } from './openBottle';
import { consumeSpecificBottle, getBottles } from '../../services/storageService';
import type { QuickPick, QuickPicksResponse } from '../../types';

const SLOT_LABELS: Record<QuickPick['slot'], string> = {
  sure: 'Le plus sûr',
  now: 'À ouvrir maintenant',
  other: 'Autre idée',
};

const label = (p: QuickPick) => [p.wine, p.vintage].filter(Boolean).join(' ');

/** Trois bouteilles issues des accords préparés la nuit : affichage immédiat, sans IA. */
export const QuickPicks: React.FC<{ result: QuickPicksResponse; onAskSommelier: () => void; asking?: boolean; className?: string }> = ({ result, onAskSommelier, asking = false, className = '' }) => {
  const toast = useToast();
  const navigate = useNavigate();
  const confirmOpen = useOpenBottleConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<string[]>([]);

  const open = async (p: QuickPick) => {
    const choice = await confirmOpen(label(p));
    if (!choice) return;
    setBusy(p.wineId);
    try {
      const bottle = (await getBottles()).find((b) => b.wineId === p.wineId && !b.isConsumed);
      if (!bottle) throw new Error('plus de bouteille en stock');
      await consumeSpecificBottle(p.wineId, bottle.id, p.wine, p.vintage ?? undefined, choice.forDinner);
      setOpened((ids) => [...ids, p.wineId]);
      toast.success(`${label(p)} : bonne dégustation !`, { label: 'Noter', onClick: () => navigate(`/tasting/${p.wineId}`) });
    } catch (e) {
      toast.error(`La bouteille n’a pas pu être ouverte : ${e instanceof Error && e.message ? e.message : 'erreur inconnue'}`);
    } finally {
      setBusy(null);
    }
  };

  const { prepared, inStock } = result.coverage ?? { prepared: 0, inStock: 0 };

  return (
    <div className={className} aria-live="polite">
      <MonoLabel>◌ {result.family ? result.family.label : 'Surprise du jour'}</MonoLabel>
      <ul className="mt-2 divide-y divide-stone-100 border border-stone-200 rounded-md bg-white">
        {result.picks.map((p) => (
          <li key={p.wineId} className="p-3 md:p-4 flex flex-col sm:flex-row sm:items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium text-wine-700">{SLOT_LABELS[p.slot]}{result.surprise && <span className="text-stone-500 font-normal"> · avec : {p.dish}</span>}</div>
              <WineLink id={p.wineId} className="serif text-[17px] text-stone-900">{label(p)}</WineLink>
              {p.producer && <div className="text-xs text-stone-500">{p.producer}</div>}
              {p.location && <p className="text-xs text-stone-700 mt-1 flex items-center gap-1"><MapPin className="w-3 h-3 shrink-0" />{p.location}</p>}
              <p className="text-sm text-stone-600 mt-1 leading-relaxed">{p.reason}</p>
              {p.tasteFirst && <p className="text-xs text-amber-800 mt-1">Apogée dépassée : à goûter avant de servir.</p>}
            </div>
            <Button size="sm" className="shrink-0 self-start" onClick={() => open(p)} disabled={busy !== null || opened.includes(p.wineId)}>
              {busy === p.wineId ? <Loader2 className="w-4 h-4 animate-spin" /> : <GlassWater className="w-4 h-4" />}
              {opened.includes(p.wineId) ? 'Ouverte' : 'Ouvrir'}
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="outline" onClick={onAskSommelier} disabled={asking}>
          {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {asking ? 'Le sommelier réfléchit…' : 'Demander au sommelier'}
        </Button>
        {prepared < inStock && <span className="text-xs text-stone-500">Choix parmi {prepared} vins préparés sur {inStock} en cave.</span>}
      </div>
    </div>
  );
};
