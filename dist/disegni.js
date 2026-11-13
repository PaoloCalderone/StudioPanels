(function () {
  "use strict";
  const { types } = PanelMath;
  const fmt = n => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(n);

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
    const foot = p.type === "autoportante" && p.supports ? (() => {
      const s = 105 / p.footLength, wall = 441, floor = y+h;
      const start = wall-p.footLength*s, rear = wall-p.wallGap*s, f = Math.max(4,p.footThickness*s);
      return `<path d="M${wall} ${y-8}V${floor+f+8}" stroke="#93999b" stroke-dasharray="3 3"/>`
        + board(start,floor,105,f)
        + board(rear-depth*s,y,depth*s,h)
        + measure(start,floor+f+16,wall,floor+f+16,p.footLength)
        + (p.wallGap ? measure(rear,y-10,wall,y-10,p.wallGap) : "");
    })() : "";
    return `<svg viewBox="0 0 474 264" role="img" aria-label="Disegno quotato del telaio e della vista laterale, in millimetri">
      <text class="svg-label" x="144" y="23" text-anchor="middle">${p.type === "cloud" ? "PIANTA TELAIO" : "FRONTE TELAIO"}</text>
      <text class="svg-label" x="386" y="23" text-anchor="middle">${foot ? "LATO E DISTACCO" : "VISTA LATERALE"}</text>
      ${inner}${frame}
      ${measure(x,y+h+19,x+w,y+h+19,width)}
      ${measure(x-19,y,x-19,y+h,height,true)}
      ${foot || (board(386-sideWidth/2,y,sideWidth,h)+measure(386-sideWidth/2,y+h+19,386+sideWidth/2,y+h+19,depth))}
      <text class="svg-dim" x="144" y="246" text-anchor="middle">Vano ${fmt(data.innerWidth)} × ${fmt(data.innerHeight)} mm</text>
      <text class="svg-dim" x="386" y="246" text-anchor="middle">Profondità ${fmt(depth)} mm</text>
    </svg>`;
  }

  function perspective(p, data, rotation, exploded) {
    const cloud = p.type === "cloud";
    const a = rotation * Math.PI / 180;
    const tilt = cloud ? .69 : .22;
    const points = [];
    const { width: w, height: h, depth: d, thickness: t } = p;
    function add(x, y, z, width, height, depth, colors, layer = 0) {
      const vertices = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]
        .map(([i,j,k]) => {
          const px = x+i*width-w/2, py = y+j*height-h/2, pz = z+k*depth-d/2;
          const z0 = cloud ? py : pz, y0 = cloud ? -pz : py;
          const side = px*Math.cos(a)+z0*Math.sin(a);
          const back = -px*Math.sin(a)+z0*Math.cos(a);
          return { x:side, y:y0*Math.cos(tilt)+back*Math.sin(tilt), z:back*Math.cos(tilt)-y0*Math.sin(tilt) };
        });
      const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]];
      for (const [i, face] of faces.entries()) {
        const v = face.map(k => vertices[k]);
        const cross = (v[1].x-v[0].x)*(v[2].y-v[1].y)-(v[1].y-v[0].y)*(v[2].x-v[1].x);
        if (cross > 0) points.push({ v, depth:v.reduce((sum,vertex)=>sum+vertex.z,0)/4, color:colors[i], layer });
      }
    }
    const cloth = ["#e9e7df","#d5d1c5","#d5d0c4","#c8c3b7","#f7f4e9","#c6c0b2"];
    const wood = ["#d9a875","#b78657","#bd8f61","#b38352","#ebc291","#ab764e"];
    const core = ["#c5c7ab","#b5b59b","#adad90","#b8b99b","#d7d8bb","#a6a68c"];
    const vert = p.join === "vertical";
    if (exploded) {
      add(0,vert ? 0 : t,0,t,vert ? h : h-2*t,d,wood);
      add(w-t,vert ? 0 : t,0,t,vert ? h : h-2*t,d,wood);
      add(vert ? t : 0,0,0,vert ? w-2*t : w,t,d,wood);
      add(vert ? t : 0,h-t,0,vert ? w-2*t : w,t,d,wood);
      add(t,t,-Math.max(w,h)*.13,data.innerWidth,data.innerHeight,d,core);
      add(0,0,-Math.max(w,h)*.29,w,h,Math.max(5,d*.06),cloth,1);
    } else {
      add(0,0,0,w,h,d,cloth);
    }
    if (p.type === "autoportante") {
      for (let i = 0; i < p.supports; i++) {
        const position = (w-p.footWidth) * (i+1)/(p.supports+1);
        add(position,h,d+p.wallGap-p.footLength,p.footWidth,p.footThickness,p.footLength,wood);
      }
    }
    const all = points.flatMap(f=>f.v);
    const left = Math.min(...all.map(v=>v.x)), right = Math.max(...all.map(v=>v.x));
    const top = Math.min(...all.map(v=>v.y)), bottom = Math.max(...all.map(v=>v.y));
    const scale = Math.min(362/(right-left),265/(bottom-top));
    const faces = points.sort((a,b)=>a.layer-b.layer || b.depth-a.depth).map(face => {
      const vertices = face.v.map(v=>`${(260+(v.x-(left+right)/2)*scale).toFixed(2)},${(167+(v.y-(top+bottom)/2)*scale).toFixed(2)}`);
      return `<polygon points="${vertices.join(" ")}" fill="${face.color}" stroke="#594e3e" stroke-opacity=".5" stroke-width="1.05" stroke-linejoin="round"/>`;
    }).join("");
    return `<svg viewBox="0 0 520 338" role="img" aria-label="Anteprima tridimensionale del pannello ${types[p.type].label.toLowerCase()}">
      ${faces}
    </svg>`;
  }

  globalThis.PanelDraw = { technical, perspective };
})();
