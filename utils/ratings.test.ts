import { describe, it, expect } from 'vitest';
import { ratingChip, ratingTitle, ratingValue } from './ratings';
import type { WineRating } from '../types';

const base: WineRating = {
  id: 1, wineId: 'w1', kind: 'GUIDE', source: 'hachette', sourceLabel: 'Guide Hachette des Vins', sourceShort: 'Hachette',
  score: 2, scaleMax: 3, award: null, label: '2 étoiles', edition: 2024, ratedVintage: 2021, exactVintage: true,
  url: 'https://www.hachette-vins.com/x', quote: null, citedBy: null, origin: 'AI',
};

describe('notes des guides', () => {
  it('valeurs courtes', () => {
    expect(ratingValue(base)).toBe('★★');
    expect(ratingValue({ score: 0, scaleMax: 3, award: null })).toBe('cité');
    expect(ratingValue({ score: 2, scaleMax: 3, award: 'COUP_DE_COEUR' })).toBe('★★ · Coup de cœur');
    expect(ratingValue({ score: 17.5, scaleMax: 20, award: null })).toBe('17,5/20');
    expect(ratingValue({ score: null, scaleMax: null, award: 'OR' })).toBe('Or');
  });

  it('pastille : édition, autre millésime signalé', () => {
    expect(ratingChip(base)).toBe('Hachette ★★ · 2024');
    expect(ratingChip({ ...base, exactVintage: false, ratedVintage: 2019 })).toBe('Hachette ★★ · 2024 (mill. 2019)');
    expect(ratingChip({ ...base, exactVintage: false, ratedVintage: null, edition: null })).toBe('Hachette ★★ (mill. ?)');
  });

  it('infobulle : source de deuxième main et saisie', () => {
    const t = ratingTitle({ ...base, kind: 'CRITIQUE', sourceLabel: 'Robert Parker Wine Advocate', label: '92/100', edition: null, citedBy: 'caviste.example', origin: 'USER' });
    expect(t).toContain('Robert Parker Wine Advocate : 92/100');
    expect(t).toContain('Citée par caviste.example');
    expect(t).toContain('Saisie à la main');
  });
});
