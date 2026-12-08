import { describe, it, expect } from 'vitest';
import { checkRating, quoteHasScore, ratingLabel, wineTokens, dedupeKey } from '../../src/ratings/check.js';
import { sortRatings, parseManualRating } from '../../src/ratings/service.js';

const NOW = new Date('2026-12-08T10:00:00Z');
const FORGES = { name: 'Roche aux Moines', cuvee: 'Roche aux Moines', producer: 'Domaine des Forges', vintage: 2021 };
// Phrase réelle d'une fiche hachette-vins.com (vérifiée le 8 décembre 2026).
const HACHETTE_QUOTE = 'Le Domaine Des Forges 2021 blanc a obtenu la note de 1 étoile , ce qui correspond à un vin très réussi . Ce vin a été noté dans l’édition 2024 du Guide Hachette Vins.';
const HACHETTE_URL = 'https://www.hachette-vins.com/guide-vins/les-vins/dom-des-forges-2021-2024/202470078/';

const raw = (extra) => ({
  source: 'hachette', source_name: 'Guide Hachette des Vins', score: 1, scale_max: 3, award: null,
  edition: 2024, rated_vintage: 2021, url: HACHETTE_URL, quote: HACHETTE_QUOTE, ...extra,
});

describe('quoteHasScore', () => {
  it('étoiles en chiffres, en lettres ou en symboles', () => {
    expect(quoteHasScore('a obtenu la note de 2 étoiles', 2, 3)).toBe(true);
    expect(quoteHasScore('deux étoiles au Guide Hachette', 2, 3)).toBe(true);
    expect(quoteHasScore('Guide Hachette ★★★', 3, 3)).toBe(true);
    expect(quoteHasScore('a obtenu la note de 1 étoile', 2, 3)).toBe(false);
  });
  it('points : nombre entier ou demi-point, jamais au milieu d’un autre nombre', () => {
    expect(quoteHasScore('Parker : 92/100', 92, 100)).toBe(true);
    expect(quoteHasScore('RVF 17,5/20', 17.5, 20)).toBe(true);
    expect(quoteHasScore('JR 17.5', 17.5, 20)).toBe(true);
    expect(quoteHasScore('RVF 17,5/20', 17, 20)).toBe(false);
    expect(quoteHasScore('Parker 192 points', 92, 100)).toBe(false);
    expect(quoteHasScore('Millésime 2019, Parker 93', 20, 100)).toBe(false);
  });
});

describe('checkRating', () => {
  it('note Hachette réelle : retenue, millésime exact, édition lue dans la phrase', () => {
    const r = checkRating(raw(), FORGES, { now: NOW });
    expect(r.ok).toBe(true);
    expect(r.rating).toMatchObject({
      kind: 'GUIDE', source: 'hachette', score: 1, scaleMax: 3, label: '1 étoile', edition: 2024,
      ratedVintage: 2021, exactVintage: true, citedBy: null,
    });
  });

  it('note annoncée absente de la phrase : rejetée (jamais inventée)', () => {
    expect(checkRating(raw({ score: 2 }), FORGES, { now: NOW })).toMatchObject({ ok: false });
  });

  it('vin sans millésime : une note sans millésime est celle de ce vin', () => {
    const NV = { name: 'Carte Blanche', cuvee: 'Carte Blanche', producer: 'Moutaux', vintage: 0 };
    const r = checkRating(raw({
      rated_vintage: null, edition: 2022, url: 'https://www.hachette-vins.com/guide-vins/les-vins/moutaux-carte-blanche-2022/202259233/',
      score: 2, quote: 'Le Moutaux Carte Blanche blanc a obtenu la note de 2 étoiles, ce qui correspond à un vin remarquable.',
    }), NV, { now: NOW });
    expect(r.rating).toMatchObject({ edition: 2022, ratedVintage: null, exactVintage: true });
  });

  it('autre millésime : gardé mais pas exact', () => {
    const r = checkRating(raw(), { ...FORGES, vintage: 2023 }, { now: NOW });
    expect(r.rating).toMatchObject({ ratedVintage: 2021, exactVintage: false });
  });

  it('édition ou millésime absents de la phrase, de l’adresse et du titre : laissés vides', () => {
    const r = checkRating(raw({ edition: 2025, rated_vintage: 2019 }), FORGES, { now: NOW, heading: 'Domaine des Forges 2021' });
    expect(r.rating).toMatchObject({ edition: null, ratedVintage: null, exactVintage: false });
  });

  it('vin d’un autre domaine : rejeté', () => {
    const r = checkRating(raw(), { name: 'Clos Rougeard', producer: 'Clos Rougeard', vintage: 2021 }, { now: NOW });
    expect(r).toMatchObject({ ok: false });
  });

  it('vin, millésime et édition lus dans le titre et l’adresse de la page (fiche caviste, fiche Hachette)', () => {
    const FLEUR = { name: 'Château La Fleur-Pétrus', producer: 'Château La Fleur-Pétrus', vintage: 2014 };
    // Extrait réel d'une fiche Farr Vintners : le vin n'est nommé que dans le titre.
    const farr = {
      source: 'wine-spectator', source_name: 'Wine Spectator', score: 94, scale_max: 100, award: null, edition: null, rated_vintage: 2014,
      url: 'https://farrvintners.com/wine.php?wine=40319', quote: '2,917 cases made. 94 James Molesworth, WineSpectator.com, February 2017',
    };
    expect(checkRating(farr, FLEUR, { now: NOW }).ok).toBe(false);
    const r = checkRating(farr, FLEUR, { now: NOW, heading: 'La Fleur-Petrus 2014 | Farr Vintners' });
    expect(r.rating).toMatchObject({ label: '94/100', ratedVintage: 2014, exactVintage: true, citedBy: 'farrvintners.com' });
    // Édition Hachette absente de la phrase mais présente dans l'adresse (…-2021-2024/).
    const h = checkRating(raw({ quote: 'Le Domaine Des Forges 2021 blanc a obtenu la note de 1 étoile, ce qui correspond à un vin très réussi.' }), FORGES, { now: NOW });
    expect(h.rating).toMatchObject({ edition: 2024, ratedVintage: 2021 });
  });

  it('source hors catalogue ou site refusé : rejetée', () => {
    expect(checkRating(raw({ source: 'vivino' }), FORGES, { now: NOW }).ok).toBe(false);
    expect(checkRating(raw({ url: 'https://www.vivino.com/forges-2021' }), FORGES, { now: NOW }).ok).toBe(false);
  });

  it('note de critique citée par un caviste : retenue avec « cité par »', () => {
    const r = checkRating({
      source: 'parker', source_name: 'Robert Parker', score: 93, scale_max: 100, award: null, edition: null, rated_vintage: 2021,
      url: 'https://www.caviste.example/domaine-des-forges-roche-aux-moines-2021', quote: 'Note Robert Parker : 93/100 pour ce Roche aux Moines 2021',
    }, FORGES, { now: NOW });
    expect(r.rating).toMatchObject({ kind: 'CRITIQUE', label: '93/100', citedBy: 'caviste.example', exactVintage: true });
  });

  it('critique non nommée dans la phrase : rejetée', () => {
    const r = checkRating({
      source: 'parker', source_name: 'Parker', score: 93, scale_max: 100, award: null, edition: null, rated_vintage: null,
      url: 'https://www.caviste.example/forges-roche-aux-moines', quote: 'Une très belle note de 93/100 pour ce Roche aux Moines',
    }, FORGES, { now: NOW });
    expect(r.ok).toBe(false);
  });

  it('médaille de concours : la médaille et le concours doivent être écrits', () => {
    const base = {
      source: 'cga', source_name: 'Concours Général Agricole', score: null, scale_max: null, award: 'OR', edition: 2024,
      rated_vintage: 2021, url: 'https://domainedesforges.example/recompenses',
    };
    const ok = checkRating({ ...base, quote: 'Roche aux Moines 2021 : Médaille d’Or au Concours Général Agricole Paris 2024' }, FORGES, { now: NOW });
    expect(ok.rating).toMatchObject({ kind: 'CONCOURS', award: 'OR', label: "Médaille d'or", edition: 2024 });
    const wrongMedal = checkRating({ ...base, quote: 'Roche aux Moines 2021 : Médaille d’Argent au Concours Général Agricole Paris 2024' }, FORGES, { now: NOW });
    expect(wrongMedal.ok).toBe(false);
  });

  it('autre concours : nommé d’après la page, distinct d’un autre concours régional', () => {
    const quote = 'Roche aux Moines 2021, Médaille d’Or au Concours des Vins du Val de Loire 2023';
    const r = checkRating({
      source: 'autre-concours', source_name: 'Concours des Vins du Val de Loire', score: null, scale_max: null, award: 'OR',
      edition: 2023, rated_vintage: 2021, url: 'https://domainedesforges.example/presse', quote,
    }, FORGES, { now: NOW });
    expect(r.rating.sourceLabel).toBe('Concours des Vins du Val de Loire');
    expect(r.rating.dedupeKey).toContain('concours des vins du val de loire');
  });
});

describe('aides', () => {
  it('libellés', () => {
    expect(ratingLabel({ score: 2, scaleMax: 3, award: 'COUP_DE_COEUR' })).toBe('2 étoiles · Coup de cœur');
    expect(ratingLabel({ score: 0, scaleMax: 3, award: null })).toBe('Vin cité');
    expect(ratingLabel({ score: 17.5, scaleMax: 20, award: null })).toBe('17,5/20');
  });

  it('mots du vin sans mots génériques', () => {
    expect(wineTokens(FORGES)).toEqual(['forge', 'roche', 'moine']);
  });

  it('clé de doublon stable', () => {
    expect(dedupeKey({ source: 'hachette', edition: 2024, ratedVintage: 2021, award: null, score: 1 })).toBe('hachette|2024|2021||1');
  });

  it('tri : millésime exact, puis guides, concours, critiques', () => {
    const sorted = sortRatings([
      { kind: 'CRITIQUE', exactVintage: true, score: 95, scaleMax: 100 },
      { kind: 'GUIDE', exactVintage: false, score: 3, scaleMax: 3 },
      { kind: 'GUIDE', exactVintage: true, score: 1, scaleMax: 3 },
      { kind: 'CONCOURS', exactVintage: true, award: 'OR' },
    ]);
    expect(sorted.map((r) => `${r.kind}${r.exactVintage ? '*' : ''}`)).toEqual(['GUIDE*', 'CONCOURS*', 'CRITIQUE*', 'GUIDE']);
  });

  it('saisie manuelle validée', () => {
    expect(parseManualRating({ source: 'hachette', score: 2, scaleMax: 3, award: 'COUP_DE_COEUR', edition: 2025 }, { now: NOW }).rating)
      .toMatchObject({ label: '2 étoiles · Coup de cœur', kind: 'GUIDE' });
    expect(parseManualRating({ source: 'hachette', score: 4, scaleMax: 3 }, { now: NOW }).error).toBeTruthy();
    expect(parseManualRating({ source: 'cga', award: 'COUP_DE_COEUR' }, { now: NOW }).error).toBeTruthy();
    expect(parseManualRating({ source: 'inconnu', score: 90, scaleMax: 100 }, { now: NOW }).error).toBeTruthy();
    expect(parseManualRating({ source: 'parker', score: 92, scaleMax: 100, url: 'javascript:alert(1)' }, { now: NOW }).error).toBeTruthy();
  });
});
