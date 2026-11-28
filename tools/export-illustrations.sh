#!/usr/bin/env bash
# Renders assets/illustrations/src/*.svg to 1200x750 webp in assets/illustrations/.
# Needs a headless Chrome (set CHROME) and Python Pillow.
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME=${CHROME:-chrome-headless-shell}
TMP=$(mktemp -d)
for f in assets/illustrations/src/*.svg; do
  n=$(basename "$f" .svg)
  "$CHROME" --headless --no-sandbox --hide-scrollbars --window-size=1200,750 \
    --screenshot="$TMP/$n.png" "file://$PWD/$f" >/dev/null 2>&1
  python3 -c "import sys;from PIL import Image;Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],'WEBP',quality=82,method=6)" \
    "$TMP/$n.png" "assets/illustrations/$n.webp"
  echo "assets/illustrations/$n.webp"
done
rm -rf "$TMP"
