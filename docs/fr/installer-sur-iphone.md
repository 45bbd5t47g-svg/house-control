# Installer House Control (version française) sur l'iPhone

L'app est construite sur le Mac avec Xcode, puis installée sur l'iPhone par câble ou par le Wi-Fi.
Un compte Apple gratuit suffit. Avec un compte gratuit, l'app installée **expire au bout de 7 jours** :
il suffit alors de relancer l'installation depuis Xcode (1 minute). L'abonnement Apple Developer
(99 € par an) supprime cette limite et permet les mises à jour automatiques par TestFlight.

La version TestFlight d'origine peut rester sur l'iPhone : la version française a ses propres
identifiants, les deux apps cohabitent.

## Une seule fois : préparer le Mac

1. **Xcode 26 ou plus récent** : installez-le depuis le Mac App Store, puis ouvrez-le une fois
   pour qu'il termine son installation.
2. **Homebrew** (si ce n'est pas déjà fait) : voir https://brew.sh, puis dans le Terminal :

   ```
   brew install xcodegen node gh
   ```

3. **Votre compte Apple dans Xcode** : Xcode → Réglages → Comptes → **+** → Identifiant Apple.
   Sélectionnez ensuite votre compte → **Gérer les certificats…** → **+** → **Apple Development**.
4. **Le code** : connectez-vous à GitHub une fois (un navigateur s'ouvre), puis récupérez le dépôt :

   ```
   gh auth login
   gh repo clone 45bbd5t47g-svg/house-control ~/Developer/house-control
   ```

   Évitez de le mettre dans Documents ou sur le Bureau s'ils sont synchronisés avec iCloud.

## Une seule fois : préparer l'iPhone

1. Branchez l'iPhone au Mac en USB et touchez **Se fier** sur l'iPhone.
2. Sur l'iPhone : Réglages → Confidentialité et sécurité → **Mode développeur** → activé.
   L'iPhone redémarre ; confirmez à nouveau après le redémarrage.
   (L'option apparaît après le premier branchement à un Mac qui a Xcode.)

## Installer l'app

```
cd ~/Developer/house-control
./scripts/iphone.sh
```

La première fois, le script demande l'identifiant de votre équipe Apple (il le trouve tout seul
dans le trousseau : appuyez sur Entrée) et un préfixe à vous pour les identifiants de l'app
(par exemple `fr.teddy`). Il les écrit dans `ios/Config/Local.xcconfig`, qui n'est jamais envoyé
sur GitHub.

Le script construit l'interface, prépare le projet et **ouvre Xcode**. Dans Xcode :

1. En haut de la fenêtre, choisissez votre iPhone.
2. Appuyez sur **▶︎** (ou ⌘R).

Au premier lancement, l'iPhone refuse d'ouvrir l'app d'un développeur « non approuvé » :
Réglages → Général → **VPN et gestion de l'appareil** → votre profil « Apple Development » →
**Faire confiance**. Relancez l'app.

## Sans câble, par le Wi-Fi

Une fois l'iPhone branché une première fois : dans Xcode, menu Window → Devices and Simulators →
sélectionnez l'iPhone → cochez **Connect via network**. Ensuite, tant que le Mac et l'iPhone sont
sur le même Wi-Fi, l'iPhone apparaît dans Xcode sans câble.

## Mettre à jour (après chaque amélioration)

```
cd ~/Developer/house-control
git pull
./scripts/iphone.sh
```

puis **▶︎** dans Xcode. Vos réglages, votre plan et vos connexions restent sur l'iPhone.

Avec un compte Apple gratuit, refaites aussi **▶︎** au moins une fois par semaine, sinon l'app
cesse de s'ouvrir (rien n'est perdu : elle repart dès qu'elle est réinstallée).

## En cas de problème

| Message | Que faire |
|---|---|
| `Failed to register bundle identifier` / identifiant non disponible | Le préfixe est déjà pris : changez `HOUSE_ID_PREFIX` dans `ios/Config/Local.xcconfig` (par exemple `fr.teddy.maison`), relancez `./scripts/iphone.sh`. |
| `No Account for Team` / `Signing requires a development team` | Ajoutez votre compte dans Xcode (Réglages → Comptes), vérifiez `DEVELOPMENT_TEAM` dans `ios/Config/Local.xcconfig`. |
| `Developer Mode disabled` | Activez le mode développeur sur l'iPhone (voir plus haut). |
| L'iPhone n'apparaît pas dans Xcode | Débranchez/rebranchez, déverrouillez l'iPhone, touchez **Se fier**. |
| L'app ne s'ouvre plus après une semaine | Compte gratuit : refaites **▶︎** dans Xcode. |

## L'app Mac (facultatif)

Elle sert à éditer le plan sur grand écran, à jumeler l'iPhone et à l'accès IA :

```
cd ~/Developer/house-control
./scripts/build-app.sh
open build/HouseControl.app
```

Pour la garder, glissez `build/HouseControl.app` dans Applications (à la place de l'app
d'origine si elle y est).
