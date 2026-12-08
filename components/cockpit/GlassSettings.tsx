// Réglages → verres Riedel Veloce possédés (communs au foyer).
import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getGlasses, saveGlasses } from '../../services/storageService';
import type { GlassId, GlassSettings as GlassSettingsData } from '../../types';
import { useToast } from './feedback';

export const GlassSettings: React.FC = () => {
  const toast = useToast();
  const [data, setData] = useState<GlassSettingsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { getGlasses().then(setData).catch(() => setFailed(true)); }, []);

  if (failed) return <p className="text-sm text-stone-500">Le conseil de verre n’est pas disponible sur ce serveur.</p>;
  if (!data) return <Loader2 className="w-4 h-4 animate-spin text-stone-400" />;

  const toggle = async (id: GlassId) => {
    const owned = data.owned.includes(id) ? data.owned.filter(g => g !== id) : [...data.owned, id];
    const previous = data;
    setData({ ...data, owned });
    setSaving(true);
    try {
      setData(await saveGlasses(owned));
    } catch (e) {
      setData(previous);
      toast.error(`Enregistrement impossible : ${e instanceof Error ? e.message : ''}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
        {data.catalog.map(g => (
          <li key={g.id}>
            <label className="flex items-start gap-2.5 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 accent-wine-700"
                checked={data.owned.includes(g.id)}
                disabled={saving}
                onChange={() => toggle(g.id)}
              />
              <span>
                <span className="text-sm text-stone-800">{g.name}</span>
                <span className="block text-xs text-stone-500">{g.use}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {!data.configured && <p className="text-xs text-stone-500 mt-2">Tant que rien n’est décoché, la gamme complète est supposée.</p>}
    </div>
  );
};
