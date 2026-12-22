// Historique des recherches d'accord : enregistrement, relecture, reprise du cache.
import fs from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import bcrypt from 'bcryptjs';
vi.mock('../../src/sommelier/pairForDish.js', async (orig) => ({ ...(await orig()), pairForDish: vi.fn() }));
const { pairForDish } = await import('../../src/sommelier/pairForDish.js');
const { hasDb, resetData, bootstrapUser, authed, api, pool, PASSWORD } = await import('./helpers.js');

const URL = '/api/sommelier/searches';
const MIGRATION = new globalThis.URL('../../../db/migrations/019_sommelier_searches.sql', import.meta.url);
const addWine = async (name) => {
  const { rows } = await pool.query(
    `INSERT INTO wines (name, producer, vintage, type) VALUES ($1, 'Domaine', 2020, 'RED') RETURNING id`, [name]);
  await pool.query(`INSERT INTO bottles (wine_id, location) VALUES ($1, '"Étagère B"')`, [rows[0].id]);
  return rows[0].id;
};
const pick = (id) => ({ wine_id: id, reason: 'Parce que.', service_temp_c: 15, decant_minutes: 0 });
const aiResult = (id, extra = {}) => ({
  criteria: { rationale: 'r' }, candidates: [], fromCache: null, cave_size: 1, cave_after_filter: 1,
  picks: { safe: pick(id), personal: null, creative: null, global_advice: '', alternatives: [] }, ...extra,
});
const list = async (me) => (await me.get(URL)).body.searches;

afterAll(() => pool.end());

describe.skipIf(!hasDb)('historique des recherches d’accord', () => {
  let me;
  let wine;
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetData();
    me = authed((await bootstrapUser()).access_token);
    wine = await addWine('Alpha');
    pairForDish.mockReset().mockResolvedValue(aiResult(wine));
  });

  it('enregistre un accord IA et le restitue sans nouvel appel', async () => {
    expect((await me.post('/api/sommelier/pair', { dish: ' Poulet rôti ' })).status).toBe(200);
    const [s] = await list(me);
    expect(s).toMatchObject({ dish: 'Poulet rôti', source: 'ia', hasPairing: true, wines: [{ slot: 'safe', wineId: wine, label: 'Domaine Alpha 2020' }] });
    const one = await me.get(`${URL}/${s.id}`);
    expect(one.body).toMatchObject({ dish: 'Poulet rôti', pairing: { rationale: 'r', cave_size: 1, picks: { safe: { wine_id: wine } } } });
    expect(pairForDish).toHaveBeenCalledTimes(1);
  });

  it('enregistre les bouteilles immédiates, pas la surprise ni un plat non reconnu', async () => {
    await pool.query(`INSERT INTO wine_pairings (wine_id, family, score, reason) VALUES ($1, 'agneau', 3, 'Tanins fondus.')`, [wine]);
    await me.get(`/api/sommelier/quick?dish=${encodeURIComponent('Gigot d’agneau')}`);
    await me.get('/api/sommelier/quick?dish=');
    await me.get('/api/sommelier/quick?dish=zzzz');
    const searches = await list(me);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toMatchObject({ dish: 'Gigot d’agneau', source: 'immediat', hasPairing: false });
    expect(searches[0].wines[0]).toMatchObject({ wineId: wine, label: 'Domaine Alpha 2020' });
  });

  it('même plat dans l’heure : une seule ligne, l’accord IA est gardé', async () => {
    await pool.query(`INSERT INTO wine_pairings (wine_id, family, score, reason) VALUES ($1, 'agneau', 3, 'Tanins fondus.')`, [wine]);
    const quick = () => me.get(`/api/sommelier/quick?dish=${encodeURIComponent('gigot  d’agneau')}`);
    await quick();
    await me.post('/api/sommelier/pair', { dish: 'Gigot d’agneau' });
    await quick();
    const searches = await list(me);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toMatchObject({ source: 'ia', hasPairing: true });
  });

  it('même plat plus tard : une nouvelle ligne, la plus récente d’abord', async () => {
    await me.post('/api/sommelier/pair', { dish: 'Poulet' });
    await pool.query(`UPDATE sommelier_searches SET created_at = now() - interval '2 hours'`);
    await me.post('/api/sommelier/pair', { dish: 'Poulet' });
    const searches = await list(me);
    expect(searches).toHaveLength(2);
    expect(new Date(searches[0].createdAt) > new Date(searches[1].createdAt)).toBe(true);
  });

  it('un historique en panne ne bloque pas l’accord', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await pool.query('ALTER TABLE sommelier_searches RENAME TO sommelier_searches_ko');
    try {
      const r = await me.post('/api/sommelier/pair', { dish: 'Poulet' });
      expect(r.status).toBe(200);
      expect(r.body.picks.safe.wine_id).toBe(wine);
    } finally {
      await pool.query('ALTER TABLE sommelier_searches_ko RENAME TO sommelier_searches');
    }
  });

  it('propre au compte : ni lecture ni suppression par un autre ; suppression par le sien', async () => {
    await me.post('/api/sommelier/pair', { dish: 'Poulet' });
    const [{ id }] = await list(me);
    await pool.query('INSERT INTO users (email, password_hash) VALUES ($1, $2)', ['autre@test.fr', await bcrypt.hash(PASSWORD, 4)]);
    const login = await api().post('/api/auth/login').send({ email: 'autre@test.fr', password: PASSWORD });
    const other = authed(login.body.access_token);
    expect(await list(other)).toEqual([]);
    expect((await other.get(`${URL}/${id}`)).status).toBe(404);
    expect((await other.delete(`${URL}/${id}`)).status).toBe(404);
    expect((await me.get(`${URL}/pas-un-uuid`)).status).toBe(404);
    expect((await me.delete(`${URL}/${id}`)).status).toBe(200);
    expect(await list(me)).toEqual([]);
    expect((await api().get(URL)).status).toBe(401);
  });

  it('019 reprend les accords du cache, même expirés, une seule fois', async () => {
    const user = (await pool.query('SELECT id FROM users')).rows[0].id;
    await pool.query(`INSERT INTO pairing_cache (dish_normalized, cave_hash, user_id, payload, expires_at, created_at) VALUES
      ('choucroute', 'h1', $1, $2, '2026-12-14', '2026-12-13T12:28:00Z'),
      ('choucroute', NULL, NULL, '{"rationale":"critères"}', '2027-01-12', '2026-12-13T12:28:00Z')`, [user, JSON.stringify(aiResult(wine))]);
    const sql = fs.readFileSync(MIGRATION, 'utf8');
    await pool.query(sql);
    await pool.query(sql);
    const searches = await list(me);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toMatchObject({ dish: 'Choucroute', source: 'ia', hasPairing: true, createdAt: '2026-12-13T12:28:00.000Z', wines: [{ slot: 'safe', wineId: wine, label: 'Domaine Alpha 2020' }] });
    expect((await me.get(`${URL}/${searches[0].id}`)).body.pairing).toMatchObject({ rationale: 'r', cave_size: 1 });
  });
});
