// Verres Riedel Veloce du foyer : gamme, verres possédés, conseil pour un vin.
import { Router } from 'express';
import { GLASSES, GLASS_IDS, sanitizeOwned } from '../glasses/rules.js';
import { loadOwnedGlasses, saveOwnedGlasses } from '../glasses/store.js';

const router = Router();

const response = (owned) => ({ catalog: GLASSES, owned: owned ?? GLASS_IDS, configured: owned != null });

router.get('/glasses', async (req, res) => {
  try {
    res.json(response(await loadOwnedGlasses()));
  } catch (error) {
    console.error('glasses read error:', error);
    res.status(500).json({ error: 'Lecture des verres impossible' });
  }
});

router.put('/glasses', async (req, res) => {
  const owned = sanitizeOwned(req.body?.owned);
  if (!owned) return res.status(400).json({ error: `owned doit être une liste parmi : ${GLASS_IDS.join(', ')}` });
  try {
    res.json(response(await saveOwnedGlasses(owned)));
  } catch (error) {
    console.error('glasses save error:', error);
    res.status(500).json({ error: 'Enregistrement des verres impossible' });
  }
});

export default router;
