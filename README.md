# StudioPanels

A web-based acoustic panel configurator: from finished dimensions to a bill of materials, cut plans and construction drawings.

*Leggi la documentazione in italiano: [README.it.md](README.it.md).*

![StudioPanels preview: the configurator with a 3D view of an acoustic panel](docs/preview.png)

## What it does

StudioPanels turns the dimensions of an acoustic panel into everything needed to build it. You configure the panel type, absorbent sheets, frame, fabric covering and mounting hardware; the app calculates the outer size, material quantities, wood and fabric cuts and construction drawings.

The interface runs entirely in the browser: no server, no build step, and no data sent online. **English is the default language; Italian is available from the language selector in the header or with `?lang=it` in the URL.** The choice is remembered in the browser.

## Features

- **Interactive preview** with three views: 3D, technical dimensions and sheet layout. Drag to rotate, Shift + drag to pan, scroll to zoom; the exploded view reveals the layers. Click a sheet to rotate or remove it.
- **Panel types**: wall, freestanding (with wooden feet) and cloud (with suspension).
- **Whole-sheet sizing**: sheets along the width and height, overlapping layers and sheet orientation, with per-sheet editing.
- **Frame and covering**: wood thickness, fabric overlap, frame joint (full uprights or full rails) and screws per corner.
- **Supports and mounting**: supports per panel, extra screws, foot dimensions and distance from the wall.
- **Materials list** with totals, purchase formats (boards, saw kerf, fabric roll), an optimized cut plan and CSV download.
- **Construction sheets** with to-scale drawings and dimensions in centimetres, plus a printable 3D summary.
- **Print / PDF**: A4 layout with the indicated scale (print at 100%).
- **Automatic saving** of the project in the browser's `localStorage`.

## Getting started

There is nothing to install. Open `index.html` in a browser:

```bash
open index.html          # macOS
```

Or serve it locally over HTTP:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Languages

| File | Purpose |
| --- | --- |
| `translations.js` | English and Italian dictionaries; all user-facing text lives here |
| `i18n.js` | Translation engine, `data-i18n` bindings and language switching |

All interface text, table headings, drawing captions, alerts and error messages are translated. Data keys (such as `wall` or `freestanding`) stay language-neutral, and projects saved before the translation are migrated automatically.

## Project structure

| File | Contents |
| --- | --- |
| `index.html` | Interface structure, forms and `data-i18n` bindings |
| `style.css` | Styles, responsive layout and print rules |
| `calcoli.js` | Data model, panel geometry and materials/cut calculations (`PanelMath`) |
| `disegni.js` | SVG drawing generation: dimensions, axonometrics and holes (`PanelDraw`) |
| `app.js` | App logic, 3D view rendering and state |
| `docs/preview.png`, `docs/preview-it.png` | Screenshots of the English and Italian interface |

The code is plain JavaScript (IIFEs, no framework). `calcoli.js` and `disegni.js` expose the `PanelMath` and `PanelDraw` APIs used by `app.js`.
