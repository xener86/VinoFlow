import { describe, it, expect } from 'vitest';
import { GLASS_IDS, FALLBACKS, idealGlass, recommendGlass, sanitizeOwned } from '../../src/glasses/rules.js';

const ideal = (wine) => idealGlass(wine).id;

describe('verre idéal', () => {
  it('le type décide pour les effervescents et les rosés', () => {
    expect(idealGlass({ type: 'SPARKLING', grapeVarieties: ['Pinot Noir'] })).toMatchObject({ id: 'CHAMPAGNE', basis: 'TYPE' });
    expect(ideal({ type: 'ROSE', grapeVarieties: ['Mourvèdre'] })).toBe('ROSE');
    expect(ideal({ type: 'DESSERT', grapeVarieties: ['Chenin'] })).toBe('RIESLING');
    expect(ideal({ type: 'FORTIFIED', grapeVarieties: ['Grenache'] })).toBe('RIESLING');
  });

  it('cépage dominant des rouges, accents et casse ignorés', () => {
    expect(idealGlass({ type: 'RED', grapeVarieties: ['Merlot', 'Cabernet Franc'] })).toMatchObject({ id: 'CABERNET_MERLOT', basis: 'GRAPE' });
    expect(ideal({ type: 'RED', grapeVarieties: ['PINOT NOIR'] })).toBe('PINOT_NEBBIOLO');
    expect(ideal({ type: 'RED', grapeVarieties: ['Gamay Saint-Romain'] })).toBe('PINOT_NEBBIOLO');
    expect(ideal({ type: 'RED', grapeVarieties: ['Mourvèdre', 'Grenache'] })).toBe('SYRAH');
    expect(ideal({ type: 'RED', grapeVarieties: ['Côt'] })).toBe('CABERNET_MERLOT');
    expect(ideal({ type: 'RED', grapeVarieties: ['Cabernet Sauvignon'] })).toBe('CABERNET_MERLOT');
  });

  it('cépage dominant des blancs', () => {
    expect(ideal({ type: 'WHITE', grapeVarieties: ['Chardonnay'] })).toBe('CHARDONNAY');
    expect(ideal({ type: 'WHITE', grapeVarieties: ['Riesling'] })).toBe('RIESLING');
    expect(ideal({ type: 'WHITE', grapeVarieties: ['Chenin blanc'] })).toBe('RIESLING');
    expect(ideal({ type: 'WHITE', grapeVarieties: ['Sauvignon Blanc'] })).toBe('SAUVIGNON');
    expect(ideal({ type: 'WHITE', grapeVarieties: ['Pinot Gris'] })).toBe('RIESLING');
  });

  it('un cépage inconnu laisse la main au suivant', () => {
    expect(ideal({ type: 'RED', grapeVarieties: ['Cépage mystère', 'Syrah'] })).toBe('SYRAH');
  });

  it('sans cépage : nom, appellation, puis région, puis couleur', () => {
    expect(idealGlass({ type: 'WHITE', name: 'Riesling Les Terrasses', region: 'Alsace' })).toMatchObject({ id: 'RIESLING', basis: 'GRAPE' });
    expect(idealGlass({ type: 'RED', appellation: 'Saint-Émilion Grand Cru', region: 'Bordeaux' })).toMatchObject({ id: 'CABERNET_MERLOT', basis: 'APPELLATION' });
    expect(idealGlass({ type: 'WHITE', name: 'Chablis Premier Cru Mont de Milieu', region: 'Bourgogne' })).toMatchObject({ id: 'CHARDONNAY' });
    expect(idealGlass({ type: 'RED', name: 'Les Nuelles', region: 'Vallée du Rhône' })).toMatchObject({ id: 'SYRAH', basis: 'REGION' });
    expect(ideal({ type: 'WHITE', name: 'Pouilly Fumé', region: 'Loire' })).toBe('SAUVIGNON');
    expect(ideal({ type: 'WHITE', region: 'Vallée de la Loire' })).toBe('RIESLING');
    expect(idealGlass({ type: 'RED', region: 'Atlantide' })).toMatchObject({ id: 'CABERNET_MERLOT', basis: 'COLOR' });
    expect(idealGlass({ type: 'WHITE' })).toMatchObject({ id: 'CHARDONNAY', basis: 'COLOR' });
    expect(idealGlass({})).toMatchObject({ basis: 'COLOR' });
  });

  it('un motif ne se déclenche pas au milieu d’un mot', () => {
    // « cot » ne doit pas sortir de « Côtes » ni « bourg » de « Bourgogne ».
    expect(ideal({ type: 'RED', name: 'Hautes Cotes de Beaune', region: 'Bourgogne' })).toBe('PINOT_NEBBIOLO');
  });
});

describe('verre conseillé parmi ceux possédés', () => {
  const XAVIER = ['CABERNET_MERLOT', 'PINOT_NEBBIOLO', 'RIESLING', 'CHAMPAGNE'];

  it('réglage jamais fait = gamme complète', () => {
    expect(recommendGlass({ type: 'RED', grapeVarieties: ['Syrah'] })).toMatchObject({ id: 'SYRAH', name: 'Syrah/Shiraz', isFallback: false });
  });

  it('verre idéal possédé', () => {
    expect(recommendGlass({ type: 'SPARKLING' }, XAVIER)).toMatchObject({ id: 'CHAMPAGNE', isFallback: false, ideal: { id: 'CHAMPAGNE', name: 'Champagne' } });
  });

  it('repli quand le verre idéal manque', () => {
    expect(recommendGlass({ type: 'RED', grapeVarieties: ['Syrah'] }, XAVIER)).toMatchObject({ id: 'CABERNET_MERLOT', isFallback: true, ideal: { id: 'SYRAH' } });
    expect(recommendGlass({ type: 'WHITE', grapeVarieties: ['Chardonnay'] }, XAVIER)).toMatchObject({ id: 'RIESLING', isFallback: true });
    expect(recommendGlass({ type: 'WHITE', grapeVarieties: ['Sauvignon'] }, XAVIER)).toMatchObject({ id: 'RIESLING', isFallback: true });
    expect(recommendGlass({ type: 'ROSE' }, XAVIER)).toMatchObject({ id: 'RIESLING', isFallback: true, ideal: { id: 'ROSE' } });
  });

  it('aucun verre adapté : id null, idéal conservé', () => {
    expect(recommendGlass({ type: 'RED', grapeVarieties: ['Merlot'] }, ['CHAMPAGNE'])).toMatchObject({ id: null, name: null, isFallback: true, ideal: { id: 'CABERNET_MERLOT' } });
    expect(recommendGlass({ type: 'RED' }, []).id).toBeNull();
  });

  it('les replis ne citent que des verres de la gamme, jamais le verre lui-même', () => {
    for (const id of GLASS_IDS) {
      expect(FALLBACKS[id].every((f) => GLASS_IDS.includes(f) && f !== id)).toBe(true);
    }
  });
});

describe('sanitizeOwned', () => {
  it('ordonne, dédoublonne, refuse l’inconnu', () => {
    expect(sanitizeOwned(['RIESLING', 'CABERNET_MERLOT', 'RIESLING'])).toEqual(['CABERNET_MERLOT', 'RIESLING']);
    expect(sanitizeOwned([])).toEqual([]);
    expect(sanitizeOwned(['FLUTE'])).toBeNull();
    expect(sanitizeOwned('RIESLING')).toBeNull();
  });
});
