// « Mettre au propre » : appellations manquantes et producteurs écrits de
// plusieurs façons. Tout est proposé, rien n'est écrit sans validation, et
// chaque enregistrement peut être annulé.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ExternalLink, Loader2, MapPin, Search, Square, Users } from 'lucide-react';
import { useWines } from '../hooks/useWines';
import { Badge, Button, Card, EmptyState, Input, MonoLabel, Skeleton, Tabs, WineLink } from '../components/cockpit/primitives';
import { useToast } from '../components/cockpit/feedback';
import {
  applyCorrections, dismissProducerGroup, getTidy, startAppellationSearch, stopAppellationSearch, undoCorrections,
} from '../services/storageService';
import { guessAppellation, KNOWN_APPELLATIONS } from '../utils/appellations';
import { groupProducers, type ProducerGroup } from '../utils/producers';
import type { AppellationSuggestion, CellarWine, TidyState } from '../types';

const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'erreur inconnue');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

interface Row {
  wine: CellarWine;
  proposal: string;
  /** Coché d'office : lu dans le nom, ou phrase retrouvée sur la page. */
  sure: boolean;
  origin: 'nom' | 'region' | 'web' | null;
  web: AppellationSuggestion | null;
}

const toRow = (wine: CellarWine, web: AppellationSuggestion | null): Row => {
  const guess = guessAppellation(wine);
  if (guess) return { wine, proposal: guess.appellation, sure: guess.from === 'nom', origin: guess.from, web: null };
  if (web?.status === 'FOUND' && web.appellation) return { wine, proposal: web.appellation, sure: web.verified, origin: 'web', web };
  return { wine, proposal: '', sure: false, origin: null, web };
};

const RowOrigin: React.FC<{ row: Row }> = ({ row }) => {
  if (row.origin === 'nom') return <Badge>lu dans le nom</Badge>;
  if (row.origin === 'region') return <Badge tone="warning">d’après la région, à vérifier</Badge>;
  if (row.origin === 'web') {
    return (
      <span className="inline-flex items-center gap-1.5 flex-wrap">
        <Badge tone={row.sure ? 'success' : 'warning'}>{row.sure ? 'source vérifiée' : 'à vérifier'}</Badge>
        {row.web?.url && (
          <a href={row.web.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-stone-500 underline inline-flex items-center gap-0.5">
            voir la page <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </span>
    );
  }
  if (row.web?.status === 'NONE') return <span className="text-[11px] text-stone-500">rien trouvé sur le web</span>;
  if (row.web?.status === 'ERROR') return <span className="text-[11px] text-stone-500">recherche en échec</span>;
  return null;
};

export const CockpitTidy: React.FC = () => {
  const { wines, loading, error, refresh } = useWines();
  const toast = useToast();
  const [tidy, setTidy] = useState<TidyState | null>(null);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'appellations' | 'producers'>('appellations');

  const load = useCallback(() => getTidy().then(setTidy).catch((e) => toast.error('Propositions indisponibles : ' + errMsg(e))), [toast]);
  useEffect(() => { load(); }, [load]);

  // Pendant une recherche : les propositions arrivent au fil de l'eau.
  const running = tidy?.search.running ?? false;
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [running, load]);

  const rows = useMemo(() => {
    const web = new Map((tidy?.suggestions ?? []).map(s => [s.wineId, s]));
    return wines.filter(w => w.inventoryCount > 0 && !w.appellation?.trim())
      .map(w => toRow(w, web.get(w.id) ?? null))
      .sort((a, b) => Number(Boolean(b.proposal)) - Number(Boolean(a.proposal)) || Number(b.sure) - Number(a.sure)
        || (a.wine.producer || '').localeCompare(b.wine.producer || '', 'fr') || a.wine.name.localeCompare(b.wine.name, 'fr'));
  }, [wines, tidy]);
  const groups = useMemo(() => (tidy ? groupProducers(wines, tidy.dismissed) : []), [wines, tidy]);

  const valueOf = (r: Row) => (edited[r.wine.id] ?? r.proposal).trim();
  // Une valeur tapée à la main est cochée d'office.
  const isChecked = (r: Row) => Boolean(valueOf(r)) && (checked[r.wine.id] ?? (r.sure || edited[r.wine.id] !== undefined));
  const selected = rows.filter(isChecked);
  const toSearch = rows.filter(r => !r.proposal && (!r.web || r.web.status === 'ERROR'));

  const save = async (field: 'appellation' | 'producer', changes: { id: string; from: string | null; to: string }[]) => {
    setSaving(true);
    try {
      const { applied, skipped, logId } = await applyCorrections(field, changes);
      await refresh();
      const message = `${plural(applied, 'fiche mise à jour', 'fiches mises à jour')}${skipped ? ` · ${plural(skipped, 'laissée', 'laissées')} (modifiée${skipped > 1 ? 's' : ''} entre-temps)` : ''}`;
      if (!logId) { toast.info(message); return; }
      toast.success(message, {
        label: 'Annuler',
        onClick: () => {
          undoCorrections(logId)
            .then(async ({ restored }) => { await refresh(); toast.success(`${plural(restored, 'fiche rétablie', 'fiches rétablies')}`); })
            .catch((e) => toast.error('Annulation impossible : ' + errMsg(e)));
        },
      });
    } catch (e) {
      toast.error("L'enregistrement a échoué : " + errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const saveAppellations = () => save('appellation', selected.map(r => ({ id: r.wine.id, from: r.wine.appellation ?? null, to: valueOf(r) })));

  const search = async (action: () => Promise<TidyState['search']>) => {
    try {
      const status = await action();
      setTidy(t => (t ? { ...t, search: status } : t));
    } catch (e) {
      toast.error('Recherche impossible : ' + errMsg(e));
    }
  };

  const dismiss = async (key: string) => {
    try {
      await dismissProducerGroup(key);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  if (error) return <EmptyState title="Cave indisponible" hint={error} action={<Button onClick={refresh}>Réessayer</Button>} />;
  if (!tidy || (loading && wines.length === 0)) return <div className="space-y-2"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40 w-full" /></div>;

  const batch = Math.min(toSearch.length, tidy.search.batchSize);
  return (
    <div className="space-y-6">
      <div>
        <MonoLabel>VINOFLOW · INVENTAIRE</MonoLabel>
        <h1 className="text-2xl text-stone-900 font-medium leading-tight mt-1">Mettre au propre</h1>
        <p className="text-[12px] text-stone-500 mt-0.5">Rien n’est modifié sans ta validation. <Link to="/cave" className="underline">Retour à la cave</Link></p>
      </div>
      <Tabs<'appellations' | 'producers'>
        aria-label="À mettre au propre"
        value={tab}
        onChange={setTab}
        items={[
          { key: 'appellations', label: `Appellations (${rows.length})`, icon: MapPin },
          { key: 'producers', label: `Producteurs (${groups.length})`, icon: Users },
        ]}
      />

      {/* ───── Producteurs ───── */}
      {tab === 'producers' && <section aria-labelledby="tidy-producers">
        <h2 id="tidy-producers" className="text-lg text-stone-900 font-medium mb-2">Producteurs à regrouper</h2>
        {groups.length === 0
          ? <Card><EmptyState title="Aucun doublon de producteur" hint="Chaque domaine s’écrit d’une seule façon." /></Card>
          : <div className="grid gap-3 md:grid-cols-2">{groups.map(g => <GroupCard key={g.key} group={g} wines={wines} saving={saving} onSave={c => save('producer', c)} onDismiss={() => dismiss(g.key)} />)}</div>}
      </section>}

      {/* ───── Appellations ───── */}
      {tab === 'appellations' && <section aria-labelledby="tidy-appellations">
        <div className="flex items-end justify-between gap-3 mb-2 flex-wrap">
          <h2 id="tidy-appellations" className="text-lg text-stone-900 font-medium">Appellations manquantes</h2>
          {running ? (
            <span className="inline-flex items-center gap-3 text-sm text-stone-600" role="status">
              <Loader2 className="w-4 h-4 animate-spin" /> Recherche {tidy.search.done} / {tidy.search.total}
              <Button size="sm" variant="outline" onClick={() => search(stopAppellationSearch)}><Square className="w-3.5 h-3.5" /> Arrêter</Button>
            </span>
          ) : toSearch.length > 0 && (
            <Button size="sm" variant="outline" disabled={!tidy.search.engine} title={tidy.search.engine ? undefined : 'Aucun moteur de recherche configuré sur le serveur'}
              onClick={() => search(() => startAppellationSearch(toSearch.map(r => r.wine.id)))}>
              <Search className="w-3.5 h-3.5" /> Chercher sur le web ({batch}{batch < toSearch.length ? ` sur ${toSearch.length}` : ''})
            </Button>
          )}
        </div>
        {!running && tidy.search.stopped && <p className="text-xs text-wine-700 mb-2">Recherche arrêtée après {tidy.search.done} vin(s) : {tidy.search.stopped}. Relance-la plus tard.</p>}

        {rows.length === 0 ? <Card><EmptyState title="Toutes les appellations sont renseignées" /></Card> : (
          <Card>
            <datalist id="appellations">{KNOWN_APPELLATIONS.map(a => <option key={a} value={a} />)}</datalist>
            <ul className="divide-y divide-stone-100">
              {rows.map(r => {
                const { wine } = r;
                const label = [wine.name, wine.vintage].filter(Boolean).join(' ');
                return (
                  <li key={wine.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
                    <input type="checkbox" className="accent-wine-700 w-4 h-4" aria-label={`Valider l’appellation de ${label}`} checked={isChecked(r)} disabled={!valueOf(r)}
                      onChange={e => setChecked(c => ({ ...c, [wine.id]: e.target.checked }))} />
                    <span className="flex-1 min-w-[10rem]">
                      <WineLink id={wine.id} className="serif-it text-stone-900 block">{label}</WineLink>
                      <span className="text-[11px] text-stone-500">{[wine.producer, wine.region].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="w-full pl-7 sm:pl-0 sm:w-64">
                      <Input list="appellations" aria-label={`Appellation de ${label}`} placeholder="Appellation" value={edited[wine.id] ?? r.proposal}
                        onChange={e => setEdited(v => ({ ...v, [wine.id]: e.target.value }))} />
                      <span className="block mt-1"><RowOrigin row={r} /></span>
                      {r.web?.quote && <span className="block mt-1 text-[11px] text-stone-500 italic">« {r.web.quote} »</span>}
                      {r.web?.note && r.web.status !== 'ERROR' && <span className="block mt-1 text-[11px] text-stone-500">{r.web.note}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="sticky bottom-16 md:bottom-0 bg-white/95 backdrop-blur border-t border-stone-200 px-4 py-3">
              <Button onClick={saveAppellations} disabled={saving || selected.length === 0} className="w-full sm:w-auto">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer {plural(selected.length, 'appellation')}
              </Button>
            </div>
          </Card>
        )}
      </section>}
    </div>
  );
};

const GroupCard: React.FC<{
  group: ProducerGroup; wines: CellarWine[]; saving: boolean;
  onSave: (changes: { id: string; from: string | null; to: string }[]) => void; onDismiss: () => void;
}> = ({ group, wines, saving, onSave, onDismiss }) => {
  const [target, setTarget] = useState(group.suggested);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const byId = useMemo(() => new Map(wines.map(w => [w.id, w])), [wines]);
  const to = target.trim();
  const changes = group.spellings.filter(s => !excluded.has(s.name) && s.name !== to)
    .flatMap(s => s.ids.map(id => ({ id, from: s.name, to })));
  const toggle = (name: string) => setExcluded(set => {
    const next = new Set(set);
    if (!next.delete(name)) next.add(name);
    return next;
  });

  return (
    <Card className="p-4 space-y-3">
      <ul className="space-y-2">
        {group.spellings.map(s => (
          <li key={s.name} className="flex items-start gap-2">
            <input id={`${group.key}-${s.name}`} type="checkbox" className="accent-wine-700 w-4 h-4 mt-1" checked={!excluded.has(s.name)} onChange={() => toggle(s.name)} />
            <label htmlFor={`${group.key}-${s.name}`} className="flex-1 min-w-0">
              <span className="text-sm text-stone-900">{s.name}</span>
              <span className="block text-[11px] text-stone-500">{s.ids.map(id => { const w = byId.get(id); return w ? [w.name, w.vintage].filter(Boolean).join(' ') : null; }).filter(Boolean).join(', ')}</span>
            </label>
            {s.name !== to && <button type="button" onClick={() => setTarget(s.name)} className="text-xs underline text-stone-600 py-1">Garder ce nom</button>}
          </li>
        ))}
      </ul>
      <Input label="Nom retenu" value={target} onChange={e => setTarget(e.target.value)} />
      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" disabled={saving || !to || changes.length === 0} onClick={() => onSave(changes)}><Check className="w-3.5 h-3.5" /> Regrouper ({plural(changes.length, 'fiche')})</Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={onDismiss}>Ce sont des producteurs différents</Button>
      </div>
    </Card>
  );
};
