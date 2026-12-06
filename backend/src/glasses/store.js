// Verres possédés par le foyer (cellar_settings, clé « owned_glasses »).
import { pool } from '../db.js';
import { recommendGlass, sanitizeOwned } from './rules.js';

const KEY = 'owned_glasses';

/** Liste des verres possédés, ou null tant que le réglage n'a jamais été fait (= gamme complète). */
export const loadOwnedGlasses = async () => {
  const { rows } = await pool.query('SELECT value FROM cellar_settings WHERE key = $1', [KEY]);
  return rows.length ? sanitizeOwned(rows[0].value) : null;
};

export const saveOwnedGlasses = async (owned) => {
  await pool.query(
    `INSERT INTO cellar_settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [KEY, JSON.stringify(owned)],
  );
  return owned;
};

/**
 * Ajoute le champ `glass` à un vin ou à une liste de vins déjà sérialisés.
 * Le conseil ne doit jamais faire échouer une lecture de la cave : en cas
 * d'erreur de lecture du réglage, on retombe sur la gamme complète.
 */
export const attachGlass = async (wines) => {
  const owned = await loadOwnedGlasses().catch((error) => {
    console.error('glasses: lecture du réglage impossible:', error.message);
    return null;
  });
  const add = (wine) => ({ ...wine, glass: recommendGlass(wine, owned) });
  return Array.isArray(wines) ? wines.map(add) : add(wines);
};
