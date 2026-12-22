# Accords préparés la nuit : plan d'implémentation

**But :** afficher trois bouteilles sans appel IA pour un plat courant, grâce à des accords préparés vin par vin la nuit.

**Architecture :** module `backend/src/pairings/` (familles, choix, préparation, file de nuit), table `wine_pairings`, route `GET /api/sommelier/quick`, composant `QuickPicks` sur l'accueil et la page Sommelier.

**Conception :** `docs/superpowers/specs/2026-12-22-accords-de-nuit-design.md`

## Contraintes
- Fenêtre 1 h à 6 h en `NOTIFY_TZ` ; `PAIRINGS_NIGHTLY_LIMIT` = 60 ; `PAIRINGS_ENABLED=false` coupe la file.
- Migration `018_wine_pairings.sql`, idempotente, sans `BEGIN`/`COMMIT`.
- Notes 1 à 3, 12 familles au plus par vin ; une proposition demande une note d'au moins 2.
- Interface en français, sans classes `dark:`.

## À surveiller (un test chacun)
1. « Poulet aux morilles » ne doit pas passer pour une volaille rôtie : tout mot inconnu renvoie vers l'IA.
2. « Pas de poisson » n'est pas du poisson.
3. Bouteille épuisée depuis la nuit : jamais proposée.
4. Cave en partie préparée : l'écran dit sur combien de vins porte le choix.
5. Moteur en panne : anciens accords gardés, nouvel essai la nuit suivante.

## Tâches
- [x] **1. Familles et reconnaissance** : `pairings/families.js`. `DISH_FAMILIES`, `FAMILY_BY_KEY`, `matchDish(text) → famille | null`, `isSurprise(text) → bool`. Test : `tests/unit/pairings.test.js`.
- [x] **2. Choix des trois vins** : `pairings/choose.js`. `choosePicks(rows, { tasteProfile, now, tz, surprise }) → [{ slot: 'sure'|'now'|'other', wine, score, reason, family, tasteFirst }]`, avec `rows = [{ wine, score, reason, family }]`.
- [x] **3. Préparation** : migration 018, `pairings/service.js`. `fingerprint(wine)`, `cleanPairings(raw)`, `preparePairings(wineId, { engine, runner, now })`, `quickPicks({ dish, userId, now })` ; option `webTools: false` de `runClaudeCode` et `runApi`.
- [x] **4. File de nuit et route** : `pairings/scheduler.js`. `inNightWindow(date, tz)`, `claimNext({ now, tz })`, `runNight({ clock, tz, prepare })`, `startPairingsScheduler()` ; `GET /api/sommelier/quick`. Test : `tests/api/pairings.test.js`.
- [x] **5. Écrans** : `sommelierQuick(dish)`, `components/cockpit/QuickPicks.tsx`, `SommelierV2`, `CockpitDashboard`.
- [x] **6. Vérification** : suites backend et frontend, build, essai dans le navigateur, `CLAUDE.md`, `.env.example`, `docker-compose.yml`.
