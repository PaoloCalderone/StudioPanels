(function (root) {
  "use strict";

  const types = {
    parete: { label: "Parete", support: "Set staffa a parete", supports: 2, screws: 2 },
    autoportante: { label: "Autoportante", support: "Piede in legno", supports: 2, screws: 2 },
    cloud: { label: "Cloud", support: "Set sospensione", supports: 4, screws: 0 },
  };

  const defaultStock = { board: 2400, kerf: 3, roll: 1600, waste: 8, rotate: true, sheetWidth: 600, sheetHeight: 1200, sheetDepth: 50 };
  const edges = {
    left: { axis: "x", along: "y", size: "width", span: "height", before: true },
    right: { axis: "x", along: "y", size: "width", span: "height", before: false },
    top: { axis: "y", along: "x", size: "height", span: "width", before: true },
    bottom: { axis: "y", along: "x", size: "height", span: "width", before: false },
  };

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
    for (const direction of ["x", "y"]) {
      const braces = p.braces.filter(brace => brace.axis === direction);
      if (braces.length) cuts.push({
        name: direction === "x" ? "Rinforzi orizzontali" : "Rinforzi verticali",
        length: braces[0].length, width: p.braceWidth, thickness: t, count: braces.length,
      });
    }
    for (const axis of ["x", "y"]) {
      const carriers = p.carriers.filter(carrier => carrier.axis === axis);
      if (carriers.length) cuts.push({
        name: axis === "x" ? "Correnti posteriori orizzontali" : "Correnti posteriori verticali",
        length: carriers[0].length, width: p.braceWidth, thickness: t, count: carriers.length,
      });
    }
    const fabric = [{ name: "Fronte e bordi", width: w + 2 * (d + p.wrap), height: h + 2 * (d + p.wrap) }];
    if (p.back) fabric.push({ name: "Retro", width: w, height: h });
    return {
      cuts, fabric, innerWidth, innerHeight,
      area: w * h / 1e6,
      frameScrews: p.cornerScrews * 4,
      braceScrews: 4 * (p.braces.length + p.carriers.length),
      supportScrews: p.supports * p.supportScrews,
    };
  }

  function lumber(entries, stock) {
    const profiles = new Map();
    for (const { p, data } of entries) for (const cut of data.cuts) {
      const key = `${cut.width} × ${cut.thickness}`;
      if (!profiles.has(key)) profiles.set(key, { key, pieces: [], bars: [] });
      const profile = profiles.get(key);
      for (let i = 0; i < cut.count * p.quantity; i++) profile.pieces.push(cut.length);
    }
    for (const profile of profiles.values()) {
      profile.pieces.sort((a, b) => b - a);
      const longest = profile.pieces[0];
      profile.boardLength = stock.board;
      if (longest > stock.board) {
        const lengths = [3000, 3600, 4000, 4800, 5000, 6000];
        profile.boardLength = lengths.find(length => length >= longest) ?? Math.ceil(longest / 500) * 500;
      }
      for (const length of profile.pieces) {
        const fits = left => length === left || length + stock.kerf <= left;
        let bar = profile.bars.find(b => fits(b.left));
        if (!bar) {
          bar = { left: profile.boardLength, cuts: [] };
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
    const tiles = panelTiles(p, stock);
    const { width, height } = tileBounds(tiles);
    const braces = braceLayout(tiles, stock.sheetHeight);
    const carriers = [];
    for (const axis of ["x", "y"]) {
      const span = axis === "x" ? height : width;
      const positions = new Set(braces.filter(brace => brace.axis !== axis)
        .flatMap(brace => [brace.start, brace.start + brace.length]).filter(value => value > 0 && value < span));
      for (const line of positions) carriers.push({ axis, line, start: 0, length: axis === "x" ? width : height, level: 1 });
    }
    const fillDepth = p.stack * stock.sheetDepth;
    return {
      ...p,
      tiles, braces, carriers, fillDepth, braceWidth: Math.max(40, 2 * p.thickness),
      width: width + 2 * p.thickness,
      height: height + 2 * p.thickness,
      depth: fillDepth + p.thickness * (Number(braces.length > 0) + Number(carriers.length > 0)),
    };
  }

  function tileBounds(tiles) {
    return {
      width: Math.max(...tiles.map(tile => tile.x + tile.width)),
      height: Math.max(...tiles.map(tile => tile.y + tile.height)),
    };
  }

  function tileSize(orientation, stock) {
    return orientation === "sideways"
      ? { width: stock.sheetHeight, height: stock.sheetWidth }
      : { width: stock.sheetWidth, height: stock.sheetHeight };
  }

  function panelTiles(p, stock) {
    if (p.tiles) return p.tiles;
    const { width, height } = tileSize(p.orientation, stock);
    const tiles = [];
    for (let row = 0; row < p.rows; row++) {
      for (let column = 0; column < p.columns; column++) {
        tiles.push({ x: column * width, y: row * height, width, height });
      }
    }
    return tiles;
  }

  function editEdge(p, stock, side, change, orientation) {
    const tiles = panelTiles(p, stock);
    const { axis, along, size, span, before } = edges[side];
    const bounds = tileBounds(tiles);
    if (change > 0) {
      const added = tileSize(orientation, stock);
      if (bounds[span] % added[span] || bounds[size] + added[size] > stock.sheetHeight * 12) return null;
      const strip = Array.from({ length: bounds[span] / added[span] }, (_, i) => ({
        ...added, [axis]: before ? 0 : bounds[size], [along]: i * added[span],
      }));
      const existing = before ? tiles.map(tile => ({ ...tile, [axis]: tile[axis] + added[size] })) : tiles;
      return { ...p, tiles: [...existing, ...strip], refillOnRotate: false };
    }
    const seams = [...new Set(tiles.map(tile => tile[axis]).filter(Boolean))].sort((a,b) => before ? a-b : b-a);
    const seam = seams.find(value => !tiles.some(tile => tile[axis] < value && tile[axis] + tile[size] > value));
    if (seam === undefined) return null;
    const remaining = tiles.filter(tile => before ? tile[axis] >= seam : tile[axis] < seam);
    return {
      ...p,
      tiles: before ? remaining.map(tile => ({ ...tile, [axis]: tile[axis] - seam })) : remaining,
      refillOnRotate: tiles.length === 2 && remaining.length === 1,
    };
  }

  function rotateTile(p, stock, index) {
    const tiles = panelTiles(p, stock);
    const selected = tiles[index];
    if (!selected) return null;
    const { x, y, width, height } = selected;
    const rotated = { ...selected, width: height, height: width };
    if (tiles.length === 1) {
      const next = [rotated];
      if (p.refillOnRotate) {
        next.push(width > height ? { ...rotated, x: x + height } : { ...rotated, y: y + width });
      }
      return { ...p, tiles: next, refillOnRotate: false };
    }

    // Two parallel dominoes can turn inside their shared square.
    const across = width < height ? "x" : "y";
    const along = across === "x" ? "y" : "x";
    const step = Math.min(width, height);
    const partner = [step, -step].map(offset => tiles.findIndex(tile =>
      tile.width === width && tile.height === height &&
      tile[along] === selected[along] && tile[across] === selected[across] + offset,
    )).find(i => i >= 0);
    if (partner === undefined) {
      // A lone strip on the perimeter needs a second rotated sheet to span the edge.
      const bounds = tileBounds(tiles);
      const acrossSize = across === "x" ? "width" : "height";
      const alongSize = across === "x" ? "height" : "width";
      const before = selected[across] === 0;
      const after = selected[across] + step === bounds[acrossSize];
      if (selected[along] !== 0 || selected[alongSize] !== bounds[alongSize] || (!before && !after)
        || bounds[acrossSize] + step > stock.sheetHeight * 12) return null;

      const next = tiles.map((tile, i) => i === index ? rotated
        : before ? { ...tile, [across]: tile[across] + step } : tile);
      next.push({ ...rotated, [along]: step });
      return { ...p, tiles: next };
    }

    const squareX = Math.min(x, tiles[partner].x);
    const squareY = Math.min(y, tiles[partner].y);
    const next = tiles.slice();
    next[index] = { ...rotated, x: squareX, y: squareY };
    next[partner] = { ...rotated, x: squareX + (width > height ? step : 0), y: squareY + (width < height ? step : 0) };
    return { ...p, tiles: next };
  }

  function removeTile(p, stock, index) {
    const tiles = panelTiles(p, stock);
    if (!tiles[index] || tiles.length <= 1) return null;
    const remaining = tiles.filter((_, i) => i !== index);
    const left = Math.min(...remaining.map(tile => tile.x));
    const top = Math.min(...remaining.map(tile => tile.y));
    const bounds = tileBounds(remaining);
    const area = remaining.reduce((sum, tile) => sum + tile.width * tile.height, 0);
    if (area !== (bounds.width - left) * (bounds.height - top)) return null;
    return {
      ...p,
      tiles: remaining.map(tile => ({ ...tile, x: tile.x - left, y: tile.y - top })),
      refillOnRotate: remaining.length === 1,
    };
  }

  function braceLayout(tiles, length) {
    const braces = [];
    for (const axis of ["x", "y"]) {
      const along = axis === "x" ? "width" : "height";
      const across = axis === "x" ? "y" : "x";
      const thickness = axis === "x" ? "height" : "width";
      const shortSides = new Set();
      const key = (side, line, start) => `${side}:${line}:${start}`;
      for (const tile of tiles) if (tile[along] * 2 === length) {
        shortSides.add(key(0, tile[across], tile[axis]));
        shortSides.add(key(1, tile[across] + tile[thickness], tile[axis]));
      }
      for (const tile of tiles) if (tile[along] === length) for (const side of [0, 1]) {
        const line = tile[across] + side * tile[thickness];
        const start = tile[axis];
        if (shortSides.has(key(1-side,line,start)) && shortSides.has(key(1-side,line,start+length/2))) {
          braces.push({ axis, line, start, length, level: 0 });
        }
      }
    }
    return braces;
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
    return { tiles: p.tiles, layerDepths: Array(p.stack).fill(stock.sheetDepth) };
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
      braceScrews: sum(({ data }) => data.braceScrews),
      supportScrews: sum(({ data }) => data.supportScrews),
      sheets: sum(({ data }) => data.sheets),
      supports: Object.fromEntries(Object.keys(types).map(type => [type, sum(({ p }) => p.type === type ? p.supports : 0)])),
      wood: lumber(entries, stock),
      fabric: fabricPlan(entries, stock),
    };
  }

  const api = { types, defaultStock, panel, restorePanel, panelDimensions, editEdge, rotateTile, removeTile, derive, summarize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PanelMath = api;
})(globalThis);
