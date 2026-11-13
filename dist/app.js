(function () {
  "use strict";

  const { types, defaultStock, panel, restorePanel, panelDimensions, editEdge, rotateTile, removeTile, derive, summarize } = PanelMath;
  const { technical, perspective, absorption } = PanelDraw;
  const el = id => document.getElementById(id);
  const format = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 });
  const f = n => format.format(n);
  const safe = str => String(str).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const defaultGroup = type => ({ ...panel(type), name: types[type].label });
  const key = "configuratore-pannelli-v1";
  let project = { name: "", panels: [defaultGroup("parete")], stock: { ...defaultStock }, selected: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.panels?.length) {
      project = {
        ...project, ...saved,
        panels: saved.panels.map(p => restorePanel(p, defaultStock)),
        stock: {
          ...defaultStock, ...saved.stock,
          sheetWidth: defaultStock.sheetWidth, sheetHeight: defaultStock.sheetHeight, sheetDepth: defaultStock.sheetDepth,
        },
      };
    }
  } catch { /* The page works with browser storage disabled. */ }
  const panelFields = [...document.querySelectorAll("[data-panel]")];
  const stockFields = [...document.querySelectorAll("[data-stock]")];
  const projectName = el("project");
  let view = "3d";
  let addedOrientation = "upright";
  let selectedTile = null;
  let data = null;
  let csvRows = [];

  const dimension = p => `${f(p.width)} × ${f(p.height)} × ${f(p.depth)}`;
  const centimetres = (...values) => values.map(value => f(value / 10)).join(" × ") + " cm";
  const group = p => p.name.trim() || types[p.type].label;

  function save() {
    try { localStorage.setItem(key, JSON.stringify(project)); } catch { /* Local storage is optional. */ }
  }

  function syncFields() {
    projectName.value = project.name;
    const p = project.panels[project.selected];
    for (const input of [...panelFields, ...stockFields]) {
      const value = input.dataset.panel ? p[input.dataset.panel] : project.stock[input.dataset.stock];
      if (input.type === "checkbox") input.checked = value;
      else input.value = value;
    }
    el("module-row-label").firstElementChild.textContent = p.type === "cloud" ? "Lastre in lunghezza" : "Lastre in altezza";
    el("uniform-grid").hidden = Boolean(p.tiles);
    el("feet").hidden = p.type !== "autoportante";
    el("remove").disabled = project.panels.length === 1;
    for (const button of el("types").children) button.setAttribute("aria-pressed", button.dataset.type === p.type);
  }

  function list() {
    el("panel-list").innerHTML = project.panels.map((p, i) =>
      `<button type="button" data-index="${i}" aria-pressed="${i === project.selected}">
        <span><strong>${safe(group(p))}</strong><small>${dimension(panelDimensions(p, project.stock))} mm</small></span><span class="quantity">× ${f(p.quantity)}</span>
      </button>`).join("");
    el("add").disabled = el("duplicate").disabled = project.panels.length >= 40;
  }

  function draw() {
    const selected = project.panels[project.selected];
    const p = panelDimensions(selected, project.stock);
    const details = data?.entries[project.selected]?.data;
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    const sideways = addedOrientation === "sideways";
    const widthStep = sideways ? sheetHeight : sheetWidth;
    const heightStep = sideways ? sheetWidth : sheetHeight;
    const feet = p.type === "autoportante" && p.supports > 0;
    const controls = [
      ["top", "Sopra", heightStep], ["left", "Sinistra", widthStep],
      ["right", "Destra", widthStep], ["bottom", "Sotto", heightStep],
    ].map(([axis, label, step]) => ({
      axis, label, step: f(step / 10),
      canAdd: Boolean(editEdge(selected, project.stock, axis, 1, addedOrientation)),
      canRemove: Boolean(editEdge(selected, project.stock, axis, -1, addedOrientation)),
    }));
    controls.push({
      axis: "stack", label: "Strati", step: f(sheetDepth / 10), value: p.stack, canRemove: p.stack > 1,
      canAdd: p.stack < 12 && (!feet || p.footLength > p.depth + sheetDepth + p.wallGap),
    });
    const active = document.activeElement?.closest("#preview button[data-axis]");
    const previousAxis = active?.dataset.axis;
    const previousChange = active?.dataset.change;
    for (const id of ["view-controls", "rotation-controls", "edit-hint", "edit-message", "tile-controls"]) el(id).hidden = view !== "3d";
    const tile = details?.absorption.tiles[selectedTile];
    const rotated = tile && rotateTile(selected, project.stock, selectedTile);
    const removed = tile && removeTile(selected, project.stock, selectedTile);
    el("rotate-tile").disabled = !rotated;
    el("remove-tile").disabled = !removed;
    el("tile-selection").textContent = tile
      ? `Lastra ${selectedTile + 1} · ${centimetres(tile.width, tile.height)}`
      : "Seleziona una lastra nel 3D.";
    let rotationNote = "";
    if (tile && !rotated) rotationNote = "Qui la rotazione lascerebbe un vuoto o sovrapporrebbe le lastre.";
    if (rotated && rotated.tiles.length > details.perLayer) rotationNote = "La rotazione aggiungerà una lastra per completare il rettangolo.";
    if (rotated && rotated.tiles.length === details.perLayer && details.perLayer > 1) {
      rotationNote = "Anche la lastra adiacente ruoterà per riempire lo stesso spazio.";
    }
    el("tile-rotation-note").textContent = rotationNote;
    el("tile-removal-note").textContent = tile && !removed && details.perLayer > 1
      ? "Puoi togliere una lastra quando il contorno rimanente è rettangolare." : "";
    let graphic = "<p>Correggi i dati per vedere l’anteprima.</p>";
    if (details) {
      if (view === "fill") graphic = absorption(p, details);
      else if (view === "technical") graphic = technical(p, details);
      else graphic = perspective(p, details, Number(el("rotation").value), el("exploded").checked, controls, selectedTile);
    }
    el("preview").innerHTML = graphic;
    if (previousAxis) {
      const selector = `button[data-axis="${previousAxis}"]`;
      const next = el("preview").querySelector(`${selector}[data-change="${previousChange}"]:enabled`)
        ?? el("preview").querySelector(`${selector}:enabled`);
      next?.focus({ preventScroll: true });
    }
    el("preview-title").textContent = view === "fill" ? "Lastre nel telaio" : "Anteprima pannello";
    el("preview-exterior").textContent = centimetres(p.width, p.height, p.depth);
    el("preview-sheet").textContent = centimetres(sheetWidth, sheetHeight, sheetDepth);
    el("preview-pattern").textContent = details
      ? `${f(details.perLayer)} per strato × ${f(details.layers)} ${details.layers === 1 ? "strato" : "strati"} · ${f(details.sheets)} per pannello` : "";
    el("preview-reinforcement").textContent = p.braces.length
      ? `${f(p.braces.length)} ${p.braces.length === 1 ? "rinforzo" : "rinforzi"} da 120 cm${p.carriers.length ? ` · ${f(p.carriers.length)} ${p.carriers.length === 1 ? "corrente posteriore" : "correnti posteriori"}` : ""}` : "";
    el("preview-reinforcement").hidden = !p.braces.length;
    el("reinforcement-legend").hidden = !p.braces.length;
    el("carrier-legend").hidden = !p.carriers.length;
    el("fill-legend").hidden = view !== "fill" || !details;
  }

  function table(title, headers, rows, note = "") {
    return `<h3>${title}</h3><div class="table-scroll"><table>
      <thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${safe(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div>${note ? `<p class="hint table-note">${safe(note)}</p>` : ""}`;
  }

  function drawResults() {
    const { count, faceArea, wood, fabric, sheets, frameScrews, braceScrews, supportScrews, supports, entries } = data;
    const { stock } = project;
    const issues = [
      ...wood.flatMap(profile => profile.oversize.length
        ? [`${profile.oversize.length} pezzi in sezione ${profile.key} mm superano la lunghezza delle tavole. Aumenta la misura commerciale per completare il conteggio.`] : []),
      ...(fabric.oversize.length ? [`${fabric.oversize.length} tagli di stoffa non passano nel rotolo. Serve una larghezza utile maggiore o un rivestimento a teli separati.`] : []),
    ];
    const woodTotal = wood.reduce((sum, profile) => sum + profile.bars.length, 0);
    const woodIncomplete = wood.some(profile => profile.oversize.length);
    el("summary").textContent = `${f(count)} ${count === 1 ? "pannello" : "pannelli"} · ${f(faceArea)} m² di superficie frontale`;
    const stats = [
      ["Legno", woodIncomplete ? "Da verificare" : `${f(woodTotal)} tavole`, "Per sezioni distinte"],
      ["Stoffa", fabric.oversize.length ? "Da verificare" : `${f(fabric.purchase)} m`, "Metri lineari sul rotolo"],
      ["Viti", `${f(frameScrews + braceScrews + supportScrews)} pz`, "Telaio, rinforzi e supporti"],
      ["Assorbente", `${f(sheets)} lastre`, "Stima per strati"],
    ];
    el("totals").innerHTML = stats.map(([label, value, detail]) =>
      `<div class="card stat"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`).join("");
    const purchase = [
      ...wood.map(({ key, bars, net, oversize }) => [
        "Legno", `Sezione ${key} mm · tavola ${f(stock.board)} mm`,
        oversize.length ? "Da verificare" : `${f(bars.length)} pz`,
        `${f(net / 1000)} m netti${oversize.length ? ` · ${f(oversize.length)} tagli fuori misura` : ""}`,
      ]),
      ["Stoffa", `Rotolo utile ${f(stock.roll)} mm`, fabric.oversize.length ? "Da verificare" : `${f(fabric.purchase)} m lineari`, `${f(fabric.area)} m² netti · margine ${f(stock.waste)}%`],
      ["Assorbente", `${f(stock.sheetWidth)} × ${f(stock.sheetHeight)} × ${f(stock.sheetDepth)} mm`, `${f(sheets)} lastre`, "Lastre intere, conteggiate per strato"],
      ["Viti telaio", "Totale angoli", `${f(frameScrews)} pz`, "Misura da abbinare al giunto e al legno"],
      ...(braceScrews ? [["Viti rinforzi", "4 per rinforzo o corrente", `${f(braceScrews)} pz`, "Due per estremità, dall’esterno"]] : []),
      ["Viti supporti", "Viti extra, esclusa la viteria dei kit", `${f(supportScrews)} pz`, "Valore impostato per ciascun gruppo"],
      ...Object.keys(types).filter(type => supports[type]).map(type => [
        "Supporti", types[type].support, `${f(supports[type])} pz`, type === "autoportante" ? "Piedi già inclusi nei tagli del legno" : "Ferramenta da scegliere per la posa",
      ]),
    ];
    const cuts = entries.flatMap(({ p, data: details }) => [
      ...details.cuts.map(c => [group(p), c.name, `${f(c.length)} × ${f(c.width)} × ${f(c.thickness)}`, f(c.count), f(c.count * p.quantity)]),
      ...details.fabric.map(c => [group(p), `Stoffa · ${c.name}`, `${f(c.width)} × ${f(c.height)}`, "1", f(p.quantity)]),
      [group(p), "Assorbente · lastra intera", `${f(stock.sheetWidth)} × ${f(stock.sheetHeight)} × ${f(stock.sheetDepth)}`,
        f(details.sheets), f(details.sheets * p.quantity)],
    ]);
    const purchaseHead = ["Materiale", "Formato / voce", "Da acquistare", "Note"];
    const cutHead = ["Gruppo", "Pezzo", "Misure (mm)", "Per pannello", "Totale"];
    el("purchase").innerHTML = (issues.length ? `<div class="warnings">${issues.map(issue=>`<p>${safe(issue)}</p>`).join("")}</div>` : "")
      + table("Lista acquisti", purchaseHead, purchase, "I conteggi commerciali del legno e della stoffa derivano dal piano di taglio proposto.");
    el("cuts").innerHTML = table("Tagli per gruppo", cutHead, cuts);
    const plan = wood.flatMap(profile => profile.bars.map((bar, i) => [
      `${profile.key} · ${i + 1}`, bar.cuts.map(f).join(" + "), `${f(bar.left)} mm`,
    ]));
    const rolls = fabric.rows.map((row, i) => [
      `${i + 1}`, row.cuts.map(c => `${f(c.across)} × ${f(c.along)}`).join(" + "), `${f(row.length)} mm`,
    ]);
    el("cut-plan").innerHTML = `<summary>Piano di taglio per tavole e rotolo</summary>`
      + table("Tavole", ["Sezione / tavola", "Lunghezze (mm)", "Residuo"], plan, `Lama da ${f(stock.kerf)} mm. Rifilatura delle estremità da sottrarre al formato utile.`)
      + table("Fasce sul rotolo", ["Fascia", "Tagli trasversale × lungo (mm)", "Lunghezza fascia"], rolls);
    csvRows = [["Progetto", project.name || "Pannelli acustici"], [], purchaseHead, ...purchase, [], cutHead, ...cuts,
      [], ["Piano tavole", "Lunghezze (mm)", "Residuo"], ...plan, [], ["Piano rotolo", "Tagli (mm)", "Lunghezza fascia"], ...rolls];
    el("guides").innerHTML = entries.map(({ p, data: details }) => guide(p, details)).join("");
  }

  function guide(p, details) {
    const [uprights, rails] = details.cuts;
    const wrap = details.fabric[0];
    const fixing = p.type === "autoportante"
      ? `Prepara ${f(p.supports)} piedi da ${f(p.footLength)} × ${f(p.footWidth)} × ${f(p.footThickness)} mm. Il telaio resta a ${f(p.wallGap)} mm dalla parete, con i piedi misurati dalla parete. Verifica la stabilità del pannello finito.`
      : p.type === "cloud"
      ? `Prevedi ${f(p.supports)} punti di sospensione. Fai verificare portata, ancoraggi e supporto del soffitto in base al peso effettivo prima della posa.`
      : `Prevedi ${f(p.supports)} staffe. Abbina il sistema di fissaggio alla parete e al peso effettivo del pannello.`;
    const steps = [
      ["Taglia il telaio", `Prepara 2 montanti da ${f(uprights.length)} mm e 2 traverse da ${f(rails.length)} mm. La sezione è ${f(p.depth)} × ${f(p.thickness)} mm.`],
      ["Assembla in squadra", `Tieni interi ${p.join === "vertical" ? "i montanti" : "le traverse"} e inserisci gli altri due pezzi fra loro. Controlla le diagonali e assembla con ${f(p.cornerScrews)} viti per angolo.`],
      ["Riempi il vano", `Disponi le lastre intere in un vano da ${f(details.innerWidth)} × ${f(details.innerHeight)} × ${f(p.fillDepth)} mm. Segui lo schema con ${f(details.perLayer)} lastre per strato e ${f(details.layers)} ${details.layers === 1 ? "strato" : "strati"}.`],
      ...(p.braces.length ? [["Fissa i rinforzi sul retro", `Installa ${f(p.braces.length)} rinforzi da 1200 × ${f(p.braceWidth)} × ${f(p.thickness)} mm nei giunti segnati in arancione. Fissa ogni pezzo con 4 viti dall’esterno, due a ogni estremità.${p.carriers.length ? " Nei punti interni fissa il rinforzo ai correnti posteriori in blu. Fissa ciascun corrente alla cornice con due viti a ogni estremità." : ""}${p.carriers.some(piece => piece.axis === "x") && p.carriers.some(piece => piece.axis === "y") ? " Agli incroci dei correnti usa incastri a mezzo legno per mantenerli sullo stesso piano." : ""}`]] : []),
      ["Rivesti il pannello", `Taglia il telo da ${f(wrap.width)} × ${f(wrap.height)} mm. Tendi il tessuto sul fronte e fissalo sul retro con un risvolto di ${f(p.wrap)} mm.${p.back ? ` Aggiungi il telo posteriore da ${f(p.width)} × ${f(p.height)} mm.` : ""}`],
      ["Prepara il montaggio", p.supports ? fixing : "I supporti sono da definire. Imposta il numero nel gruppo per includerli nella distinta."],
    ];
    return `<article class="card guide"><div class="guide-header"><h3>${safe(group(p))}</h3>
      <p>${types[p.type].label} · ${dimension(p)} mm · ${f(p.quantity)} pz</p></div>
      <div class="guide-grid"><div class="guide-drawings"><div class="drawing">${technical(p, details)}</div><div class="drawing">${absorption(p, details)}</div></div>
      <ol>${steps.map(([name,text])=>`<li><strong>${name}</strong><p>${safe(text)}</p></li>`).join("")}</ol></div></article>`;
  }

  function refresh() {
    el("edit-message").textContent = "";
    const selected = project.panels[project.selected];
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    el("module-info").textContent = `Lastra ${centimetres(sheetWidth, sheetHeight, sheetDepth)} · Il telaio aggiunge ${f(2 * selected.thickness)} mm a larghezza e ${selected.type === "cloud" ? "lunghezza" : "altezza"}.`;
    list();
    el("print-title").textContent = project.name ? `Pannelli acustici · ${project.name}` : "Pannelli acustici";
    try {
      data = summarize(project.panels, project.stock);
      el("error").hidden = true;
      el("results").hidden = false;
      el("print").disabled = false;
      drawResults();
    } catch (error) {
      data = null;
      el("error").textContent = error.message;
      el("error").hidden = false;
      el("results").hidden = true;
      el("print").disabled = true;
    }
    draw();
    save();
  }

  el("types").innerHTML = Object.entries(types).map(([value, spec]) =>
    `<button type="button" data-type="${value}">${spec.label}</button>`).join("");
  el("types").addEventListener("click", event => {
    const button = event.target.closest("button[data-type]");
    if (!button) return;
    const current = project.panels[project.selected], type = button.dataset.type;
    if (type === current.type) return;
    const defaults = defaultGroup(type);
    project.panels[project.selected] = {
      ...current, type, supports: defaults.supports, supportScrews: defaults.supportScrews,
      name: current.name === types[current.type].label ? defaults.name : current.name,
    };
    syncFields();
    refresh();
  });

  el("panel-list").addEventListener("click", event => {
    const button = event.target.closest("button[data-index]");
    if (!button) return;
    project.selected = Number(button.dataset.index);
    selectedTile = null;
    syncFields();
    refresh();
    el("panel-list").querySelector(`[data-index="${project.selected}"]`).focus();
  });

  for (const [id, action] of Object.entries({
    add() { project.panels.push(defaultGroup("parete")); project.selected = project.panels.length - 1; },
    duplicate() {
      const original = project.panels[project.selected];
      project.panels.push({ ...original, name: `${group(original).slice(0, 92)} copia` });
      project.selected = project.panels.length - 1;
    },
    remove() { project.panels.splice(project.selected, 1); project.selected = Math.min(project.selected, project.panels.length - 1); },
  })) el(id).addEventListener("click", () => {
    action();
    selectedTile = null;
    syncFields();
    refresh();
  });

  for (const field of [...panelFields, ...stockFields]) {
    field.addEventListener("input", () => {
      const target = field.dataset.panel ? project.panels[project.selected] : project.stock;
      const property = field.dataset.panel ?? field.dataset.stock;
      if (field.type === "number" && (field.value === "" || !field.validity.valid)) {
        field.setAttribute("aria-invalid", "true");
        el("error").textContent = `Inserisci un numero intero da ${field.min} a ${field.max}.`;
        el("error").hidden = false;
        el("results").hidden = true;
        el("print").disabled = true;
        return;
      }
      field.removeAttribute("aria-invalid");
      target[property] = field.type === "number" ? field.valueAsNumber : field.type === "checkbox" ? field.checked : field.value;
      if (["columns", "rows", "orientation"].includes(property)) selectedTile = null;
      refresh();
    });
    field.addEventListener("blur", () => {
      if (!field.hasAttribute("aria-invalid")) return;
      field.removeAttribute("aria-invalid");
      syncFields();
      refresh();
    });
  }
  el("panel-form").addEventListener("submit", event => event.preventDefault());
  projectName.addEventListener("input", () => {
    project.name = projectName.value;
    refresh();
  });

  for (const button of document.querySelectorAll("[data-view]")) button.addEventListener("click", () => {
    view = button.dataset.view;
    for (const other of document.querySelectorAll("[data-view]")) other.setAttribute("aria-pressed", other === button);
    draw();
  });
  el("preview").addEventListener("click", event => {
    const tile = event.target.closest("[data-tile]");
    if (tile) {
      selectTile(Number(tile.dataset.tile));
      return;
    }
    const button = event.target.closest("button[data-axis]");
    if (!button || button.disabled) {
      if (selectedTile !== null) selectTile(null);
      return;
    }
    const p = project.panels[project.selected];
    const { axis, change } = button.dataset;
    const delta = Number(change);
    const edited = axis === "stack" ? { ...p, stack: p.stack + delta }
      : editEdge(p, project.stock, axis, delta, addedOrientation);
    if (!edited) return;
    try {
      derive(panelDimensions(edited, project.stock));
    } catch (error) {
      el("edit-message").textContent = error.message;
      return;
    }
    project.panels[project.selected] = edited;
    if (axis !== "stack") selectedTile = null;
    syncFields();
    refresh();
  });
  function selectTile(index, focus = false) {
    selectedTile = index;
    draw();
    if (focus) el("preview").querySelector(`[data-tile="${index}"][tabindex]`)?.focus({ preventScroll: true });
  }

  el("preview").addEventListener("keydown", event => {
    const tile = event.target.closest("[data-tile]");
    if (!tile || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    selectTile(Number(tile.dataset.tile), true);
  });
  for (const [id, edit] of [["rotate-tile", rotateTile], ["remove-tile", removeTile]]) {
    el(id).addEventListener("click", () => {
      const edited = edit(project.panels[project.selected], project.stock, selectedTile);
      if (!edited) return;
      try {
        derive(panelDimensions(edited, project.stock));
      } catch (error) {
        el("edit-message").textContent = error.message;
        return;
      }
      project.panels[project.selected] = edited;
      if (id === "remove-tile") selectedTile = edited.tiles.length === 1 ? 0 : null;
      syncFields();
      refresh();
      if (id === "remove-tile" && selectedTile === 0) el("rotate-tile").focus({ preventScroll: true });
    });
  }
  el("added-orientation").addEventListener("change", event => {
    addedOrientation = event.target.value;
    el("edit-message").textContent = "";
    draw();
  });
  for (const id of ["rotation", "exploded"]) el(id).addEventListener("input", draw);
  el("print").addEventListener("click", () => window.print());

  el("csv").addEventListener("click", () => {
    const encode = item => {
      const str = String(item);
      const cell = /^[=\-+@\t\r]/.test(str.trimStart()) ? `'${str}` : str;
      return `"${cell.replace(/"/g, '""')}"`;
    };
    const csv = csvRows.map(row => row.map(encode).join(";")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    link.download = "distinta-pannelli.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  });

  syncFields();
  refresh();
})();
