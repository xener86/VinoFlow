import { pool } from '../db.js';
import { serializeWine } from '../utils/wine.js';

// Helper: load full inventory for a user
export const loadInventory = async () => {
  const result = await pool.query(`
    SELECT
      w.*,
      COALESCE(
        (SELECT count(*) FROM bottles b WHERE b.wine_id = w.id AND b.is_consumed = false),
        0
      )::int AS inventory_count,
      (SELECT avg(b.purchase_price) FROM bottles b WHERE b.wine_id = w.id AND b.is_consumed = false)::float8 AS avg_purchase_price
    FROM wines w
    ORDER BY w.created_at DESC
  `);
  return result.rows.map(serializeWine);
};
