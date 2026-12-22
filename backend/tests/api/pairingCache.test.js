// Cache des accords sur une vraie base : remplacement et purge.
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { hasDb, pool, resetData } from './helpers.js';
import { getResultCache, setResultCache } from '../../src/sommelier/cache.js';

describe.skipIf(!hasDb)('pairing_cache', () => {
  const user = randomUUID();
  beforeEach(async () => {
    await resetData();
  });
  afterAll(() => pool.end());

  it('un nouvel accord remplace l’ancien, sans toucher aux autres', async () => {
    await setResultCache(pool, 'Poulet rôti', 'agent:h1', user, { n: 1 });
    await setResultCache(pool, 'Poulet rôti', 'h1', user, { n: 'pipeline' });
    await setResultCache(pool, ' poulet  RÔTI', 'agent:h1', user, { n: 2 });
    expect(await getResultCache(pool, 'poulet rôti', 'agent:h1', user)).toEqual({ n: 2 });
    expect(await getResultCache(pool, 'poulet rôti', 'h1', user)).toEqual({ n: 'pipeline' });
    expect((await pool.query('SELECT count(*)::int AS n FROM pairing_cache')).rows[0].n).toBe(2);
  });

  it('purge les entrées expirées, garde les critères valides', async () => {
    await pool.query(`INSERT INTO pairing_cache (dish_normalized, payload, expires_at)
      VALUES ('vieux', '{}', now() - interval '1 day'), ('valide', '{}', now() + interval '1 day')`);
    await setResultCache(pool, 'Poulet', 'agent:h1', user, { n: 1 });
    const { rows } = await pool.query('SELECT dish_normalized AS d FROM pairing_cache ORDER BY 1');
    expect(rows.map((r) => r.d)).toEqual(['poulet', 'valide']);
  });
});
