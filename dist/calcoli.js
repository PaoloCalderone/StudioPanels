(function (root) {
  "use strict";

  const types = {
    parete: { label: "Parete", support: "Set staffa a parete", supports: 2, screws: 2 },
    autoportante: { label: "Autoportante", support: "Piede in legno", supports: 2, screws: 2 },
    cloud: { label: "Cloud", support: "Set sospensione", supports: 4, screws: 0 },
  };

  const defaultStock = { board: 2400, kerf: 3, roll: 1600, waste: 8, rotate: true, sheetWidth: 600, sheetHeight: 1200, sheetDepth: 50 };

  function panel(type = "parete") {
    const spec = types[type];
    return {
      type, quantity: 1, thickness: 20, join: "vertical",
      wrap: 45, back: false, cornerScrews: 2, supports: spec.supports,
      supportScrews: spec.screws, footLength: 300, footWidth: 100, footThickness: 20, wallGap: 100,
      columns: 1, rows: 1, stack: 1, orientation: "upright",
    };
  }

  function derive(p) {
    const { width: w, height: h, depth: d, thickness: t } = p;
    const innerWidth = w - 2 * t;
    const innerHeight = h - 2 * t;
    if (innerWidth <= 0 || innerHeight <= 0) throw new Error("Lo spessore del legno deve lasciare spazio al nucleo nel telaio.");
    if (p.type === "autoportante" && p.supports && p.footLength <= d + p.wallGap) {
      throw new Error("Il piede deve superare la profondità del pannello più il distacco dalla parete.");
    }
    if (p.type === "autoportante" && p.supports * p.footWidth > w) {
      throw new Error("La larghezza complessiva dei piedi supera la base del telaio.");
    }
    const vertical = p.join === "vertical";
    const cuts = [
      { name: "Montanti", length: vertical ? h : innerHeight, width: d, thickness: t, count: 2 },
      { name: "Traverse", length: vertical ? innerWidth : w, width: d, thickness: t, count: 2 },
    ];
    if (p.type === "autoportante" && p.supports) cuts.push({
      name: "Piedi", length: p.footLength, width: p.footWidth, thickness: p.footThickness, count: p.supports,
    });
    const fabric = [{ name: "Fronte e bordi", width: w + 2 * (d + p.wrap), height: h + 2 * (d + p.wrap) }];
    if (p.back) fabric.push({ name: "Retro", width: w, height: h });
    return {
      cuts, fabric, innerWidth, innerHeight,
      area: w * h / 1e6,
      frameScrews: p.cornerScrews * 4,
      supportScrews: p.supports * p.supportScrews,
    };
  }

  function lumber(entries, stock) {
    const profiles = new Map();
    for (const { p, data } of entries) for (const cut of data.cuts) {
      const key = `${cut.width} × ${cut.thickness}`;
      if (!profiles.has(key)) profiles.set(key, { key, pieces: [], bars: [], oversize: [] });
      const profile = profiles.get(key);
      for (let i = 0; i < cut.count * p.quantity; i++) profile.pieces.push(cut.length);
    }
    for (const profile of profiles.values()) {
      profile.pieces.sort((a, b) => b - a);
      for (const length of profile.pieces) {
        if (length > stock.board) {
          profile.oversize.push(length);
          continue;
        }
        const fits = left => length === left || length + stock.kerf <= left;
        let bar = profile.bars.find(b => fits(b.left));
        if (!bar) {
          bar = { left: stock.board, cuts: [] };
          profile.bars.push(bar);
        }
        const kerf = length === bar.left ? 0 : stock.kerf;
        bar.left -= length + kerf;
        bar.cuts.push(length);
      }
      profile.net = profile.pieces.reduce((sum, length) => sum + length, 0);
    }
    return [...profiles.values()];
  }

  function fabricPlan(entries, stock) {
    const rectangles = [];
    let area = 0;
    for (const { p, data } of entries) for (const cloth of data.fabric) {
      area += cloth.width * cloth.height * p.quantity / 1e6;
      for (let i = 0; i < p.quantity; i++) rectangles.push(cloth);
    }
    const rows = [];
    const oversize = [];
    for (const cloth of rectangles.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height))) {
      const options = [{ across: cloth.width, along: cloth.height }];
      if (stock.rotate && cloth.width !== cloth.height) options.push({ across: cloth.height, along: cloth.width });
      const valid = options.filter(o => o.across <= stock.roll);
      if (!valid.length) {
        oversize.push(cloth);
        continue;
      }
      const candidates = valid.flatMap(option => [
        ...rows.filter(row => row.left >= option.across).map(row => ({ option, row, extra: Math.max(0, option.along - row.length) })),
        { option, row: null, extra: option.along },
      ]);
      candidates.sort((a, b) => a.extra - b.extra || a.option.across - b.option.across);
      const { option, row } = candidates[0];
      const target = row || { left: stock.roll, length: 0, cuts: [] };
      if (!row) rows.push(target);
      target.left -= option.across;
      target.length = Math.max(target.length, option.along);
      target.cuts.push(option);
    }
    const length = rows.reduce((sum, row) => sum + row.length, 0);
    return { area, rows, length, purchase: Math.ceil(length * (1 + stock.waste / 100) / 10) / 100, oversize };
  }

  function panelDimensions(p, stock) {
    const rotated = p.orientation === "sideways";
    return {
      ...p,
      width: p.columns * (rotated ? stock.sheetHeight : stock.sheetWidth) + 2 * p.thickness,
      height: p.rows * (rotated ? stock.sheetWidth : stock.sheetHeight) + 2 * p.thickness,
      depth: p.stack * stock.sheetDepth,
    };
  }

  function restorePanel(saved, stock) {
    const { sizing, width, height, depth, ...fields } = saved;
    const defaults = panel(saved.type);
    const p = { ...defaults, ...fields };
    if (sizing === "modules" || width == null || height == null || depth == null) return p;

    const { sheetWidth, sheetHeight, sheetDepth } = stock;
    const nearest = value => Math.max(1, Math.min(12, Math.round(value)));
    const starterHeight = p.type === "autoportante" ? 1800 : 1200;
    if (p.thickness === 18 && width === 1200 && height === starterHeight && depth === 100) {
      p.thickness = defaults.thickness;
    }
    p.stack = nearest(depth / sheetDepth);
    const feet = p.type === "autoportante" && p.supports;
    if (feet) {
      const maxStack = Math.floor((p.footLength - p.wallGap - 1) / sheetDepth);
      p.stack = Math.min(p.stack, Math.max(1, maxStack));
    }
    const fit = orientation => {
      const sideways = orientation === "sideways";
      const stepWidth = sideways ? sheetHeight : sheetWidth;
      const stepHeight = sideways ? sheetWidth : sheetHeight;
      const minWidth = feet ? p.supports * p.footWidth : 0;
      const minColumns = Math.min(12, Math.ceil((minWidth - 2 * p.thickness) / stepWidth));
      const columns = Math.max(minColumns, nearest((width - 2 * p.thickness) / stepWidth));
      const rows = nearest((height - 2 * p.thickness) / stepHeight);
      const dimensions = panelDimensions({ ...p, orientation, columns, rows }, stock);
      return { orientation, columns, rows, error: Math.hypot(dimensions.width - width, dimensions.height - height) };
    };
    const current = fit(p.orientation);
    const alternative = fit(p.orientation === "sideways" ? "upright" : "sideways");
    const { orientation, columns, rows } = alternative.error < current.error ? alternative : current;
    return { ...p, orientation, columns, rows };
  }

  function absorptionLayout(p, stock) {
    const { sheetWidth, sheetHeight, sheetDepth } = stock;
    const rotated = p.orientation === "sideways";
    const stepWidth = rotated ? sheetHeight : sheetWidth;
    const stepHeight = rotated ? sheetWidth : sheetHeight;
    const tiles = [];
    for (let row = 0; row < p.rows; row++) {
      for (let column = 0; column < p.columns; column++) {
        tiles.push({ x: column * stepWidth, y: row * stepHeight, width: stepWidth, height: stepHeight });
      }
    }
    return { tiles, layerDepths: Array(p.stack).fill(sheetDepth) };
  }

  function summarize(panels, stock) {
    const entries = panels.map(config => {
      const p = panelDimensions(config, stock);
      const data = derive(p);
      const absorption = absorptionLayout(p, stock);
      const perLayer = absorption.tiles.length;
      const layers = absorption.layerDepths.length;
      return { p, data: { ...data, absorption, perLayer, layers, sheets: perLayer * layers } };
    });
    const sum = callback => entries.reduce((total, entry) => total + callback(entry) * entry.p.quantity, 0);
    return {
      entries,
      count: sum(() => 1),
      faceArea: sum(({ data }) => data.area),
      coreArea: sum(({ data }) => data.innerWidth * data.innerHeight / 1e6),
      frameScrews: sum(({ data }) => data.frameScrews),
      supportScrews: sum(({ data }) => data.supportScrews),
      sheets: sum(({ data }) => data.sheets),
      supports: Object.fromEntries(Object.keys(types).map(type => [type, sum(({ p }) => p.type === type ? p.supports : 0)])),
      wood: lumber(entries, stock),
      fabric: fabricPlan(entries, stock),
    };
  }

  const api = { types, defaultStock, panel, restorePanel, panelDimensions, derive, summarize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PanelMath = api;
})(globalThis);
