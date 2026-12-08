import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, authed, bootstrapUser, hasDb, pool, resetData } from './helpers.js';
import { rateWine, getRatings } from '../../src/ratings/service.js';
import { scheduleDue, _resetRatingsState, _setRater, getRatingsQueueStatus } from '../../src/ratings/scheduler.js';

// Moteur et pages simulés : contrôle des notes, vérification des phrases, écriture en base.
const HACHETTE_URL = 'https://www.hachette-vins.com/guide-vins/les-vins/dom-alpha-2019-2022/1/';
const PAGES = {
  [HACHETTE_URL]: '<html><body><p>Le Domaine Alpha 2019 rouge a obtenu la note de 2 étoiles , ce qui correspond à un vin remarquable . Ce vin a été noté dans l’édition 2022 du Guide Hachette Vins.</p></body></html>',
  'https://caviste.example/alpha-2019': '<html><body><h1>Domaine Alpha 2019</h1><p>Note Robert Parker : 92/100. Médaille d’Or Concours Général Agricole Paris 2021.</p></body></html>',
  'https://blog.example/alpha': '<html><body><p>Un grand vin de garde.</p></body></html>',
};
const fetchPage = async (url) => {
  if (!PAGES[url]) throw new Error('HTTP 404');
  return PAGES[url];
};
const runnerReturning = (data) => async () => ({ code: 0, stdout: JSON.stringify({ is_error: false, structured_output: data, usage: {} }) });
const found = (ratings) => ({ status: 'FOUND', ratings, searches: [], note: 'ok' });
const NOW = new Date('2026-12-08T10:00:00Z');

const HACHETTE = {
  source: 'hachette', source_name: 'Guide Hachette des Vins', score: 2, scale_max: 3, award: null, edition: 2022, rated_vintage: 2019,
  url: HACHETTE_URL, quote: 'Le Domaine Alpha 2019 rouge a obtenu la note de 2 étoiles , ce qui correspond à un vin remarquable',
};
const PARKER = {
  source: 'parker', source_name: 'Robert Parker', score: 92, scale_max: 100, award: null, edition: null, rated_vintage: 2019,
  url: 'https://caviste.example/alpha-2019', quote: 'Note Robert Parker : 92/100. Médaille d’Or Concours Général Agricole Paris 2021.',
};
const CGA = {
  source: 'cga', source_name: 'Concours Général Agricole', score: null, scale_max: null, award: 'OR', edition: 2021, rated_vintage: 2019,
  url: 'https://caviste.example/alpha-2019', quote: 'Note Robert Parker : 92/100. Médaille d’Or Concours Général Agricole Paris 2021.',
};

afterAll(() => pool.end());

describe.skipIf(!hasDb)('passe « notes »', () => {
  let wineId;
  beforeEach(async () => {
    await resetData();
    const { rows } = await pool.query(`INSERT INTO wines (name, producer, vintage, type) VALUES ('Alpha', 'Domaine Alpha', 2019, 'RED') RETURNING id`);
    wineId = rows[0].id;
    await pool.query('INSERT INTO bottles (wine_id) VALUES ($1)', [wineId]);
  });

  it('range les notes dont la phrase est retrouvée, écarte les autres', async () => {
    const r = await rateWine(wineId, {
      engine: 'claude-code', fetchPage, now: NOW,
      runner: runnerReturning(found([
        HACHETTE, PARKER, CGA,
        { ...PARKER, score: 95, quote: 'Note Robert Parker : 95/100 pour ce Domaine Alpha 2019.' }, // phrase absente de la page
        { ...HACHETTE, score: 3, url: 'https://blog.example/alpha', quote: 'Un grand vin de garde, 3 étoiles Hachette pour Alpha' }, // phrase absente
        { ...HACHETTE, score: 3, url: 'https://introuvable.example/alpha-2019', quote: 'Domaine Alpha 2019 : 3 étoiles au Guide Hachette' }, // page inaccessible
      ])),
    });
    expect(r).toMatchObject({ ok: true, status: 'OK', saved: 3 });
    expect(r.rejected.map((x) => x.reason)).toEqual(['phrase absente de la page', 'phrase absente de la page', 'page inaccessible']);
    const v = await getRatings(wineId);
    expect(v.ratings.map((x) => `${x.sourceShort} ${x.label}`)).toEqual(["Hachette 2 étoiles", "Concours Général Agricole Médaille d'or", 'Parker 92/100']);
    expect(v.ratings[0]).toMatchObject({ edition: null, ratedVintage: 2019, exactVintage: true, origin: 'AI', url: HACHETTE_URL });
    expect(v.ratings[2]).toMatchObject({ citedBy: 'caviste.example' });
    expect(v.status).toBe('OK');
    expect(new Date(v.nextCheckAt).toISOString()).toBe('2027-12-08T10:00:00.000Z');
  });

  it('rien de vérifié : statut NONE, nouvel essai dans six mois', async () => {
    const r = await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: runnerReturning({ status: 'NOT_FOUND', ratings: [], searches: [], note: 'rien' }) });
    expect(r).toMatchObject({ ok: true, status: 'NONE', saved: 0 });
    const v = await getRatings(wineId);
    expect(v.status).toBe('NONE');
    expect(new Date(v.nextCheckAt).toISOString()).toBe('2027-06-08T10:00:00.000Z');
  });

  it('moteur en échec : statut ERROR, aucune note, pas d’exception', async () => {
    const r = await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: async () => ({ code: 1, stdout: 'crash' }) });
    expect(r).toMatchObject({ ok: false, status: 'ERROR' });
    expect((await getRatings(wineId)).ratings).toEqual([]);
  });

  it('une nouvelle recherche ne duplique ni n’efface les notes déjà trouvées', async () => {
    await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: runnerReturning(found([HACHETTE, PARKER])) });
    await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: runnerReturning(found([HACHETTE])) });
    expect((await getRatings(wineId)).ratings).toHaveLength(2);
  });

  it('essai à blanc : rien n’est écrit', async () => {
    const r = await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, dryRun: true, runner: runnerReturning(found([HACHETTE])) });
    expect(r.ratings).toHaveLength(1);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM wine_ratings');
    expect(rows[0].n).toBe(0);
    expect((await getRatings(wineId)).status).toBeNull();
  });
});

describe.skipIf(!hasDb)('API des notes', () => {
  let client;
  let wineId;
  beforeEach(async () => {
    await resetData();
    client = authed((await bootstrapUser()).access_token);
    wineId = (await pool.query(`INSERT INTO wines (name, producer, vintage, type) VALUES ('Alpha', 'Domaine Alpha', 2019, 'RED') RETURNING id`)).rows[0].id;
  });

  it('authentification requise', async () => {
    expect((await api().get(`/api/wines/${wineId}/ratings`)).status).toBe(401);
  });

  it('saisie manuelle, lecture, fiche vin, suppression', async () => {
    expect((await client.post(`/api/wines/${wineId}/ratings`, { source: 'hachette', score: 5, scaleMax: 3 })).status).toBe(400);
    const r = await client.post(`/api/wines/${wineId}/ratings`, { source: 'hachette', score: 2, scaleMax: 3, award: 'COUP_DE_COEUR', edition: 2022, ratedVintage: 2019 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ label: '2 étoiles · Coup de cœur', origin: 'USER', exactVintage: true });
    const list = await client.get(`/api/wines/${wineId}/ratings`);
    expect(list.body.ratings).toHaveLength(1);
    const wine = await client.get(`/api/wines/${wineId}`);
    expect(wine.body.ratings).toEqual([expect.objectContaining({ label: '2 étoiles · Coup de cœur' })]);
    const wines = await client.get('/api/wines');
    expect(wines.body[0].ratings).toHaveLength(1);
    expect((await client.delete(`/api/wines/${wineId}/ratings/${r.body.id}`)).status).toBe(200);
    expect((await client.get(`/api/wines/${wineId}/ratings`)).body.ratings).toEqual([]);
  });

  it('note trouvée écartée : masquée et jamais reprise', async () => {
    await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: runnerReturning(found([HACHETTE])) });
    const id = (await client.get(`/api/wines/${wineId}/ratings`)).body.ratings[0].id;
    expect((await client.delete(`/api/wines/${wineId}/ratings/${id}`)).status).toBe(200);
    await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: runnerReturning(found([HACHETTE])) });
    expect((await client.get(`/api/wines/${wineId}/ratings`)).body.ratings).toEqual([]);
  });

  it('une saisie n’est jamais écrasée par la recherche', async () => {
    await client.post(`/api/wines/${wineId}/ratings`, { source: 'hachette', score: 2, scaleMax: 3, ratedVintage: 2019 });
    const before = (await client.get(`/api/wines/${wineId}/ratings`)).body.ratings[0];
    await rateWine(wineId, { engine: 'claude-code', fetchPage, now: NOW, runner: runnerReturning(found([HACHETTE])) });
    const after = (await client.get(`/api/wines/${wineId}/ratings`)).body.ratings;
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: before.id, origin: 'USER', url: null });
  });

  it('catalogue des sources', async () => {
    const r = await client.get('/api/ratings/sources');
    expect(r.body.sources.map((s) => s.key)).toContain('hachette');
    expect(r.body.awards.OR).toBe("Médaille d'or");
  });

  it('vin inconnu : 404', async () => {
    expect((await client.get('/api/wines/00000000-0000-0000-0000-000000000000/ratings')).status).toBe(404);
  });
});

describe.skipIf(!hasDb)('file des notes', () => {
  const calls = [];
  beforeEach(async () => {
    await resetData();
    _resetRatingsState();
    calls.length = 0;
    _setRater(async (wineId) => { calls.push(wineId); return { ok: true, status: 'OK' }; });
  });

  it('planifie les vins en cave jamais vérifiés ou échus, pas les autres', async () => {
    const add = async (name, { bottles = 1, nextCheck = null } = {}) => {
      const { rows } = await pool.query('INSERT INTO wines (name, vintage, type, ratings_next_check_at) VALUES ($1, 2019, $2, $3) RETURNING id', [name, 'RED', nextCheck]);
      for (let i = 0; i < bottles; i++) await pool.query('INSERT INTO bottles (wine_id) VALUES ($1)', [rows[0].id]);
      return rows[0].id;
    };
    const due = await add('Échu', { nextCheck: '2020-01-01' });
    const never = await add('Jamais');
    await add('Plus tard', { nextCheck: '2099-01-01' });
    await add('Bu', { bottles: 0 });
    expect(await scheduleDue()).toBe(2);
    await new Promise((r) => setTimeout(r, 50));
    expect(calls.sort()).toEqual([due, never].sort());
    expect(getRatingsQueueStatus().processedToday).toBe(2);
  });
});
