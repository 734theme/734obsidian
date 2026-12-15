#!/usr/bin/env bash
# regenerates images/734dark.png, images/734light.png, images/hero.png and the
# community-store screenshot.png, from real Obsidian running ../../theme.css
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$here/../..
images=$root/images
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$images"

node "$here/capture.mjs" dark "$tmp/dark.png"
node "$here/capture.mjs" light "$tmp/light.png"

"$here/render.py" "$images/734dark.png" "$tmp/dark.png"
"$here/render.py" "$images/734light.png" "$tmp/light.png"
"$here/render.py" "$images/hero.png" "$tmp/dark.png" "$tmp/light.png"

# obsidian's theme browser shows a 16:9 thumbnail at 512x288 css px. Capture it
# directly at 1024x576 (1:1 on 2x screens) instead of shrinking the hero, so no
# pixel is resampled and the text stays sharp.
SHOT_W=1024 SHOT_H=576 SHOT_SCALE=1 node "$here/capture.mjs" dark "$tmp/thumb-dark.png"
SHOT_W=1024 SHOT_H=576 SHOT_SCALE=1 node "$here/capture.mjs" light "$tmp/thumb-light.png"
python3 - "$tmp/thumb-dark.png" "$tmp/thumb-light.png" "$root/screenshot.png" <<'EOF'
import sys
from PIL import Image, ImageDraw
dark, light = (Image.open(p).convert("RGB") for p in sys.argv[1:3])
w, h = dark.size
big = Image.new("L", (w * 4, h * 4), 0)  # same diagonal as the hero, antialiased
ImageDraw.Draw(big).polygon([(w * .64 * 4, 0), (w * 4, 0), (w * 4, h * 4), (w * .40 * 4, h * 4)], fill=255)
Image.composite(light, dark, big.resize((w, h), Image.LANCZOS)).save(sys.argv[3], optimize=True)
EOF
ls -l "$images"/734dark.png "$images"/734light.png "$images"/hero.png "$root/screenshot.png"
