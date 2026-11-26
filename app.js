(function () {
  "use strict";

  const { types, defaultStock, panel, restorePanel, panelDimensions, fitsFabricWidth, editEdge, rotateTile, removeTile, derive, summarize } = PanelMath;
  const { technical, perspective, absorption, drilling, dimensions, number: f, cm, drawingScale, layoutDrawings } = PanelDraw;
  const el = id => document.getElementById(id);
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
  const initialYaw = 24;
  let view = "3d";
  let zoom = 1;
  let yaw = initialYaw;
  let pitch = 0;
  let panX = 0;
  let panY = 0;
  let selectedTile = null;
  let data = null;
  let technicalScale;
  let csvRows = [];
  let printing = false;
  if (matchMedia("(max-width: 850px)").matches) el("panel-form").querySelector("details").open = false;

  const panelSize = p => dimensions(p.width, p.height, p.depth);
  const group = p => `${types[p.type].label} · ${panelSize(p)}`;
  const fabricSize = cut => dimensions(cut.across, cut.along, null);
  const stockSize = (length, profile) => dimensions(length, profile.thickness, profile.width);
  const cutSize = ({ length, width, thickness, axis }) => {
    if (axis === "y") return dimensions(thickness, length, width);
    if (axis === "z") return dimensions(width, thickness, length);
    return dimensions(length, thickness, width);
  };
  const toField = (field, value) => field.hasAttribute("data-cm") ? value / 10 : value;
  const sizeOrder = "Base × altezza × profondità (cm)";
  const fabricDepth = "Il trattino indica che lo spessore della stoffa è da definire.";

  function arrangeDrawings() {
    layoutDrawings([...document.querySelectorAll("svg.assembly, svg.drill-drawing")], el("preview").clientWidth, printing);
  }

  let pageWidth;
  const drawingsObserver = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (width === pageWidth) return;
    pageWidth = width;
    if (view === "3d" && !printing) draw();
    arrangeDrawings();
  });
  drawingsObserver.observe(document.querySelector("main"));

  function showAlerts(error = "") {
    const alerts = el("alerts");
    alerts.hidden = !error;
    alerts.textContent = error;
  }

  function save() {
    try { localStorage.setItem(key, JSON.stringify({ ...project, fabricLimitVersion: 1 })); } catch { /* Local storage is optional. */ }
  }

  function fabricLimitMessage(p) {
    return `Il lato corto del telaio (${dimensions(Math.min(p.width, p.height))}) supera la larghezza utile della stoffa (${dimensions(project.stock.roll)}).`;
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
      else input.value = toField(input, value);
    }
    el("module-row-label").firstElementChild.textContent = p.type === "cloud" ? "Lastre in altezza (pianta)" : "Lastre in altezza";
    el("uniform-grid").hidden = Boolean(p.tiles);
    el("feet").hidden = p.type !== "autoportante" || !p.supports;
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
          <span><strong>${types[p.type].label}</strong><small>${panelSize(dimensions)}</small></span>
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
      `translate(${260 + panX} ${169 + panY}) scale(${zoom}) translate(-260 -169)`);
    el("reset-zoom").hidden = view !== "3d" || (zoom === 1 && yaw === initialYaw && pitch === 0 && !panX && !panY);
  }

  function draw() {
    const selected = project.panels[project.selected];
    if (!selected) return;
    const p = panelDimensions(selected, project.stock);
    const details = data?.entries[project.selected]?.data;
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    const feet = p.type === "autoportante" && p.supports > 0;
    const footLength = el("foot-length");
    const footNote = el("foot-length-note");
    if (document.activeElement !== footLength) footLength.value = toField(footLength, p.footLength);
    footNote.hidden = !feet || p.footLength === selected.footLength;
    footNote.textContent = `Profondità regolata a ${dimensions(p.footLength)}. Davanti al pannello il piede sporge di ${dimensions(p.footThickness)}.`;
    let blockedEdge = false;
    const controls = [
      ["top", "Sopra"], ["left", "Sinistra"], ["right", "Destra"], ["bottom", "Sotto"],
    ].map(([axis, label]) => {
      const { candidate, orientation, blocked } = edgeAddition(selected, axis);
      const horizontal = axis === "left" || axis === "right";
      const step = horizontal === (orientation === "sideways") ? sheetHeight : sheetWidth;
      blockedEdge ||= blocked;
      return { axis, label, step: cm(step), canAdd: Boolean(candidate),
        canRemove: Boolean(editEdge(selected, project.stock, axis, -1, selected.orientation)) };
    });
    controls.push({
      axis: "stack", label: "Strati", step: cm(sheetDepth), value: p.stack, canRemove: p.stack > 1,
      canAdd: fitsFabricWidth(p, project.stock) && p.stack < 12,
    });
    const explosion = Number(el("exploded").value) / 100;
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
      ? `Lastra ${selectedTile + 1} · ${dimensions(tile.width, tile.height, sheetDepth)}`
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
    const preview = el("preview");
    preview.classList.toggle("zoomable", view === "3d" && Boolean(details));
    let graphic = "<p>Correggi i dati per vedere l’anteprima.</p>";
    if (details) {
      if (view === "fill") graphic = absorption(p, details, technicalScale);
      else if (view === "technical") graphic = technical(p, details, technicalScale);
      else graphic = perspective(p, details, {
        rotation: yaw, pitch, explosion, selectedTile,
        viewportWidth: preview.clientHeight ? preview.clientWidth * 360 / preview.clientHeight : undefined,
      });
    }
    preview.innerHTML = graphic;
    el("gesture-help").hidden = view !== "3d" || !details;
    renderZoom();
    const moduleControls = el("module-controls");
    moduleControls.hidden = view !== "3d" || !details;
    moduleControls.innerHTML = controls.map(({ axis, label, step, value, canAdd, canRemove }) =>
      `<div><span>${label} · ${step} cm</span><div>
        <button type="button" data-axis="${axis}" data-change="-1" aria-label="Riduci ${label.toLowerCase()}" ${canRemove ? "" : "disabled"}>−</button>
        ${value == null ? "" : `<output aria-label="Numero di strati">${value}</output>`}
        <button type="button" data-axis="${axis}" data-change="1" aria-label="Aggiungi ${label.toLowerCase()}" ${canAdd ? "" : "disabled"}>+</button>
      </div></div>`).join("");
    el("drill-preview").innerHTML = view === "technical" && details ? drilling(p, details, technicalScale) : "";
    el("fabric-limit").hidden = view !== "3d";
    el("fabric-limit").textContent = `Lato corto del telaio ≤ ${dimensions(project.stock.roll)}${blockedEdge ? " · alcune aggiunte superano il limite" : ""}.`;
    if (previousAxis) {
      const selector = `button[data-axis="${previousAxis}"]`;
      const next = moduleControls.querySelector(`${selector}[data-change="${previousChange}"]:enabled`)
        ?? moduleControls.querySelector(`${selector}:enabled`);
      next?.focus({ preventScroll: true });
    }
    el("preview-title").textContent = view === "fill" ? "Lastre nel telaio" : "Anteprima pannello";
    el("preview-exterior").textContent = panelSize(p);
    el("preview-sheet").textContent = dimensions(sheetWidth, sheetHeight, sheetDepth);
    el("preview-pattern").textContent = details
      ? `${f(details.perLayer)} per strato × ${f(details.layers)} ${details.layers === 1 ? "strato" : "strati"} · ${f(details.sheets)} per pannello` : "";
    const internalSupports = p.braces.length + p.carriers.length;
    el("preview-reinforcement").textContent = `${f(internalSupports)} ${internalSupports === 1 ? "supporto interno" : "supporti interni"}`;
    el("preview-reinforcement").hidden = !p.braces.length;
    el("reinforcement-legend").hidden = !p.braces.length;
    el("carrier-legend").hidden = !p.carriers.length;
    el("fill-legend").hidden = view !== "fill" || !details;
    if (view !== "3d") arrangeDrawings();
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
    const rollLabel = `Rotolo utile${widerRoll ? " da almeno" : ""} ${dimensions(fabric.roll)}`;
    const woodTotal = wood.reduce((sum, profile) => sum + profile.bars.length, 0);
    el("summary").textContent = `${f(count)} ${count === 1 ? "pannello" : "pannelli"} · ${f(faceArea * 10000)} cm² di superficie frontale`;
    const stats = [
      ["Legno", `${f(woodTotal)} tavole`, "Per sezioni distinte"],
      ["Stoffa", dimensions(fabric.purchase * 1000), widerRoll ? rollLabel : `Telo unico per pannello · +${f(stock.waste)}%`],
      ["Viti", `${f(frameScrews + braceScrews + supportScrews)} pz`, "Cornice, supporti interni e montaggio"],
      ["Assorbente", `${f(sheets)} ${sheets === 1 ? "lastra" : "lastre"}`, "Stima per strati"],
    ];
    el("totals").innerHTML = stats.map(([label, value, detail]) =>
      `<div class="card stat"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`).join("");
    const purchase = [
      ...wood.map(profile => [
        "Legno", stockSize(profile.boardLength, profile),
        `${f(profile.bars.length)} pz`,
        `${dimensions(profile.net)} netti${profile.boardLength > stock.board ? ` · formato proposto per tagli fino a ${dimensions(profile.pieces[0].length)} di lunghezza` : ""}`,
      ]),
      ["Stoffa", dimensions(fabric.roll, fabric.purchase * 1000, null), `${dimensions(fabric.purchase * 1000)} lineari`, `Un telo per pannello · ${f(fabric.area * 10000)} cm² · scarto ${f(stock.waste)}%${widerRoll ? ` · il rotolo impostato da ${dimensions(stock.roll)} è troppo stretto` : ""}`],
      ["Assorbente", dimensions(stock.sheetWidth, stock.sheetHeight, stock.sheetDepth), `${f(sheets)} ${sheets === 1 ? "lastra" : "lastre"}`, "Lastre intere, conteggiate per strato"],
      ["Viti cornice", "Totale angoli", `${f(frameScrews)} pz`, "Misura da abbinare al giunto e al legno"],
      ...(braceScrews ? [["Viti supporti interni", "4 per supporto", `${f(braceScrews)} pz`, "Due per estremità"]] : []),
      ["Viti di montaggio", "Viti extra, esclusa la viteria dei kit", `${f(supportScrews)} pz`, "Valore impostato per ciascun gruppo"],
      ...Object.keys(types).filter(type => supports[type]).map(type => [
        "Supporti", types[type].support, `${f(supports[type])} pz`, type === "autoportante" ? "Piedi già inclusi nei tagli del legno" : "Ferramenta da scegliere per la posa",
      ]),
    ];
    const cuts = entries.flatMap(({ p, data: details }) => [
      ...details.cuts.map(c => [group(p), c.name, cutSize(c), f(c.count), f(c.count * p.quantity)]),
      [group(p), "Stoffa · telo unico", fabricSize(details.fabric), "1", f(p.quantity)],
      [group(p), "Assorbente · lastra intera", dimensions(stock.sheetWidth, stock.sheetHeight, stock.sheetDepth),
        f(details.sheets), f(details.sheets * p.quantity)],
      ...details.absorption.parts.flatMap((parts, index) => {
        const tile = details.absorption.tiles[index];
        if (parts.length === 1 && parts[0].width === tile.width && parts[0].height === tile.height) return [];
        return parts.map(part => [group(p), `Assorbente · taglio lastra ${index + 1}`,
          dimensions(part.width, part.height, stock.sheetDepth), f(details.layers), f(details.layers * p.quantity)]);
      }),
    ]);
    const purchaseHead = ["Materiale", sizeOrder + " / voce", "Da acquistare", "Note"];
    const cutHead = ["Gruppo", "Pezzo", sizeOrder, "Per pannello", "Totale"];
    el("purchase").innerHTML = table("Lista acquisti", purchaseHead, purchase, fabricDepth);
    el("cuts").innerHTML = table("Tagli per gruppo", cutHead, cuts, fabricDepth);
    const plan = wood.flatMap(profile => profile.bars.map((bar, i) => [
      `${stockSize(profile.boardLength, profile)} · tavola ${i + 1}`,
      bar.cuts.map(cut => `${cut.name} ${cutSize(cut)}`).join(" + "), dimensions(bar.left),
    ]));
    const rolls = fabric.rows.map((row, i) => [
      `${i + 1}`, row.cuts.map(fabricSize).join(" + "), dimensions(row.length),
    ]);
    const boardHead = [`Tavola · ${sizeOrder}`, `Tagli · ${sizeOrder}`, "Residuo"];
    const rollHead = ["Fascia", `Tagli · ${sizeOrder}`, "Lunghezza fascia"];
    el("cut-plan").innerHTML = `<summary>Piano di taglio per tavole e rotolo</summary>`
      + table("Tavole", boardHead, plan, `Lama da ${dimensions(stock.kerf)}. Rifilatura delle estremità da sottrarre al formato utile.`)
      + table("Fasce sul rotolo", rollHead, rolls, rollLabel);
    csvRows = [["Progetto", project.name || "Pannelli acustici"], [], purchaseHead, ...purchase, [], cutHead, ...cuts,
      [], boardHead, ...plan, [], rollHead, ...rolls, [], [fabricDepth]];
    el("guides").innerHTML = entries.map(({ p, data: details }) => guide(p, details)).join("");
  }

  function guide(p, details) {
    const [uprights, rails] = details.cuts;
    const fixing = p.type === "autoportante"
      ? `Prepara ${f(p.supports)} piedi da ${dimensions(p.footWidth, p.footThickness, p.footLength)}. Il telaio resta a ${dimensions(p.wallGap)} dalla parete, con i piedi misurati dalla parete. Verifica la stabilità del pannello finito.`
      : p.type === "cloud"
      ? `Prevedi ${f(p.supports)} punti di sospensione. Fai verificare portata, ancoraggi e supporto del soffitto in base al peso effettivo prima della posa.`
      : `Prevedi ${f(p.supports)} staffe. Abbina il sistema di fissaggio alla parete e al peso effettivo del pannello.`;
    const steps = [
      ["Taglia la cornice", `Prepara due lati verticali da ${cutSize(uprights)} e due lati orizzontali da ${cutSize(rails)}.`],
      ["Assembla in squadra", `Tieni interi i lati ${p.join === "vertical" ? "verticali" : "orizzontali"} e inserisci gli altri due pezzi fra loro. Controlla le diagonali e assembla con ${f(p.cornerScrews)} viti per angolo.`],
      ...(p.braces.length ? [["Monta i supporti interni", `Segui le misure in distinta. Sulla cornice, posiziona le due viti a un terzo e a due terzi della profondità.${p.carriers.length ? " Usa i supporti in blu per le giunzioni che terminano nel vano. Prepara gli incastri a mezzo legno dove i pezzi si sovrappongono." : ""} Rifila le lastre lungo i supporti secondo i tagli indicati.`]] : []),
      ["Riempi il vano", `Disponi le lastre in un vano da ${dimensions(details.innerWidth, details.innerHeight, p.fillDepth)}. Segui lo schema con ${f(details.perLayer)} ${details.perLayer === 1 ? "lastra" : "lastre"} per strato e ${f(details.layers)} ${details.layers === 1 ? "strato" : "strati"}.`],
      ["Rivesti il pannello", `Usa un telo da ${fabricSize(details.fabric)}. Avvolgilo ${details.fabric.wrapAxis === "altezza" ? "in altezza" : "in larghezza"}, chiudi la sovrapposizione sul retro e ripiega le due estremità a pacchetto. Usa il margine di ${dimensions(p.wrap)} per il risvolto.`],
      ["Prepara il montaggio", p.supports ? fixing : p.type === "autoportante"
        ? "Prevedi un appoggio o un fissaggio adeguato prima di mettere il pannello in verticale."
        : "I supporti sono da definire. Imposta il numero nel gruppo per includerli nella distinta."],
    ];
    return `<article class="card guide"><div class="guide-header"><h3>${safe(group(p))}</h3>
      <p>${f(p.quantity)} pz</p></div>
      <div class="guide-grid"><div class="guide-drawings"><div class="drawing">${technical(p, details, technicalScale)}</div><div class="drawing">${absorption(p, details, technicalScale)}</div></div>
      <ol>${steps.map(([name,text])=>`<li><strong>${name}</strong><p>${safe(text)}</p></li>`).join("")}</ol></div>${drilling(p, details, technicalScale)}</article>`;
  }

  function refresh() {
    const selected = project.panels[project.selected];
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    if (selected) el("module-info").textContent = `Lastra ${dimensions(sheetWidth, sheetHeight, sheetDepth)} · Il telaio aggiunge ${dimensions(2 * selected.thickness)} alla base e all’altezza.`;
    list();
    el("print-title").textContent = project.name ? `Pannelli acustici · ${project.name}` : "Pannelli acustici";
    try {
      data = summarize(project.panels, project.stock);
      technicalScale = drawingScale(data.entries.map(({ p }) => p));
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
    if (view === "3d") arrangeDrawings();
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
        const isLength = field.hasAttribute("data-cm");
        showAlerts(`Inserisci ${isLength ? "una misura" : "un numero intero"} da ${f(Number(field.min))} a ${f(Number(field.max))}${isLength ? " cm, con al massimo una cifra decimale" : ""}.`);
        el("results").hidden = true;
        el("print").disabled = true;
        return;
      }
      field.removeAttribute("aria-invalid");
      const value = field.hasAttribute("data-cm") ? Math.round(field.valueAsNumber * 10)
        : field.type === "number" ? field.valueAsNumber : field.type === "checkbox" ? field.checked : field.value;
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
          field.value = toField(field, target[property]);
          showAlerts(fabricLimitMessage(after));
          return;
        }
      }
      target[property] = value;
      if (["columns", "rows", "orientation"].includes(property)) selectedTile = null;
      if (["quantity", "supports", "roll", "thickness", "columns", "rows", "orientation"].includes(property)) syncFields();
      refresh();
    });
    field.addEventListener("blur", () => {
      if (!field.hasAttribute("aria-invalid") && field.id !== "foot-length") return;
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
  const localPoint = event => new DOMPoint(event.clientX, event.clientY)
    .matrixTransform(canvas.querySelector("svg").getScreenCTM().inverse());
  const setZoom = (value, focus) => {
    const next = Math.max(.25, Math.min(12, value));
    const factor = 1 - next / zoom;
    panX += (focus.x - 260 - panX) * factor;
    panY += (focus.y - 169 - panY) * factor;
    zoom = next;
    renderZoom();
  };
  el("reset-zoom").addEventListener("click", () => {
    zoom = 1;
    panX = panY = pitch = 0;
    yaw = initialYaw;
    draw();
  });
  canvas.addEventListener("wheel", event => {
    if (!canvas.classList.contains("zoomable")) return;
    event.preventDefault();
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    setZoom(zoom * Math.exp(-event.deltaY * multiplier * .002), localPoint(event));
  }, { passive: false });
  const pointers = new Map();
  let dragging = false;
  let suppressClick = false;
  let pendingRotation;
  const wrapAngle = value => (value % 360 + 360) % 360;
  const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
  const midpoint = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  function startDrag() {
    if (dragging) return;
    dragging = suppressClick = true;
    canvas.classList.add("dragging");
    for (const id of pointers.keys()) canvas.setPointerCapture(id);
  }
  canvas.addEventListener("pointerdown", event => {
    if (!canvas.classList.contains("zoomable") || event.button > 2 || pointers.size === 2) return;
    if (!pointers.size) suppressClick = false;
    pointers.set(event.pointerId, { point: localPoint(event), pan: event.button !== 0 || event.shiftKey });
    if (pointers.size === 2) {
      startDrag();
      canvas.setPointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener("pointermove", event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer || !canvas.classList.contains("zoomable")) return;
    const next = localPoint(event);
    const dx = next.x - pointer.point.x, dy = next.y - pointer.point.y;
    if (!dragging && Math.hypot(dx, dy) < 4) return;
    startDrag();
    event.preventDefault();
    const previous = [...pointers.values()].map(item => item.point);
    pointer.point = next;
    if (pointers.size === 2) {
      const current = [...pointers.values()].map(item => item.point);
      const from = midpoint(previous), to = midpoint(current);
      panX += to.x - from.x;
      panY += to.y - from.y;
      setZoom(zoom * distance(current) / Math.max(1, distance(previous)), to);
    } else if (pointer.pan) {
      panX += dx;
      panY += dy;
      renderZoom();
    } else {
      yaw = wrapAngle(yaw + dx * .5);
      pitch = wrapAngle(pitch - dy * .5);
      pendingRotation ??= requestAnimationFrame(() => {
        pendingRotation = undefined;
        if (view === "3d") draw();
      });
    }
  });
  for (const event of ["pointerup", "pointercancel"]) window.addEventListener(event, event => {
    if (!pointers.delete(event.pointerId) || pointers.size) return;
    dragging = false;
    canvas.classList.remove("dragging");
  });
  canvas.addEventListener("click", event => {
    if (!suppressClick) return;
    suppressClick = false;
    event.stopPropagation();
  }, true);
  canvas.addEventListener("contextmenu", event => {
    if (canvas.classList.contains("zoomable")) event.preventDefault();
  });
  el("exploded").addEventListener("input", draw);
  const cutPlan = el("cut-plan");
  let cutPlanWasOpen;
  window.addEventListener("beforeprint", () => {
    cutPlanWasOpen ??= cutPlan.open;
    cutPlan.open = true;
    printing = true;
    arrangeDrawings();
    el("print-models").innerHTML = (data?.entries ?? []).map(({ p, data: details }) =>
      `<figure>${perspective(p, details, { rotation: 32, interactive: false })}<figcaption>${safe(group(p))} · ${f(p.quantity)} pz</figcaption></figure>`).join("");
  });
  window.addEventListener("afterprint", () => {
    if (cutPlanWasOpen !== undefined) cutPlan.open = cutPlanWasOpen;
    cutPlanWasOpen = undefined;
    printing = false;
    arrangeDrawings();
  });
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
