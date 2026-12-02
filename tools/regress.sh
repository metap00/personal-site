#!/usr/bin/env bash
# Regression checks for the 3D route: every fallback path, reduced motion, the 404 page, and layout from 320 to 1920 px.
# Usage: [SCHEME=dark|light] tools/regress.sh URL   (URL of a local preview, ending in a slash and served under
# /personal-site/ like the live site, because 404.html uses that path)
# Prints one line per check and exits non-zero when one of them fails. Two screenshots go to shots/ to look at.
set -uo pipefail
cd "$(dirname "$0")/.."
URL="${1:?usage: tools/regress.sh URL (for example http://localhost:8000/personal-site/)}"
SCHEME="${SCHEME:-dark}"
mkdir -p shots
bad=0
STATE="new Promise(r => setTimeout(() => { var s = document.querySelector('.stage'), b = document.querySelector('.scene-bar'), c = document.querySelector('canvas.scene'), f = document.querySelector('.route-flat'); r({ scene: s.dataset.scene, bar: !b.hidden, canvas: getComputedStyle(c).display, flat: f.getBoundingClientRect().height > 50, overflowX: document.documentElement.scrollWidth - innerWidth, more: document.documentElement.classList.contains('more'), pause: (document.querySelector('.scene-pause') || {}).dataset ? document.querySelector('.scene-pause').dataset.state : '' }); }, 300))"
row() { # name, expected scene, extra shot.mjs args...
  local name="$1" want="$2"; shift 2
  node tools/shot.mjs --url "$URL" --scheme "$SCHEME" --width 393 --height 852 --dpr 1 --mobile --wait 2600 "$@" --eval "$STATE" | python3 -c '
import sys, json
name, want = sys.argv[1], sys.argv[2]
d = json.load(sys.stdin); e = d.get("eval") or {}
errs = [c for c in d["console"] if "GPU stall" not in c and "swiftshader" not in c.lower() and "GL Driver Message" not in c and "WebGL" not in c[:40]]
failed = [f for f in d["failed"] if "inspector" not in f]  # a request blocked on purpose by --block
ok = (e.get("scene") == want or want == "-") and not failed and e.get("overflowX", 1) <= 0 and e.get("more") is True and not errs
print(("ok   " if ok else "FAIL ") + name.ljust(34), json.dumps(e), "errors:", errs[:2], "failed:", failed[:2])
sys.exit(0 if ok else 1)' "$name" "$want" || bad=$((bad + 1))
}
row "normal" ready
row "reduced motion (starts paused)" ready --reduced-motion
# With scripts off nothing can be asked of the page, so this one is a screenshot to look at.
node tools/shot.mjs --url "$URL" --scheme "$SCHEME" --out shots/regress-nojs.png --width 393 --height 852 --dpr 1 --mobile --wait 800 --no-js >/dev/null && echo "look  no JavaScript: shots/regress-nojs.png (flat chart expected)"
row "no WebGL2 at all" static --init "delete window.WebGL2RenderingContext;"
row "context refused" static --init "HTMLCanvasElement.prototype.getContext = function () { return null; };"
row "shader does not compile" static --init "var gp = WebGL2RenderingContext.prototype.getShaderParameter; WebGL2RenderingContext.prototype.getShaderParameter = function (s, p) { return p === this.COMPILE_STATUS ? false : gp.call(this, s, p); };"
row "scene.js blocked" static --block "*scene.js"
row "context lost after start" static --init "window.addEventListener('load', function () { setTimeout(function () { document.querySelector('canvas.scene').dispatchEvent(new Event('webglcontextlost')); }, 900); });"
row "site.js blocked (scene still runs)" ready --block "*site.js"
# The 404 page is too short to scroll, so the course line under the header must stay out of sight.
node tools/shot.mjs --url "${URL}404.html" --scheme "$SCHEME" --out shots/regress-404.png --width 393 --height 852 --dpr 1 --mobile --wait 900 --eval "new Promise(r => setTimeout(() => { var m = document.querySelector('.masthead'), a = getComputedStyle(m, '::after'), t = a.transform, x = t && t !== 'none' ? parseFloat(t.split(',')[4]) : 0; r({ line: a.content !== 'none' && a.content !== 'normal', shift: x, width: m.offsetWidth, overflowX: document.documentElement.scrollWidth - innerWidth }); }, 300))" | python3 -c '
import sys, json
d = json.load(sys.stdin); e = d.get("eval") or {}
hidden = (not e.get("line")) or e.get("shift", 0) <= -e.get("width", 1)
ok = hidden and not d["failed"] and e.get("overflowX", 1) <= 0
print(("ok   " if ok else "FAIL ") + "404 page (no course line shown)".ljust(34), json.dumps(e), "errors:", d["console"][:2], "failed:", d["failed"][:2])
sys.exit(0 if ok else 1)' || bad=$((bad + 1))
echo "--- layout widths (scene ready, no sideways scroll, labels on screen)"
for w in 320 360 393 430 600 768 820 1024 1280 1440 1920; do
  h=$([ "$w" -ge 1024 ] && echo 800 || echo 780)
  node tools/shot.mjs --url "$URL" --scheme "$SCHEME" --width "$w" --height "$h" --dpr 1 --wait 1300 --init "window.__sceneTest=true" --eval "new Promise(r => { window.__scene.at(8, 0); setTimeout(() => { var W = innerWidth, out = 0, bare = 0; document.querySelectorAll('.pt').forEach(function (p) { var l = p.querySelector('.pt-label').getBoundingClientRect(); if (l.left < 0 || l.right > W) out++; if (p.classList.contains('pt-bare')) bare++; }); r({ w: W, scene: document.querySelector('.stage').dataset.scene, overflowX: document.documentElement.scrollWidth - W, labelsOff: out, labelsHidden: bare, sides: window.__scene.probe().side.join('') }); }, 250); })" | python3 -c '
import sys, json
d = json.load(sys.stdin); e = d.get("eval") or {}
errs = [c for c in d["console"] if "GL Driver Message" not in c and "swiftshader" not in c.lower()]
ok = e.get("scene") == "ready" and e.get("overflowX", 1) <= 0 and e.get("labelsOff", 1) == 0 and not errs
print(("ok   " if ok else "FAIL ") + json.dumps(e), "errors:", errs[:2])
sys.exit(0 if ok else 1)' || bad=$((bad + 1))
done
echo "$bad check(s) failed"
[ "$bad" -eq 0 ]
