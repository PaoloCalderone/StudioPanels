# StudioPanels

A browser-based configurator that turns the finished dimensions of an acoustic panel into everything needed to build it: a materials list, optimized cut plans and construction drawings.

![StudioPanels preview: the configurator with a 3D view of an acoustic panel](docs/preview-english.png)

## Why it exists

Building acoustic panels means juggling sheet sizes, frame sections, fabric widths, screw positions and mounting hardware. Changing a finished dimension by a few centimetres normally means redoing every cut list and drawing by hand. StudioPanels keeps those numbers in one place: edit the panel and the bill of materials, the purchase formats and the printable construction sheets update together.

It runs entirely in the browser — no server, no build step, no data uploaded. Projects are saved locally in the browser. English is the default language; Italian is a complete alternative. [Documentazione italiana](README-italian.md).

## What it does

- **Interactive preview** with three views: 3D, technical dimensions and sheet layout. Drag to rotate, Shift + drag to pan, scroll to zoom; the exploded view separates the layers. Click a sheet to select it, then rotate it by 90° or remove it.
- **Three panel types**: wall (wall bracket set), freestanding (wooden feet) and cloud (ceiling suspension).
- **Whole-sheet sizing**: sheets along the width and height, overlapping layers, sheet orientation and per-sheet editing, with the frame added automatically around the core.
- **Frame and covering**: wood thickness, fabric overlap, frame joint (full uprights or full rails) and screws per corner.
- **Supports and mounting**: supports per panel, extra screws, foot dimensions and distance from the wall, with foot positions and screw holes included in the drawings.
- **Materials list**: totals for wood, fabric, screws and absorbent sheets; a purchase table with board lengths, saw kerf and usable fabric roll; an optimized cut plan for boards and fabric strips, including waste and leftover lengths.
- **Construction sheets**: to-scale SVG drawings with dimensions in centimetres, front/side/section views, hole and screw tables with reference-edge dimensions, and step-by-step assembly notes.
- **3D summary and printing**: a printable overview of every panel, plus an A4 print layout with the indicated scale (print at 100%).
- **CSV export** of the materials list and cut plan; **automatic saving** of the project in `localStorage`.

## Typical workflow

1. Pick a panel type and set the number of sheets, layers and orientation, or adjust individual sheets in the 3D view.
2. Set the frame, fabric and mounting values; watch the preview and the fabric-width limit alert.
3. Read the materials list, choose purchase formats and download the CSV.
4. Open the construction sheets for the drawings and assembly steps, then print or export to PDF.

## Getting started

There is nothing to install. Open `index.html` in a browser:

```bash
open index.html
```

Or serve it locally over HTTP:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Languages

English is the default. Switch to Italian from the selector in the header, or open `?lang=it`. The choice is remembered. All interface text, table headings, drawing captions, alerts and error messages live in `translations.js`; `language.js` applies them and re-renders the app on change. Data keys stay language-neutral, and projects saved before the translation are migrated automatically.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Interface                                 |
| `styles.css` | Styles, responsive layout and print rules |
| `configurator.js` | App logic, 3D view rendering and project state |
| `panel-calculations.js` | Data model, panel geometry, materials and cut calculations (`PanelMath`) |
| `panel-drawings.js` | SVG drawing generation: dimensions, axonometrics and holes (`PanelDraw`) |
| `language.js` | Translation engine, locale selection and re-rendering |
| `translations.js` | English and Italian dictionaries |
| `favicon.svg`, `favicon.png`, `favicon.ico` | Browser tab icon (scalable SVG with PNG/ICO fallbacks) |
| `docs/` | Screenshots of both locales |

The code is plain JavaScript (IIFEs, no framework). `panel-calculations.js` and `panel-drawings.js` expose the `PanelMath` and `PanelDraw` APIs used by `configurator.js`.
