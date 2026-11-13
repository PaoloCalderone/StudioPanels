(function () {
  "use strict";

  const { types, defaultStock, panel, restorePanel, panelDimensions, fitsFabricWidth, editEdge, rotateTile, removeTile, derive, summarize } = PanelMath;
  const { technical, perspective, absorption, drilling } = PanelDraw;
  const el = id => document.getElementById(id);
  const format = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 });
  const f = n => format.format(n);
  const safe = str => String(str).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const defaultGroup = panel;
  const key = "configuratore-pannelli-v1";
  let project = { name: "", panels: [defaultGroup("parete")], stock: { ...defaultStock }, selected: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved?.panels)) {
      project = {
        ...project, ...saved,
        panels: saved.panels.map(p => restorePanel(p, defaultStock)),
        stock: {
          ...defaultStock, ...saved.stock, waste: defaultStock.waste,
          roll: saved.stock?.roll === 1600 && !saved.fabricLimitVersion ? defaultStock.roll : saved.stock?.roll ?? defaultStock.roll,
          sheetWidth: defaultStock.sheetWidth, sheetHeight: defaultStock.sheetHeight, sheetDepth: defaultStock.sheetDepth,
        },
      };
    }
  } catch { /* The page works with browser storage disabled. */ }
  const panelFields = [...document.querySelectorAll("[data-panel]")];
  const stockFields = [...document.querySelectorAll("[data-stock]")];
  const projectName = el("project");
  let view = "3d";
  let zoom = 1;
  let selectedTile = null;
  let data = null;
  let csvRows = [];
  const compactPreview = matchMedia("(max-width: 850px)");
  if (compactPreview.matches) el("panel-form").querySelector("details").open = false;

  const dimension = p => `${f(p.width)} × ${f(p.height)} × ${f(p.depth)}`;
  const centimetres = (...values) => values.map(value => f(value / 10)).join(" × ") + " cm";
  const group = p => `${types[p.type].label} · ${dimension(p)} mm`;

  function showAlerts(error = "") {
    const alerts = el("alerts");
    alerts.hidden = !error;
    alerts.textContent = error;
  }

  function save() {
    try { localStorage.setItem(key, JSON.stringify({ ...project, fabricLimitVersion: 1 })); } catch { /* Local storage is optional. */ }
  }

  function fabricLimitMessage(p) {
    return `Il lato corto del telaio (${f(Math.min(p.width, p.height) / 10)} cm) supera la larghezza utile della stoffa (${f(project.stock.roll / 10)} cm).`;
  }

  function exceedsFabricLimit(before, after) {
    const stock = project.stock;
    return !fitsFabricWidth(after, stock) && (!before
      || after.width > before.width || after.height > before.height || after.depth > before.depth);
  }

  function syncFields() {
    projectName.value = project.name;
    const p = project.panels[project.selected];
    el("panel-form").hidden = !p;
    el("remove").disabled = !p;
    el("viewer").hidden = !p;
    if (!p) return;
    for (const input of [...panelFields, ...stockFields]) {
      const value = input.dataset.panel ? p[input.dataset.panel] : project.stock[input.dataset.stock];
      if (input.type === "checkbox") input.checked = value;
      else input.value = value;
    }
    el("preview-feet").querySelector("input").checked = p.feetEnabled && p.supports > 0;
    el("module-row-label").firstElementChild.textContent = p.type === "cloud" ? "Lastre in lunghezza" : "Lastre in altezza";
    el("uniform-grid").hidden = Boolean(p.tiles);
    const feetDisabled = p.type === "autoportante" && !p.feetEnabled;
    el("feet").hidden = p.type !== "autoportante" || feetDisabled;
    el("mounting-options").hidden = feetDisabled;
    el("preview-feet").hidden = p.type !== "autoportante";
    for (const button of document.querySelectorAll("[data-quantity]")) {
      button.disabled = button.dataset.quantity === "-1" ? p.quantity <= 1
        : p.quantity >= 200 || !fitsFabricWidth(panelDimensions(p, project.stock), project.stock);
    }
    for (const button of el("types").children) button.setAttribute("aria-pressed", button.dataset.type === p.type);
  }

  function list() {
    el("panel-list").innerHTML = project.panels.map((p, i) => {
      const dimensions = panelDimensions(p, project.stock);
      const label = `${types[p.type].label} ${i + 1}`;
      return `<div class="panel-row">
        <button type="button" data-index="${i}" aria-pressed="${i === project.selected}">
          <span><strong>${types[p.type].label}</strong><small>${dimension(dimensions)} mm</small></span>
        </button>
        <div class="row-quantity">
          <button type="button" data-row="${i}" data-delta="-1" aria-label="Riduci quantità ${label}" ${p.quantity <= 1 ? "disabled" : ""}>−</button>
          <span>${f(p.quantity)}</span>
          <button type="button" data-row="${i}" data-delta="1" aria-label="Aumenta quantità ${label}" ${p.quantity >= 200 || !fitsFabricWidth(dimensions, project.stock) ? "disabled" : ""}>+</button>
        </div></div>`;
    }).join("");
    if (!project.panels.length) el("panel-list").textContent = "Aggiungi un pannello per iniziare.";
    el("add").disabled = el("duplicate").disabled = project.panels.length >= 40;
  }

  function edgeAddition(panel, axis) {
    const stock = project.stock;
    const tile = data?.entries[project.selected]?.data.absorption.tiles[selectedTile];
    const preferred = tile ? (tile.width > tile.height ? "sideways" : "upright") : panel.orientation;
    const alternate = preferred === "sideways" ? "upright" : "sideways";
    let blocked = false;
    for (const orientation of [preferred, alternate]) {
      const candidate = editEdge(panel, stock, axis, 1, orientation);
      if (!candidate) continue;
      if (fitsFabricWidth(panelDimensions(candidate, stock), stock)) return { candidate, orientation, blocked: false };
      blocked = true;
    }
    return { blocked, orientation: preferred };
  }

  function renderZoom() {
    el("preview").querySelector(".model-geometry")?.setAttribute("transform",
      `translate(260 169) scale(${zoom}) translate(-260 -169)`);
    el("reset-zoom").hidden = view !== "3d" || zoom === 1;
  }

  function draw() {
    const selected = project.panels[project.selected];
    if (!selected) return;
    const p = panelDimensions(selected, project.stock);
    const details = data?.entries[project.selected]?.data;
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    const feet = p.type === "autoportante" && p.supports > 0;
    let blockedEdge = false;
    const controls = [
      ["top", "Sopra"], ["left", "Sinistra"], ["right", "Destra"], ["bottom", "Sotto"],
    ].map(([axis, label]) => {
      const { candidate, orientation, blocked } = edgeAddition(selected, axis);
      const horizontal = axis === "left" || axis === "right";
      const step = horizontal === (orientation === "sideways") ? sheetHeight : sheetWidth;
      blockedEdge ||= blocked;
      return { axis, label, step: f(step / 10), canAdd: Boolean(candidate),
        canRemove: Boolean(editEdge(selected, project.stock, axis, -1, selected.orientation)) };
    });
    controls.push({
      axis: "stack", label: "Strati", step: f(sheetDepth / 10), value: p.stack, canRemove: p.stack > 1,
      canAdd: fitsFabricWidth(p, project.stock) && p.stack < 12 && (!feet || p.footLength > p.depth + sheetDepth + p.wallGap),
    });
    const explosion = Number(el("exploded").value) / 100;
    const separateControls = compactPreview.matches || explosion > 0;
    const active = document.activeElement?.closest("#viewer button[data-axis]");
    const previousAxis = active?.dataset.axis;
    const previousChange = active?.dataset.change;
    for (const id of ["rotation-controls", "tile-controls"]) el(id).hidden = view !== "3d";
    const tile = details?.absorption.tiles[selectedTile];
    const rotated = tile && rotateTile(selected, project.stock, selectedTile);
    const blockedRotation = rotated && exceedsFabricLimit(p, panelDimensions(rotated, project.stock));
    const removed = tile && removeTile(selected, project.stock, selectedTile);
    el("rotate-tile").disabled = !rotated || Boolean(blockedRotation);
    el("remove-tile").disabled = !removed;
    el("tile-selection").textContent = tile
      ? `Lastra ${selectedTile + 1} · ${centimetres(tile.width, tile.height)}`
      : "Seleziona una lastra nel modello.";
    let rotationNote = "";
    if (tile && !rotated) rotationNote = "Qui la rotazione lascerebbe un vuoto o sovrapporrebbe le lastre.";
    if (rotated && rotated.tiles.length > details.perLayer) rotationNote = "La rotazione aggiungerà una lastra per completare il rettangolo.";
    if (rotated && rotated.tiles.length === details.perLayer && details.perLayer > 1) {
      rotationNote = "Anche la lastra adiacente ruoterà per riempire lo stesso spazio.";
    }
    if (blockedRotation) rotationNote = "La rotazione supererebbe la larghezza utile della stoffa.";
    el("tile-rotation-note").textContent = rotationNote;
    el("tile-removal-note").textContent = tile && !removed && details.perLayer > 1
      ? "Puoi togliere una lastra quando il contorno rimanente è rettangolare." : "";
    let graphic = "<p>Correggi i dati per vedere l’anteprima.</p>";
    if (details) {
      if (view === "fill") graphic = absorption(p, details);
      else if (view === "technical") graphic = technical(p, details);
      else graphic = perspective(p, details, Number(el("rotation").value), explosion, controls, selectedTile, separateControls);
    }
    el("preview").innerHTML = graphic;
    el("preview").classList.toggle("zoomable", view === "3d" && Boolean(details));
    el("viewer").classList.toggle("exploding", view === "3d" && explosion > 0);
    renderZoom();
    el("touch-controls").hidden = view !== "3d" || !details;
    el("touch-controls").innerHTML = controls.map(({ axis, label, step, canAdd, canRemove }) =>
      `<div><span>${label} · ${step} cm</span><div>
        <button type="button" data-axis="${axis}" data-change="-1" aria-label="Riduci ${label.toLowerCase()}" ${canRemove ? "" : "disabled"}>−</button>
        <button type="button" data-axis="${axis}" data-change="1" aria-label="Aggiungi ${label.toLowerCase()}" ${canAdd ? "" : "disabled"}>+</button>
      </div></div>`).join("");
    el("drill-preview").innerHTML = view === "technical" && details ? drilling(p, details) : "";
    el("fabric-limit").hidden = view !== "3d";
    el("fabric-limit").textContent = `Lato corto del telaio ≤ ${f(project.stock.roll / 10)} cm${blockedEdge ? " · alcune aggiunte superano il limite" : ""}.`;
    if (previousAxis) {
      const selector = `button[data-axis="${previousAxis}"]`;
      const controlsContainer = el(separateControls ? "touch-controls" : "preview");
      const next = controlsContainer.querySelector(`${selector}[data-change="${previousChange}"]:enabled`)
        ?? controlsContainer.querySelector(`${selector}:enabled`);
      next?.focus({ preventScroll: true });
    }
    el("preview-title").textContent = view === "fill" ? "Lastre nel telaio" : "Anteprima pannello";
    el("preview-exterior").textContent = centimetres(p.width, p.height, p.depth);
    el("preview-sheet").textContent = centimetres(sheetWidth, sheetHeight, sheetDepth);
    el("preview-pattern").textContent = details
      ? `${f(details.perLayer)} per strato × ${f(details.layers)} ${details.layers === 1 ? "strato" : "strati"} · ${f(details.sheets)} per pannello` : "";
    el("preview-reinforcement").textContent = p.braces.length
      ? `${f(p.braces.length)} ${p.braces.length === 1 ? "rinforzo" : "rinforzi"}${p.carriers.length ? ` · ${f(p.carriers.length)} ${p.carriers.length === 1 ? "corrente interno" : "correnti interni"}` : ""}` : "";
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
    const oversized = entries.find(({ p }) => !fitsFabricWidth(p, stock));
    showAlerts(oversized ? fabricLimitMessage(oversized.p) + " Riduci il pannello o aggiorna la larghezza del rotolo." : "");
    const widerRoll = fabric.roll > stock.roll;
    const rollLabel = widerRoll ? `Rotolo utile da almeno ${f(fabric.roll)} mm` : `Rotolo utile ${f(fabric.roll)} mm`;
    const woodTotal = wood.reduce((sum, profile) => sum + profile.bars.length, 0);
    el("summary").textContent = `${f(count)} ${count === 1 ? "pannello" : "pannelli"} · ${f(faceArea)} m² di superficie frontale`;
    const stats = [
      ["Legno", `${f(woodTotal)} tavole`, "Per sezioni distinte"],
      ["Stoffa", `${f(fabric.purchase)} m`, widerRoll ? rollLabel : `Telo unico per pannello · +${f(stock.waste)}%`],
      ["Viti", `${f(frameScrews + braceScrews + supportScrews)} pz`, "Telaio, rinforzi e supporti"],
      ["Assorbente", `${f(sheets)} lastre`, "Stima per strati"],
    ];
    el("totals").innerHTML = stats.map(([label, value, detail]) =>
      `<div class="card stat"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`).join("");
    const purchase = [
      ...wood.map(({ key, bars, net, boardLength, pieces }) => [
        "Legno", `Sezione ${key} mm · tavola ${f(boardLength)} mm`,
        `${f(bars.length)} pz`,
        `${f(net / 1000)} m netti${boardLength > stock.board ? ` · formato proposto per tagli fino a ${f(pieces[0])} mm` : ""}`,
      ]),
      ["Stoffa", rollLabel, `${f(fabric.purchase)} m lineari`, `Un telo per pannello · ${f(fabric.area)} m² · scarto ${f(stock.waste)}%${widerRoll ? ` · il rotolo impostato da ${f(stock.roll)} mm è troppo stretto` : ""}`],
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
      [group(p), "Stoffa · telo unico", `${f(details.fabric.across)} × ${f(details.fabric.along)}`, "1", f(p.quantity)],
      [group(p), "Assorbente · lastra intera", `${f(stock.sheetWidth)} × ${f(stock.sheetHeight)} × ${f(stock.sheetDepth)}`,
        f(details.sheets), f(details.sheets * p.quantity)],
      ...details.absorption.parts.flatMap((parts, index) => {
        const tile = details.absorption.tiles[index];
        if (parts.length === 1 && parts[0].width === tile.width && parts[0].height === tile.height) return [];
        return parts.map(part => [group(p), `Assorbente · taglio lastra ${index + 1}`,
          `${f(part.width)} × ${f(part.height)} × ${f(stock.sheetDepth)}`, f(details.layers), f(details.layers * p.quantity)]);
      }),
    ]);
    const purchaseHead = ["Materiale", "Formato / voce", "Da acquistare", "Note"];
    const cutHead = ["Gruppo", "Pezzo", "Misure (mm)", "Per pannello", "Totale"];
    el("purchase").innerHTML = table("Lista acquisti", purchaseHead, purchase);
    el("cuts").innerHTML = table("Tagli per gruppo", cutHead, cuts);
    const plan = wood.flatMap(profile => profile.bars.map((bar, i) => [
      `${profile.key} mm · tavola ${i + 1}`, `${f(profile.boardLength)} mm`, bar.cuts.map(f).join(" + "), `${f(bar.left)} mm`,
    ]));
    const rolls = fabric.rows.map((row, i) => [
      `${i + 1}`, row.cuts.map(c => `${f(c.across)} × ${f(c.along)}`).join(" + "), `${f(row.length)} mm`,
    ]);
    el("cut-plan").innerHTML = `<summary>Piano di taglio per tavole e rotolo</summary>`
      + table("Tavole", ["Sezione / tavola", "Formato utile", "Tagli (mm)", "Residuo"], plan, `Lama da ${f(stock.kerf)} mm. Rifilatura delle estremità da sottrarre al formato utile.`)
      + table("Fasce sul rotolo", ["Fascia", "Tagli trasversale × lungo (mm)", "Lunghezza fascia"], rolls, rollLabel);
    csvRows = [["Progetto", project.name || "Pannelli acustici"], [], purchaseHead, ...purchase, [], cutHead, ...cuts,
      [], ["Piano tavole", "Formato utile", "Tagli (mm)", "Residuo"], ...plan, [], ["Piano rotolo", "Tagli (mm)", "Lunghezza fascia"], ...rolls];
    el("guides").innerHTML = entries.map(({ p, data: details }) => guide(p, details)).join("");
  }

  function guide(p, details) {
    const [uprights, rails] = details.cuts;
    const fixing = p.type === "autoportante"
      ? `Prepara ${f(p.supports)} piedi da ${f(p.footLength)} × ${f(p.footWidth)} × ${f(p.footThickness)} mm. Il telaio resta a ${f(p.wallGap)} mm dalla parete, con i piedi misurati dalla parete. Verifica la stabilità del pannello finito.`
      : p.type === "cloud"
      ? `Prevedi ${f(p.supports)} punti di sospensione. Fai verificare portata, ancoraggi e supporto del soffitto in base al peso effettivo prima della posa.`
      : `Prevedi ${f(p.supports)} staffe. Abbina il sistema di fissaggio alla parete e al peso effettivo del pannello.`;
    const steps = [
      ["Taglia il telaio", `Prepara 2 montanti da ${f(uprights.length)} mm e 2 traverse da ${f(rails.length)} mm. La sezione è ${f(p.depth)} × ${f(p.thickness)} mm.`],
      ["Assembla in squadra", `Tieni interi ${p.join === "vertical" ? "i montanti" : "le traverse"} e inserisci gli altri due pezzi fra loro. Controlla le diagonali e assembla con ${f(p.cornerScrews)} viti per angolo.`],
      ...(p.braces.length ? [["Monta i rinforzi nella cornice", `Usa la sezione del perimetro, ${f(p.depth)} × ${f(p.thickness)} mm, e le lunghezze in distinta. I fori sulla cornice seguono le stesse linee in profondità degli angoli.${p.carriers.length ? " Usa i correnti interni in blu per le giunzioni che terminano nel vano. Prepara gli incastri a mezzo legno dove i pezzi si sovrappongono." : ""} Rifila le lastre lungo i rinforzi secondo i tagli indicati.`]] : []),
      ["Riempi il vano", `Disponi le lastre in un vano da ${f(details.innerWidth)} × ${f(details.innerHeight)} × ${f(p.fillDepth)} mm. Segui lo schema con ${f(details.perLayer)} lastre per strato e ${f(details.layers)} ${details.layers === 1 ? "strato" : "strati"}.`],
      ["Rivesti il pannello", `Usa un telo da ${f(details.fabric.across)} × ${f(details.fabric.along)} mm. Avvolgilo nel senso della ${details.fabric.wrapAxis}, chiudi la sovrapposizione sul retro e ripiega le due estremità a pacchetto. Usa il margine di ${f(p.wrap)} mm per il risvolto.`],
      ["Prepara il montaggio", p.supports ? fixing : p.type === "autoportante"
        ? "Prevedi un appoggio o un fissaggio adeguato prima di mettere il pannello in verticale."
        : "I supporti sono da definire. Imposta il numero nel gruppo per includerli nella distinta."],
    ];
    return `<article class="card guide"><div class="guide-header"><h3>${safe(group(p))}</h3>
      <p>${f(p.quantity)} pz</p></div>
      <div class="guide-grid"><div class="guide-drawings"><div class="drawing">${technical(p, details)}</div><div class="drawing">${absorption(p, details)}</div></div>
      <ol>${steps.map(([name,text])=>`<li><strong>${name}</strong><p>${safe(text)}</p></li>`).join("")}</ol></div>${drilling(p, details)}</article>`;
  }

  function refresh() {
    const selected = project.panels[project.selected];
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    if (selected) el("module-info").textContent = `Lastra ${centimetres(sheetWidth, sheetHeight, sheetDepth)} · Il telaio aggiunge ${f(2 * selected.thickness)} mm a larghezza e ${selected.type === "cloud" ? "lunghezza" : "altezza"}.`;
    list();
    el("print-title").textContent = project.name ? `Pannelli acustici · ${project.name}` : "Pannelli acustici";
    try {
      data = summarize(project.panels, project.stock);
      el("results").hidden = !selected;
      el("print").disabled = !selected;
      drawResults();
    } catch (error) {
      data = null;
      showAlerts(error.message);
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
    };
    syncFields();
    refresh();
  });

  el("panel-list").addEventListener("click", event => {
    const quantity = event.target.closest("button[data-row]");
    if (quantity) {
      const { row, delta } = quantity.dataset;
      changeQuantity(Number(row), Number(delta));
      el("panel-list").querySelector(`[data-row="${row}"][data-delta="${delta}"]:enabled`)?.focus({ preventScroll: true });
      return;
    }
    const button = event.target.closest("button[data-index]");
    if (!button) return;
    project.selected = Number(button.dataset.index);
    selectedTile = null;
    syncFields();
    refresh();
    el("panel-list").querySelector(`[data-index="${project.selected}"]`).focus({ preventScroll: true });
  });

  for (const [id, action] of Object.entries({
    add() {
      const next = defaultGroup("parete");
      const dimensions = panelDimensions(next, project.stock);
    if (exceedsFabricLimit(null, dimensions)) {
      showAlerts(fabricLimitMessage(dimensions));
      return false;
    }
      project.panels.push(next);
      project.selected = project.panels.length - 1;
    },
    duplicate() {
      const original = project.panels[project.selected];
      const dimensions = panelDimensions(original, project.stock);
      if (exceedsFabricLimit(null, dimensions)) {
        showAlerts(fabricLimitMessage(dimensions));
        return false;
      }
      project.panels.push({ ...original });
      project.selected = project.panels.length - 1;
    },
    remove() { project.panels.splice(project.selected, 1); project.selected = Math.max(0, Math.min(project.selected, project.panels.length - 1)); },
  })) el(id).addEventListener("click", () => {
    if (action() === false) return;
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
        showAlerts(`Inserisci un numero intero da ${field.min} a ${field.max}.`);
        el("results").hidden = true;
        el("print").disabled = true;
        return;
      }
      field.removeAttribute("aria-invalid");
      const value = field.type === "number" ? field.valueAsNumber : field.type === "checkbox" ? field.checked : field.value;
      if (property === "quantity" && value > target.quantity) {
        const dimensions = panelDimensions(target, project.stock);
        if (!fitsFabricWidth(dimensions, project.stock)) {
          field.value = target.quantity;
          showAlerts(fabricLimitMessage(dimensions));
          return;
        }
      }
      if (["columns", "rows", "orientation", "thickness", "stack"].includes(property)) {
        const before = panelDimensions(target, project.stock);
        const after = panelDimensions({ ...target, [property]: value }, project.stock);
        if (exceedsFabricLimit(before, after)) {
          field.value = target[property];
          showAlerts(fabricLimitMessage(after));
          return;
        }
      }
      target[property] = value;
      if (property === "feetEnabled" && field.checked && target.supports === 0) target.supports = types.autoportante.supports;
      if (["columns", "rows", "orientation"].includes(property)) selectedTile = null;
      if (["quantity", "feetEnabled", "supports", "roll", "thickness", "columns", "rows", "orientation"].includes(property)) syncFields();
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
  function changeQuantity(index, delta) {
    const p = project.panels[index];
    if (!p || p.quantity + delta < 1 || p.quantity + delta > 200) return;
    if (delta > 0 && !fitsFabricWidth(panelDimensions(p, project.stock), project.stock)) return;
    p.quantity += delta;
    syncFields();
    refresh();
  }
  for (const button of document.querySelectorAll("[data-quantity]")) button.addEventListener("click", () => {
    changeQuantity(project.selected, Number(button.dataset.quantity));
  });
  projectName.addEventListener("input", () => {
    project.name = projectName.value;
    refresh();
  });

  for (const button of document.querySelectorAll("[data-view]")) button.addEventListener("click", () => {
    view = button.dataset.view;
    for (const other of document.querySelectorAll("[data-view]")) other.setAttribute("aria-pressed", other === button);
    draw();
  });
  el("viewer").addEventListener("click", event => {
    const tile = event.target.closest("[data-tile]");
    if (tile) {
      selectTile(Number(tile.dataset.tile));
      return;
    }
    const button = event.target.closest("button[data-axis]");
    if (!button || button.disabled) {
      if (event.target.closest("#preview") && selectedTile !== null) selectTile(null);
      return;
    }
    const p = project.panels[project.selected];
    const { axis, change } = button.dataset;
    const delta = Number(change);
    const edited = axis === "stack" ? { ...p, stack: p.stack + delta }
      : delta > 0 ? edgeAddition(p, axis).candidate : editEdge(p, project.stock, axis, delta, p.orientation);
    if (!edited) return;
    try {
      const after = panelDimensions(edited, project.stock);
      if (delta > 0 && !fitsFabricWidth(after, project.stock)) throw new Error(fabricLimitMessage(after));
      derive(after);
    } catch (error) {
      showAlerts(error.message);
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
      const current = project.panels[project.selected];
      const edited = edit(current, project.stock, selectedTile);
      if (!edited) return;
      try {
        const after = panelDimensions(edited, project.stock);
        if (exceedsFabricLimit(panelDimensions(current, project.stock), after)) throw new Error(fabricLimitMessage(after));
        derive(after);
      } catch (error) {
        showAlerts(error.message);
        return;
      }
      project.panels[project.selected] = edited;
      if (id === "remove-tile") selectedTile = edited.tiles.length === 1 ? 0 : null;
      syncFields();
      refresh();
      if (id === "remove-tile" && selectedTile === 0) el("rotate-tile").focus({ preventScroll: true });
    });
  }
  const canvas = el("preview");
  const setZoom = value => {
    zoom = Math.max(.65, Math.min(3.5, value));
    if (Math.abs(zoom - 1) < .015) zoom = 1;
    renderZoom();
  };
  el("reset-zoom").addEventListener("click", () => setZoom(1));
  canvas.addEventListener("wheel", event => {
    if (!canvas.classList.contains("zoomable") || event.target.closest("button")) return;
    event.preventDefault();
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    setZoom(zoom * Math.exp(-event.deltaY * multiplier * .002));
  }, { passive: false });
  let pinch = null;
  const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  canvas.addEventListener("touchstart", event => {
    if (event.touches.length === 2 && canvas.classList.contains("zoomable")) {
      pinch = { distance: distance(event.touches), zoom };
      event.preventDefault();
    }
  }, { passive: false });
  canvas.addEventListener("touchmove", event => {
    if (!pinch || event.touches.length !== 2 || !pinch.distance) return;
    event.preventDefault();
    setZoom(pinch.zoom * distance(event.touches) / pinch.distance);
  }, { passive: false });
  for (const event of ["touchend", "touchcancel"]) canvas.addEventListener(event, () => { pinch = null; });
  for (const id of ["rotation", "exploded"]) el(id).addEventListener("input", draw);
  compactPreview.addEventListener("change", draw);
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
