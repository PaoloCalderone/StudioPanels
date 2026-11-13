(function () {
  "use strict";
  const { types } = PanelMath;
  const fmt = n => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(n);

  function reinforcementQuotes(p, left, top, scale, startY, canvasWidth, dashed) {
    const pieces = [...p.braces, ...p.carriers];
    if (!pieces.length) return { drawing: "", height: startY };
    const columns = 2;
    const section = `${fmt(p.depth)} × ${fmt(p.thickness)} mm`;
    const lines = pieces.map((piece, i) => {
      const horizontal = piece.axis === "x";
      const x = left + (p.thickness + (horizontal ? piece.start : piece.line)) * scale;
      const y = top + (p.thickness + (horizontal ? piece.line : piece.start)) * scale;
      const length = piece.length * scale;
      const color = piece.level ? "#466b92" : "#94431e";
      const id = `${piece.level ? "C" : "R"}${i + 1 - (piece.level ? p.braces.length : 0)}`;
      const mx = x + (horizontal ? length / 2 : 0);
      const my = y + (horizontal ? 0 : length / 2);
      return { id, mx, my, line: `<path d="M${x} ${y}${horizontal ? "h" : "v"}${length}" stroke="${color}" stroke-width="2.5" stroke-dasharray="${dashed || piece.level ? "4 2" : "none"}"/>`,
        text: `${id} · X ${fmt(p.thickness + (horizontal ? piece.start : piece.line))} · Y ${fmt(p.thickness + (horizontal ? piece.line : piece.start))} · L ${fmt(piece.length)}` };
    });
    const legend = lines.map(({text}, i) =>
      `<text x="${18 + (i % columns) * canvasWidth / columns}" y="${startY + 31 + Math.floor(i / columns) * 15}" class="svg-dim">${text}</text>`).join("");
    const markers = lines.map(({id, mx, my}) =>
      `<g><rect x="${mx - 11}" y="${my - 7}" width="22" height="14" rx="3" fill="#fbfdff" stroke="#a77961" stroke-width=".7"/>
        <text x="${mx}" y="${my + 3.2}" text-anchor="middle" class="svg-callout">${id}</text></g>`).join("");
    return {
      drawing: `${lines.map(item => item.line).join("")}${markers}
        <text x="18" y="${startY}" class="svg-label">RINFORZI E CORRENTI · SEZIONE ${section}</text>
        <text x="18" y="${startY + 15}" class="svg-callout">X da sinistra · Y dall’alto · inizio sull’asse del pezzo · L lunghezza</text>${legend}`,
      height: startY + 25 + Math.ceil(lines.length / columns) * 15,
    };
  }

  function technical(p, data) {
    const { width, height, depth, thickness } = p;
    const scale = Math.min(195 / width, 160 / height);
    const w = width * scale, h = height * scale;
    const t = thickness * scale;
    const x = 144 - w / 2, y = 124 - h / 2;
    const board = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ddaf79" stroke="#8b653e" stroke-width="1"/>`;
    const measure = (x1, y1, x2, y2, value, vertical = false) => {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const tick = (x, y) => `<path d="M${x - 3} ${y + 3}l6 -6"/>`;
      return `<g stroke="#5e6468" stroke-width="1"><path d="M${x1} ${y1}L${x2} ${y2}"/>${tick(x1, y1)}${tick(x2, y2)}</g>
        <text x="${mx}" y="${my - 6}" ${vertical ? `transform="rotate(-90 ${mx} ${my})"` : ""} text-anchor="middle" class="svg-dim">${fmt(value)}</text>`;
    };
    const vert = p.join === "vertical";
    const sideWidth = Math.max(13, Math.min(72, depth * scale));
    const inner = `<rect x="${x+t}" y="${y+t}" width="${w-2*t}" height="${h-2*t}" fill="#e9e7d9" stroke="#99998c" stroke-dasharray="3 3" stroke-width=".8"/>`;
    const frame = vert
      ? board(x,y,t,h) + board(x+w-t,y,t,h) + board(x+t,y,w-2*t,t) + board(x+t,y+h-t,w-2*t,t)
      : board(x,y,w,t) + board(x,y+h-t,w,t) + board(x,y+t,t,h-2*t) + board(x+w-t,y+t,t,h-2*t);
    const braces = reinforcementQuotes(p, x, y, scale, 270, 474, true);
    const foot = p.type === "autoportante" && p.supports ? (() => {
      const s = 105 / p.footLength, wall = 441, floor = y+h;
      const start = wall-p.footLength*s, rear = wall-p.wallGap*s, f = Math.max(4,p.footThickness*s);
      return `<path d="M${wall} ${y-8}V${floor+f+8}" stroke="#93999b" stroke-dasharray="3 3"/>`
        + board(start,floor,105,f)
        + board(rear-depth*s,y,depth*s,h)
        + measure(start,floor+f+16,wall,floor+f+16,p.footLength)
        + (p.wallGap ? measure(rear,y-10,wall,y-10,p.wallGap) : "");
    })() : "";
    const frontTitle = p.type === "cloud" ? "PIANTA TELAIO" : "FRONTE TELAIO";
    return `<svg viewBox="0 0 474 ${braces.drawing ? braces.height : 264}" role="img" aria-label="Quote pannello ${types[p.type].label.toLowerCase()} in millimetri">
      <text class="svg-label" x="144" y="15" text-anchor="middle">${frontTitle}</text>
      <text class="svg-label" x="386" y="15" text-anchor="middle">${foot ? "LATO E DISTACCO" : "SEZIONE LATERALE"}</text>
      ${inner}${frame}${braces.drawing}
      ${measure(x,y+h+19,x+w,y+h+19,width)}
      ${measure(x-19,y,x-19,y+h,height,true)}
      ${foot || (board(386-sideWidth/2,y,sideWidth,h)+measure(386-sideWidth/2,y+h+19,386+sideWidth/2,y+h+19,depth))}
      <text class="svg-dim" x="144" y="246" text-anchor="middle">Vano ${fmt(data.innerWidth)} × ${fmt(data.innerHeight)} mm</text>
      <text class="svg-dim" x="386" y="246" text-anchor="middle">Profondità ${fmt(depth)} mm</text>
    </svg>`;
  }

  function absorption(p, data) {
    const { tiles, parts, layerDepths } = data.absorption;
    const scale = Math.min(282 / p.width, 205 / p.height);
    const left = 180 - p.width * scale / 2;
    const top = 140 - p.height * scale / 2;
    const tileShapes = tiles.map(({ x, y, width, height }, index) => {
      const px = left + (p.thickness + x) * scale;
      const py = top + (p.thickness + y) * scale;
      const w = width * scale, h = height * scale;
      const dimensions = `${fmt(width)} × ${fmt(height)} mm`;
      const label = w >= 62 && h >= 24 ? dimensions : w >= 21 && h >= 18 ? index + 1 : "";
      const shapes = parts[index].map(part =>
        `<rect x="${left + (p.thickness + part.x) * scale}" y="${top + (p.thickness + part.y) * scale}"
          width="${part.width * scale}" height="${part.height * scale}" fill="#bed4e6" stroke="#5b7890" stroke-width=".85"/>`).join("");
      const shown = p.braces.length && label ? index + 1 : label;
      return `<g><title>Lastra ${index + 1} · ${dimensions}</title>${shapes}
        ${shown ? `<text x="${px + w / 2}" y="${py + h / 2}" text-anchor="middle" dominant-baseline="central" class="svg-dim">${shown}</text>` : ""}</g>`;
    }).join("");
    const stackScale = 180 / p.depth;
    let stackY = 50;
    const stack = layerDepths.map(depth => {
      const h = depth * stackScale;
      const layer = `<rect x="369" y="${stackY}" width="83" height="${h}" fill="#bed4e6" stroke="#5b7890" stroke-width=".85"/>
        ${h >= 16 ? `<text x="410.5" y="${stackY + h / 2}" text-anchor="middle" dominant-baseline="central" class="svg-dim">${fmt(depth)} mm</text>` : ""}`;
      stackY += h;
      return layer;
    }).join("");
    const joints = reinforcementQuotes(p, left, top, scale, 288, 490, false);
    return `<svg viewBox="0 0 490 ${joints.drawing ? joints.height : 285}" role="img" aria-label="Disposizione di ${tiles.length} lastre per strato, ${layerDepths.length} strati e ${p.braces.length} rinforzi">
      <text x="180" y="24" text-anchor="middle" class="svg-label">DISPOSIZIONE DI UNO STRATO</text>
      <text x="410.5" y="24" text-anchor="middle" class="svg-label">SEZIONE</text>
      <rect x="${left}" y="${top}" width="${p.width * scale}" height="${p.height * scale}" fill="#ddaf79" stroke="#8b653e"/>
      ${tileShapes}${joints.drawing}${stack}
      <text x="180" y="265" text-anchor="middle" class="svg-dim">Vano ${fmt(data.innerWidth)} × ${fmt(data.innerHeight)} mm</text>
      <text x="410.5" y="265" text-anchor="middle" class="svg-dim">Spessore ${fmt(p.depth)} mm</text>
    </svg>`;
  }

  function perspective(p, data, rotation, explosion, moduleControls = [], selectedTile = null, compact = false) {
    const cloud = p.type === "cloud";
    const a = (rotation % 360) * Math.PI / 180;
    const tilt = cloud ? .69 : .22;
    const points = [];
    const { width: w, height: h, depth: d, thickness: t } = p;
    function project(x, y, z) {
      const px = x-w/2, py = y-h/2, pz = z-d/2;
      const z0 = cloud ? py : pz, y0 = cloud ? -pz : py;
      const side = px*Math.cos(a)+z0*Math.sin(a);
      const back = -px*Math.sin(a)+z0*Math.cos(a);
      return { x:side, y:y0*Math.cos(tilt)+back*Math.sin(tilt), z:back*Math.cos(tilt)-y0*Math.sin(tilt) };
    }
    function add(x, y, z, width, height, depth, colors, tile = null, fan = 0) {
      const vertices = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]
        .map(([i,j,k]) => {
          const vertex = project(x+i*width,y+j*height,z+k*depth);
          return { ...vertex, x: vertex.x + fan };
        });
      const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]];
      for (const [i, face] of faces.entries()) {
        const v = face.map(k => vertices[k]);
        const cross = (v[1].x-v[0].x)*(v[2].y-v[1].y)-(v[1].y-v[0].y)*(v[2].x-v[1].x);
        if (cross > 0) points.push({ v, depth:v.reduce((sum,vertex)=>sum+vertex.z,0)/4, color:colors[i], tile, area: cross });
      }
    }
    const wood = ["#d9a875","#b78657","#bd8f61","#b38352","#ebc291","#ab764e"];
    const core = ["#9fbdd5","#8ba9c0","#7697b1","#8babc4","#bad2e5","#7599b4"];
    const highlighted = ["#6597bf","#5789b1","#4b779d","#5785ab","#8ab6d6","#4b779d"];
    const vert = p.join === "vertical";
    const separation = Math.min(Math.max(w, h) * .48, 1450) * explosion;
    const frameGap = separation * .55;
    const footGap = frameGap + separation * .22;
    add(-frameGap,vert ? 0 : t,0,t,vert ? h : h-2*t,d,wood);
    add(w-t+frameGap,vert ? 0 : t,0,t,vert ? h : h-2*t,d,wood);
    add(vert ? t : 0,-frameGap,0,vert ? w-2*t : w,t,d,wood);
    add(vert ? t : 0,h-t+frameGap,0,vert ? w-2*t : w,t,d,wood);
    const { parts, tiles, layerDepths } = data.absorption;
    const depths = explosion ? layerDepths : [p.fillDepth];
    const visibleWidth = w * Math.abs(Math.cos(a)) + (cloud ? h : d) * Math.abs(Math.sin(a));
    const projectedFront = project(0, 0, -1).x - project(0, 0, 0).x;
    // Fan out in the view plane so layers remain distinguishable head-on.
    const layerSpread = Math.max(240, visibleWidth) / Math.sqrt(Math.max(1, depths.length - 1));
    let z = p.fillDepth;
    for (const [layer, layerDepth] of depths.entries()) {
      z -= layerDepth;
      const frontGap = separation * (.8 + .95 * (depths.length - 1 - layer) / Math.max(1, depths.length - 1));
      const fan = -explosion * (visibleWidth * 1.12 + layerSpread * (depths.length - 1 - layer))
        - frameGap * Math.abs(Math.cos(a)) - Math.max(0, projectedFront * frontGap);
      parts.forEach((pieces, index) => {
        const tile = tiles[index];
        const dx = separation * .65 * ((t + tile.x + tile.width / 2) / w - .5);
        const dy = separation * .65 * ((t + tile.y + tile.height / 2) / h - .5);
        for (const part of pieces) {
          add(t + part.x + dx,t + part.y + dy,z - frontGap,part.width,part.height,layerDepth,index === selectedTile ? highlighted : core,index,fan);
        }
      });
    }
    const reinforcement = ["#c58048","#a86638","#a45b30","#ac6a3d","#d69c67","#91542d"];
    const carrier = ["#7f9db1","#648396","#627a8b","#6e8796","#91aebf","#627282"];
    for (const piece of [...p.braces, ...p.carriers]) {
      const horizontal = piece.axis === "x";
      const x = t + (horizontal ? piece.start : piece.line - t / 2);
      const y = t + (horizontal ? piece.line - t / 2 : piece.start);
      const dx = horizontal ? 0 : separation * .25 * (x / w - .5);
      const dy = horizontal ? separation * .25 * (y / h - .5) : 0;
      add(x + dx,y + dy,separation * (piece.level ? .7 : .42),horizontal ? piece.length : t,horizontal ? t : piece.length,d,piece.level ? carrier : reinforcement);
    }
    if (p.type === "autoportante") {
      for (const foot of data.supportPoints) {
        add(foot.left,h+footGap,foot.front,p.footWidth,p.footThickness,p.footLength,wood);
      }
    }
    const screwLength = Math.min(55, t + 25);
    const screwGap = separation * .26;
    const screwPositions = data.holes.flatMap(hole => {
      const { face, frame, u, v } = hole;
      const placements = {
        Sinistra: [[-frameGap, u, v], [-1,0,0]],
        Destra: [[w+frameGap, u, v], [1,0,0]],
        Alto: [[u,-frameGap,v], [0,-1,0]],
        Basso: [[u,h+frameGap,v], [0,1,0]],
        Retro: [[u,v,d], [0,0,1]],
      };
      const [origin, direction] = frame
        ? [[frame.u,h+footGap+p.footThickness,frame.v], [0,1,0]]
        : placements[face];
      const at = distance => project(...origin.map((coord, i) => coord + distance * direction[i]));
      const base = at(0);
      if (!explosion && at(1).z >= base.z) return [];
      return [{ hole, base, tip: at(explosion ? screwGap : 0), head: at(explosion ? screwGap + screwLength : 0) }];
    });
    const all = [...points.flatMap(face => face.v), ...screwPositions.map(screw => screw.head)];
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const vertex of all) {
      left = Math.min(left, vertex.x);
      right = Math.max(right, vertex.x);
      top = Math.min(top, vertex.y);
      bottom = Math.max(bottom, vertex.y);
    }
    const interactive = moduleControls.length > 0;
    const scale = Math.min((interactive && !compact ? 245 : 423)/(right-left),(interactive && !compact ? 168 : 282)/(bottom-top));
    const screen = ({x,y}) => [
      260+(x-(left+right)/2)*scale,
      169+(y-(top+bottom)/2)*scale,
    ];
    const focusable = new Map();
    for (const face of points) {
      if (face.tile === null) continue;
      const previous = focusable.get(face.tile);
      if (!previous || face.area > previous.area || (face.area === previous.area && face.depth < previous.depth)) {
        focusable.set(face.tile, face);
      }
    }
    const faces = points.map(face => {
      const vertices = face.v.map(v=>screen(v).map(n=>n.toFixed(2)).join(","));
      let action = "";
      if (face.tile !== null) {
        action = ` data-tile="${face.tile}"`;
        if (focusable.get(face.tile) === face) {
          const { width, height } = data.absorption.tiles[face.tile];
          action += ` tabindex="0" role="button" aria-label="Lastra ${face.tile + 1}, ${width / 10} × ${height / 10} cm" aria-pressed="${face.tile === selectedTile}"`;
        }
      } else {
        action = ' pointer-events="none"';
      }
      return { depth: face.depth, markup: `<polygon${action} points="${vertices.join(" ")}" fill="${face.color}" stroke="#594e3e" stroke-opacity=".5" stroke-width="1.05" stroke-linejoin="round"/>` };
    });
    const screws = screwPositions.map(({ hole, base, tip, head }) => {
      const [hx, hy] = screen(head);
      const [tx, ty] = screen(tip);
      const [ox, oy] = screen(base);
      const radius = Math.max(1.6, Math.min(3.4, scale * 9));
      const markup = `<g class="model-screw" pointer-events="none">
        <title>${hole.id ?? hole.kind} · ${hole.face}</title>
        ${explosion ? `<path d="M${ox} ${oy}L${tx} ${ty}" stroke="#55748b" stroke-dasharray="2 3"/>
        <path d="M${tx} ${ty}L${hx} ${hy}" stroke="#334756" stroke-width="${radius}" stroke-linecap="round"/>` : ""}
        <circle cx="${hx}" cy="${hy}" r="${radius}" fill="#536675" stroke="#253743" stroke-width=".7"/>
        <path d="M${hx-radius*.48} ${hy}h${radius*.96}m${-radius*.48} ${-radius*.48}v${radius*.96}" stroke="#dbe6ef" stroke-width=".65"/>
      </g>`;
      return { depth: head.z - .01, markup };
    });
    const geometry = [...faces, ...screws].sort((a, b) => b.depth - a.depth).map(item => item.markup).join("");
    const handles = (compact ? [] : moduleControls).map(({axis, label, value, canAdd, canRemove, step}) => {
      const positions = {
        top: { anchor: [w/2,0,0], x: 203, y: 7, joint: [260,65] },
        left: { anchor: [0,h/2,0], x: 5, y: 140, joint: [119,168] },
        right: { anchor: [w,h/2,0], x: 401, y: 140, joint: [401,168] },
        bottom: { anchor: [w/2,h,0], x: 203, y: 272, joint: [260,272] },
        stack: { anchor: [w,h,d/2], x: 401, y: 272, joint: [401,280] },
      };
      const {anchor, x, y, joint} = positions[axis];
      const [ax, ay] = screen(project(...anchor));
      return `<path class="module-guide" d="M${ax} ${ay} L${joint[0]} ${joint[1]}"/>
        <circle class="module-anchor" cx="${ax}" cy="${ay}" r="3"/>
        <foreignObject x="${x}" y="${y}" width="114" height="58">
          <div class="module-handle" role="group" aria-label="${label}">
            <span>${label} · ${step} cm</span>
            <div>
              <button type="button" data-axis="${axis}" data-change="-1" aria-label="Rimuovi ${axis === "stack" ? "uno strato" : "dal bordo " + label.toLowerCase()}" ${!canRemove ? "disabled" : ""}>−</button>
              <output>${value ?? ""}</output>
              <button type="button" data-axis="${axis}" data-change="1" aria-label="Aggiungi ${axis === "stack" ? "uno strato" : "al bordo " + label.toLowerCase()}" ${!canAdd ? "disabled" : ""}>+</button>
            </div>
          </div>
        </foreignObject>`;
    }).join("");
    return `<svg viewBox="0 0 520 338" role="${interactive ? "group" : "img"}" aria-label="Anteprima tridimensionale del pannello ${types[p.type].label.toLowerCase()}">
      <g class="model-geometry">${geometry}</g>${handles}
    </svg>`;
  }

  function drilling(p, data) {
    const order = ["Sinistra", "Destra", "Alto", "Basso"];
    const sections = new Map(order.map(face => [face, []]));
    for (const hole of data.holes) {
      if (!sections.has(hole.face)) sections.set(hole.face, []);
      sections.get(hole.face).push(hole);
      if (hole.frame) {
        if (!sections.has("Basso")) sections.set("Basso", []);
        sections.get("Basso").push({ kind: hole.face, id: hole.id, ...hole.frame });
      }
    }
    const faceSize = face => {
      if (face === "Retro") return [p.width, p.height, "da sinistra", "dall’alto"];
      if (face.startsWith("Piede")) return [p.footWidth, p.footLength, "dal bordo sinistro", "dalla punta anteriore"];
      return [face === "Sinistra" || face === "Destra" ? p.height : p.width, p.depth,
        face === "Sinistra" || face === "Destra" ? "dall’alto" : "da sinistra", "dal fronte"];
    };
    const rank = face => order.includes(face) ? order.indexOf(face) : order.length;
    const sectionsHtml = [...sections].sort(([a], [b]) => rank(a) - rank(b)).map(([face, holes]) => {
      const [width, depth, xLabel, yLabel] = faceSize(face);
      const feet = face === "Basso" ? data.supportPoints : [];
      const front = feet.length ? Math.min(0, ...feet.map(foot => foot.front)) : 0;
      const rear = feet.length ? Math.max(depth, ...feet.map(foot => foot.front + p.footLength)) : depth;
      const x = u => 24 + 272 * u / width;
      const y = v => 20 + 92 * (v-front) / (rear-front);
      const footprints = feet.map(foot => `<rect x="${x(foot.left)}" y="${y(foot.front)}" width="${272*p.footWidth/width}" height="${y(foot.front+p.footLength)-y(foot.front)}" rx="2" fill="#f0d8bd" stroke="#9a6840"/>`).join("");
      const columns = new Map();
      const levels = new Set();
      const positions = holes.map(({ id, kind, u, v }, index) => {
        const label = `Foro ${id ?? index + 1} · ${kind} · ${fmt(u)} / ${fmt(v)} mm`;
        columns.set(u, Math.min(columns.get(u) ?? Infinity, v));
        levels.add(v);
        return `<g><title>${label}</title><circle cx="${x(u)}" cy="${y(v)}" r="3.6" fill="#17456c" stroke="#fff" stroke-width="1.2"/></g>`;
      }).join("");
      const lanes = [];
      const uQuotes = [...columns].sort((a,b) => a[0] - b[0]).map(([u,v]) => {
        const label = fmt(u);
        const labelWidth = label.length * 6 + 6;
        const labelX = Math.max(24 + labelWidth / 2, Math.min(296 - labelWidth / 2, x(u)));
        let i = lanes.findIndex(end => end <= labelX - labelWidth / 2);
        if (i < 0) i = lanes.length;
        lanes[i] = labelX + labelWidth / 2;
        const lane = 125 + i * 13;
        return `<path class="hole-guide" d="M${x(u)} ${y(v)}V${lane - 9}"/>
          <text class="svg-callout" x="${labelX}" y="${lane}" text-anchor="middle">${label}</text>`;
      }).join("");
      let lastDepthLabel = 10;
      const vQuotes = [...levels].sort((a,b) => a-b).map(v => {
        const yLabel = Math.max(y(v) + 3, lastDepthLabel + 11);
        lastDepthLabel = yLabel;
        return `<path class="hole-guide" d="M297 ${y(v)}H305L316 ${yLabel - 3}"/>
          <text class="svg-callout" x="320" y="${yLabel}">${fmt(v)}</text>`;
      }).join("");
      const diagramHeight = Math.max(147 + (lanes.length - 1) * 13, lastDepthLabel + 18);
      const rows = holes.map(({ id, kind, u, v }, i) =>
        `<tr><td>${id ?? i + 1}</td><td>${kind}</td><td>${fmt(u)}</td><td>${fmt(v)}</td></tr>`).join("");
      const title = { Alto:"Sopra", Basso:"Sotto", Retro:"Giunzioni interne · vista posteriore" }[face] ?? face;
      return `<div class="drill-face"><h4>${title}</h4>
        <svg viewBox="0 0 365 ${diagramHeight}" role="img" aria-label="${title}, ${holes.length} fori quotati">
          ${footprints}
          <rect x="24" y="${y(0)}" width="272" height="${y(depth)-y(0)}" rx="3" fill="#dce7f0" fill-opacity=".82" stroke="#6283a0"/>
          ${uQuotes}${vQuotes}${positions}
          <text x="160" y="${diagramHeight - 5}" text-anchor="middle" class="svg-dim">U · ${fmt(width)} mm</text>
          <text x="160" y="14" text-anchor="middle" class="svg-dim">V · ${fmt(depth)} mm</text>
        </svg>${rows ? `<table><thead><tr><th>Foro</th><th>Uso</th><th>U ${xLabel}</th><th>V ${yLabel}</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="hint">Nessun foro previsto.</p>'}</div>`;
    }).join("");
    return `<section class="drilling"><h3>Fori e viti</h3><p class="hint">Quote dei centri in mm. U lungo il pezzo, V sull’altro asse. Le tabelle indicano l’origine di ciascuna quota.${data.supportPoints.length ? " Lo stesso codice P identifica il foro sul piede e nella vista Sotto." : ""}</p>
      <div class="drill-grid">${sectionsHtml}</div>
      <p class="hint">Diametro e profondità dei prefori dipendono dalle viti scelte.${p.type !== "autoportante" && p.supports ? " I fori di montaggio si tracciano sulla ferramenta effettiva." : ""}</p></section>`;
  }

  globalThis.PanelDraw = { technical, perspective, absorption, drilling };
})();
