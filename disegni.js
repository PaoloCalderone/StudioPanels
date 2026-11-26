(function (root) {
  "use strict";
  const { types } = PanelMath;
  const tr = (key, vars) => (root.I18n?.t ?? (value => value))(key, vars);
  const faceLabel = face => face.startsWith("foot")
    ? tr("face.foot", { n: face.split(" ")[1] })
    : tr("face." + face);
  const makeFormatter = () => new Intl.NumberFormat(root.I18n?.locale() === "it" ? "it-IT" : "en-US", { maximumFractionDigits: 2 });
  let format = makeFormatter();
  root.addEventListener?.("languagechange", () => { format = makeFormatter(); });
  const number = value => format.format(value);
  const cm = value => number(value / 10);
  const dimensions = (...values) => values.map(value => value == null ? "–" : cm(value)).join(" × ") + " cm";
  const sheetWidth = 540;
  const drillWidth = 270;
  const frontSpaceMin = 148, sideSpaceMin = 116;
  const frontPadding = 49, sidePadding = 37, outerPadding = 36;

  // All print drawings use three SVG units per millimetre on paper.
  function drawingScale(panels) {
    let minimum = 0, minimumForPaper = 0;
    for (const p of panels) {
      const feet = p.type === "freestanding" && p.supports;
      const sideSpan = feet ? p.footLength : p.depth;
      minimum = Math.max(minimum, p.width * 3 / 187, p.height * 3 / 168,
        sideSpan * 3 / 132, p.depth * 3 / 150, feet ? p.footWidth * 3 / 187 : 0);
      minimumForPaper = Math.max(minimumForPaper,
        p.width * 3 / (sheetWidth - outerPadding - frontPadding - sideSpaceMin),
        sideSpan * 3 / (sheetWidth - outerPadding - sidePadding - frontSpaceMin),
        (p.width + sideSpan) * 3 / (sheetWidth - outerPadding - frontPadding - sidePadding));
    }
    const ratios = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 125, 150, 200, 250, 350, 500];
    const baseRatio = ratios.find(value => value >= minimum) ?? Math.ceil(minimum);
    const magnification = panels.some(p => p.depth === 50) ? 2.5 : 1.25;
    const ratio = Math.ceil(Math.max(baseRatio / magnification, minimumForPaper) * 2) / 2;
    return { ratio, scale: 3 / ratio };
  }


  function board(x, y, w, h, fill = "#ddaf79", stroke = "#8b653e") {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '" stroke="' + stroke + '"/>';
  }

  function measure(x1, y1, x2, y2, value, offset, vertical = false, label = "") {
    const ax = x1 + (vertical ? offset : 0), ay = y1 + (vertical ? 0 : offset);
    const bx = x2 + (vertical ? offset : 0), by = y2 + (vertical ? 0 : offset);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const rotation = vertical ? ' transform="rotate(-90 ' + mx + ' ' + my + ')"' : "";
    const textOffset = offset < 0 ? -5 : 14;
    return '<path class="dimension-line" d="M' + x1 + ' ' + y1 + 'L' + ax + ' ' + ay
      + 'M' + x2 + ' ' + y2 + 'L' + bx + ' ' + by + 'M' + ax + ' ' + ay + 'L' + bx + ' ' + by
      + 'M' + (ax - 3) + ' ' + (ay + 3) + 'l6 -6M' + (bx - 3) + ' ' + (by + 3) + 'l6 -6"/>'
      + '<text class="svg-dim" x="' + mx + '" y="' + (my + textOffset) + '"' + rotation + ' text-anchor="middle">'
      + label + dimensions(value) + '</text>';
  }

  function woodenFrame(p, x, y, scale) {
    const w = p.width * scale, h = p.height * scale, t = p.thickness * scale;
    return p.join === "vertical"
      ? board(x,y,t,h) + board(x+w-t,y,t,h) + board(x+t,y,w-2*t,t) + board(x+t,y+h-t,w-2*t,t)
      : board(x,y,w,t) + board(x,y+h-t,w,t) + board(x,y+t,t,h-2*t) + board(x+w-t,y+t,t,h-2*t);
  }

  function internalSupports(p, left, top, scale, uniformWood = false) {
    return [...p.braces, ...p.carriers].map(piece => {
      const horizontal = piece.axis === "x";
      const x = left + (p.thickness + (horizontal ? piece.start : piece.line - p.thickness / 2)) * scale;
      const y = top + (p.thickness + (horizontal ? piece.line - p.thickness / 2 : piece.start)) * scale;
      const width = (horizontal ? piece.length : p.thickness) * scale;
      const height = (horizontal ? p.thickness : piece.length) * scale;
      const fill = uniformWood ? undefined : piece.level ? "#7f9db1" : "#c58048";
      return board(x, y, width, height, fill);
    }).join("");
  }

  function assemblyPlacement(width, frontSpan, sideSpan) {
    const frontSpace = Math.max(frontSpaceMin, frontSpan + frontPadding);
    const sideSpace = Math.max(sideSpaceMin, sideSpan + sidePadding);
    const minimum = frontSpace + sideSpace + outerPadding;
    const free = Math.max(0, width - minimum);
    return {
      minimum,
      front: 24 + (frontSpace - frontSpan) / 2 + free * .28,
      side: 24 + frontSpace + (sideSpace - sideSpan) / 2 + free * .72,
    };
  }

  // Portrait panels give each sheet a narrow face. Shrink the caption until it
  // fits instead of dropping the size for a bare index, and keep a legible floor.
  function tileCaption(size, index, width, height) {
    const room = width - 6;
    const font = Math.min(9.5, 9.5 * room / (size.length * 5.25));
    if (room >= 20 && height >= 12 && font >= 6) return { text: size, font };
    if (width >= 21 && height >= 17) return { text: String(index + 1), font: 9.5 };
    return null;
  }

  function layoutDrawings(drawings, referenceWidth, printing) {
    const drawingRoom = width => width - 118;
    const drillEdges = new Map();
    const views = drawings.map(svg => {
      const container = svg.closest(".guide, .viewer");
      if (svg.classList.contains("assembly")) {
        const { width } = svg.getBoundingClientRect();
        const frontSpan = Number(svg.dataset.frontSpan);
        const sideSpan = Number(svg.dataset.sideSpan);
        const base = assemblyPlacement(sheetWidth, frontSpan, sideSpan);
        return { svg, width, base, frontSpan, sideSpan, minimum: base.minimum, reference: referenceWidth };
      }
      const row = svg.closest(".drill-content");
      const span = Number(svg.dataset.span);
      const edges = drillEdges.get(container) ?? { left: 0, right: 0, row };
      edges.left = Math.max(edges.left, Number(svg.dataset.quoteLeft) + 4);
      edges.right = Math.max(edges.right, span + Number(svg.dataset.quotePadding) + 4);
      drillEdges.set(container, edges);
      const width = drawingRoom(row.clientWidth);
      return { svg, width, container, row, span, minimum: Math.max(72, span + 48), reference: drawingRoom(referenceWidth - 18) };
    }).filter(view => printing || view.width > 0);
    const sideBySideFit = [...drillEdges.values()].filter(({ row }) => row.clientWidth >= 520)
      .map(({ row, left, right }) => (row.clientWidth - 248) / (left + right));
    const unit = Math.min(1.55, ...views.map(({ width, minimum, reference }) =>
      Math.min(width, reference > 0 ? reference : width) / minimum), ...sideBySideFit);
    for (const { svg, base, frontSpan, sideSpan, width, row, container, span } of views) {
      let available;
      if (base) {
        available = printing ? sheetWidth : width / unit;
        const position = assemblyPlacement(available, frontSpan, sideSpan);
        svg.querySelector(".assembly-front").setAttribute("transform", `translate(${position.front - base.front} 0)`);
        svg.querySelector(".assembly-side").setAttribute("transform", `translate(${position.side - base.side} 0)`);
      } else {
        const { left, right } = drillEdges.get(container);
        available = left + right;
        if (printing) {
          available = Math.max(300, left + span + Number(svg.dataset.quotePadding) + 4);
          const wide = available > sheetWidth - 190;
          row.classList.toggle("print-wide", wide);
          if (wide) available = sheetWidth;
          row.style.setProperty("--drill-paper-width", `${available / 3}mm`);
        } else {
          row.style.setProperty("--drill-screen-width", `${available * unit}px`);
        }
        const start = (drillWidth - span) / 2;
        svg.querySelector(".drill-geometry").setAttribute("transform", `translate(${left - start} 0)`);
      }
      svg.setAttribute("viewBox", `0 0 ${available} ${svg.viewBox.baseVal.height}`);
    }
  }

  function orthographic(p, data, { scale, ratio }, fill) {
    const { width, height, depth, thickness } = p;
    const { tiles, layerDepths } = data.absorption;
    const w = width * scale, h = height * scale, d = depth * scale, t = thickness * scale;
    const feet = data.supportPoints.length > 0;
    const sideSpan = feet ? p.footLength * scale : d;
    const { front: x, side: sideX } = assemblyPlacement(sheetWidth, w, sideSpan);
    const y = 46, floor = y + h;
    const frontOffset = feet ? -data.supportPoints[0].front * scale : 0;
    const side = sideX + frontOffset;
    const footHeight = feet ? p.footThickness * scale : 0;
    const footEnd = feet ? sideX + p.footLength * scale : side + d;
    const foot = feet ? '<path class="dimension-line" stroke-dasharray="3 3" d="M' + footEnd + ' 30V' + (floor + footHeight + 5) + '"/>'
      + board(sideX, floor, footEnd - sideX, footHeight)
      + measure(sideX, floor + footHeight, footEnd, floor + footHeight, p.footLength, 41)
      + (p.wallGap ? measure(side + d, y, footEnd, y, p.wallGap, -11) : "") : "";
    const inner = board(x + t, y + t, w - 2 * t, h - 2 * t, "#e9e7d9", "#99998c");
    const frame = woodenFrame(p, x, y, scale);
    const tileShapes = fill ? tiles.map((tile, index) => {
      const px = x + (thickness + tile.x) * scale, py = y + (thickness + tile.y) * scale;
      const pw = tile.width * scale, ph = tile.height * scale;
      const size = dimensions(tile.width, tile.height, layerDepths[0]);
      const caption = tileCaption(size, index, pw, ph);
      return '<g><title>' + tr("draw.sheetTitle", { n: index + 1, size }) + '</title>'
        + board(px, py, pw, ph, "#bed4e6", "#5b7890")
        + (caption ? '<text x="' + (px + pw / 2) + '" y="' + (py + ph / 2) + '" text-anchor="middle"'
          + ' dominant-baseline="central" class="svg-callout"' + (caption.font < 9.5 ? ' style="font-size:' + caption.font.toFixed(1) + 'px"' : "")
          + '>' + caption.text + '</text>' : "") + '</g>';
    }).join("") : "";
    let layerX = side;
    const stack = fill ? layerDepths.map(layer => {
      const size = layer * scale;
      const markup = '<g><title>' + tr("draw.layerTitle", { size: dimensions(layer) }) + '</title>'
        + board(layerX, y + t, size, h - 2 * t, "#bed4e6", "#5b7890") + '</g>';
      layerX += size;
      return markup;
    }).join("") : "";
    const notesY = floor + footHeight + (feet ? 72 : 45);
    const frontTitle = tr(fill ? "draw.frontSheets" : p.type === "cloud" ? "draw.plan" : "draw.front");
    const sideTitle = tr(fill ? "draw.sectionLayers" : feet ? "draw.sideGap" : "draw.sideSection");
    const lateralFace = data.holes.some(hole => hole.face === "right") ? "right" : "left";
    const lateralHoles = fill ? [] : data.holes.filter(hole => hole.face === lateralFace);
    const sideScrews = holeMarkers(lateralHoles.map(({ u, v, clearance }) => ({
      x: side + v * scale, y: y + u * scale, clearance,
    })), scale, { left: side, right: side + d, top: y, bottom: floor });
    const alt = fill
      ? tr("draw.sheetsAlt", { n: tiles.length, layers: layerDepths.length })
      : tr("draw.dimensionsAlt", { type: root.I18n?.typeName(p.type) ?? types[p.type].label.toLowerCase() });
    const frontCenter = x + w / 2, sideCenter = sideX + sideSpan / 2;
    return `<svg class="orthographic assembly" viewBox="0 0 ${sheetWidth} ${notesY + 21}" role="img"
      aria-label="${alt} ${tr("draw.unitCm")}" data-scale="${scale}" data-front-span="${w}" data-side-span="${sideSpan}">
      <g class="assembly-front">
        <text class="svg-label" x="${frontCenter}" y="16" text-anchor="middle">${frontTitle}</text>
        ${inner}${frame}${tileShapes}${internalSupports(p, x, y, scale)}
        ${measure(x, floor, x + w, floor, width, 13, false, tr("draw.base"))}
        ${measure(x, y, x, floor, p.height, -14, true, tr("draw.height"))}
        <text class="svg-dim" x="${frontCenter}" y="${notesY}" text-anchor="middle">${tr("draw.core", { size: dimensions(data.innerWidth, data.innerHeight, p.fillDepth) })}</text>
      </g>
      <g class="assembly-side">
        <text class="svg-label" x="${sideCenter}" y="16" text-anchor="middle">${sideTitle}</text>
        ${board(side, y, d, h)}${stack}${foot}${sideScrews}
        ${measure(side, floor, side + d, floor, depth, 13, false, tr("draw.depth"))}
        ${lateralHoles.length ? `<text class="svg-callout" x="${sideCenter}" y="${notesY}" text-anchor="middle">${tr(lateralFace === "right" ? "draw.holesRight" : "draw.holesLeft")}</text>` : ""}
        ${fill ? `<text class="svg-dim" x="${sideCenter}" y="${notesY}" text-anchor="middle">${layerDepths.length} × ${dimensions(layerDepths[0])}</text>` : ""}
      </g>
      <text class="svg-dim print-scale" x="22" y="${notesY + 13}">${tr("draw.scale", { n: number(ratio) })}</text>
    </svg>`;
  }

  const technical = (p, data, scale) => orthographic(p, data, scale, false);
  const absorption = (p, data, scale) => orthographic(p, data, scale, true);

  // Partition in view space. Polygons on the far side of each plane paint first.
  function depthOrder(items) {
    const ordered = [];
    const epsilon = 1e-6;
    function paint(list) {
      const polygons = list.filter(item => item.v.length > 2);
      if (!polygons.length) {
        ordered.push(...list);
        return;
      }
      const pivot = polygons[Math.floor(polygons.length / 2)];
      const [a, b, c] = (pivot.source ?? pivot).v;
      const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
      const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      const nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const length = Math.hypot(nx, ny, nz);
      const far = [], coplanar = [], near = [];
      for (const item of list) {
        const distances = item.v.map(v => {
          const d = (nx * (v.x - a.x) + ny * (v.y - a.y) + nz * (v.z - a.z)) / length;
          return Math.abs(d) <= epsilon ? 0 : d;
        });
        const positive = distances.some(d => d > 0);
        const negative = distances.some(d => d < 0);
        if (positive && negative) {
          const back = [], front = [];
          for (const [i, v] of item.v.entries()) {
            const j = (i + 1) % item.v.length;
            const d = distances[i], next = distances[j];
            if (d >= 0) back.push(v);
            if (d <= 0) front.push(v);
            if (d * next < 0) {
              const end = item.v[j], t = d / (d - next);
              const intersection = { x: v.x + (end.x - v.x) * t, y: v.y + (end.y - v.y) * t, z: v.z + (end.z - v.z) * t };
              back.push(intersection);
              front.push(intersection);
            }
          }
          const source = item.source ?? item;
          far.push({ ...item, v: back, source });
          near.push({ ...item, v: front, source });
        } else if (positive) far.push(item);
        else if (negative) near.push(item);
        else coplanar.push(item);
      }
      paint(far);
      ordered.push(...coplanar);
      paint(near);
    }
    paint(items.sort((a, b) => b.depth - a.depth));
    return ordered;
  }

  function perspective(p, data, { rotation = 24, pitch = 0, explosion = 0, selectedTile = null, interactive = true, viewportWidth = 520 } = {}) {
    const cloud = p.type === "cloud";
    const a = (rotation % 360) * Math.PI / 180;
    const tilt = (cloud ? .69 : .22) + pitch * Math.PI / 180;
    const points = [];
    const { width: w, height: h, depth: d, thickness: t } = p;
    const spread = Math.min(Math.max(w, h) * .52, 900) * explosion;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    function project(x, y, z) {
      const px = x-w/2, py = y-h/2, pz = z-d/2;
      const z0 = cloud ? py : pz, y0 = cloud ? -pz : py;
      const side = px*Math.cos(a)+z0*Math.sin(a);
      const back = -px*Math.sin(a)+z0*Math.cos(a);
      return { x:side, y:y0*Math.cos(tilt)+back*Math.sin(tilt), z:back*Math.cos(tilt)-y0*Math.sin(tilt) };
    }
    function add(x, y, z, width, height, depth, colors, tile = null) {
      const offset = [
        spread * ((x + width / 2) / w - .5),
        spread * ((y + height / 2) / h - .5),
        spread * Math.max(-.5, Math.min(.5, (z + depth / 2) / d - .5)),
      ];
      const shift = project(w / 2 + offset[0], h / 2 + offset[1], d / 2 + offset[2]);
      const vertices = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]
        .map(([i,j,k]) => {
          const vertex = project(x+i*width,y+j*height,z+k*depth);
          // Keep the assembled model's framing throughout the explosion.
          left = Math.min(left, vertex.x);
          right = Math.max(right, vertex.x);
          top = Math.min(top, vertex.y);
          bottom = Math.max(bottom, vertex.y);
          return { x: vertex.x + shift.x, y: vertex.y + shift.y, z: vertex.z + shift.z };
        });
      const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]];
      for (const [i, face] of faces.entries()) {
        const v = face.map(k => vertices[k]);
        const cross = (v[1].x-v[0].x)*(v[2].y-v[1].y)-(v[1].y-v[0].y)*(v[2].x-v[1].x);
        if (cross > 1e-7) points.push({ v, depth:v.reduce((sum,vertex)=>sum+vertex.z,0)/4, color:colors[i], tile });
      }
      return offset;
    }
    const wood = ["#d9a875","#b78657","#bd8f61","#b38352","#ebc291","#ab764e"];
    const core = ["#9fbdd5","#8ba9c0","#7697b1","#8babc4","#bad2e5","#7599b4"];
    const highlighted = ["#6597bf","#5789b1","#4b779d","#5785ab","#8ab6d6","#4b779d"];
    const vert = p.join === "vertical";
    const offsets = {
      left: add(0,vert ? 0 : t,0,t,vert ? h : h-2*t,d,wood),
      right: add(w-t,vert ? 0 : t,0,t,vert ? h : h-2*t,d,wood),
      top: add(vert ? t : 0,0,0,vert ? w-2*t : w,t,d,wood),
      bottom: add(vert ? t : 0,h-t,0,vert ? w-2*t : w,t,d,wood),
    };
    const { parts, layerDepths } = data.absorption;
    const depths = explosion ? layerDepths : [p.fillDepth];
    let z = p.fillDepth;
    for (const layerDepth of depths) {
      z -= layerDepth;
      parts.forEach((pieces, index) => {
        for (const part of pieces) {
          add(t + part.x,t + part.y,z,part.width,part.height,layerDepth,index === selectedTile ? highlighted : core,index);
        }
      });
    }
    const reinforcement = ["#c58048","#a86638","#a45b30","#ac6a3d","#d69c67","#91542d"];
    const carrier = ["#7f9db1","#648396","#627a8b","#6e8796","#91aebf","#627282"];
    const rearMembers = [];
    for (const piece of [...p.braces, ...p.carriers]) {
      const horizontal = piece.axis === "x";
      const x = t + (horizontal ? piece.start : piece.line - t / 2);
      const y = t + (horizontal ? piece.line - t / 2 : piece.start);
      const width = horizontal ? piece.length : t, height = horizontal ? t : piece.length;
      const offset = add(x,y,0,width,height,d,piece.level ? carrier : reinforcement);
      rearMembers.push({ x, y, width, height, offset });
    }
    for (const [i, foot] of data.supportPoints.entries()) {
      offsets[`foot ${i + 1}`] = add(foot.left,h,foot.front,p.footWidth,p.footThickness,p.footLength,wood);
    }
    const screwLength = Math.min(55, t + 25) * explosion;
    const screwGap = spread * .12;
    const screwPositions = data.holes.flatMap(hole => {
      const { face, frame, u, v } = hole;
      const placements = {
        left: [[0, u, v], [-1,0,0]],
        right: [[w, u, v], [1,0,0]],
        top: [[u,0,v], [0,-1,0]],
        bottom: [[u,h,v], [0,1,0]],
        back: [[u,v,d], [0,0,1]],
      };
      const [origin, direction] = frame
        ? [[frame.u,h+p.footThickness,frame.v], [0,1,0]]
        : placements[face];
      const member = face === "back" && rearMembers.find(({ x, y, width, height }) =>
        u >= x && u <= x + width && v >= y && v <= y + height);
      const offset = offsets[face] ?? member?.offset ?? [0,0,0];
      const at = distance => project(...origin.map((coord, i) => coord + offset[i] + distance * direction[i]));
      const base = at(0);
      if (!explosion && at(1).z >= base.z) return [];
      const headOffset = screwGap + screwLength;
      const head = at(headOffset);
      const tangents = [0, 1, 2].filter(i => !direction[i]);
      const center = origin.map((coord, i) => coord + offset[i] + headOffset * direction[i]);
      const ring = radius => Array.from({ length: 12 }, (_, i) => {
        const angle = i * Math.PI / 6;
        const coords = center.slice();
        coords[tangents[0]] += radius * Math.cos(angle);
        coords[tangents[1]] += radius * Math.sin(angle);
        return project(...coords);
      });
      const woodThickness = frame ? Math.min(t, p.footThickness) : t;
      const radius = Math.min(4, woodThickness * .2, hole.clearance * .8);
      return [{ hole, base, tip: at(screwGap), head,
        radius, rim: ring(radius), cap: ring(radius * .78), centerMark: ring(radius * .3) }];
    });
    const hasFeet = data.supportPoints.length > 0;
    const rotationSpan = Math.hypot(w, cloud ? h : hasFeet ? p.footLength : d);
    const uprightExtent = cloud ? d : h + (hasFeet ? p.footThickness : 0);
    const usableWidth = viewportWidth * .88;
    const usableHeight = 304;
    const scale = Math.min(usableWidth / rotationSpan, usableHeight / Math.hypot(uprightExtent, rotationSpan));
    const screen = ({x,y}) => [
      260+(x-(left+right)/2)*scale,
      169+(y-(top+bottom)/2)*scale,
    ];
    const polygonPoints = vertices => vertices.map(v => screen(v).map(n => n.toFixed(2)).join(",")).join(" ");
    const screws = screwPositions.map(({ hole, base, tip, head, radius, rim, cap, centerMark }) => {
      const [hx, hy] = screen(head);
      const [tx, ty] = screen(tip);
      const [ox, oy] = screen(base);
      const markup = `<g class="model-screw" pointer-events="none">
        <title>${hole.id ?? tr("kind." + hole.kind)} · ${faceLabel(hole.face)}</title>
        ${explosion ? `<path d="M${ox} ${oy}L${tx} ${ty}" stroke="#55748b" stroke-dasharray="2 3"/>
        <path d="M${tx} ${ty}L${hx} ${hy}" stroke="var(--screw-edge)" stroke-width="${radius * scale}" stroke-linecap="round"/>
        <path d="M${tx} ${ty}L${hx} ${hy}" stroke="var(--screw-color)" stroke-width="${radius * scale * .65}" stroke-linecap="round"/>` : ""}
        <polygon points="${polygonPoints(rim)}" fill="var(--screw-edge)"/>
        <polygon points="${polygonPoints(cap)}" fill="var(--screw-color)"/>
        <polygon points="${polygonPoints(centerMark)}" fill="var(--screw-highlight)"/>
      </g>`;
      return { v: [{ ...head, z: head.z - .01 }], depth: head.z - .01, markup };
    });
    const ordered = depthOrder([...points, ...screws]);
    const focusable = new Map();
    for (const face of ordered) {
      if (!interactive || face.markup || face.tile === null) continue;
      const a = face.v[0];
      const area = face.v.slice(2).reduce((sum, c, i) => {
        const b = face.v[i + 1];
        return sum + (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      }, 0);
      if (area >= (focusable.get(face.tile)?.area ?? 0)) focusable.set(face.tile, { face, area });
    }
    const geometry = ordered.map(face => {
      if (face.markup) return face.markup;
      let action = ' pointer-events="none"';
      if (interactive && face.tile !== null) {
        action = ` data-tile="${face.tile}"`;
        if (focusable.get(face.tile)?.face === face) {
          const { width, height } = data.absorption.tiles[face.tile];
          action += ` tabindex="0" role="button" aria-label="${tr("draw.tileAria", { n: face.tile + 1, size: dimensions(width, height, layerDepths[0]) })}" aria-pressed="${face.tile === selectedTile}"`;
        }
      }
      const edge = face.source ? `stroke="${face.color}" stroke-width=".25"`
        : 'stroke="#594e3e" stroke-opacity=".5" stroke-width="1.05"';
      return `<polygon${action} points="${polygonPoints(face.v)}" fill="${face.color}" ${edge} stroke-linejoin="round"/>`;
    }).join("");
    return `<svg class="model-view" viewBox="${260 - viewportWidth / 2} 0 ${viewportWidth} 360" role="${interactive ? "group" : "img"}" aria-label="${tr("draw.modelAria", { type: root.I18n?.typeName(p.type) ?? types[p.type].label.toLowerCase() })}">
      <g class="model-geometry">${geometry}</g>
      ${interactive && !explosion ? `<text x="260" y="348" text-anchor="middle" class="svg-dim">${tr("draw.frameCaption", { size: dimensions(w, h, d) })}</text>` : ""}
    </svg>`;
  }

  function horizontalHoleQuotes(columns, x, boardWidth) {
    const bandWidth = Math.max(124, boardWidth + 20);
    const bandLeft = (drillWidth - bandWidth) / 2, bandRight = bandLeft + bandWidth;
    const rows = [];
    for (const [value, height] of [...columns].sort(([a], [b]) => a - b)) {
      const label = dimensions(value);
      const half = Math.max(6, label.length * 2.65 + 3);
      let row = rows.at(-1);
      if (!row || row.width + 2 * half > bandWidth) {
        row = { labels: [], width: 0 };
        rows.push(row);
      }
      row.labels.push({ label, half, origin: x(value), height });
      row.width += 2 * half;
    }
    for (const { labels } of rows) {
      let edge = bandLeft;
      for (const label of labels) {
        label.x = Math.max(label.origin, edge + label.half);
        edge = label.x + label.half;
      }
      edge = bandRight;
      for (const label of labels.slice().reverse()) {
        label.x = Math.min(label.x, edge - label.half);
        edge = label.x - label.half;
      }
      const first = labels[0], last = labels.at(-1);
      const shift = (first.origin + last.origin - first.x - last.x) / 2;
      const offset = Math.max(bandLeft - (first.x - first.half), Math.min(bandRight - (last.x + last.half), shift));
      for (const label of labels) label.x += offset;
    }
    return rows.map(row => row.labels);
  }

  function holeMarker(cx, cy, radius, symbolRadius, { left, right, top, bottom }) {
    const dot = (kind, x, y, r) =>
      `<circle class="${kind}" cx="${x}" cy="${y}" r="${r}" stroke-width="${Math.min(.8, r * .42)}"/>`;
    const exact = dot("hole-center", cx, cy, radius);
    if (radius >= 1.2 || symbolRadius < 1.2) return exact;

    // An inset symbol connected to the true center keeps near-edge holes legible at scale.
    const padding = symbolRadius + .7;
    const offset = padding + radius + 1;
    const moveInside = (point, min, max) => {
      if (point < min + padding) return Math.min(max - padding, point + offset);
      if (point > max - padding) return Math.max(min + padding, point - offset);
      return point;
    };
    const x = moveInside(cx, left, right), y = moveInside(cy, top, bottom);
    if (Math.hypot(x - cx, y - cy) <= padding + radius) return exact;
    return `<g><title>${tr("draw.markerNote")}</title>
      <path class="hole-marker-link" d="M${cx} ${cy}L${x} ${y}"/>${exact}${dot("hole-marker", x, y, symbolRadius)}</g>`;
  }

  function holeMarkers(points, scale, bounds) {
    const centers = [...new Map(points.map(point => [`${point.x}:${point.y}`, point])).values()];
    const { left, right, top, bottom } = bounds;
    return centers.map(point => {
      const { x, y, clearance } = point;
      let distance = Infinity;
      for (const other of centers) {
        if (other !== point) distance = Math.min(distance, Math.hypot(other.x - x, other.y - y));
      }
      const edge = Math.min(x - left, right - x, y - top, bottom - y, clearance * scale);
      const symbolRadius = Math.min(3.25, distance * .33, (right - left) / 5, (bottom - top) / 5);
      return holeMarker(x, y, Math.min(symbolRadius, edge * .72), symbolRadius, bounds);
    }).join("");
  }

  function drilling(p, data, { scale, ratio }) {
    const order = ["left", "right", "top", "bottom"];
    const sections = new Map(order.map(face => [face, []]));
    for (const hole of data.holes) {
      if (!sections.has(hole.face)) sections.set(hole.face, []);
      sections.get(hole.face).push(hole);
      if (hole.frame) {
        if (!sections.has("bottom")) sections.set("bottom", []);
        sections.get("bottom").push({ kind: hole.face, id: hole.id, ...hole.frame });
      }
    }
    const rank = face => order.includes(face) ? order.indexOf(face) : order.length;
    const sectionsHtml = [...sections].sort(([a], [b]) => rank(a) - rank(b)).map(([face, holes]) => {
      const lateral = face === "left" || face === "right";
      const foot = face.startsWith("foot");
      const [width, height, firstOrigin, secondOrigin] = lateral ? [p.depth, p.height, tr("draw.fromTop"), tr("draw.fromFront")]
        : face === "back" ? [p.width, p.height, tr("draw.fromLeft"), tr("draw.fromTop")]
        : foot ? [p.footLength, p.footWidth, tr("draw.fromFrontTip"), tr("draw.fromBottomEdge")]
        : [p.width, p.depth, tr("draw.fromLeft"), tr("draw.fromFront")];
      const feet = face === "bottom" ? data.supportPoints : [];
      const front = Math.min(0, ...feet.map(item => item.front));
      const rear = Math.max(height, ...feet.map(item => item.front + p.footLength));
      const left = (drillWidth - width * scale) / 2;
      const x = value => left + value * scale;
      const centers = [...new Map(holes.map(hole => [`${hole.u}:${hole.v}`, hole])).values()]
        .map(({ u, v, clearance }) => ({
          horizontal: lateral || foot ? v : u,
          vertical: foot ? height - u : lateral ? u : v,
          clearance,
        }));
      const columns = new Map(), levels = new Map();
      for (const { horizontal, vertical } of centers) {
        columns.set(horizontal, Math.min(vertical, columns.get(horizontal) ?? Infinity));
        levels.set(vertical, Math.min(horizontal, levels.get(vertical) ?? Infinity));
      }
      const quoteRows = horizontalHoleQuotes(columns, x, width * scale);
      const top = 23 + quoteRows.length * 13;
      const y = value => top + (value - front) * scale;
      const bottom = y(rear);
      const above = quoteRows.map((row, index) => {
        const line = top - 12 - index * 13;
        return row.map(({ label, origin, height, x: position }) => `<path class="hole-guide" d="M${origin} ${y(height)}V${top - 4}L${position} ${line + 3}"/>
          <text class="hole-quote" x="${position}" y="${line}" text-anchor="middle">${label}</text>`).join("");
      }).join("");
      let lastY = top - 2, labelSpace = 0;
      const beside = [...levels].sort(([a], [b]) => a - b).map(([value, horizontal]) => {
        const label = dimensions(foot ? height - value : value);
        const position = Math.max(y(value) + 3, lastY + 12);
        lastY = position;
        labelSpace = Math.max(labelSpace, label.length * 5.3 + 22);
        return `<path class="hole-guide" d="M${x(horizontal)} ${y(value)}H${left - 4}L${left - 13} ${position - 3}H${left - 16}"/>
          <text class="hole-quote" x="${left - 18}" y="${position}" text-anchor="end">${label}</text>`;
      }).join("");
      const contentBottom = Math.max(bottom, lastY);
      const quoteLabels = quoteRows.flat();
      const quotePadding = Math.max(14, ...quoteLabels.map(label => label.x + label.half - x(width)));
      const dimensionPadding = Math.max(12, labelSpace + 5);
      const quoteLeft = Math.max(dimensionPadding + 17, ...quoteLabels.map(label => x(0) - label.x + label.half));
      const footprints = feet.map(item =>
        board(x(item.left), y(item.front), p.footWidth * scale, p.footLength * scale)).join("");
      const wood = face === "back"
        ? woodenFrame(p, x(0), y(0), scale) + internalSupports(p, x(0), y(0), scale, true)
        : board(x(0), y(0), width * scale, height * scale);
      const bounds = { left, right: x(width), top: y(0), bottom: y(height) };
      const positions = holeMarkers(centers.map(({ horizontal, vertical, clearance }) => ({
        x: x(horizontal), y: y(vertical), clearance,
      })), scale, bounds);
      const useLabel = kind => kind.startsWith("foot") ? faceLabel(kind) : tr("kind." + kind);
      const rows = holes.map(({ id, kind, u, v }, i) =>
        `<tr><td>${id ?? i + 1}</td><td>${useLabel(kind)}</td><td>${cm(foot ? v : u)}</td><td>${cm(foot ? u : v)}</td></tr>`).join("");
      const title = face.startsWith("foot") ? faceLabel(face)
        : ({ top: tr("edge.top"), bottom: tr("edge.bottom"), back: tr("draw.internalJoints") })[face] ?? faceLabel(face);
      return `<div class="drill-face"><h4>${title}</h4>
        <div class="drill-content">
          <svg class="drill-drawing" viewBox="0 0 ${drillWidth} ${contentBottom + 46}" role="img" aria-label="${tr("draw.drillAria", { title, n: holes.length })}" data-scale="${scale}" data-span="${width * scale}" data-quote-padding="${quotePadding}" data-quote-left="${quoteLeft}">
            <g class="drill-geometry">
            ${footprints}
            ${wood}
            ${measure(x(0), bottom, x(width), bottom, width, 11)}
            ${measure(x(0), y(0), x(0), y(height), height, -dimensionPadding, true)}
            ${above}${beside}${positions}
            <text class="svg-dim print-scale" x="${left}" y="${contentBottom + 40}">${tr("draw.scale", { n: number(ratio) })}</text>
            </g>
          </svg>
          <table><thead><tr><th scope="col">${tr("draw.hole")}</th><th scope="col">${tr("draw.use")}</th><th scope="col">${firstOrigin} (cm)</th><th scope="col">${secondOrigin} (cm)</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="4">${tr("draw.noHoles")}</td></tr>`}</tbody>
          </table>
        </div></div>`;
    }).join("");
    const footNote = data.supportPoints.length ? `<p class="hint">${tr("draw.footNote")}</p>` : "";
    const quoteNote = data.holes.length ? `<p class="hint">${tr("draw.orangeNote")}</p>` : "";
    return `<section class="drilling"><h3>${tr("draw.holesTitle")}</h3>${quoteNote}${footNote}<div class="drill-grid">${sectionsHtml}</div></section>`;
  }

  root.PanelDraw = { technical, perspective, absorption, drilling, dimensions, number, cm, drawingScale, layoutDrawings };
})(globalThis);
