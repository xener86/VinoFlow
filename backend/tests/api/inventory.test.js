// Inventaire lu par le sommelier : stock, prix moyen, profil sensoriel sur 100.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { hasDb, resetData, pool } from './helpers.js';
import { loadInventory } from '../../src/services/inventory.js';

afterAll(() => pool.end());

describe.skipIf(!hasDb)('loadInventory', () => {
  beforeEach(resetData);

  it('prix moyen des bouteilles en cave, sans les bues ni celles sans prix', async () => {
    const { rows } = await pool.query(
      `INSERT INTO wines (name, type, sensory_profile) VALUES ('Alpha', 'RED', '{"body":4,"acidity":3,"tannin":4,"sweetness":0,"alcohol":14}') RETURNING id`);
    await pool.query(
      `INSERT INTO bottles (wine_id, location, purchase_price, is_consumed) VALUES ($1, '"A"', 10, false), ($1, '"A"', 20, false), ($1, '"A"', NULL, false), ($1, '"A"', 90, true)`, [rows[0].id]);
    const [wine] = await loadInventory();
    expect(wine).toMatchObject({ inventoryCount: 3, avgPurchasePrice: 15, sensoryProfile: { body: 80, tannin: 80, alcohol: 75 } });
  });
});
