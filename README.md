# StudioPanels

Configuratore web per pannelli acustici: dalle misure finali alla distinta materiali, ai piani di taglio e alle schede di costruzione.

*Web-based acoustic panel configurator — from finished dimensions to a bill of materials, cut plans and construction drawings.*

![Anteprima di StudioPanels: configuratore con vista 3D di un pannello acustico](docs/preview.png)

## Cosa fa

StudioPanels trasforma le misure di un pannello acustico in tutto ciò che serve per costruirlo. Si configurano tipo di pannello, lastre assorbenti, telaio, rivestimento in stoffa e sistemi di montaggio; l'app calcola automaticamente ingombri, quantità di materiale, tagli di legno e stoffa e genera le quote di costruzione.

L'interfaccia è in italiano e funziona interamente nel browser: nessun server, nessun build step e nessun dato inviato online.

## Funzionalità

- **Anteprima interattiva** con tre viste: 3D, quote tecniche e disposizione delle lastre. Trascina per ruotare, Maiusc + trascina per spostare, scorri per zoomare; la vista esplosa mostra gli strati.
- **Tipologie di pannello**: parete, autoportante (con piedi in legno) e cloud (con sospensione).
- **Dimensionamento a lastre intere**: lastre sulla base e in altezza, strati sovrapposti e orientamento; modifica delle singole lastre (rotazione di 90° e rimozione).
- **Telaio e rivestimento**: spessore del legno, risvolto della stoffa, giunto del telaio (montanti o traverse intere) e viti per angolo.
- **Supporti e montaggio**: supporti per pannello, viti extra, dimensioni dei piedi e distacco da parete.
- **Distinta materiali** con riepilogo, formati di acquisto (tavole, lama di taglio, rotolo di stoffa), piano di taglio ottimizzato e download CSV.
- **Schede di costruzione** con disegni in scala e quote in centimetri, più un riepilogo 3D stampabile.
- **Stampa / PDF**: layout A4 con scala indicata (stampare al 100%).
- **Salvataggio automatico** del progetto nel `localStorage` del browser.

## Avvio

Non ci sono dipendenze da installare. Apri semplicemente `index.html` nel browser:

```bash
open index.html          # macOS
```

In alternativa, se preferisci servirlo via HTTP locale:

```bash
python3 -m http.server 8000
# poi apri http://localhost:8000
```

## Struttura del progetto

| File | Contenuto |
| --- | --- |
| `index.html` | Struttura dell'interfaccia e dei form |
| `style.css` | Stili, layout responsive e regole di stampa |
| `calcoli.js` | Modello dati, geometria del pannello e calcoli di distinta/tagli |
| `disegni.js` | Generazione dei disegni SVG (quote, assonometrie, fori) |
| `app.js` | Logica dell'app, rendering della vista 3D e gestione dello stato |
| `docs/preview.png` | Screenshot dell'interfaccia |

Il codice è JavaScript nativo (IIFE, senza framework): `calcoli.js` e `disegni.js` espongono rispettivamente le API `PanelMath` e `PanelDraw`, usate da `app.js`.
