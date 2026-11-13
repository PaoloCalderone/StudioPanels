(function (root) {
  "use strict";

  const types = {
    parete: { label: "Parete", support: "Set staffa a parete", supports: 2, screws: 2 },
    autoportante: { label: "Autoportante", support: "Piede in legno", supports: 2, screws: 2 },
    cloud: { label: "Cloud", support: "Set sospensione", supports: 4, screws: 0 },
  };

  const defaultStock = { board: 2400, kerf: 3, roll: 1450, waste: 10, rotate: true, sheetWidth: 600, sheetHeight: 1200, sheetDepth: 50 };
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
      wrap: 45, cornerScrews: 2, supports: spec.supports,
      supportScrews: spec.screws, feetEnabled: true, footLength: 300, footWidth: 100, footThickness: 20, wallGap: 100,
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
    const braceCuts = new Map();
    for (const brace of p.braces) {
      const name = brace.support ? "Travi orizzontali" : brace.axis === "x" ? "Rinforzi orizzontali" : "Rinforzi verticali";
      const key = `${name}:${brace.length}`;
      if (!braceCuts.has(key)) braceCuts.set(key, { name, length: brace.length, width: p.braceWidth, thickness: t, count: 0 });
      braceCuts.get(key).count++;
    }
    cuts.push(...braceCuts.values());
    for (const axis of ["x", "y"]) {
      const carriers = p.carriers.filter(carrier => carrier.axis === axis);
      if (carriers.length) cuts.push({
        name: axis === "x" ? "Correnti interni orizzontali" : "Correnti interni verticali",
        length: carriers[0].length, width: p.braceWidth, thickness: t, count: carriers.length,
      });
    }
    const fabric = [
      { name: "Fronte e bordi", width: w + 2 * (d + p.wrap), height: h + 2 * (d + p.wrap) },
      { name: "Retro", width: w, height: h },
    ];
    const supportPoints = mountingPoints(p);
    const holes = screwHoles(p, supportPoints);
    return {
      cuts, fabric, innerWidth, innerHeight,
      area: w * h / 1e6,
      holes, supportPoints,
      frameScrews: holes.filter(hole => hole.kind === "Angoli").length,
      braceScrews: holes.filter(hole => hole.kind === "Rinforzi").length,
      supportScrews: holes.filter(hole => hole.kind === "Supporti").length,
    };
  }

  function screwHoles(p, supportPoints) {
    const { width: w, height: h, depth: d, thickness: t } = p;
    const holes = [];
    const mm = value => Math.round(value * 10) / 10;
    const add = (face, kind, u, v) => holes.push({ face, kind, u: mm(u), v: mm(v) });
    const positions = (count, length, center = length / 2) => Array.from({ length: count }, (_, i) =>
      Math.round((center + (i + 1) * length / (count + 1) - length / 2) * 10) / 10);
    const vertical = p.join === "vertical";
    const cornerDepths = positions(p.cornerScrews, d);
    const braceDepths = cornerDepths.length >= 2 ? [cornerDepths[0], cornerDepths.at(-1)] : positions(2, d);
    for (const face of vertical ? ["Sinistra", "Destra"] : ["Alto", "Basso"]) {
      const span = vertical ? h : w;
      for (const u of [t / 2, span - t / 2]) {
        for (const v of cornerDepths) add(face, "Angoli", u, v);
      }
    }
    for (const piece of [...p.braces, ...p.carriers]) {
      const horizontal = piece.axis === "x";
      const span = (horizontal ? w : h) - 2 * t;
      for (const end of [0, 1]) {
        const point = piece.start + end * piece.length;
        const u = t + piece.line;
        if (point === 0 || point === span) {
          const face = horizontal ? (end ? "Destra" : "Sinistra") : (end ? "Basso" : "Alto");
          for (const v of braceDepths) add(face, "Rinforzi", u, v);
        } else {
          const along = t + point + (end ? -1 : 1) * t / 4;
          for (const offset of [-t / 4, t / 4]) {
            add("Retro", "Rinforzi", horizontal ? along : u + offset, horizontal ? u + offset : along);
          }
        }
      }
    }
    for (const [i, { face, u, v, zone, left, front }] of supportPoints.entries()) {
      if (face === "Basso") {
        for (const [index, depth] of positions(p.supportScrews, d).entries()) {
          const frame = { u: mm(u), v: depth };
          holes.push({ face: `Piede ${i + 1}`, kind: "Supporti", id: `P${i + 1}.${index + 1}`,
            u: mm(frame.u - left), v: mm(frame.v - front), frame });
        }
      } else {
        for (const position of positions(p.supportScrews, Math.min(60, zone), u)) add(face, "Supporti", position, v);
      }
    }
    return holes;
  }

  function mountingPoints(p) {
    return Array.from({ length: p.supports }, (_, i) => {
      if (p.type === "autoportante") {
        const margin = Math.max(p.footWidth / 2, p.join === "horizontal" ? p.thickness : 0);
        const pitch = p.supports === 1 ? 0 : Math.min(p.width / p.supports, (p.width - 2 * margin) / (p.supports - 1));
        const u = Math.round((p.width / 2 + (i - (p.supports - 1) / 2) * pitch) * 10) / 10;
        return { face: "Basso", u, v: p.depth / 2, left: u - p.footWidth / 2, front: p.depth + p.wallGap - p.footLength };
      }
      const upper = p.type === "cloud" ? Math.ceil(p.supports / 2) : p.supports;
      const lower = i >= upper;
      const count = lower ? p.supports - upper : upper;
      const zone = (p.width - 2 * p.thickness) / count;
      return { face: "Retro", u: p.thickness + zone * ((lower ? i - upper : i) + .5),
        v: lower ? p.height - p.thickness / 2 : p.thickness / 2, zone };
    });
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
    const pieces = [];
    let area = 0;
    const seam = 15;
    const fits = (w, h) => w <= stock.roll || (stock.rotate && h <= stock.roll);
    for (const { p, data } of entries) {
      const cuts = [];
      for (const cloth of data.fabric) {
        if (fits(cloth.width, cloth.height)) {
          cuts.push({ ...cloth, count: 1 });
          continue;
        }
        const turn = stock.rotate && cloth.height < cloth.width;
        const across = turn ? cloth.height : cloth.width;
        const along = turn ? cloth.width : cloth.height;
        const strips = Math.ceil((across - 2 * seam) / (stock.roll - 2 * seam));
        for (let i = 0; i < strips; i++) {
          const width = i === strips - 1 ? across + 2 * seam * (strips - 1) - stock.roll * i : stock.roll;
          cuts.push({ name: `${cloth.name} · telo ${i + 1}/${strips}`, width, height: along, count: 1, sewn: true });
        }
      }
      pieces.push(cuts);
      for (const cloth of cuts) {
        area += cloth.width * cloth.height * p.quantity / 1e6;
        for (let i = 0; i < p.quantity; i++) rectangles.push(cloth);
      }
    }
    const rows = [];
    for (const cloth of rectangles.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height))) {
      const options = [{ across: cloth.width, along: cloth.height }];
      if (stock.rotate && !cloth.sewn && cloth.width !== cloth.height) options.push({ across: cloth.height, along: cloth.width });
      const valid = options.filter(o => o.across <= stock.roll);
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
    return { area, rows, pieces, seam, length, purchase: Math.ceil(length * (1 + stock.waste / 100) / 10) / 100 };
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
    return {
      ...p,
      supports: p.type === "autoportante" && p.feetEnabled === false ? 0 : p.supports,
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
    const feet = p.type === "autoportante" && p.feetEnabled !== false && p.supports;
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

  const api = { types, defaultStock, panel, restorePanel, panelDimensions, fitsFabricWidth, editEdge, rotateTile, removeTile, derive, summarize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PanelMath = api;
})(globalThis);
