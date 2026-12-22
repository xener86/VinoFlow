import { describe, it, expect } from 'vitest';
import { guessAppellation } from './appellations';

const guess = (name: string, extra: object = {}) => guessAppellation({ name, type: 'RED', ...extra })?.appellation ?? null;

describe('guessAppellation', () => {
  it('lit l’appellation dans le nom', () => {
    expect(guess('Chablis Premier Cru Mont de Milieu', { type: 'WHITE' })).toBe('Chablis Premier Cru');
    expect(guess('Beaune 1er Cru')).toBe('Beaune Premier Cru');
    expect(guess('Morgon Cote de Py')).toBe('Morgon');
    expect(guess('Pouilly Fumé', { type: 'WHITE' })).toBe('Pouilly-Fumé');
    expect(guess('Crozes Hermitage')).toBe('Crozes-Hermitage');
    expect(guess('Arbois Vin Jaune', { type: 'WHITE' })).toBe('Arbois');
  });
  it('garde la plus précise', () => {
    expect(guess('Hautes Cotes de Beaune')).toBe('Bourgogne Hautes-Côtes de Beaune');
    expect(guess('Muscat de Rivesaltes', { type: 'FORTIFIED' })).toBe('Muscat de Rivesaltes');
    expect(guess('Saumur Puy-Notre-Dame')).toBe('Saumur Puy-Notre-Dame');
    expect(guess('Quarts de Chaume Grand Cru', { type: 'DESSERT' })).toBe('Quarts de Chaume Grand Cru');
    expect(guess('Roche aux Moines', { type: 'WHITE' })).toBe('Savennières Roche-aux-Moines');
    expect(guess('Mont de Milieu', { type: 'WHITE' })).toBe('Chablis Premier Cru');
    expect(guess('Chorey-lès-Beaune', { type: 'WHITE' })).toBe('Chorey-lès-Beaune');
  });
  it('à défaut, la région quand c’est une appellation, et le dit', () => {
    expect(guessAppellation({ name: 'De la Racine au Vin', region: 'Bandol', type: 'RED' })).toEqual({ appellation: 'Bandol', from: 'region' });
    expect(guess('Château Dauzac', { region: 'Margaux, Bordeaux' })).toBe('Margaux');
    expect(guess('Lote', { region: 'Vinho Verde', country: 'Portugal', type: 'WHITE' })).toBe('Vinho Verde');
  });
  it('n’invente rien : région trop large, couleur impossible, mot contenu dans un autre', () => {
    expect(guess('Haut Plantade', { region: 'Bordeaux' })).toBeNull();
    expect(guess('Pfulben', { region: 'Alsace' })).toBeNull();
    expect(guess('Zone 51', { region: 'Champagne', type: 'WHITE' })).toBeNull();
    expect(guess('Sancerrois du village')).toBeNull();
    expect(guess('Morgon', { type: 'WHITE' })).toBeNull();
  });
  it('champagne : seulement pour des bulles', () => {
    expect(guess('Carte Blanche', { region: 'Champagne', type: 'SPARKLING' })).toBe('Champagne');
  });
  it('ne lit pas le producteur', () => {
    expect(guess('Cuvée du siècle', { producer: 'Union des Viticulteurs de Chablis' })).toBeNull();
  });
});
