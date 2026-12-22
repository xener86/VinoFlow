# Accords préparés la nuit

Statut : validée le 2026-12-22.

## Objectif

Le soir, au téléphone : taper un plat (ou « Surprise-moi ») et voir tout de suite trois bouteilles de la cave, avec leur emplacement et une raison. Aujourd'hui l'accord demande un appel IA d'environ 16 s en moyenne (mode agent, 4 appels sur 30 jours).

**Critères de succès**
- Plat courant : trois propositions affichées en moins d'une seconde, sans appel IA.
- Bouteille ajoutée dans la journée : ses accords sont prêts le lendemain matin.
- Plat inconnu : comportement actuel, sans régression.

## Existant

- Enrichissement, cote et notes tournent déjà en file sur le NAS (tick horaire, un plafond par jour chacun). Une rafale met ses vins neufs en file aussitôt ; les autres ajouts attendent le tick suivant. Un enrichissement en échec est déjà retenté le lendemain.
- `sommelier/prewarm.js` prépare les critères de 50 plats, mais seulement si `VINOFLOW_PREWARM=true`, et le mode agent ne les utilise pas.
- `reverse-pair` propose des plats pour un vin, à la demande et sans rien enregistrer.

## Approches

| | Principe | Pour | Contre |
|---|---|---|---|
| **A. Par vin (recommandée)** | Un appel IA par vin : note et raison pour les familles de plats qui lui vont | Lecture immédiate, raison déjà écrite, un seul appel par nouveau vin | Première passe sur toute la cave |
| B. Par plat | Chaque nuit, un accord complet pour chaque plat courant | Même qualité que l'accord actuel | Une cinquantaine d'appels à refaire dès que la cave change |
| C. Score local | Critères des plats en cache, classement par le score existant | Aucun appel par vin | Pas de vraie raison ; score fragile quand les arômes sont peu sûrs |

A est retenue. C devait servir de repli pour les vins pas encore préparés ; abandonné à l'écriture du plan, car il demande un appel IA pour les critères du plat. L'écran indique à la place sur combien de vins porte le choix.

## Fonctionnement

### 1. Familles de plats
Liste fixe d'environ 60 familles dans le code (`sommelier/dishFamilies.js`) : clé, libellé, synonymes. Exemple : `volaille-rotie`, « Volaille rôtie », [poulet rôti, pintade, chapon].

La reconnaissance est locale : minuscules, sans accents, mots entiers. Si deux familles conviennent, la plus précise l'emporte. Un mot non compris (« poulet aux morilles ») rend le plat inconnu. Un plat ambigu ou inconnu part vers l'accord IA actuel : mieux vaut attendre qu'un mauvais rapprochement.

### 2. Préparation d'un vin
- Entrée : fiche du vin (type, région, cépages, arômes, profil, apogée) et liste des familles.
- Sortie structurée : 0 à 12 familles, chacune avec une note (1 possible, 2 bon, 3 remarquable) et une phrase. Les clés inconnues sont rejetées.
- Moteur : Claude Code sur l'abonnement, comme l'enrichissement, mais sans outils web (option à ajouter à `runClaudeCode`). Repli sur l'API.
- Une bouteille épuisée garde ses accords, mais ils ne sont jamais proposés.

### 3. Quand
- Fenêtre de nuit : 1 h à 6 h, fuseau `NOTIFY_TZ`, `PAIRINGS_NIGHTLY_LIMIT` = 60 vins. Au plus trois nuits pour les 175 fiches.
- Priorité aux vins ajoutés récemment, puis à ceux dont la fenêtre se referme.
- Un vin passe après son enrichissement, ou sans lui si celui-ci a échoué ou attend une validation.
- L'empreinte des données d'entrée est enregistrée : un vin n'est refait que si sa fiche change.
- Échec : nouvel essai la nuit suivante. Verrou consultatif Postgres, comme les autres files.

### 4. Données : migration `018_wine_pairings.sql`
- `wine_pairings` : `wine_id` (cascade), `family`, `score`, `reason` ; clé primaire (`wine_id`, `family`).
- `wines.pairings_fingerprint`, `wines.pairings_at`, `wines.pairings_next_check_at`.

### 5. Le soir
`GET /api/sommelier/quick?dish=…` : sans `dish`, c'est « Surprise-moi ». Aucun appel IA. Jusqu'à trois vins distincts en stock :
1. **Le plus sûr** : meilleure note, puis maturité, puis goûts du compte.
2. **À ouvrir maintenant** : meilleur accord parmi les vins dont la fenêtre se referme ou est dépassée (« à goûter avant de servir » si dépassée).
3. **Autre idée** : bon accord d'une autre couleur ou région.

Une place sans bon candidat reste vide. « Surprise-moi » suit les mêmes règles sans plat et varie d'un jour à l'autre.

### 6. Écran
Sur l'accueil et la page Sommelier, les propositions s'affichent aussitôt : vin, emplacement, raison, « Ouvrir ». Un bouton « Demander au sommelier » lance l'accord IA complet. Il n'est plus automatique quand des propositions rapides existent.

## Hors périmètre
Refonte de l'accueil, liaison MenuFlow, résumé du matin, changement des files existantes.

## Tests
- Unitaires : reconnaissance des plats (synonymes, accents, ambiguïté, inconnu), choix des trois vins, empreinte, fenêtre de nuit et changement d'heure.
- API sur base de test : préparation avec moteur simulé, reprise après échec, vin épuisé, route rapide sans appel IA.
- Avant la mise en service : comparer dix plats courants avec l'accord IA actuel.
