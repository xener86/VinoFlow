// Notes des guides, médailles de concours et notes de critiques, par vin.
import { Router } from 'express';
import { pool } from '../db.js';
import { availableEngine } from '../enrichment/engines.js';
import { getRatings, parseManualRating, removeRating, saveManualRating } from '../ratings/service.js';
import { getRatingsQueueStatus, requestRatings } from '../ratings/scheduler.js';
import { AWARD_LABELS, SOURCES } from '../ratings/sources.js';

const router = Router();
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

const wineExists = async (id) => (await pool.query('SELECT 1 FROM wines WHERE id = $1', [id])).rowCount > 0;

// Catalogue (saisie manuelle, affichage) et état de la file.
router.get('/ratings/sources', (req, res) => {
  res.json({
    sources: SOURCES.map(({ key, label, short, kind, scales, awards }) => ({ key, label, short, kind, scales, awards })),
    awards: AWARD_LABELS,
  });
});

router.get('/ratings/status', (req, res) => res.json(getRatingsQueueStatus()));

router.get(`/wines/:id(${UUID})/ratings`, async (req, res) => {
  try {
    if (!(await wineExists(req.params.id))) return res.status(404).json({ error: 'Vin introuvable' });
    res.json(await getRatings(req.params.id));
  } catch (error) {
    console.error('ratings error:', error);
    res.status(500).json({ error: 'Lecture des notes impossible' });
  }
});

router.post(`/wines/:id(${UUID})/ratings`, async (req, res) => {
  const parsed = parseManualRating(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    if (!(await wineExists(req.params.id))) return res.status(404).json({ error: 'Vin introuvable' });
    res.status(201).json(await saveManualRating(req.params.id, parsed.rating));
  } catch (error) {
    console.error('manual rating error:', error);
    res.status(500).json({ error: 'Enregistrement de la note impossible' });
  }
});

router.delete(`/wines/:id(${UUID})/ratings/:ratingId(\\d+)`, async (req, res) => {
  try {
    if (!(await removeRating(req.params.id, Number(req.params.ratingId)))) return res.status(404).json({ error: 'Note introuvable' });
    res.json({ success: true });
  } catch (error) {
    console.error('remove rating error:', error);
    res.status(500).json({ error: 'Suppression de la note impossible' });
  }
});

router.post(`/wines/:id(${UUID})/ratings/refresh`, async (req, res) => {
  if (!availableEngine()) return res.status(409).json({ error: 'Aucun moteur de recherche configuré sur le serveur' });
  try {
    if (!(await wineExists(req.params.id))) return res.status(404).json({ error: 'Vin introuvable' });
    res.status(202).json(requestRatings(req.params.id, 'manual'));
  } catch (error) {
    console.error('ratings refresh error:', error);
    res.status(500).json({ error: 'Demande de recherche impossible' });
  }
});

export default router;
