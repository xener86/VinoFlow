// « Mettre au propre » : appellations manquantes et producteurs à regrouper.
import { Router } from 'express';
import { applyCorrections, dismissGroup, getDismissed, parseCorrections, undoCorrections } from '../tidy/corrections.js';
import { listSuggestions, searchStatus, startSearch, stopSearch } from '../tidy/appellationSearch.js';
import { availableEngine } from '../enrichment/engines.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (res, message) => (error) => {
  console.error('tidy error:', error);
  res.status(500).json({ error: message });
};

router.get('/tidy', (req, res) => Promise.all([listSuggestions(), getDismissed()])
  .then(([suggestions, dismissed]) => res.json({ suggestions, dismissed, search: searchStatus() }))
  .catch(fail(res, 'Lecture des propositions impossible')));

router.post('/tidy/corrections', (req, res) => {
  const parsed = parseCorrections(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  return applyCorrections(parsed, req.user?.userId ?? null)
    .then((r) => res.json(r)).catch(fail(res, 'Enregistrement impossible'));
});

router.post('/tidy/corrections/:id(\\d{1,15})/undo', (req, res) => undoCorrections(Number(req.params.id))
  .then((r) => (r ? res.json(r) : res.status(404).json({ error: 'Correction introuvable ou déjà annulée' })))
  .catch(fail(res, 'Annulation impossible')));

router.post('/tidy/producers/dismiss', (req, res) => {
  const { key } = req.body || {};
  if (typeof key !== 'string' || !key.trim() || key.length > 1000) return res.status(400).json({ error: 'Groupe invalide' });
  return dismissGroup(key).then(() => res.json({ success: true })).catch(fail(res, 'Enregistrement impossible'));
});

router.post('/tidy/appellations/search', (req, res) => {
  const { wineIds } = req.body || {};
  if (!Array.isArray(wineIds) || !wineIds.length || wineIds.length > 2000 || !wineIds.every((id) => UUID.test(id))) {
    return res.status(400).json({ error: 'Liste de vins invalide' });
  }
  if (!availableEngine()) return res.status(409).json({ error: 'Aucun moteur de recherche configuré sur le serveur' });
  return startSearch(wineIds).then((s) => res.status(202).json(s)).catch(fail(res, 'Recherche impossible'));
});

router.post('/tidy/appellations/stop', (req, res) => res.json(stopSearch()));

export default router;
