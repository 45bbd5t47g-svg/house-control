#!/bin/bash
# Prépare l'app iPhone (en français) pour l'installer depuis Xcode avec VOTRE compte Apple,
# puis ouvre le projet dans Xcode : il ne reste qu'à choisir l'iPhone et à appuyer sur ▶︎.
#
#   ./scripts/iphone.sh                    édition avec Smart Life (celle du TestFlight)
#   EDITION=appstore ./scripts/iphone.sh   édition sans Smart Life
#
# À relancer après chaque mise à jour du code (git pull) et, avec un compte Apple gratuit,
# au moins tous les 7 jours : l'app installée depuis Xcode expire au bout d'une semaine.
#
# La première fois, le script écrit ios/Config/Local.xcconfig (jamais envoyé sur GitHub) avec
# votre équipe Apple et un préfixe d'identifiants à vous : les identifiants d'origine
# (io.github.0xprobabillity…) appartiennent au compte Apple du développeur d'origine.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCAL="$ROOT/ios/Config/Local.xcconfig"

fail() { echo "✗ $*" >&2; exit 1; }

command -v xcodebuild >/dev/null 2>&1 || fail "Xcode n'est pas installé : installez-le depuis l'App Store."
xcodebuild -version >/dev/null 2>&1 || fail "Ouvrez Xcode une première fois (pour finir son installation), puis relancez ce script."
command -v xcodegen >/dev/null 2>&1 || fail "XcodeGen manque. Dans le Terminal : brew install xcodegen"
command -v npm >/dev/null 2>&1 || fail "Node.js manque. Dans le Terminal : brew install node"

# Votre équipe Apple : l'« unité d'organisation » (OU) de votre certificat Apple Development.
find_team() {
  (security find-certificate -a -c "Apple Development" -p 2>/dev/null \
    | openssl x509 -noout -subject 2>/dev/null \
    | sed -n 's/.*OU *= *\([A-Z0-9]\{10\}\).*/\1/p' | head -n 1) || true
}

if [ ! -f "$LOCAL" ]; then
  echo "▸ Première fois : signature avec votre compte Apple"
  TEAM="$(find_team)"
  if [ -n "$TEAM" ]; then
    echo "  Équipe trouvée dans votre trousseau : $TEAM"
    read -r -p "  Entrée pour l'utiliser, ou tapez un autre identifiant d'équipe : " ANSWER
    TEAM="${ANSWER:-$TEAM}"
  else
    echo "  Aucun certificat « Apple Development » dans votre trousseau."
    echo "  Dans Xcode : Réglages → Comptes → votre identifiant Apple → Gérer les certificats… → + → Apple Development,"
    echo "  puis relancez ce script. Ou tapez l'identifiant de votre équipe (10 caractères) ci-dessous."
    read -r -p "  Identifiant d'équipe (Entrée pour quitter) : " TEAM
    [ -n "$TEAM" ] || exit 1
  fi
  echo "  Les identifiants de l'app doivent être uniques au monde : choisissez un préfixe à vous"
  echo "  (lettres, chiffres, points et tirets ; exemple : fr.teddy)."
  read -r -p "  Préfixe [fr.teddy] : " PREFIX
  PREFIX="${PREFIX:-fr.teddy}"
  [[ "$PREFIX" =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]] || fail "Préfixe invalide : $PREFIX (exemple : fr.teddy)"
  cat > "$LOCAL" <<EOF
// Signature personnelle, écrite par scripts/iphone.sh. Ce fichier n'est jamais envoyé sur GitHub.
DEVELOPMENT_TEAM = $TEAM
HOUSE_ID_PREFIX = $PREFIX
EOF
  echo "  ✓ ios/Config/Local.xcconfig : équipe $TEAM, app $PREFIX.HouseControl"
fi

echo "▸ Interface web"
cd "$ROOT/web"
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-audit --no-fund
fi
npm run build --silent

echo "▸ Projet Xcode"
cd "$ROOT/ios"
if [ "${EDITION:-smartlife}" = appstore ]; then SPEC=project.yml; else SPEC=project-smartlife.yml; fi
xcodegen generate --spec "$SPEC" --quiet
open HouseControl.xcodeproj

cat <<'EOF'
✓ Prêt. Dans Xcode :
  1. En haut de la fenêtre, choisissez votre iPhone (branché en USB ou sur le même Wi-Fi).
  2. Appuyez sur ▶︎ (ou ⌘R). L'app s'installe et s'ouvre sur l'iPhone.
EOF
