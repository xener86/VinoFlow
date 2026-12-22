import { describe, it, expect } from 'vitest';
import { resolveWineFields, saveLabel } from './addWineFields';
import { ocrToAddText } from './labelImage';
import type { OcrResult } from '../types';

const label = { producer: 'Domaine Alpha', name: 'Les Vignes', vintage: 2019, type: 'RED', appellation: 'Pommard', cuvee: null, grape_varieties: [], confidence: 'HIGH' } as unknown as OcrResult;
const none = { analysis: null, label: null, prefill: {}, initialText: '', pickedType: null, typedProducer: null };

describe('resolveWineFields — millésime', () => {
  it('le millésime tapé l’emporte sur celui de l’IA', () => {
    expect(resolveWineFields({ ...none, text: 'Pommard Rugiens 2018', analysis: { name: 'Pommard Rugiens', vintage: 2019 } }).vintage).toBe(2018);
  });
  it('sans millésime tapé, celui que l’IA invente est écarté', () => {
    expect(resolveWineFields({ ...none, text: 'Champagne Moutaux', analysis: { vintage: 2020 } }).vintage).toBeNull();
  });
  it('un millésime tapé au milieu du texte est reconnu', () => {
    expect(resolveWineFields({ ...none, text: 'Pommard 2018 Rugiens', analysis: { vintage: 2018 } }).vintage).toBe(2018);
  });
  it('celui de la photo l’emporte sur l’IA', () => {
    expect(resolveWineFields({ ...none, text: ocrToAddText(label), label, analysis: { vintage: 2021 } }).vintage).toBe(2019);
  });
  it('celui de la liste d’envies vaut tant que le texte n’a pas changé', () => {
    const prefill = { name: 'Rugiens', vintage: 2017 };
    expect(resolveWineFields({ ...none, text: 'Rugiens', initialText: 'Rugiens', prefill }).vintage).toBe(2017);
    expect(resolveWineFields({ ...none, text: 'Sancerre', initialText: 'Rugiens', prefill }).vintage).toBeNull();
  });
});

describe('resolveWineFields — nom', () => {
  it('l’IA peut nettoyer le nom tapé (producteur sorti, accents)', () => {
    expect(resolveWineFields({ ...none, text: 'domaine de courcel cote rotie 2018', analysis: { name: 'Côte Rôtie', producer: 'Domaine de Courcel' } }).name).toBe('Côte Rôtie');
  });
  it('l’IA ne remplace pas le nom par un autre vin', () => {
    expect(resolveWineFields({ ...none, text: 'Pommard Rugiens 2018', analysis: { name: 'Volnay Caillerets' } }).name).toBe('Pommard Rugiens');
  });
  it('le nom lu sur la photo l’emporte', () => {
    expect(resolveWineFields({ ...none, text: ocrToAddText(label), label, analysis: { name: 'Pommard' } }).name).toBe('Les Vignes');
  });
  it('une étiquette sans nom prend l’appellation, sans producteur ni millésime', () => {
    const l = { ...label, name: null } as OcrResult;
    expect(resolveWineFields({ ...none, text: ocrToAddText(l), label: l }).name).toBe('Pommard');
  });
});

describe('resolveWineFields — couleur et producteur', () => {
  it('suivent l’analyse du texte affiché, pas celle du vin précédent', () => {
    const first = resolveWineFields({ ...none, text: 'Sancerre', analysis: { type: 'WHITE' as any, producer: 'A' } });
    expect(first).toMatchObject({ type: 'WHITE', producer: 'A' });
    expect(resolveWineFields({ ...none, text: 'Cahors', analysis: null })).toMatchObject({ type: null, producer: '' });
  });
  it('le choix de l’utilisateur l’emporte, même effacé', () => {
    expect(resolveWineFields({ ...none, text: 'Sancerre', pickedType: 'RED' as any, typedProducer: '', analysis: { type: 'WHITE' as any, producer: 'A' } })).toMatchObject({ type: 'RED', producer: '' });
  });
  it('la photo l’emporte sur l’IA, tant que le texte vient d’elle', () => {
    const analysis = { type: 'WHITE' as any, producer: 'B' };
    expect(resolveWineFields({ ...none, text: ocrToAddText(label), label, analysis })).toMatchObject({ type: 'RED', producer: 'Domaine Alpha' });
    expect(resolveWineFields({ ...none, text: 'Autre', label, analysis })).toMatchObject({ type: 'WHITE', producer: 'B' });
  });
});

describe('saveLabel', () => {
  it('annonce l’absence de millésime avant d’enregistrer', () => {
    expect(saveLabel(null, 2)).toBe('Créer la fiche · sans millésime · 2 btl');
    expect(saveLabel(2018, 1)).toBe('Créer la fiche · 1 btl');
  });
});
