# personal-site

Source of my personal site and online CV: https://metap00.github.io/personal-site/

## What it is

- One page of plain HTML and CSS with two scripts. No framework, no libraries, no build step, no trackers, no cookies, no third-party requests.
- The chart at the top is my route into security drawn as a flight profile: six waypoints, from the aerospace degree to where I am heading. It is an inline SVG. A waypoint is selected with a click, a tap or the arrow keys, and the panel under the chart says what it stands for.
- Each of the three projects has a small figure to explore: the findings of a security review by severity, the stages of a pipeline, the layers of a platform.
- Light and dark themes. The page follows the system setting, and the button in the header overrides it.
- It works without JavaScript. The chart, the waypoints and every figure are in the markup, and the email address is written out in words.

## Layout of this repository

- `docs/` is what GitHub Pages serves (branch `main`, folder `/docs`).
  - `index.html` and `styles.css`
  - `theme.js` runs before the first paint and applies a saved theme choice
  - `site.js`: email address, theme button, the route chart, the three figures, the skills filter, printing
  - `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `og.png`
  - `Mihai-Pop-CV.pdf` and `404.html`
- `tools/` holds the checks I run before pushing, described under Checks.

## Design notes

- No font file is downloaded. The page uses fonts that are already on the device: a sans serif for prose and a monospace for labels and data.
- Two accents on a near-black or near-white ground: mint (teal in the light theme) for the route, links and focus, and amber next to it, for example for what is still in progress.
- The five text colors are checked against the four surface colors in both themes. Every pair passes WCAG 2.2 AA, the lowest at 5.2 to 1.
- The figures are inline SVG and HTML, drawn for this page.
- The design until December 2026, with the route as a 3D scene in WebGL2, is in the history of this repository (commit `1d1dd6c`).

## Motion

- The aircraft glides along the route to the selected waypoint and a ring pulses around it. The chart shifts a little under a mouse pointer. The Pause button above the chart stops all three.
- The active connection in the platform figure flows, a line under the header follows the scroll position, and in browsers with view transitions the theme spreads from its button when it changes.
- With `prefers-reduced-motion` the chart starts paused and none of the above moves, apart from the line under the header, which only follows the scroll.

## Security

- A Content Security Policy of `default-src 'self'` is set in a meta tag. There is no inline JavaScript and there are no inline styles in the markup, and nothing is loaded from another origin. The only inline block is JSON-LD metadata, which browsers do not execute.
- `tools/check.sh` listens for policy violations while it clicks through every control, and fails if there is one.
- GitHub Pages cannot send custom response headers. `docs/_headers` keeps the full header set (CSP with `frame-ancestors`, HSTS, nosniff, referrer and permissions policy) for a host that supports it.
- The email address is assembled in the browser, so it is not in the page source as plain text.

## Checks

The tools need Python 3, Node 22 or newer and Google Chrome. They have no other dependencies.

```sh
# Preview under the same path as on GitHub Pages: http://localhost:8000/personal-site/
mkdir -p /tmp/site-root && ln -sfn "$PWD/docs" /tmp/site-root/personal-site
python3 -m http.server 8000 --directory /tmp/site-root

tools/check.sh http://localhost:8000/personal-site/
node tools/shot.mjs --url http://localhost:8000/personal-site/ --out shot.png --width 390 --height 844 --mobile --scheme dark
```

- `tools/check.sh` loads the page in both themes, with a saved theme, with reduced motion, and with `theme.js` or `site.js` blocked. It checks the 404 page and the layout at eleven widths from 320 to 1920 px. Then it runs `tools/interact.js`, which clicks every control and compares what the page shows with what it should show. Any console error or warning, failed request, sideways overflow or policy violation fails the run. It also saves a screenshot of the page with scripts off, to look at.
- `tools/shot.mjs` drives headless Chrome over the DevTools protocol. It takes screenshots at a given size and color scheme and reports console errors and failed requests.
- `404.html` uses absolute `/personal-site/` paths, because GitHub Pages serves it for a missing page at any depth. That is why the preview sits under that path.

Known limits:

- The checks run in headless Chrome. They do not replace a look at the page on a real phone.
- On a phone the lettering inside the chart is small. The six cards under it carry the same information at full size.

Mihai Pop, [github.com/metap00](https://github.com/metap00)
