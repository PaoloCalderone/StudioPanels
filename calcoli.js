(function (root) {
  "use strict";

  // Display text lives in the translation layer; data keys stay language-neutral.
  const tr = (key, vars) => (root.I18n?.t ?? (value => value))(key, vars);
  const types = {
    wall: { label: "type.wall", support: "support.wall", supports: 2, screws: 0 },
    freestanding: { label: "type.freestanding", support: "support.freestanding", supports: 2, screws: 2 },
    cloud: { label: "type.cloud", support: "support.cloud", supports: 4, screws: 0 },
  };
  const legacyTypes = { parete: "wall", autoportante: "freestanding", cloud: "cloud" };

  const defaultStock = { board: 2400, kerf: 3, roll: 1450, waste: 10, rotate: true, sheetWidth: 600, sheetHeight: 1200, sheetDepth: 50 };
  const edges = {
    left: { axis: "x", along: "y", size: "width", span: "height", before: true },
    right: { axis: "x", along: "y", size: "width", span: "height", before: false },
    top: { axis: "y", along: "x", size: "height", span: "width", before: true },
    bottom: { axis: "y", along: "x", size: "height", span: "width", before: false },
  };

  function panel(type = "wall") {
    const normalized = legacyTypes[type] ?? type;
    const spec = types[normalized] ?? types.wall;
    return {
      type: types[normalized] ? normalized : "wall", quantity: 1, thickness: 20, join: "vertical",
      wrap: 45, cornerScrews: 2, supports: spec.supports,
      supportScrews: spec.screws, footLength: 300, footWidth: 100, footThickness: 20, wallGap: 100,
      columns: 1, rows: 1, stack: 1, orientation: "upright",
    };
  }

  function derive(p) {
    const { width: w, height: h, depth: d, thickness: t } = p;
    const innerWidth = w - 2 * t;
    const innerHeight = h - 2 * t;
    if (innerWidth <= 0 || innerHeight <= 0) throw new Error(tr("error.thickness"));
    if (p.type === "freestanding" && p.supports * p.footWidth > w) {
      throw new Error(tr("error.feetWidth"));
    }
    const vertical = p.join === "vertical";
    const cuts = [
      { name: tr("cut.verticalSide"), length: vertical ? h : innerHeight, width: d, thickness: t, axis: "y", count: 2 },
      { name: tr("cut.horizontalSide"), length: vertical ? innerWidth : w, width: d, thickness: t, axis: "x", count: 2 },
    ];
    if (p.type === "freestanding" && p.supports) cuts.push({
      name: tr("cut.feet"), length: p.footLength, width: p.footWidth, thickness: p.footThickness, axis: "z", count: p.supports,
    });
    const internalCuts = new Map();
    for (const { axis, length } of [...p.braces, ...p.carriers]) {
      const name = tr(axis === "x" ? "cut.internalHorizontal" : "cut.internalVertical");
      const key = `${axis}:${length}`;
      if (!internalCuts.has(key)) internalCuts.set(key, { name, length, width: p.braceWidth, thickness: t, axis, count: 0 });
      internalCuts.get(key).count++;
    }
    cuts.push(...internalCuts.values());
    const supportPoints = mountingPoints(p);
    const holes = screwHoles(p, supportPoints);
    return {
      cuts, innerWidth, innerHeight,
      area: w * h / 1e6,
      holes, supportPoints,
      frameScrews: holes.filter(hole => hole.kind === "corners").length,
      braceScrews: holes.filter(hole => hole.kind === "braces").length,
      supportScrews: p.supports * p.supportScrews,
    };
  }

  function screwHoles(p, supportPoints) {
    const { width: w, height: h, depth: d, thickness: t } = p;
    const holes = [];
    const mm = value => Math.round(value * 10) / 10;
    const add = (face, kind, u, v, clearance = Infinity) => {
      const [along, across] = face === "back" ? [w, h] : [face === "left" || face === "right" ? h : w, d];
      u = mm(u);
      v = mm(v);
      holes.push({ face, kind, u, v, clearance: Math.min(u, along - u, v, across - v, clearance) });
    };
    const positions = (count, halfThickness) => {
      const inset = Math.min(halfThickness, d / 3);
      return Array.from({ length: count }, (_, i) => mm(count === 1 ? d / 2 : inset + i * (d - 2 * inset) / (count - 1)));
    };
    const vertical = p.join === "vertical";
    const evenDepths = count => Array.from({ length: count }, (_, i) => mm(d * (i + 1) / (count + 1)));
    const cornerDepths = evenDepths(p.cornerScrews);
    const braceDepths = evenDepths(2);
    for (const face of vertical ? ["left", "right"] : ["top", "bottom"]) {
      const span = vertical ? h : w;
      for (const u of [t / 2, span - t / 2]) {
        for (const v of cornerDepths) add(face, "corners", u, v, t / 2);
      }
    }
    for (const piece of [...p.braces, ...p.carriers]) {
      const horizontal = piece.axis === "x";
      const span = (horizontal ? w : h) - 2 * t;
      for (const end of [0, 1]) {
        const point = piece.start + end * piece.length;
        const u = t + piece.line;
        if (point === 0 || point === span) {
          const face = horizontal ? (end ? "right" : "left") : (end ? "bottom" : "top");
          for (const v of braceDepths) add(face, "braces", u, v);
        } else {
          const inset = Math.min(t / 2, piece.length / 3);
          const along = t + point + (end ? -1 : 1) * inset;
          for (const offset of [-t / 6, t / 6]) {
            add("back", "braces", horizontal ? along : u + offset, horizontal ? u + offset : along, Math.min(inset, t / 3));
          }
        }
      }
    }
    const footDepths = positions(p.supportScrews, Math.max(t, p.footThickness) / 2);
    const bottomPieces = vertical ? [[0, t], [t, w - t], [w - t, w]] : [[0, w]];
    for (const [i, { u, left, front }] of supportPoints.entries()) {
      const right = left + p.footWidth;
      const [start, end] = bottomPieces.map(([a, b]) => [Math.max(left, a), Math.min(right, b)])
        .reduce((widest, segment) => segment[1] - segment[0] > widest[1] - widest[0] ? segment : widest);
      const inset = Math.min(t / 2, (end - start) / 2);
      const x = mm(Math.max(start + inset, Math.min(end - inset, u)));
      for (const [index, depth] of footDepths.entries()) {
        const clearance = Math.min(x - start, end - x, depth, d - depth);
        const frame = { u: x, v: depth, clearance };
        holes.push({ face: `foot ${i + 1}`, footIndex: i + 1, kind: "mounting", id: `P${i + 1}.${index + 1}`,
          u: mm(x - left), v: mm(depth - front), clearance, frame });
      }
    }
    return holes;
  }

  function mountingPoints(p) {
    if (p.type !== "freestanding") return [];
    return Array.from({ length: p.supports }, (_, i) => {
      const margin = Math.max(p.footWidth / 2, p.join === "horizontal" ? p.thickness : 0);
      const pitch = p.supports === 1 ? 0 : Math.min(p.width / p.supports, (p.width - 2 * margin) / (p.supports - 1));
      const u = Math.round((p.width / 2 + (i - (p.supports - 1) / 2) * pitch) * 10) / 10;
      return { u, left: u - p.footWidth / 2, front: p.depth + p.wallGap - p.footLength };
    });
  }

  function lumber(entries, stock) {
    const profiles = new Map();
    for (const { p, data } of entries) for (const cut of data.cuts) {
      const key = `${cut.width} × ${cut.thickness}`;
      if (!profiles.has(key)) profiles.set(key, { key, width: cut.width, thickness: cut.thickness, pieces: [], bars: [] });
      const profile = profiles.get(key);
      for (let i = 0; i < cut.count * p.quantity; i++) profile.pieces.push(cut);
    }
    for (const profile of profiles.values()) {
      profile.pieces.sort((a, b) => b.length - a.length);
      const longest = profile.pieces[0].length;
      profile.boardLength = stock.board;
      if (longest > stock.board) {
        const lengths = [3000, 3600, 4000, 4800, 5000, 6000];
        profile.boardLength = lengths.find(length => length >= longest) ?? Math.ceil(longest / 500) * 500;
      }
      for (const cut of profile.pieces) {
        const { length } = cut;
        const fits = left => length === left || length + stock.kerf <= left;
        let bar = profile.bars.find(b => fits(b.left));
        if (!bar) {
          bar = { left: profile.boardLength, cuts: [] };
          profile.bars.push(bar);
        }
        const kerf = length === bar.left ? 0 : stock.kerf;
        bar.left -= length + kerf;
        bar.cuts.push(cut);
      }
      profile.net = profile.pieces.reduce((sum, cut) => sum + cut.length, 0);
    }
    return [...profiles.values()];
  }

  function fabricPlan(entries, stock) {
    const orientations = entries.map(({ p }) => {
      const { width, height, depth, wrap } = p;
      // Each end closes with two opposing flaps that reach past the midpoint.
      const endAllowance = depth + 2 * wrap;
      const cuts = [
        { across: width + endAllowance, along: 2 * (height + depth) + wrap, wrapAxis: "height" },
        { across: 2 * (width + depth) + wrap, along: height + endAllowance, wrapAxis: "width" },
      ];
      return stock.rotate ? [...cuts, ...cuts.map(cut => ({ ...cut, across: cut.along, along: cut.across }))] : cuts;
    });
    const roll = Math.max(stock.roll, ...orientations.map(cuts => Math.min(...cuts.map(cut => cut.across))));
    const pieces = orientations.map(cuts => cuts.filter(cut => cut.across <= roll)
      .sort((a, b) => a.along - b.along || a.across - b.across)[0]);
    const rectangles = entries.flatMap(({ p }, i) => Array(p.quantity).fill(pieces[i]));
    const area = rectangles.reduce((sum, cut) => sum + cut.across * cut.along, 0) / 1e6;
    const rows = [];
    for (const cut of rectangles.sort((a, b) => b.along - a.along || b.across - a.across)) {
      let row = rows.find(row => row.left >= cut.across);
      if (!row) {
        row = { left: roll, length: cut.along, cuts: [] };
        rows.push(row);
      }
      row.left -= cut.across;
      row.cuts.push(cut);
    }
    const length = rows.reduce((sum, row) => sum + row.length, 0);
    return { area, rows, pieces, roll, length, purchase: Math.ceil(length * (100 + stock.waste) / 1000) / 100 };
  }

  function panelDimensions(p, stock) {
    const tiles = panelTiles(p, stock);
    const { width, height } = tileBounds(tiles);
    const braces = braceLayout(tiles, stock.sheetHeight);
    const vertical = tiles.filter(tile => tile.height > tile.width);
    const joins = new Set(vertical.filter(tile => vertical.some(other =>
      other.x === tile.x && other.y === tile.y + tile.height)).map(tile => tile.y + tile.height));
    for (const line of joins) {
      if (braces.some(piece => piece.axis === "x" && piece.line === line)) continue;
      braces.push({ axis: "x", line, start: 0, length: width, level: 0, support: true });
    }
    const carriers = [];
    for (const axis of ["x", "y"]) {
      const span = axis === "x" ? height : width;
      const positions = new Set(braces.filter(brace => brace.axis !== axis)
        .flatMap(brace => [brace.start, brace.start + brace.length]).filter(value => value > 0 && value < span));
      for (const line of positions) carriers.push({ axis, line, start: 0, length: axis === "x" ? width : height, level: 1 });
    }
    const fillDepth = p.stack * stock.sheetDepth;
    const mountedFeet = p.type === "freestanding" && p.supports > 0;
    return {
      ...p,
      footLength: mountedFeet ? Math.max(p.footLength, fillDepth + p.wallGap + p.footThickness) : p.footLength,
      tiles, braces, carriers, fillDepth, braceWidth: fillDepth,
      width: width + 2 * p.thickness,
      height: height + 2 * p.thickness,
      depth: fillDepth,
    };
  }

  function fitsFabricWidth(p, stock) {
    return Math.min(p.width, p.height) <= stock.roll;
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
    const { sizing, width, height, depth, feetEnabled, ...fields } = saved;
    const defaults = panel(saved.type);
    const p = { ...defaults, ...fields };
    if (p.type === "freestanding" && feetEnabled === false) p.supports = 0;
    if (sizing === "modules" || width == null || height == null || depth == null) return p;

    const { sheetWidth, sheetHeight, sheetDepth } = stock;
    const nearest = value => Math.max(1, Math.min(12, Math.round(value)));
    const starterHeight = p.type === "freestanding" ? 1800 : 1200;
    if (p.thickness === 18 && width === 1200 && height === starterHeight && depth === 100) {
      p.thickness = defaults.thickness;
    }
    p.stack = nearest(depth / sheetDepth);
    const feet = p.type === "freestanding" && p.supports > 0;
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
    const parts = p.tiles.map(tile => [{ ...tile }]);
    for (const beam of [...p.braces, ...p.carriers]) {
      const horizontal = beam.axis === "x";
      const x = horizontal ? beam.start : beam.line - p.thickness / 2;
      const y = horizontal ? beam.line - p.thickness / 2 : beam.start;
      const right = x + (horizontal ? beam.length : p.thickness);
      const bottom = y + (horizontal ? p.thickness : beam.length);
      for (const [index, pieces] of parts.entries()) {
        parts[index] = pieces.flatMap(part => {
          const pr = part.x + part.width, pb = part.y + part.height;
          const l = Math.max(x, part.x), r = Math.min(right, pr);
          const t = Math.max(y, part.y), b = Math.min(bottom, pb);
          if (l >= r || t >= b) return [part];
          return [
            { x: part.x, y: part.y, width: part.width, height: t - part.y },
            { x: part.x, y: b, width: part.width, height: pb - b },
            { x: part.x, y: t, width: l - part.x, height: b - t },
            { x: r, y: t, width: pr - r, height: b - t },
          ].filter(piece => piece.width > 0 && piece.height > 0);
        });
      }
    }
    return { tiles: p.tiles, parts, layerDepths: Array(p.stack).fill(stock.sheetDepth) };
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
    const fabric = fabricPlan(entries, stock);
    entries.forEach((entry, index) => { entry.data.fabric = fabric.pieces[index]; });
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
      fabric,
    };
  }

  const api = { types, legacyTypes, defaultStock, panel, restorePanel, panelDimensions, fitsFabricWidth, editEdge, rotateTile, removeTile, derive, summarize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PanelMath = api;
})(globalThis);
