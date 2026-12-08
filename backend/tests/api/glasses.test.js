import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { authed, api, bootstrapUser, hasDb, pool, resetData } from './helpers.js';

describe.skipIf(!hasDb)('API verres', () => {
  let client;
  beforeEach(async () => {
    await resetData();
    client = authed((await bootstrapUser()).access_token);
  });
  afterAll(() => pool.end());

  const syrah = { name: 'Crozes', producer: 'Cave Test', vintage: 2016, type: 'RED', region: 'Vallée du Rhône', grapeVarieties: ['Syrah'] };

  it('compte requis', async () => {
    expect((await api().get('/api/glasses')).status).toBe(401);
  });

  it('réglage jamais fait : gamme complète, verre idéal sur le vin', async () => {
    const g = await client.get('/api/glasses');
    expect(g.status).toBe(200);
    expect(g.body.catalog).toHaveLength(8);
    expect(g.body).toMatchObject({ configured: false, owned: g.body.catalog.map((c) => c.id) });

    const created = await client.post('/api/wines', syrah);
    expect(created.body.glass).toMatchObject({ id: 'SYRAH', name: 'Syrah/Shiraz', isFallback: false });
  });

  it('verres cochés : repli sur la liste et sur la fiche', async () => {
    const saved = await client.put('/api/glasses', { owned: ['RIESLING', 'CABERNET_MERLOT', 'PINOT_NEBBIOLO', 'CHAMPAGNE'] });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ configured: true, owned: ['CABERNET_MERLOT', 'PINOT_NEBBIOLO', 'RIESLING', 'CHAMPAGNE'] });

    const id = (await client.post('/api/wines', syrah)).body.id;
    const expected = { id: 'CABERNET_MERLOT', isFallback: true, ideal: { id: 'SYRAH', name: 'Syrah/Shiraz' }, basis: 'GRAPE' };
    expect((await client.get('/api/wines')).body[0].glass).toMatchObject(expected);
    expect((await client.get(`/api/wines/${id}`)).body.glass).toMatchObject(expected);
    expect((await client.put(`/api/wines/${id}`, { isFavorite: true })).body.glass).toMatchObject(expected);
  });

  it('aucun verre : conseil sans verre, idéal conservé', async () => {
    await client.put('/api/glasses', { owned: [] });
    const created = await client.post('/api/wines', syrah);
    expect(created.body.glass).toMatchObject({ id: null, name: null, ideal: { id: 'SYRAH' } });
  });

  it('liste invalide refusée', async () => {
    expect((await client.put('/api/glasses', { owned: ['FLUTE'] })).status).toBe(400);
    expect((await client.put('/api/glasses', {})).status).toBe(400);
  });
});
