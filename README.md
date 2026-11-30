# personal-site

Source of my personal site and online CV: https://metap00.github.io/personal-site/

## What it is

- One page of plain HTML and CSS with two small scripts. No framework, no build step, no trackers, no cookies, no third-party requests.
- Light and dark themes. The page follows the system setting, and the toggle in the header overrides it.
- It works without JavaScript. The scripts only add the theme toggle, assemble the email address and open the detail sections for printing.

## Layout of this repository

- `docs/` is what GitHub Pages serves (branch `main`, folder `/docs`).
  - `index.html`, `styles.css`, `theme.js`, `site.js`
  - `fonts/`: Archivo, variable, in latin and latin-ext subsets, with its license
  - `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `og.png`
  - `Mihai-Pop-CV.pdf` and `404.html`
- `tools/` holds the checks I run before pushing: `tokens.py` and `color.py` (color tokens and contrast) and `shot.mjs` (screenshots and page checks).

## Design notes

- One typeface, Archivo, in three registers: wide for identity, normal for prose, condensed with tabular figures for dates and counts.
- One accent color, the magenta course line of the route chart. It marks the route, link underlines and the focus ring. Ink and paper do the rest.
- The route chart and the three project figures are inline SVG and HTML, drawn for this page. The route has two drawings: tall for narrow screens and wide for desktop.
- Colors are defined in OKLCH in `tools/tokens.py`. It prints the CSS tokens and checks every text and background pair against WCAG 2.2 AA in both themes.
- Motion is limited to one moment: the route is drawn once on load. It is switched off under `prefers-reduced-motion`.

## Security

- A Content Security Policy of `default-src 'self'` is set in a meta tag. There is no inline JavaScript and there are no inline styles, and nothing is loaded from another origin. The only inline block is JSON-LD metadata, which browsers do not execute.
- GitHub Pages cannot send custom response headers. `docs/_headers` keeps the full header set (CSP with `frame-ancestors`, HSTS, nosniff, referrer and permissions policy) for a host that supports it.
- The email address is assembled in the browser, so it is not in the page source as plain text.

## Checks

```sh
python3 tools/tokens.py --check        # contrast of every color pair, both themes
python3 -m http.server 8000            # preview at http://localhost:8000/docs/
node tools/shot.mjs --url http://localhost:8000/docs/ --out shot.png --width 390 --height 844 --mobile --scheme dark
```

`tools/shot.mjs` drives headless Chrome over the DevTools protocol with no dependencies. It takes screenshots at a given size and color scheme and reports console errors and failed requests. `404.html` uses absolute `/personal-site/` paths, so it only renders fully on GitHub Pages.

## Licenses

Archivo is licensed under the SIL Open Font License 1.1, see `docs/fonts/OFL.txt`.

Mihai Pop, [github.com/metap00](https://github.com/metap00)
