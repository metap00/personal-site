# personal-site

Source of my personal site and online CV: https://metap00.github.io/personal-site/

## What it is

- One page of plain HTML and CSS with three scripts. No framework, no libraries, no build step, no trackers, no cookies, no third-party requests.
- The route chart at the top is a 3D scene drawn with WebGL2, written by hand in one file.
- Light and dark themes. The page follows the system setting, and the toggle in the header overrides it.
- It works without JavaScript and without WebGL. The route is then a flat chart, and the email address is written out in words.

## Layout of this repository

- `docs/` is what GitHub Pages serves (branch `main`, folder `/docs`).
  - `index.html` and `styles.css`
  - `theme.js` runs before the first paint: saved theme, and whether the 3D route can run here
  - `site.js`: email address, theme toggle, figures and section rules that draw in, printing
  - `scene.js`: the 3D route
  - `fonts/`: Archivo, variable, in latin and latin-ext subsets, with its license
  - `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `og.png`
  - `Mihai-Pop-CV.pdf` and `404.html`
- `tools/` holds the checks I run before pushing, described under Checks.

## Design notes

- One typeface, Archivo, in three registers: wide for identity, normal for prose, condensed with tabular figures for dates and counts.
- One accent color, the course line: teal on light paper, mint on dark. It marks the route, link underlines and the focus ring. Ink and paper do the rest.
- Colors are defined in OKLCH in `tools/tokens.py`. It prints the CSS tokens and checks every text and background pair against WCAG 2.2 AA in both themes. The file also keeps the nine palettes I tried before choosing this one.
- The three project figures are inline SVG and HTML, drawn for this page.

## The 3D route

- Terrain with contour lines, the route with its six waypoints, and an aircraft at today's position. The scene reads its colors from the CSS tokens, so both themes use the same code.
- The waypoint labels are real text: an ordered list in the page, placed over the scene. A screen reader gets the route as a list.
- If WebGL2 is missing or anything fails while the scene starts or runs, the page shows the flat SVG chart instead. `tools/regress.sh` checks each of those paths.
- Label positions are chosen for the resting view, with room for the slow drift, so labels do not hop while the scene moves. When two labels would collide, the less important one steps back and its marker stays.

## Motion

- The scene plays a short intro once, then drifts slowly. It can be paused, turned with two buttons or by dragging, and it comes to rest after a minute without input.
- Below the route, lines move and text does not. A course line under the header follows the scroll position, the rule above each section draws in once, and project figures tilt a little as they enter and leave the screen.
- With `prefers-reduced-motion` the scene starts paused and without its intro, and the motion below the route is switched off.

## Security

- A Content Security Policy of `default-src 'self'` is set in a meta tag. There is no inline JavaScript and there are no inline styles in the markup, and nothing is loaded from another origin. The only inline block is JSON-LD metadata, which browsers do not execute.
- GitHub Pages cannot send custom response headers. `docs/_headers` keeps the full header set (CSP with `frame-ancestors`, HSTS, nosniff, referrer and permissions policy) for a host that supports it.
- The email address is assembled in the browser, so it is not in the page source as plain text.

## Checks

The tools need Python 3, Node 22 or newer and Google Chrome. They have no other dependencies.

```sh
python3 tools/tokens.py --check        # contrast of every color pair, both themes

# Preview under the same path as on GitHub Pages: http://localhost:8000/personal-site/
mkdir -p /tmp/site-root && ln -sfn "$PWD/docs" /tmp/site-root/personal-site
python3 -m http.server 8000 --directory /tmp/site-root

node tools/shot.mjs --url http://localhost:8000/personal-site/ --out shot.png --width 390 --height 844 --mobile --scheme dark
node tools/labels.mjs --url http://localhost:8000/personal-site/ --max-hidden 1 --from 360
tools/regress.sh http://localhost:8000/personal-site/
```

- `tools/shot.mjs` drives headless Chrome over the DevTools protocol. It takes screenshots at a given size and color scheme and reports console errors and failed requests.
- `tools/labels.mjs` turns the 3D route to every position its buttons can reach, at 29 screen widths from 320 to 1920 px, with the drift at both of its ends. It fails if two labels overlap or if a label comes within 2 px of the screen edge. With the options above it also fails if more than one label steps back on a screen of 360 px or wider. `--between 3` adds the angles in between, which a drag can reach.
- `tools/regress.sh` loads the page with WebGL2 missing, the context refused, a shader that does not compile, the context lost after start, `scene.js` or `site.js` blocked, and reduced motion. It also checks the 404 page and the layout at eleven widths.
- `404.html` uses absolute `/personal-site/` paths, because GitHub Pages serves it for a missing page at any depth. That is why the preview sits under that path.

Known limits:

- On screens narrower than 360 px, turning the view can hide up to three of the six labels. Their markers stay.
- The checks run in headless Chrome with software rendering. They do not measure the frame rate on a real phone.

## Licenses

Archivo is licensed under the SIL Open Font License 1.1, see `docs/fonts/OFL.txt`.

Mihai Pop, [github.com/metap00](https://github.com/metap00)
