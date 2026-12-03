#!/usr/bin/env bash
# Checks for the page: every loading path, both themes, the 404 page, layout from 320 to 1920 px and every control.
# Usage: tools/check.sh URL   (URL of a preview or of the live site, ending in a slash. A local preview has to
# be served under /personal-site/ like the live site, because 404.html uses that path.)
# Prints one line per check and exits non-zero when one of them fails. Two screenshots go to shots/ to look at.
set -uo pipefail
cd "$(dirname "$0")/.."
URL="${1:?usage: tools/check.sh URL (for example http://localhost:8000/personal-site/)}"
mkdir -p shots
bad=0
# Collects Content Security Policy violations from the first moment of the page.
CSP="window.__csp = []; document.addEventListener('securitypolicyviolation', function (e) { window.__csp.push(e.violatedDirective + ' ' + e.blockedURI); });"
STATE="new Promise(r => setTimeout(() => { var d = document, q = function (s) { return d.querySelector(s); }; r({ js: d.documentElement.classList.contains('js'), cards: d.querySelectorAll('[data-wp-btn]').length, controls: !!q('.plate-controls') && getComputedStyle(q('.plate-controls')).display !== 'none', motion: q('#flight-plate').dataset.motion, mail: (q('a[data-mail-user]').getAttribute('href') || '').slice(0, 7), toggle: !q('#theme-toggle').hidden, paper: getComputedStyle(d.body).backgroundColor, overflowX: d.documentElement.scrollWidth - innerWidth, csp: window.__csp || [] }); }, 300))"
row() { # name, expectations as a Python expression over e, extra shot.mjs args...
  local name="$1" want="$2"; shift 2
  node tools/shot.mjs --url "$URL" --width 393 --height 852 --dpr 1 --mobile --wait 900 --init "$CSP" "$@" --eval "$STATE" | python3 -c '
import sys, json
name, want = sys.argv[1], sys.argv[2]
d = json.load(sys.stdin); e = d.get("eval") or {}
failed = [f for f in d["failed"] if "inspector" not in f]  # a request blocked on purpose by --block
try: good = bool(eval(want, {"e": e}))
except Exception as x: good = False; e = {"error": repr(x), "eval": e}
ok = good and not failed and not d["console"] and e.get("overflowX", 1) <= 0 and not e.get("csp")
print(("ok   " if ok else "FAIL ") + name.ljust(34), json.dumps(e), "console:", d["console"][:2], "failed:", failed[:2])
sys.exit(0 if ok else 1)' "$name" "$want" || bad=$((bad + 1))
}
FULL="e['js'] and e['cards'] == 6 and e['controls'] and e['mail'] == 'mailto:' and e['toggle']"
row "dark" "$FULL and e['motion'] == 'playing' and e['paper'] == 'rgb(6, 15, 22)'" --scheme dark
row "light" "$FULL and e['motion'] == 'playing' and e['paper'] == 'rgb(245, 248, 247)'" --scheme light
row "saved theme wins over the system" "$FULL and e['paper'] == 'rgb(245, 248, 247)'" --scheme dark --storage mp-theme=light
row "reduced motion (starts paused)" "$FULL and e['motion'] == 'paused'" --scheme dark --reduced-motion
# Without theme.js the page is the plain document: no controls, the route and every figure still there.
row "theme.js blocked" "not e['js'] and not e['controls'] and e['cards'] == 6" --scheme dark --block "*theme.js"
# Without site.js the controls show but do nothing, and the email link stays a link to the contact section.
row "site.js blocked" "e['js'] and e['cards'] == 6 and e['mail'] == '#contac'" --scheme dark --block "*site.js"
# With scripts off nothing can be asked of the page, so this one is a screenshot to look at.
node tools/shot.mjs --url "$URL" --scheme dark --out shots/check-nojs.png --width 393 --height 852 --dpr 1 --mobile --wait 600 --no-js >/dev/null && echo "look  no JavaScript: shots/check-nojs.png (route chart and waypoint list, no buttons above the chart)"

node tools/shot.mjs --url "${URL}404.html" --scheme dark --out shots/check-404.png --width 393 --height 852 --dpr 1 --mobile --wait 600 --init "$CSP" --eval "({ title: document.title, home: document.querySelector('.btn-primary').getAttribute('href'), paper: getComputedStyle(document.body).backgroundColor, overflowX: document.documentElement.scrollWidth - innerWidth, csp: window.__csp })" | python3 -c '
import sys, json
d = json.load(sys.stdin); e = d.get("eval") or {}
ok = e.get("title", "").startswith("Page not found") and e.get("home") == "/personal-site/" and e.get("paper") == "rgb(6, 15, 22)" and not d["failed"] and not d["console"] and e.get("overflowX", 1) <= 0 and not e.get("csp")
print(("ok   " if ok else "FAIL ") + "404 page".ljust(34), json.dumps(e), "console:", d["console"][:2], "failed:", d["failed"][:2])
sys.exit(0 if ok else 1)' || bad=$((bad + 1))

for w in 320 340 360 393 430 600 768 1024 1280 1440 1920; do
  node tools/shot.mjs --url "$URL" --scheme dark --width $w --height 800 --dpr 1 --wait 700 --eval "({ overflowX: document.documentElement.scrollWidth - innerWidth, clipped: [...document.querySelectorAll('.wp-card, .btn, .pill-btn, .pipe-btn, .nav-list a, .tele-item')].filter(function (el) { var r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5); }).length })" | python3 -c '
import sys, json
d = json.load(sys.stdin); e = d.get("eval") or {}
ok = e.get("overflowX", 1) <= 0 and e.get("clipped", 1) == 0 and not d["console"] and not d["failed"]
print(("ok   " if ok else "FAIL ") + ("layout " + sys.argv[1] + " px").ljust(34), json.dumps(e), d["console"][:1])
sys.exit(0 if ok else 1)' "$w" || bad=$((bad + 1))
done

# Every control, clicked in turn. The script lists what it expected and did not get under "problems".
for size in "1440 900 -" "393 852 --mobile"; do
  set -- $size; m="$3"; [ "$m" = "-" ] && m=""
  node tools/shot.mjs --url "$URL" --scheme dark --width $1 --height $2 --dpr 1 $m --wait 800 --init "$CSP" --eval "$(cat tools/interact.js)" | python3 -c '
import sys, json
d = json.load(sys.stdin); e = d.get("eval")
e = json.loads(e) if isinstance(e, str) else {"problems": [json.dumps(e)]}
ok = not e["problems"] and not e.get("violations") and e.get("emDashes") == 0 and e.get("semicolons") == 0 and e.get("overflowX", 1) <= 0 and not d["console"] and not d["failed"]
print(("ok   " if ok else "FAIL ") + ("controls " + sys.argv[1] + " px").ljust(34), json.dumps({k: e.get(k) for k in ("problems", "violations", "emDashes", "semicolons", "overflowX")}), "console:", d["console"][:2])
sys.exit(0 if ok else 1)' "$1" || bad=$((bad + 1))
done

echo "failed: $bad"
exit $((bad > 0))
