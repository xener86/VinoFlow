// Bootstrap : vérification de la base, migrations, démarrage HTTP, préchauffage du cache.
import 'dotenv/config';
import app from './app.js';
import { pool } from './db.js';
import { runMigrations } from './migrations.js';
import { prewarmCommonDishes } from './sommelier/prewarm.js';
import { startScheduler } from './enrichment/scheduler.js';
import { startNotificationScheduler } from './notifications/scheduler.js';
import { startValuationScheduler } from './valuation/scheduler.js';
import { startRatingsScheduler } from './ratings/scheduler.js';
import { startPairingsScheduler } from './pairings/scheduler.js';

const port = process.env.PORT || 3100;

// Test database connection
pool.query('SELECT NOW()', (err, res) => {
  if (err) {
    console.error('❌ Database connection error:', err);
  } else {
    console.log('✅ Database connected:', res.rows[0].now);
  }
});

// Schéma à jour avant d'accepter des requêtes ; en cas d'échec on s'arrête
// (Docker relance le conteneur) plutôt que de servir sur un schéma incomplet.
try {
  await runMigrations(pool);
} catch (error) {
  console.error('❌ Échec des migrations :', error.message);
  process.exit(1);
}

// Start server
app.listen(port, () => {
  console.log(`🍷 VinoFlow Backend running on port ${port}`);
  // Run pre-warming in background after server is up
  setTimeout(() => { prewarmCommonDishes().catch(() => {}); }, 5000);
  // Surveillance des fiches : enrichissement des nouveaux vins et revérification
  // périodique (mensuelle / trimestrielle / annuelle selon le niveau atteint).
  startScheduler();
  // Alertes « à boire avant » et newsletter (Gotify / email), réglées par compte.
  startNotificationScheduler();
  // Cotes des vins : recherche sourcée trimestrielle (moteurs de l'enrichissement).
  startValuationScheduler();
  // Notes des guides, médailles et critiques : recherche sourcée annuelle.
  startRatingsScheduler();
  // Accords préparés la nuit : trois bouteilles immédiates le soir, sans IA.
  startPairingsScheduler();
});
