import { describe, it, expect } from 'vitest';
import { groupProducers, knownProducer } from './producers';

const wines = (...names: string[]) => names.map((producer, i) => ({ id: `w${i}`, producer, inventoryCount: 1 }));
const groupsOf = (...names: string[]) => groupProducers(wines(...names)).map(g => g.spellings.map(s => s.name).sort());

describe('groupProducers', () => {
  it('réunit accents, casse, « Domaine(s) » et article', () => {
    expect(groupsOf('Domaine Serol', 'Domaine Sérol')).toEqual([['Domaine Serol', 'Domaine Sérol']]);
    expect(groupsOf('Domaine des Forges', 'Domaines des Forges')).toHaveLength(1);
    expect(groupsOf('La Meulière', 'Domaine La Meulière', 'Domaine de la Meulière')[0]).toHaveLength(3);
    expect(groupsOf('Welty', 'Domaine Welty')).toHaveLength(1);
  });
  it('réunit une coquille, un nom tronqué et des mots collés', () => {
    expect(groupsOf('Domaine de la Rochelière', 'Domaine de la Rochelièrre')).toHaveLength(1);
    expect(groupsOf('Domaine du lycée viticole', 'Domaine du Lycée Viticole de Beaune')).toHaveLength(1);
    expect(groupsOf('Domaine Dutertre', 'Domaine du Tertre')).toHaveLength(1);
  });
  it('ne mélange pas des producteurs différents', () => {
    expect(groupsOf('Domaine Richard', 'Château Haut Plantade', 'Chateau Haut Bruelle', 'Mas Amiel', 'Serol', 'Sérol & Troisgros', 'Domaine Rolet')).toEqual([]);
  });
  it('propose l’orthographe la plus fréquente, avec les identifiants de chaque variante', () => {
    const [g] = groupProducers(wines('Chateau Haut Plantade', 'Château Haut Plantade', 'Château Haut Plantade'));
    expect(g.suggested).toBe('Château Haut Plantade');
    expect(g.spellings).toEqual([
      { name: 'Château Haut Plantade', ids: ['w1', 'w2'] },
      { name: 'Chateau Haut Plantade', ids: ['w0'] },
    ]);
  });
  it('à égalité, une lettre en trop est tenue pour la coquille', () => {
    expect(groupProducers(wines('Domaine de la Rochelièrre', 'Domaine de la Rochelière'))[0].suggested).toBe('Domaine de la Rochelière');
  });
  it('à égalité, préfère les accents ; ignore les producteurs vides et les groupes écartés', () => {
    const list = wines('Chateau Eugénie', 'Château Eugénie', '');
    const [g] = groupProducers(list);
    expect(g.suggested).toBe('Château Eugénie');
    expect(groupProducers(list, [g.key])).toEqual([]);
  });
});

describe('knownProducer', () => {
  const cave = wines('Domaine Welty', 'Domaine Welty', 'Welty', 'Château Eugénie');
  it('propose le nom déjà en cave', () => {
    expect(knownProducer('welty', cave)).toBe('Domaine Welty');
    expect(knownProducer('Chateau Eugenie', cave)).toBe('Château Eugénie');
  });
  it('rien si le nom est déjà le bon, inconnu ou trop court', () => {
    expect(knownProducer('Domaine Welty', cave)).toBeNull();
    expect(knownProducer('Raveneau', cave)).toBeNull();
    expect(knownProducer('Do', cave)).toBeNull();
  });
});
