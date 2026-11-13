(function () {
  "use strict";

  const { types, defaultStock, panel, panelDimensions, summarize } = PanelMath;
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
        panels: saved.panels.map(p => ({ ...panel(p.type), sizing: "manual", ...p })),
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
    el("dimension-hint").hidden = p.type !== "cloud";
    el("module-row-label").firstElementChild.textContent = p.type === "cloud" ? "Lastre in lunghezza" : "Lastre in altezza";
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
    const sideways = p.orientation === "sideways";
    const widthStep = sideways ? sheetHeight : sheetWidth;
    const heightStep = sideways ? sheetWidth : sheetHeight;
    const feet = p.type === "autoportante" && p.supports > 0;
    const controls = p.sizing === "modules" ? [
      { axis: "rows", label: p.type === "cloud" ? "Lunghezza" : "Altezza", step: f(heightStep / 10), min: 1, max: 12 },
      { axis: "columns", label: "Larghezza", step: f(widthStep / 10),
        min: feet ? Math.max(1, Math.ceil((p.supports * p.footWidth - 2 * p.thickness) / widthStep)) : 1, max: 12 },
      { axis: "stack", label: "Spessore", step: f(sheetDepth / 10), min: 1,
        max: feet ? Math.min(12, Math.floor((p.footLength - p.wallGap - 1) / sheetDepth)) : 12 },
    ].map(control => ({ ...control, value: p[control.axis] })) : [];
    const active = document.activeElement?.closest("#preview button[data-axis]");
    const previousAxis = active?.dataset.axis;
    const previousChange = active?.dataset.change;
    el("view-controls").hidden = view !== "3d";
    el("enable-3d-sizing").hidden = view !== "3d" || p.sizing === "modules";
    let graphic = "<p>Correggi i dati per vedere l’anteprima.</p>";
    if (details) {
      if (view === "fill") graphic = absorption(p, details);
      else if (view === "technical") graphic = technical(p, details);
      else graphic = perspective(p, details, Number(el("rotation").value), el("exploded").checked, controls);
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
    el("fill-legend").hidden = view !== "fill" || !details;
    el("trimmed-legend").hidden = !details?.absorption.sizes.some(size => size.trimmed)
      && !details?.absorption.layerDepths.some(depth => depth < project.stock.sheetDepth);
  }

  function table(title, headers, rows, note = "") {
    return `<h3>${title}</h3><div class="table-scroll"><table>
      <thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${safe(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div>${note ? `<p class="hint table-note">${safe(note)}</p>` : ""}`;
  }

  function drawResults() {
    const { count, faceArea, wood, fabric, sheets, frameScrews, supportScrews, supports, entries } = data;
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
      ["Viti", `${f(frameScrews + supportScrews)} pz`, "Telaio e supporti"],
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
      ["Assorbente", `${f(stock.sheetWidth)} × ${f(stock.sheetHeight)} × ${f(stock.sheetDepth)} mm`, `${f(sheets)} lastre`, "Conteggio per strati. Per i pezzi rifilati non si conteggia il recupero degli sfridi."],
      ["Viti telaio", "Totale angoli", `${f(frameScrews)} pz`, "Misura da abbinare al giunto e al legno"],
      ["Viti supporti", "Viti extra, esclusa la viteria dei kit", `${f(supportScrews)} pz`, "Valore impostato per ciascun gruppo"],
      ...Object.keys(types).filter(type => supports[type]).map(type => [
        "Supporti", types[type].support, `${f(supports[type])} pz`, type === "autoportante" ? "Piedi già inclusi nei tagli del legno" : "Ferramenta da scegliere per la posa",
      ]),
    ];
    const cuts = entries.flatMap(({ p, data: details }) => [
      ...details.cuts.map(c => [group(p), c.name, `${f(c.length)} × ${f(c.width)} × ${f(c.thickness)}`, f(c.count), f(c.count * p.quantity)]),
      ...details.fabric.map(c => [group(p), `Stoffa · ${c.name}`, `${f(c.width)} × ${f(c.height)}`, "1", f(p.quantity)]),
      ...Array.from(new Set(details.absorption.layerDepths)).flatMap(depth => details.absorption.sizes.map(size => {
        const count = size.count * details.absorption.layerDepths.filter(value => value === depth).length;
        const label = size.trimmed || depth < stock.sheetDepth ? "Assorbente · da rifilare" : "Assorbente · lastra intera";
        return [group(p), label, `${f(size.width)} × ${f(size.height)} × ${f(depth)}`, f(count), f(count * p.quantity)];
      })),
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
      ["Riempi il vano", `Disponi le lastre in un vano da ${f(details.innerWidth)} × ${f(details.innerHeight)} × ${f(p.depth)} mm. Segui lo schema con ${f(details.perLayer)} lastre per strato e ${f(details.layers)} strati.${details.layers * project.stock.sheetDepth !== p.depth ? " Rifila l’ultimo strato allo spessore indicato." : ""}`],
      ["Rivesti il pannello", `Taglia il telo da ${f(wrap.width)} × ${f(wrap.height)} mm. Tendi il tessuto sul fronte e fissalo sul retro con un risvolto di ${f(p.wrap)} mm.${p.back ? ` Aggiungi il telo posteriore da ${f(p.width)} × ${f(p.height)} mm.` : ""}`],
      ["Prepara il montaggio", p.supports ? fixing : "I supporti sono da definire. Imposta il numero nel gruppo per includerli nella distinta."],
    ];
    return `<article class="card guide"><div class="guide-header"><h3>${safe(group(p))}</h3>
      <p>${types[p.type].label} · ${dimension(p)} mm · ${f(p.quantity)} pz</p></div>
      <div class="guide-grid"><div class="guide-drawings"><div class="drawing">${technical(p, details)}</div><div class="drawing">${absorption(p, details)}</div></div>
      <ol>${steps.map(([name,text])=>`<li><strong>${name}</strong><p>${safe(text)}</p></li>`).join("")}</ol></div></article>`;
  }

  function refresh() {
    const selected = project.panels[project.selected];
    const modular = selected.sizing === "modules";
    el("manual-fields").hidden = modular;
    el("module-fields").hidden = !modular;
    if (modular) {
      const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
      el("module-info").textContent = `Lastra ${f(sheetWidth)} × ${f(sheetHeight)} × ${f(sheetDepth)} mm · Esterno con telaio ${dimension(panelDimensions(selected, project.stock))} mm`;
    }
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
      height: current.height === types[current.type].dimensions[1] ? defaults.height : current.height,
    };
    syncFields();
    refresh();
  });

  el("panel-list").addEventListener("click", event => {
    const button = event.target.closest("button[data-index]");
    if (!button) return;
    project.selected = Number(button.dataset.index);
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
    const button = event.target.closest("button[data-axis]");
    if (!button || button.disabled) return;
    const p = project.panels[project.selected];
    const { axis, change } = button.dataset;
    p[axis] += Number(change);
    syncFields();
    refresh();
  });
  el("enable-3d-sizing").addEventListener("click", () => {
    const p = project.panels[project.selected];
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    const sideways = p.orientation === "sideways";
    const widthStep = sideways ? sheetHeight : sheetWidth;
    const nearest = value => Math.max(1, Math.min(12, Math.round(value)));
    const adapted = {
      ...p, sizing: "modules",
      columns: nearest((p.width - 2 * p.thickness) / widthStep),
      rows: nearest((p.height - 2 * p.thickness) / (sideways ? sheetWidth : sheetHeight)),
      stack: nearest(p.depth / sheetDepth),
    };
    if (p.type === "autoportante" && p.supports) {
      adapted.columns = Math.max(adapted.columns, Math.ceil((p.supports * p.footWidth - 2 * p.thickness) / widthStep));
      adapted.stack = Math.min(adapted.stack, Math.floor((p.footLength - p.wallGap - 1) / sheetDepth));
      if (adapted.columns > 12 || adapted.stack < 1) {
        el("error").textContent = "Per usare lastre intere, adatta prima le dimensioni dei piedi o il distacco dalla parete.";
        el("error").hidden = false;
        return;
      }
    }
    project.panels[project.selected] = adapted;
    syncFields();
    refresh();
    el("preview").querySelector("button:enabled")?.focus({ preventScroll: true });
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
