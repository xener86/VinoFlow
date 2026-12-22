// Corrections en lot validées par l'utilisateur (appellation, producteur) :
// une transaction, journalisée, annulable. Une fiche modifiée entre-temps est
// laissée telle quelle.
import { pool, withTransaction } from '../db.js';

const COLUMNS = { appellation: 'appellation', producer: 'producer' };
const DISMISSED_KEY = 'tidy_dismissed_producers';
export const MAX_CHANGES = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** @returns {{ error: string } | { field, changes: Array<{id, from: string|null, to: string}> }} */
export const parseCorrections = (body) => {
  const { field, changes } = body || {};
  if (!Object.hasOwn(COLUMNS, field ?? '')) return { error: 'Champ inconnu' };
  if (!Array.isArray(changes) || changes.length === 0) return { error: 'Aucune correction' };
  if (changes.length > MAX_CHANGES) return { error: `${MAX_CHANGES} corrections au plus` };
  const out = [];
  for (const c of changes) {
    const to = typeof c?.to === 'string' ? c.to.trim() : '';
    if (!UUID.test(c?.id ?? '') || !to || to.length > 200) return { error: 'Correction invalide' };
    if (c.from != null && typeof c.from !== 'string') return { error: 'Correction invalide' };
    out.push({ id: c.id, from: c.from ?? null, to });
  }
  if (new Set(out.map((c) => c.id)).size !== out.length) return { error: 'Un vin figure deux fois' };
  return { field, changes: out };
};

// Vide et NULL se valent, espaces de bord ignorés.
const setIfUnchanged = async (client, column, { id, from, to }) => {
  const { rows } = await client.query(
    `UPDATE wines w SET ${column} = $3, updated_at = now()
       FROM (SELECT id, ${column} AS old FROM wines WHERE id = $1 FOR UPDATE) o
      WHERE w.id = o.id AND COALESCE(btrim(o.old), '') = COALESCE(btrim($2::text), '')
      RETURNING o.old`,
    [id, from, to]);
  return rows[0] ?? null;
};

export const applyCorrections = ({ field, changes }, userId = null) => withTransaction(async (client) => {
  const done = [];
  // Ordre fixe : deux validations simultanées ne se bloquent pas l'une l'autre.
  for (const change of [...changes].sort((a, b) => a.id.localeCompare(b.id))) {
    const previous = await setIfUnchanged(client, COLUMNS[field], change);
    if (previous) done.push({ id: change.id, from: previous.old, to: change.to });
  }
  if (!done.length) return { applied: 0, skipped: changes.length, logId: null };
  const { rows: [log] } = await client.query(
    'INSERT INTO tidy_log (field, changes, user_id) VALUES ($1, $2, $3) RETURNING id', [field, JSON.stringify(done), userId]);
  return { applied: done.length, skipped: changes.length - done.length, logId: Number(log.id) };
});

/** null : correction inconnue ou déjà annulée. */
export const undoCorrections = (logId) => withTransaction(async (client) => {
  const { rows: [log] } = await client.query(
    'UPDATE tidy_log SET reverted_at = now() WHERE id = $1 AND reverted_at IS NULL RETURNING field, changes', [logId]);
  if (!log) return null;
  let restored = 0;
  for (const c of log.changes) {
    if (await setIfUnchanged(client, COLUMNS[log.field], { id: c.id, from: c.to, to: c.from })) restored++;
  }
  return { restored, skipped: log.changes.length - restored };
});

export const getDismissed = async () => {
  const { rows } = await pool.query('SELECT value FROM cellar_settings WHERE key = $1', [DISMISSED_KEY]);
  return Array.isArray(rows[0]?.value) ? rows[0].value : [];
};

/** « Ce sont des producteurs différents » : ce groupe n'est plus proposé. */
export const dismissGroup = (key) => pool.query(
  `INSERT INTO cellar_settings (key, value) VALUES ($1, jsonb_build_array($2::text))
   ON CONFLICT (key) DO UPDATE SET updated_at = now(),
     value = CASE WHEN cellar_settings.value @> jsonb_build_array($2::text) THEN cellar_settings.value
                  ELSE cellar_settings.value || jsonb_build_array($2::text) END`,
  [DISMISSED_KEY, key]);
