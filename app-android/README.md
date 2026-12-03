# Envol — application Android

Petite application Expo qui affiche le jeu publié sur https://jpotron.github.io/envol/ en plein écran, à l'horizontale.
Le jeu se met à jour tout seul : il suffit de pousser le dépôt. On ne refabrique l'APK que si on change cette application elle-même : icône, nom, comportement de la touche retour…

- Compte Expo : `potronjm`, projet `@potronjm/envol`. La clé de signature est gardée par Expo.
- Touche retour : en jeu, elle met en pause ; dans le menu, elle quitte l'application.
- Icônes : `node outils/icone.js app` (depuis la racine du dépôt).

## Fabriquer l'APK

Le disque E: est synchronisé, ce qui casse `node_modules` avec des copies « conflict ». On fabrique donc depuis un dossier local :

```powershell
$B="$env:LOCALAPPDATA\envol-app"; New-Item -ItemType Directory -Force $B | Out-Null
Copy-Item App.js,index.js,app.json,eas.json,package.json,package-lock.json,.gitignore $B; Copy-Item assets $B -Recurse -Force
cd $B; npm ci; $env:EAS_NO_VCS=1; npx eas-cli build -p android --profile apk
```

Avant chaque nouvelle fabrication, augmenter `android.versionCode` dans `app.json`.
