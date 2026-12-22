import { describe, it, expect } from 'vitest';
import { DISH_FAMILIES, matchDish, isSurprise } from '../../src/pairings/families.js';
import { choosePicks } from '../../src/pairings/choose.js';

const key = (dish) => matchDish(dish)?.key ?? null;

describe('matchDish', () => {
  it('chaque synonyme mène à sa propre famille', () => {
    const wrong = DISH_FAMILIES.flatMap((f) => f.synonyms.filter((s) => key(s) !== f.key).map((s) => `${s} → ${key(s)}`));
    expect(wrong).toEqual([]);
    expect(new Set(DISH_FAMILIES.map((f) => f.key)).size).toBe(DISH_FAMILIES.length);
  });
  it('accents, casse, pluriels et mots de contexte', () => {
    expect(key('POULET ROTI')).toBe('volaille-rotie');
    expect(key('Côte de boeuf')).toBe('boeuf-grille');
    expect(key('dîner à deux, agneau aux herbes, on est mardi')).toBe('agneau');
    expect(key('Une raclette samedi soir avec des amis')).toBe('fromage-fondu');
  });
  it('le plus précis l’emporte', () => {
    expect(key('tartare de saumon')).toBe('poisson-cru');
    expect(key('foie gras poêlé')).toBe('foie-gras-poele');
    expect(key('curry de poulet')).toBe('curry');
  });
  it('inconnu, ambigu, précision non comprise ou négation : null', () => {
    for (const d of ['', 'à deux', 'zarzuela', 'huîtres puis gigot', 'poulet aux morilles', 'curry de poulet aux noix de cajou', 'pas de poisson', 'poulet sans sauce', 'pâtes', null]) {
      expect(key(d), String(d)).toBeNull();
    }
  });
  it('« surprise-moi »', () => {
    expect(isSurprise('SURPRISE-MOI')).toBe(true);
    expect(isSurprise(undefined)).toBe(true);
    expect(isSurprise('poulet')).toBe(false);
  });
});

describe('choosePicks', () => {
  const now = new Date('2026-12-22T18:00:00Z');
  const wine = (id, extra = {}) => ({ id, type: 'RED', region: 'Bordeaux', inventoryCount: 1, peakStart: 2024, peakEnd: 2032, ...extra });
  const row = (w, score = 3, family = 'agneau') => ({ wine: w, score, reason: `raison ${w.id}`, family });
  const slots = (rows, o = {}) => Object.fromEntries(choosePicks(rows, { now, ...o }).map((p) => [p.slot, p.wine.id]));

  it('sûr, à ouvrir maintenant, autre idée : trois vins distincts', () => {
    expect(slots([
      row(wine('sur')),
      row(wine('fin', { peakEnd: 2026 }), 2),
      row(wine('blanc', { type: 'WHITE', region: 'Jura' }), 2),
      row(wine('bof', { type: 'WHITE' }), 1),
    ])).toEqual({ sure: 'sur', now: 'fin', other: 'blanc' });
  });
  it('fenêtre dépassée : jamais « le plus sûr », signalée à goûter', () => {
    const picks = choosePicks([row(wine('vieux', { peakEnd: 2020 })), row(wine('ok'), 2)], { now });
    expect(picks.map((p) => [p.slot, p.wine.id, p.tasteFirst])).toEqual([['sure', 'ok', false], ['now', 'vieux', true]]);
  });
  it('écarte les vins épuisés et les accords faibles ; aucune place remplie de force', () => {
    expect(choosePicks([row(wine('vide', { inventoryCount: 0 })), row(wine('faible'), 1)], { now })).toEqual([]);
  });
  it('à note et maturité égales, les goûts départagent', () => {
    const rows = [row(wine('a', { region: 'Jura' })), row(wine('b', { region: 'Loire' })), row(wine('c', { region: 'Alsace' }))];
    expect(slots(rows, { tasteProfile: { regions: { Loire: 2, Jura: -1 } } }).sure).toBe('b');
  });
  it('une note plus haute passe avant la maturité', () => {
    expect(slots([row(wine('garde', { peakStart: 2030, peakEnd: 2040 }), 3), row(wine('pret'), 2)]).sure).toBe('garde');
  });
  it('stable dans la journée, varie d’un jour à l’autre', () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(wine(`w${i}`)));
    const day = (d) => choosePicks(rows, { now: new Date(`2026-12-${d}T18:00:00Z`) })[0].wine.id;
    expect(day(10)).toBe(day(10));
    expect(new Set([10, 11, 12, 13, 14, 15].map(day)).size).toBeGreaterThan(1);
  });
});
