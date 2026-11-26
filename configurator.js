(function () {
  "use strict";

  const { types, legacyTypes, defaultStock, panel, restorePanel, panelDimensions, fitsFabricWidth, editEdge, rotateTile, removeTile, derive, summarize } = PanelMath;
  const { technical, perspective, absorption, drilling, dimensions, number: f, cm, drawingScale, layoutDrawings } = PanelDraw;
  const t = I18n.t;
  const el = id => document.getElementById(id);
  const safe = str => String(str).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const defaultGroup = panel;
  const key = "configuratore-pannelli-v1";
  let project = { name: "", panels: [defaultGroup("wall")], stock: { ...defaultStock }, selected: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved?.panels)) {
      project = {
        ...project, ...saved,
        panels: saved.panels.map(p => restorePanel(legacyTypes[p.type] ? { ...p, type: legacyTypes[p.type] } : p, defaultStock)),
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
  const group = p => `${t(types[p.type].label)} · ${panelSize(p)}`;
  const fabricSize = cut => dimensions(cut.across, cut.along, null);
  const stockSize = (length, profile) => dimensions(length, profile.thickness, profile.width);
  const cutSize = ({ length, width, thickness, axis }) => {
    if (axis === "y") return dimensions(thickness, length, width);
    if (axis === "z") return dimensions(width, thickness, length);
    return dimensions(length, thickness, width);
  };
  const toField = (field, value) => field.hasAttribute("data-cm") ? value / 10 : value;
  const sizeOrder = () => t("sizeOrder");
  const fabricDepth = () => t("fabricDepthNote");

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
    return t("fabric.limitMessage", {
      size: dimensions(Math.min(p.width, p.height)),
      size2: dimensions(project.stock.roll),
    });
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
    el("module-row-label").firstElementChild.textContent = t(p.type === "cloud" ? "form.rowsCloud" : "form.rows");
    el("uniform-grid").hidden = Boolean(p.tiles);
    el("feet").hidden = p.type !== "freestanding" || !p.supports;
    for (const button of document.querySelectorAll("[data-quantity]")) {
      button.disabled = button.dataset.quantity === "-1" ? p.quantity <= 1
        : p.quantity >= 200 || !fitsFabricWidth(panelDimensions(p, project.stock), project.stock);
    }
    for (const button of el("types").children) button.setAttribute("aria-pressed", button.dataset.type === p.type);
  }

  function list() {
    el("panel-list").innerHTML = project.panels.map((p, i) => {
      const dimensions = panelDimensions(p, project.stock);
      const label = `${t(types[p.type].label)} ${i + 1}`;
      return `<div class="panel-row">
        <button type="button" data-index="${i}" aria-pressed="${i === project.selected}">
          <span><strong>${t(types[p.type].label)}</strong><small>${panelSize(dimensions)}</small></span>
        </button>
        <div class="row-quantity">
          <button type="button" data-row="${i}" data-delta="-1" aria-label="${t("action.decreaseQuantityNamed", { label })}" ${p.quantity <= 1 ? "disabled" : ""}>−</button>
          <span>${f(p.quantity)}</span>
          <button type="button" data-row="${i}" data-delta="1" aria-label="${t("action.increaseQuantityNamed", { label })}" ${p.quantity >= 200 || !fitsFabricWidth(dimensions, project.stock) ? "disabled" : ""}>+</button>
        </div></div>`;
    }).join("");
    if (!project.panels.length) el("panel-list").textContent = t("panels.empty");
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
    const feet = p.type === "freestanding" && p.supports > 0;
    const footLength = el("foot-length");
    const footNote = el("foot-length-note");
    if (document.activeElement !== footLength) footLength.value = toField(footLength, p.footLength);
    footNote.hidden = !feet || p.footLength === selected.footLength;
    footNote.textContent = t("info.footAdjusted", { size: dimensions(p.footLength), size2: dimensions(p.footThickness) });
    let blockedEdge = false;
    const controls = [
      ["top", t("edge.top")], ["left", t("edge.left")], ["right", t("edge.right")], ["bottom", t("edge.bottom")],
    ].map(([axis, label]) => {
      const { candidate, orientation, blocked } = edgeAddition(selected, axis);
      const horizontal = axis === "left" || axis === "right";
      const step = horizontal === (orientation === "sideways") ? sheetHeight : sheetWidth;
      blockedEdge ||= blocked;
      return { axis, label, step: cm(step), canAdd: Boolean(candidate),
        canRemove: Boolean(editEdge(selected, project.stock, axis, -1, selected.orientation)) };
    });
    controls.push({
      axis: "stack", label: t("edge.stack"), step: cm(sheetDepth), value: p.stack, canRemove: p.stack > 1,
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
      ? t("tile.selected", { n: selectedTile + 1, size: dimensions(tile.width, tile.height, sheetDepth) })
      : t("tile.none");
    let rotationNote = "";
    if (tile && !rotated) rotationNote = t("tile.rotationEmpty");
    if (rotated && rotated.tiles.length > details.perLayer) rotationNote = t("tile.rotationExtra");
    if (rotated && rotated.tiles.length === details.perLayer && details.perLayer > 1) {
      rotationNote = t("tile.rotationAdjacent");
    }
    if (blockedRotation) rotationNote = t("tile.rotationTooWide");
    el("tile-rotation-note").textContent = rotationNote;
    el("tile-removal-note").textContent = tile && !removed && details.perLayer > 1
      ? t("tile.removalBlocked") : "";
    const preview = el("preview");
    preview.classList.toggle("zoomable", view === "3d" && Boolean(details));
    let graphic = `<p>${t("preview.fixData")}</p>`;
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
        <button type="button" data-axis="${axis}" data-change="-1" aria-label="${t("aria.decreaseEdge", { label: label.toLowerCase() })}" ${canRemove ? "" : "disabled"}>−</button>
        ${value == null ? "" : `<output aria-label="${t("aria.layerCount")}">${value}</output>`}
        <button type="button" data-axis="${axis}" data-change="1" aria-label="${t("aria.increaseEdge", { label: label.toLowerCase() })}" ${canAdd ? "" : "disabled"}>+</button>
      </div></div>`).join("");
    el("drill-preview").innerHTML = view === "technical" && details ? drilling(p, details, technicalScale) : "";
    el("fabric-limit").hidden = view !== "3d";
    el("fabric-limit").textContent = t("fabric.limit", {
      size: dimensions(project.stock.roll),
      warning: blockedEdge ? t("fabric.limitWarning") : "",
    });
    if (previousAxis) {
      const selector = `button[data-axis="${previousAxis}"]`;
      const next = moduleControls.querySelector(`${selector}[data-change="${previousChange}"]:enabled`)
        ?? moduleControls.querySelector(`${selector}:enabled`);
      next?.focus({ preventScroll: true });
    }
    el("preview-title").textContent = t(view === "fill" ? "viewer.titleSheets" : "viewer.title");
    el("preview-exterior").textContent = panelSize(p);
    el("preview-sheet").textContent = dimensions(sheetWidth, sheetHeight, sheetDepth);
    el("preview-pattern").textContent = details
      ? t("pattern.perLayer", {
        n: f(details.perLayer), layers: f(details.layers),
        layerWord: t(details.layers === 1 ? "word.layerOne" : "word.layerMany"),
        sheets: f(details.sheets),
      }) : "";
    const internalSupports = p.braces.length + p.carriers.length;
    el("preview-reinforcement").textContent = `${f(internalSupports)} ${t(internalSupports === 1 ? "word.braceOne" : "word.braceMany")}`;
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
    showAlerts(oversized ? fabricLimitMessage(oversized.p) + t("fabric.limitAdvice") : "");
    const widerRoll = fabric.roll > stock.roll;
    const rollLabel = widerRoll
      ? t("purchase.rollAtLeast", { size: dimensions(fabric.roll) })
      : `${t("purchase.rollNeeded")} ${dimensions(fabric.roll)}`;
    const woodTotal = wood.reduce((sum, profile) => sum + profile.bars.length, 0);
    el("summary").textContent = t("results.summary", {
      n: f(count), panelWord: t(count === 1 ? "word.panelOne" : "word.panelMany"),
      area: f(faceArea * 10000),
    });
    const stats = [
      [t("stat.wood"), t("stat.woodValue", { n: f(woodTotal) }), t("stat.woodDetail")],
      [t("stat.fabric"), dimensions(fabric.purchase * 1000), widerRoll ? rollLabel : t("stat.fabricDetail", { n: f(stock.waste) })],
      [t("stat.screws"), t("stat.screwsValue", { n: f(frameScrews + braceScrews + supportScrews) }), t("stat.screwsDetail")],
      [t("stat.absorbent"), t("stat.absorbentValue", { n: f(sheets), sheetWord: t(sheets === 1 ? "word.sheetOne" : "word.sheetMany") }), t("stat.absorbentDetail")],
    ];
    el("totals").innerHTML = stats.map(([label, value, detail]) =>
      `<div class="card stat"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`).join("");
    const purchase = [
      ...wood.map(profile => [
        t("stat.wood"), stockSize(profile.boardLength, profile),
        t("purchase.pieces", { n: f(profile.bars.length) }),
        t("purchase.net", {
          size: dimensions(profile.net),
          extra: profile.boardLength > stock.board
            ? t("purchase.proposedBoard", { size: dimensions(profile.pieces[0].length) }) : "",
        }),
      ]),
      [t("stat.fabric"), dimensions(fabric.roll, fabric.purchase * 1000, null),
        t("purchase.fabricLength", { size: dimensions(fabric.purchase * 1000) }),
        t("purchase.fabricDetail", {
          area: f(fabric.area * 10000), n: f(stock.waste),
          extra: widerRoll ? t("purchase.rollTooNarrow", { size: dimensions(stock.roll) }) : "",
        })],
      [t("stat.absorbent"), dimensions(stock.sheetWidth, stock.sheetHeight, stock.sheetDepth),
        t("stat.absorbentValue", { n: f(sheets), sheetWord: t(sheets === 1 ? "word.sheetOne" : "word.sheetMany") }),
        t("purchase.wholeSheets")],
      [t("purchase.frameScrews"), t("purchase.totalCorners"),
        t("purchase.pieces", { n: f(frameScrews) }), t("purchase.cornersDetail")],
      ...(braceScrews ? [[t("purchase.braceScrews"), t("purchase.perSupport"),
        t("purchase.pieces", { n: f(braceScrews) }), t("purchase.twoPerEnd")]] : []),
      [t("purchase.mountingScrews"), t("purchase.mountingDetail"),
        t("purchase.pieces", { n: f(supportScrews) }), t("purchase.perGroup")],
      ...Object.keys(types).filter(type => supports[type]).map(type => [
        t("purchase.supports"), t(types[type].support),
        t("purchase.pieces", { n: f(supports[type]) }),
        t(type === "freestanding" ? "purchase.feetIncluded" : "purchase.hardware"),
      ]),
    ];
    const cuts = entries.flatMap(({ p, data: details }) => [
      ...details.cuts.map(c => [group(p), c.name, cutSize(c), f(c.count), f(c.count * p.quantity)]),
      [group(p), t("cuts.fabric"), fabricSize(details.fabric), "1", f(p.quantity)],
      [group(p), t("cuts.absorbent"), dimensions(stock.sheetWidth, stock.sheetHeight, stock.sheetDepth),
        f(details.sheets), f(details.sheets * p.quantity)],
      ...details.absorption.parts.flatMap((parts, index) => {
        const tile = details.absorption.tiles[index];
        if (parts.length === 1 && parts[0].width === tile.width && parts[0].height === tile.height) return [];
        return parts.map(part => [group(p), t("cuts.absorbentPart", { n: index + 1 }),
          dimensions(part.width, part.height, stock.sheetDepth), f(details.layers), f(details.layers * p.quantity)]);
      }),
    ]);
    const purchaseHead = [t("purchase.material"), `${sizeOrder()} / ${t("purchase.item")}`, t("purchase.need"), t("purchase.notes")];
    const cutHead = [t("cuts.group"), t("cuts.piece"), sizeOrder(), t("cuts.perPanel"), t("cuts.total")];
    el("purchase").innerHTML = table(t("results.materialsTitle"), purchaseHead, purchase, fabricDepth());
    el("cuts").innerHTML = table(t("cuts.title"), cutHead, cuts, fabricDepth());
    const plan = wood.flatMap(profile => profile.bars.map((bar, i) => [
      t("plan.boardName", { size: stockSize(profile.boardLength, profile), n: i + 1 }),
      bar.cuts.map(cut => `${cut.name} ${cutSize(cut)}`).join(" + "), dimensions(bar.left),
    ]));
    const rolls = fabric.rows.map((row, i) => [
      `${i + 1}`, row.cuts.map(fabricSize).join(" + "), dimensions(row.length),
    ]);
    const boardHead = [t("plan.boardHeader", { size: sizeOrder() }), t("plan.cutsHeader", { size: sizeOrder() }), t("plan.residue")];
    const rollHead = [t("plan.strip"), t("plan.cutsHeader", { size: sizeOrder() }), t("plan.rollLength")];
    el("cut-plan").innerHTML = `<summary>${t("plan.title")}</summary>`
      + table(t("plan.boards"), boardHead, plan, t("plan.kerfNote", { size: dimensions(stock.kerf) }))
      + table(t("plan.rolls"), rollHead, rolls, rollLabel);
    csvRows = [[t("csv.project"), project.name || t("csv.defaultProject")], [], purchaseHead, ...purchase, [], cutHead, ...cuts,
      [], boardHead, ...plan, [], rollHead, ...rolls, [], [fabricDepth()]];
    el("guides").innerHTML = entries.map(({ p, data: details }) => guide(p, details)).join("");
  }

  function guide(p, details) {
    const [uprights, rails] = details.cuts;
    const fixing = p.type === "freestanding"
      ? t("guide.fixFreestanding", {
        n: f(p.supports), size: dimensions(p.footWidth, p.footThickness, p.footLength), size2: dimensions(p.wallGap),
      })
      : p.type === "cloud"
      ? t("guide.fixCloud", { n: f(p.supports) })
      : t("guide.fixWall", { n: f(p.supports) });
    const steps = [
      [t("guide.cutFrame"), t("guide.cutFrameText", { size: cutSize(uprights), size2: cutSize(rails) })],
      [t("guide.assembleSquare"), t("guide.assembleSquareText", {
        sides: t(p.join === "vertical" ? "guide.sidesVertical" : "guide.sidesHorizontal"), n: f(p.cornerScrews),
      })],
      ...(p.braces.length ? [[t("guide.mountBraces"), t("guide.mountBracesText", {
        extra: p.carriers.length ? t("guide.mountBracesExtra") : "",
      })]] : []),
      [t("guide.fillCore"), t("guide.fillCoreText", {
        size: dimensions(details.innerWidth, details.innerHeight, p.fillDepth),
        n: f(details.perLayer), sheetWord: t(details.perLayer === 1 ? "word.sheetOne" : "word.sheetMany"),
        layers: f(details.layers), layerWord: t(details.layers === 1 ? "word.layerOne" : "word.layerMany"),
      })],
      [t("guide.wrapPanel"), t("guide.wrapPanelText", {
        size: fabricSize(details.fabric), axis: t("wrap." + details.fabric.wrapAxis), wrap: dimensions(p.wrap),
      })],
      [t("guide.prepareMounting"), p.supports ? fixing : p.type === "freestanding"
        ? t("guide.mountingFreestanding") : t("guide.mountingUndefined")],
    ];
    return `<article class="card guide"><div class="guide-header"><h3>${safe(group(p))}</h3>
      <p>${t("guide.pieces", { n: f(p.quantity) })}</p></div>
      <div class="guide-grid"><div class="guide-drawings"><div class="drawing">${technical(p, details, technicalScale)}</div><div class="drawing">${absorption(p, details, technicalScale)}</div></div>
      <ol>${steps.map(([name,text])=>`<li><strong>${name}</strong><p>${safe(text)}</p></li>`).join("")}</ol></div>${drilling(p, details, technicalScale)}</article>`;
  }

  function refresh() {
    const selected = project.panels[project.selected];
    const { sheetWidth, sheetHeight, sheetDepth } = project.stock;
    if (selected) el("module-info").textContent = t("info.sheet", {
      size: dimensions(sheetWidth, sheetHeight, sheetDepth), size2: dimensions(2 * selected.thickness),
    });
    list();
    el("print-title").textContent = project.name
      ? `${t("csv.defaultProject")} · ${project.name}` : t("csv.defaultProject");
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

  function renderTypes() {
    el("types").innerHTML = Object.entries(types).map(([value, spec]) =>
      `<button type="button" data-type="${value}">${t(spec.label)}</button>`).join("");
  }
  renderTypes();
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
      const next = defaultGroup("wall");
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
        showAlerts(t("validation.invalid", {
          kind: t(isLength ? "validation.length" : "validation.integer"),
          min: f(Number(field.min)), max: f(Number(field.max)),
          unit: isLength ? t("validation.cm") : "",
        }));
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
      `<figure>${perspective(p, details, { rotation: 32, interactive: false })}<figcaption>${safe(group(p))} · ${t("guide.pieces", { n: f(p.quantity) })}</figcaption></figure>`).join("");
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
    link.download = t("csv.filename");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  });

  const languageSelect = el("language");
  languageSelect.value = I18n.locale();
  languageSelect.addEventListener("change", () => I18n.setLocale(languageSelect.value));
  window.addEventListener("languagechange", () => {
    languageSelect.value = I18n.locale();
    renderTypes();
    syncFields();
    refresh();
  });

  syncFields();
  refresh();
})();
