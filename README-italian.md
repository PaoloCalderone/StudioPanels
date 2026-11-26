# StudioPanels

Configuratore web che trasforma le misure finali di un pannello acustico in tutto ciò che serve per costruirlo: distinta materiali, piani di taglio ottimizzati e schede di costruzione.

![Anteprima di StudioPanels: configuratore con vista 3D di un pannello acustico](docs/preview-italian.png)

## Perché esiste

Costruire pannelli acustici significa destreggiarsi tra formati delle lastre, sezioni del telaio, larghezza della stoffa, posizioni delle viti e sistemi di montaggio. Cambiare di pochi centimetri la misura finale di solito costringe a rifare a mano ogni lista di taglio e ogni disegno. StudioPanels tiene tutti quei numeri in un unico posto: modifichi il pannello e la distinta, i formati di acquisto e le schede di costruzione stampabili si aggiornano insieme.

Funziona interamente nel browser: nessun server, nessuna build, nessun dato inviato online. I progetti vengono salvati localmente nel browser. L'inglese è la lingua predefinita; l'italiano è una traduzione completa. [English documentation](README.md).

## Cosa fa

- **Anteprima interattiva** con tre viste: 3D, quote tecniche e disposizione delle lastre. Trascina per ruotare, Maiusc + trascina per spostare, scorri per zoomare; la vista esplosa separa gli strati. Clicca una lastra per selezionarla, poi ruotala di 90° o rimuovila.
- **Tre tipologie di pannello**: parete (set staffa a parete), autoportante (piedi in legno) e cloud (sospensione a soffitto).
- **Dimensionamento a lastre intere**: lastre sulla base e in altezza, strati sovrapposti, orientamento e modifica delle singole lastre, con il telaio aggiunto automaticamente attorno al nucleo.
- **Telaio e rivestimento**: spessore del legno, risvolto della stoffa, giunto del telaio (montanti o traverse intere) e viti per angolo.
- **Supporti e montaggio**: supporti per pannello, viti extra, dimensioni dei piedi e distacco da parete, con posizioni dei piedi e fori vite inclusi nei disegni.
- **Distinta materiali**: totali di legno, stoffa, viti e lastre assorbenti; tabella acquisti con lunghezze tavole, lama di taglio e larghezza utile del rotolo; piano di taglio ottimizzato per tavole e fasce di stoffa, con scarto e residui.
- **Schede di costruzione**: disegni SVG in scala con quote in centimetri, viste fronte/lato/sezione, tabelle di fori e viti con quote dal bordo di riferimento e note passo passo per l'assemblaggio.
- **Riepilogo 3D e stampa**: panoramica stampabile di tutti i pannelli e layout A4 con scala indicata (stampare al 100%) o esportazione PDF.
- **Esportazione CSV** della distinta e del piano di taglio; **salvataggio automatico** del progetto nel `localStorage`.

## Flusso tipico

1. Scegli la tipologia e imposta numero di lastre, strati e orientamento, oppure modifica le singole lastre nella vista 3D.
2. Imposta telaio, stoffa e montaggio; controlla l'anteprima e l'avviso sul limite della larghezza della stoffa.
3. Leggi la distinta, scegli i formati di acquisto e scarica il CSV.
4. Apri le schede di costruzione per disegni e passaggi di assemblaggio, poi stampa o esporta in PDF.

## Avvio

Non c'è nulla da installare. Apri `index.html` nel browser:

```bash
open index.html
```

In alternativa, servilo via HTTP locale:

```bash
python3 -m http.server 8000
# poi apri http://localhost:8000
```

## Lingue

L'inglese è predefinito. Passa all'italiano dal selettore nell'header oppure aprendo `?lang=it`. La scelta viene ricordata. Tutti i testi dell'interfaccia, le intestazioni delle tabelle, le diciture dei disegni, gli avvisi e i messaggi di errore sono in `translations.js`; `language.js` li applica e ridisegna l'app al cambio. Le chiavi dei dati restano indipendenti dalla lingua e i progetti salvati prima della traduzione vengono migrati automaticamente.

## Struttura del progetto

| File | Contenuto |
| --- | --- |
| `index.html` | Interfaccia                               |
| `styles.css` | Stili, layout responsive e regole di stampa |
| `configurator.js` | Logica dell'app, vista 3D e stato del progetto |
| `panel-calculations.js` | Modello dati, geometria, distinta e calcolo dei tagli (`PanelMath`) |
| `panel-drawings.js` | Disegni SVG: quote, assonometrie e fori (`PanelDraw`) |
| `language.js` | Motore di traduzione, selezione lingua e ridisegno |
| `translations.js` | Dizionari inglese e italiano |
| `favicon.svg`, `favicon.png`, `favicon.ico` | Icona della scheda del browser (SVG con fallback PNG/ICO) |
| `docs/` | Screenshot delle due versioni linguistiche |

Il codice è JavaScript nativo (IIFE, senza framework): `panel-calculations.js` e `panel-drawings.js` espongono le API `PanelMath` e `PanelDraw`, usate da `configurator.js`.
