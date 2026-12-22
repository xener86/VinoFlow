import { describe, it, expect } from 'vitest';
import { sensoryOn100 } from '../../src/utils/sensory.js';

describe('sensoryOn100', () => {
  it('profil noté sur 5 : ramené sur 100', () => {
    expect(sensoryOn100({ body: 4, acidity: 3, tannin: 4, sweetness: 1, alcohol: 4, flavors: ['cassis'] }))
      .toEqual({ body: 80, acidity: 60, tannin: 80, sweetness: 20, alcohol: 80, flavors: ['cassis'] });
  });
  it('alcool saisi en degrés dans un profil sur 5', () => {
    const at = (alcohol) => sensoryOn100({ body: 3, acidity: 3, tannin: 0, sweetness: 0, alcohol }).alcohol;
    expect(at(13)).toBe(63);
    expect(at(20)).toBe(100);
  });
  it('profil déjà sur 100 : inchangé, même avec des valeurs basses', () => {
    const p = { body: 40, acidity: 85, tannin: 0, sweetness: 3, alcohol: 50 };
    expect(sensoryOn100(p)).toEqual(p);
  });
  it('profil vide, nul ou à zéro : inchangé', () => {
    expect(sensoryOn100(null)).toBeNull();
    expect(sensoryOn100({})).toEqual({});
    const zero = { body: 0, acidity: 0, tannin: 0, sweetness: 0, alcohol: 0 };
    expect(sensoryOn100(zero)).toEqual(zero);
  });
});
