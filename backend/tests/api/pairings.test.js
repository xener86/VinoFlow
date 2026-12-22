import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { authed, bootstrapUser, hasDb, pool, resetData, api } from './helpers.js';
import { preparePairings } from '../../src/pairings/service.js';
import { claimNext, inNightWindow, runNight } from '../../src/pairings/scheduler.js';

const NOW = new Date('2026-12-22T01:30:00Z'); // 2 h 30 à Paris
const TZ = 'Europe/Paris';
const answer = (pairings) => vi.fn(async () => ({ code: 0, stdout: JSON.stringify({ is_error: false, structured_output: { pairings }, usage: {} }) }));
const agneau = { family: 'agneau', score: 3, reason: 'Tanins fondus et chair rosée.' };

const addWine = async (name, { bottles = 1, type = 'RED', region = 'Bordeaux', peak = [2024, 2032], status = 'ok', created = '2026-01-01' } = {}) => {
  const { rows } = await pool.query(
    `INSERT INTO wines (name, producer, vintage, type, region, peak_start, peak_end, enrichment_status, created_at)
     VALUES ($1, 'Domaine', 2018, $2, $3, $4, $5, $6, $7) RETURNING id`, [name, type, region, peak[0], peak[1], status, created]);
  for (let i = 0; i < bottles; i++) await pool.query(`INSERT INTO bottles (wine_id, location) VALUES ($1, '"Étagère B"')`, [rows[0].id]);
  return rows[0].id;
};
const stored = async (id) => (await pool.query('SELECT family, score, reason FROM wine_pairings WHERE wine_id = $1 ORDER BY family', [id])).rows;
const prep = (id, pairings, now = NOW) => preparePairings(id, { engine: 'claude-code', runner: answer(pairings), now });

afterAll(() => pool.end());

describe.skipIf(!hasDb)('accords préparés la nuit', () => {
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await resetData();
  });

  it('enregistre les accords valides, sans outil web', async () => {
    const id = await addWine('Alpha');
    const runner = answer([agneau, { ...agneau, score: 1 }, { family: 'inventee', score: 3, reason: 'x' }, { family: 'gibier', score: 7, reason: 'x' }]);
    expect(await preparePairings(id, { engine: 'claude-code', runner, now: NOW })).toEqual({ ok: true, count: 1 });
    expect(await stored(id)).toEqual([agneau]);
    const [args, prompt] = runner.mock.calls[0];
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).not.toContain('--allowedTools');
    expect(prompt).toContain('Alpha');
  });

  it('échec : anciens accords gardés, nouvel essai la nuit suivante seulement', async () => {
    const id = await addWine('Alpha');
    await prep(id, [agneau]);
    await pool.query("UPDATE wines SET region = 'Rhône' WHERE id = $1", [id]);
    const boom = async () => ({ code: 1, stdout: 'panne' });
    const r = await preparePairings(id, { engine: 'claude-code', runner: boom, now: NOW });
    expect(r.ok).toBe(false);
    expect(await stored(id)).toEqual([agneau]);
    expect(await claimNext({ now: new Date('2026-12-22T04:00:00Z'), tz: TZ })).toBeNull();
    expect(await claimNext({ now: new Date('2026-12-23T00:30:00Z'), tz: TZ })).toBe(id);
  });

  it('la nuit : chaque vin une fois, puis seulement les fiches modifiées', async () => {
    const a = await addWine('A');
    const b = await addWine('B');
    await addWine('Épuisé', { bottles: 0 });
    const prepare = vi.fn((id, { now }) => prep(id, [agneau], now));
    expect(await runNight({ clock: () => NOW, tz: TZ, prepare })).toEqual({ ok: 2, failed: 0 });
    expect(prepare.mock.calls.map((c) => c[0]).sort()).toEqual([a, b].sort());
    await pool.query("UPDATE wines SET aroma_profile = ARRAY['cassis'] WHERE id = $1", [a]);
    prepare.mockClear();
    await runNight({ clock: () => new Date('2026-12-23T01:30:00Z'), tz: TZ, prepare });
    expect(prepare.mock.calls.map((c) => c[0])).toEqual([a]);
  });

  it('ajouts récents d’abord, puis fenêtre qui se referme ; un vin tout neuf attend son enrichissement', async () => {
    const old = await addWine('Ancien');
    const closing = await addWine('Fin', { peak: [2015, 2026] });
    const recent = await addWine('Récent', { created: '2026-12-20' });
    const fresh = await addWine('Neuf', { created: '2026-12-21T20:00:00Z', status: null });
    const order = [];
    for (let id; (id = await claimNext({ now: NOW, tz: TZ }));) order.push(id);
    expect(order).toEqual([recent, closing, old]);
    expect(await claimNext({ now: new Date('2026-12-24T01:30:00Z'), tz: TZ })).toBe(fresh);
  });

  it('respecte le plafond de la nuit et la fenêtre horaire', async () => {
    await addWine('A'); await addWine('B'); await addWine('C');
    vi.stubEnv('PAIRINGS_NIGHTLY_LIMIT', '2');
    const prepare = vi.fn((id, { now }) => prep(id, [agneau], now));
    await runNight({ clock: () => new Date('2026-12-22T12:00:00Z'), tz: TZ, prepare });
    expect(prepare).not.toHaveBeenCalled();
    await runNight({ clock: () => NOW, tz: TZ, prepare });
    expect(prepare).toHaveBeenCalledTimes(2);
  });

  it('deux réservations simultanées ne prennent pas le même vin', async () => {
    await addWine('A'); await addWine('B');
    const ids = await Promise.all([claimNext({ now: NOW, tz: TZ }), claimNext({ now: NOW, tz: TZ })]);
    expect(new Set(ids).size).toBe(2);
  });

  it('GET /sommelier/quick : propositions immédiates, avec emplacement et couverture', async () => {
    const me = authed((await bootstrapUser()).access_token);
    const a = await addWine('Alpha');
    const gone = await addWine('Fini');
    await addWine('Pas prêt');
    await prep(a, [agneau]);
    await prep(gone, [agneau]);
    await pool.query('UPDATE bottles SET is_consumed = true WHERE wine_id = $1', [gone]);

    const r = await me.get(`/api/sommelier/quick?dish=${encodeURIComponent('Gigot d’agneau')}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ready: true, surprise: false, family: { key: 'agneau' }, coverage: { prepared: 1, inStock: 2 } });
    expect(r.body.picks).toEqual([expect.objectContaining({ slot: 'sure', wineId: a, wine: 'Alpha', vintage: 2018, reason: agneau.reason, location: 'Étagère B', tasteFirst: false })]);

    expect((await me.get('/api/sommelier/quick')).body).toMatchObject({ ready: true, surprise: true, picks: [{ wineId: a, dish: 'Agneau rôti' }] });
    expect((await me.get(`/api/sommelier/quick?dish=${encodeURIComponent('poulet aux morilles')}`)).body).toMatchObject({ ready: false, picks: [] });
    expect((await me.get('/api/sommelier/quick?dish=raclette')).body.ready).toBe(false);
    expect((await api().get('/api/sommelier/quick')).status).toBe(401);
  });
});

describe('inNightWindow', () => {
  it('1 h à 6 h en heure locale, y compris aux changements d’heure', () => {
    expect(inNightWindow(new Date('2026-12-22T00:00:00Z'), TZ)).toBe(true); // 1 h
    expect(inNightWindow(new Date('2026-12-21T23:59:00Z'), TZ)).toBe(false);
    expect(inNightWindow(new Date('2026-12-22T05:00:00Z'), TZ)).toBe(false); // 6 h
    expect(inNightWindow(new Date('2026-03-29T03:59:00Z'), TZ)).toBe(true); // 5 h 59, heure d'été
    expect(inNightWindow(new Date('2026-03-29T04:00:00Z'), TZ)).toBe(false);
  });
});
