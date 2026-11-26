# StudioPanels

Configuratore web per pannelli acustici: dalle misure finali alla distinta materiali, ai piani di taglio e alle schede di costruzione.

*Read the English documentation: [README.md](README.md).*

![Anteprima di StudioPanels: configuratore con vista 3D di un pannello acustico](docs/preview-it.png)

## Cosa fa

StudioPanels trasforma le misure di un pannello acustico in tutto ciò che serve per costruirlo. Si configurano tipo di pannello, lastre assorbenti, telaio, rivestimento in stoffa e sistemi di montaggio; l'app calcola automaticamente ingombri, quantità di materiale, tagli di legno e stoffa e genera le quote di costruzione.

L'interfaccia funziona interamente nel browser: nessun server, nessun build step e nessun dato inviato online. **L'inglese è la lingua predefinita; l'italiano è selezionabile dal menu in alto o con `?lang=it` nell'URL.** La scelta viene ricordata dal browser.

## Funzionalità

- **Anteprima interattiva** con tre viste: 3D, quote tecniche e disposizione delle lastre. Trascina per ruotare, Maiusc + trascina per spostare, scorri per zoomare; la vista esplosa mostra gli strati. Clicca una lastra per ruotarla o rimuoverla.
- **Tipologie di pannello**: parete, autoportante (con piedi in legno) e cloud (con sospensione).
- **Dimensionamento a lastre intere**: lastre sulla base e in altezza, strati sovrapposti, orientamento e modifica delle singole lastre.
- **Telaio e rivestimento**: spessore del legno, risvolto della stoffa, giunto del telaio (montanti o traverse intere) e viti per angolo.
- **Supporti e montaggio**: supporti per pannello, viti extra, dimensioni dei piedi e distacco da parete.
- **Distinta materiali** con riepilogo, formati di acquisto (tavole, lama di taglio, rotolo), piano di taglio ottimizzato e download CSV.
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

## Lingue

| File | Contenuto |
| --- | --- |
| `translations.js` | Dizionari inglese e italiano: tutto il testo visibile è qui |
| `i18n.js` | Motore di traduzione, attributi `data-i18n` e cambio lingua |

Tutti i testi dell'interfaccia, le intestazioni delle tabelle, le diciture dei disegni, gli avvisi e i messaggi di errore sono tradotti. Le chiavi di dati (come `wall` o `freestanding`) restano indipendenti dalla lingua e i progetti salvati prima della traduzione vengono migrati automaticamente.

## Struttura del progetto

| File | Contenuto |
| --- | --- |
| `index.html` | Struttura dell'interfaccia, form e attributi `data-i18n` |
| `style.css` | Stili, layout responsive e regole di stampa |
| `calcoli.js` | Modello dati, geometria e calcoli (`PanelMath`) |
| `disegni.js` | Disegni SVG: quote, assonometrie, fori (`PanelDraw`) |
| `app.js` | Logica dell'app, vista 3D e gestione dello stato |
| `docs/preview.png`, `docs/preview-it.png` | Screenshot dell'interfaccia in inglese e italiano |

Il codice è JavaScript nativo (IIFE, senza framework): `calcoli.js` e `disegni.js` espongono le API `PanelMath` e `PanelDraw`, usate da `app.js`.
