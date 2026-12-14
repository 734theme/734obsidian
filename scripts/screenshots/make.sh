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

# obsidian's theme browser shows a 512x288 thumbnail: the hero, cropped to 16:9
python3 - "$images/hero.png" "$root/screenshot.png" <<'EOF'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGBA")
w, h = im.size
ch = w * 9 // 16
top = max(0, (h - ch) // 2)
bg = Image.new("RGBA", (w, ch), "#ffffff")
bg.alpha_composite(im.crop((0, top, w, top + ch)))
bg.convert("RGB").resize((512, 288), Image.LANCZOS).save(sys.argv[2], optimize=True)
EOF
ls -l "$images"/734dark.png "$images"/734light.png "$images"/hero.png "$root/screenshot.png"
