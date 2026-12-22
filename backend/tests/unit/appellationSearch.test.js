import { describe, it, expect } from 'vitest';
import { buildAppellationPrompt, toSuggestion } from '../../src/tidy/appellationSearch.js';

const page = (text) => async () => `<html><body><p>${text}</p></body></html>`;
const answer = (extra = {}) => ({
  status: 'FOUND', appellation: 'Savennières', url: 'https://exemple.fr/vin',
  quote: 'Ce chenin est classé en appellation Savennières depuis 1998', note: '', conflict: false, ...extra,
});

describe('toSuggestion', () => {
  it('vérifiée quand la phrase est dans la page et nomme l’appellation', async () => {
    const s = await toSuggestion(answer(), { fetchPage: page('Ce chenin est classé en appellation Savennières depuis 1998.') });
    expect(s).toMatchObject({ status: 'FOUND', appellation: 'Savennières', verified: true });
    expect(s.quote).toContain('Savennières');
  });
  it('phrase absente de la page : à vérifier, sans citation montrée', async () => {
    const s = await toSuggestion(answer(), { fetchPage: page('Une autre page.') });
    expect(s).toMatchObject({ status: 'FOUND', verified: false, quote: null });
  });
  it('phrase réelle qui ne nomme pas l’appellation : à vérifier', async () => {
    const quote = 'Ce chenin est élevé douze mois en barrique';
    expect((await toSuggestion(answer({ quote }), { fetchPage: page(quote) })).verified).toBe(false);
  });
  it('sources contradictoires : à vérifier, même avec une phrase retrouvée', async () => {
    const s = await toSuggestion(answer({ conflict: true }), { fetchPage: page(answer().quote) });
    expect(s).toMatchObject({ verified: false, quote: answer().quote });
  });
  it('retire « AOC » du nom', async () => {
    expect((await toSuggestion(answer({ appellation: 'AOC Savennières' }), { fetchPage: page('') })).appellation).toBe('Savennières');
    expect((await toSuggestion(answer({ appellation: 'Savennières AOP' }), { fetchPage: page('') })).appellation).toBe('Savennières');
  });
  it('adresse non web écartée ; rien trouvé = NONE', async () => {
    expect((await toSuggestion(answer({ url: 'javascript:alert(1)' }))).url).toBeNull();
    expect(await toSuggestion({ status: 'NOT_FOUND', appellation: null, note: 'rien' })).toEqual({ status: 'NONE', note: 'rien' });
  });
});

it('un millésime 0 n’est pas donné comme une année', () => {
  expect(buildAppellationPrompt({ name: 'X', vintage: 0 })).toContain('Millésime : non millésimé ou inconnu');
});
