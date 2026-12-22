# VinoFlow pour iPhone

Trouver une bouteille pour un plat, et consulter les vins en stock, même sans réseau.

## Installer sur l'iPhone

```bash
brew install xcodegen
cd ios && xcodegen generate && open VinoFlow.xcodeproj
```

Dans Xcode, choisir l'iPhone branché puis Exécuter (⌘R). Au premier lancement, saisir l'adresse
du serveur (HTTPS, sauf en réseau local) et le compte VinoFlow.

Avec une autre équipe Apple, changer `DEVELOPMENT_TEAM` dans `project.yml`.
Le projet Xcode et `Info.plist` sont générés : modifier `project.yml`, pas eux.

## Tests

```bash
cd ios && xcodebuild test -project VinoFlow.xcodeproj -scheme VinoFlow -destination 'platform=iOS Simulator,name=iPhone 18 Pro'
```
