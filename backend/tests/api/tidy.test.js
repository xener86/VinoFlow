import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { hasDb, pool, resetData, bootstrapUser, authed } from './helpers.js';
import { _resetSearch, _setSearcher, searchStatus, startSearch, stopSearch } from '../../src/tidy/appellationSearch.js';

describe.skipIf(!hasDb)('Mettre au propre', () => {
  let client;
  const addWine = async (extra = {}, bottles = 1) => {
    const w = { name: 'Vin', producer: 'Chateau Eugénie', vintage: 2020, type: 'RED', ...extra };
    const { rows: [{ id }] } = await pool.query(
      'INSERT INTO wines (name, producer, vintage, type, appellation) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [w.name, w.producer, w.vintage, w.type, w.appellation ?? null]);
    for (let i = 0; i < bottles; i++) await pool.query('INSERT INTO bottles (wine_id) VALUES ($1)', [id]);
    return id;
  };
  const read = async (id) => (await pool.query('SELECT producer, appellation, vintage FROM wines WHERE id = $1', [id])).rows[0];
  const idle = async () => { for (let i = 0; i < 200 && searchStatus().running; i++) await new Promise((r) => setTimeout(r, 5)); };

  beforeEach(async () => {
    await resetData();
    _resetSearch();
    client = authed((await bootstrapUser()).access_token);
  });
  afterAll(() => pool.end());

  it('regroupe un producteur puis annule', async () => {
    const a = await addWine();
    const b = await addWine();
    const res = await client.post('/api/tidy/corrections', { field: 'producer', changes: [a, b].map((id) => ({ id, from: 'Chateau Eugénie', to: 'Château Eugénie' })) });
    expect(res.body).toMatchObject({ applied: 2, skipped: 0 });
    expect((await read(a)).producer).toBe('Château Eugénie');
    const undo = await client.post(`/api/tidy/corrections/${res.body.logId}/undo`);
    expect(undo.body).toEqual({ restored: 2, skipped: 0 });
    expect((await read(a)).producer).toBe('Chateau Eugénie');
    expect((await client.post(`/api/tidy/corrections/${res.body.logId}/undo`)).status).toBe(404);
  });

  it('laisse une fiche modifiée entre-temps, à l’enregistrement comme à l’annulation', async () => {
    const a = await addWine({ appellation: 'Cahors' });
    const b = await addWine();
    const res = await client.post('/api/tidy/corrections', { field: 'appellation', changes: [{ id: a, from: null, to: 'Gaillac' }, { id: b, from: null, to: 'Cahors' }] });
    expect(res.body).toMatchObject({ applied: 1, skipped: 1 });
    expect((await read(a)).appellation).toBe('Cahors');
    await pool.query("UPDATE wines SET appellation = 'Madiran' WHERE id = $1", [b]);
    expect((await client.post(`/api/tidy/corrections/${res.body.logId}/undo`)).body).toEqual({ restored: 0, skipped: 1 });
    expect((await read(b)).appellation).toBe('Madiran');
  });

  it('l’annulation d’une appellation la revide', async () => {
    const id = await addWine();
    const { body } = await client.post('/api/tidy/corrections', { field: 'appellation', changes: [{ id, from: null, to: 'Cahors' }] });
    await client.post(`/api/tidy/corrections/${body.logId}/undo`);
    expect((await read(id)).appellation).toBeNull();
  });

  it('refuse un autre champ, un doublon ou une valeur vide', async () => {
    const id = await addWine();
    for (const body of [
      { field: 'name', changes: [{ id, from: null, to: 'x' }] },
      { field: 'constructor', changes: [{ id, from: null, to: 'x' }] },
      { field: 'producer', changes: [{ id, from: null, to: ' ' }] },
      { field: 'producer', changes: [{ id, from: null, to: 'x' }, { id, from: null, to: 'y' }] },
      { field: 'producer', changes: [] },
    ]) expect((await client.post('/api/tidy/corrections', body)).status).toBe(400);
  });

  it('mémorise les groupes écartés, sans doublon', async () => {
    await client.post('/api/tidy/producers/dismiss', { key: 'A | B' });
    await client.post('/api/tidy/producers/dismiss', { key: 'A | B' });
    await client.post('/api/tidy/producers/dismiss', { key: 'C | D' });
    expect((await client.get('/api/tidy')).body.dismissed).toEqual(['A | B', 'C | D']);
  });

  it('cherche seulement les vins en stock sans appellation, sans toucher aux fiches', async () => {
    const wanted = await addWine();
    const ids = [wanted, await addWine({ appellation: 'Cahors' }), await addWine({}, 0)];
    const seen = [];
    _setSearcher(async (id) => { seen.push(id); return { status: 'FOUND' }; });
    await startSearch(ids);
    await idle();
    expect(seen).toEqual([wanted]);
    expect(searchStatus()).toMatchObject({ done: 1, total: 1, stopped: null });
    expect((await read(wanted)).appellation).toBeNull();
  });

  it('s’arrête après deux échecs de suite', async () => {
    const ids = [await addWine(), await addWine(), await addWine(), await addWine()];
    let calls = 0;
    _setSearcher(async () => { calls++; return { status: 'ERROR', note: 'limite atteinte' }; });
    await startSearch(ids);
    await idle();
    expect(calls).toBe(2);
    expect(searchStatus().stopped).toBe('limite atteinte');
  });

  it('« Arrêter » laisse finir le vin en cours', async () => {
    const ids = [await addWine(), await addWine(), await addWine()];
    let release;
    let calls = 0;
    _setSearcher(() => { calls++; return new Promise((r) => { release = () => r({ status: 'NONE' }); }); });
    await startSearch(ids);
    await new Promise((r) => setTimeout(r, 20));
    stopSearch();
    release();
    await idle();
    expect(calls).toBe(1);
    expect(searchStatus()).toMatchObject({ done: 1, total: 1 });
  });

  it('millésime 0 en base : lu comme absent ; un millésime peut être vidé', async () => {
    const id = await addWine({ vintage: 0 });
    expect((await client.get(`/api/wines/${id}`)).body.vintage).toBeNull();
    const other = await addWine({ vintage: 2026 });
    await client.put(`/api/wines/${other}`, { vintage: null });
    expect((await read(other)).vintage).toBeNull();
    await client.put(`/api/wines/${other}`, { vintage: 0 });
    expect((await read(other)).vintage).toBeNull();
  });
});
