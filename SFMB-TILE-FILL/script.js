{
  const $ = (id) => document.getElementById(id),
    mk = (w, h) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    },
    cx = (c) => {
      const g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      return g;
    };
  const DEF_TS = "/SFMB-TILE-FILL/assets/tileset.png",
    DEF_MASK = "/SFMB-TILE-FILL/assets/mask.png",
    DEF_FILL = "/SFMB-TILE-FILL/assets/fill.png";
  const W = 64,
    H = 18,
    KEY = "mosaic-fill-v1";

  /* ---- connection table: exposed sides N1 E2 S4 W8, missing corners nw16 ne32 sw64 se128 ---- */
  const N = 1,
    E = 2,
    S = 4,
    Wt = 8,
    nw = 16,
    ne = 32,
    sw = 64,
    se = 128;
  const ROWS = {
    2: [
      15,
      N | S | Wt,
      N | S,
      N | E | S,
      N | E | Wt,
      E | Wt,
      E | S | Wt,
      E | S | nw,
      S | Wt | ne,
      N | E | sw,
      N | Wt | se,
      S | nw | ne,
      N | sw | se,
      E | nw | sw,
      Wt | ne | se,
      nw | ne | sw | se,
    ],
    3: [
      Wt | ne,
      E | nw,
      Wt | se,
      E | sw,
      N | sw,
      N | se,
      S | nw,
      S | ne,
      nw | ne | sw,
      nw | ne | se,
      nw | sw | se,
      ne | sw | se,
      nw | ne,
      sw | se,
      nw | sw,
      ne | se,
    ],
    4: [ne | sw, nw | se, N | Wt, N, N | E, Wt, 0, E, S | Wt, S, E | S, nw, ne, sw, se],
  };
  const MAP = {};
  for (const r in ROWS) ROWS[r].forEach((k, c) => (MAP[k] = [c, +r]));
  const VAR = {
    0: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
      [6, 0],
      [7, 0],
      [4, 1],
      [5, 1],
      [6, 1],
    ],
    [N]: [
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    [S]: [
      [7, 1],
      [8, 1],
      [9, 1],
    ],
    [Wt]: [
      [10, 1],
      [11, 1],
      [12, 1],
      [10, 0],
    ],
    [E]: [
      [13, 1],
      [14, 1],
      [15, 1],
      [11, 0],
    ],
    [N | Wt]: [[8, 0]],
    [N | E]: [[9, 0]],
    [S | Wt]: [[12, 0]],
    [S | E]: [[13, 0]],
    [N | S]: [
      [14, 0],
      [15, 0],
      [0, 1],
    ],
  };

  /* ---- slopes ----
     Every cell of the stage ends up with one of these shape codes:
       0 empty, 1 full tile
       top surfaces (ground below the line)     2 steep /   3 steep \\   4,5 gentle / (left, right half)   6,7 gentle \\ (left, right half)
       undersides   (ground above the line)     8 steep /   9 steep \\  10,11 gentle /                   12,13 gentle \\
     A slope column is always a top surface with its underside one cell below: shape s and shape s + 6. */
  const SR = 5; // the slope rows start right under the 5 ground rows
  // which sides touch a neighbour: L R T B, and which corners are solid: tl tr bl br
  const SIDES = ["", "LRTB", "RB", "LB", "RB", "LRB", "LRB", "LB", "LT", "RT", "LRT", "LT", "RT", "LRT"];
  const CORNERS = [
    [],
    ["tl", "tr", "bl", "br"],
    ["br"],
    ["bl"],
    ["br"],
    ["bl", "br"],
    ["bl", "br"],
    ["bl"],
    ["tl"],
    ["tr"],
    ["tl", "tr"],
    ["tl"],
    ["tr"],
    ["tl", "tr"],
  ];
  // slope tiles [col, row]: normal, one tile thick, with an inner corner
  const TRI = {
    2: [
      [0, 0],
      [2, 0],
      [2, 2],
    ],
    3: [
      [1, 0],
      [3, 0],
      [3, 2],
    ],
    4: [
      [0, 4],
      [0, 8],
    ],
    5: [
      [1, 4],
      [1, 8],
      [4, 4],
    ],
    6: [
      [2, 4],
      [2, 8],
      [5, 4],
    ],
    7: [
      [3, 4],
      [3, 8],
    ],
    8: [
      [1, 3],
      [2, 1],
      [3, 3],
    ],
    9: [
      [0, 3],
      [3, 1],
      [2, 3],
    ],
    10: [
      [2, 7],
      [0, 9],
      [5, 7],
    ],
    11: [
      [3, 7],
      [1, 9],
    ],
    12: [
      [0, 7],
      [2, 9],
    ],
    13: [
      [1, 7],
      [3, 9],
      [4, 7],
    ],
  };
  // full tiles directly under a top surface (2-7) or directly above an underside (8-13)
  const NEXT = {
    2: {
      0: [0, 1],
      [S]: [4, 2],
      [se]: [6, 2],
      [E]: [8, 2],
      [sw]: [10, 2],
      [sw | se]: [12, 2],
      [E | sw]: [14, 2],
    },
    3: {
      0: [1, 1],
      [S]: [5, 2],
      [sw]: [7, 2],
      [Wt]: [9, 2],
      [se]: [11, 2],
      [sw | se]: [13, 2],
      [Wt | se]: [15, 2],
    },
    4: { 0: [0, 5], [S]: [6, 4], [sw]: [6, 5], [se]: [14, 4], [sw | se]: [8, 5] },
    5: {
      0: [1, 5],
      [S]: [7, 4],
      [se]: [10, 4],
      [E]: [12, 4],
      [sw]: [10, 5],
      [sw | se]: [12, 5],
      [E | sw]: [14, 5],
      [E | S]: [4, 5],
    },
    6: {
      0: [2, 5],
      [S]: [8, 4],
      [sw]: [11, 4],
      [Wt]: [13, 4],
      [se]: [11, 5],
      [sw | se]: [13, 5],
      [Wt | se]: [15, 5],
      [S | Wt]: [5, 5],
    },
    7: { 0: [3, 5], [S]: [9, 4], [se]: [7, 5], [sw]: [15, 4], [sw | se]: [9, 5] },
    8: {
      0: [1, 2],
      [N]: [5, 3],
      [nw]: [7, 3],
      [Wt]: [9, 3],
      [ne]: [11, 3],
      [nw | ne]: [13, 3],
      [Wt | ne]: [15, 3],
    },
    9: {
      0: [0, 2],
      [N]: [4, 3],
      [ne]: [6, 3],
      [E]: [8, 3],
      [nw]: [10, 3],
      [nw | ne]: [12, 3],
      [E | nw]: [14, 3],
    },
    10: {
      0: [2, 6],
      [N]: [8, 7],
      [nw]: [11, 7],
      [Wt]: [13, 7],
      [ne]: [11, 6],
      [nw | ne]: [13, 6],
      [Wt | ne]: [15, 6],
      [N | Wt]: [5, 6],
    },
    11: { 0: [3, 6], [N]: [9, 7], [ne]: [7, 6], [nw]: [15, 7], [nw | ne]: [9, 6] },
    12: { 0: [0, 6], [N]: [6, 7], [nw]: [6, 6], [ne]: [14, 7], [nw | ne]: [8, 6] },
    13: {
      0: [1, 6],
      [N]: [7, 7],
      [ne]: [10, 7],
      [E]: [12, 7],
      [nw]: [10, 6],
      [nw | ne]: [12, 6],
      [E | nw]: [14, 6],
      [N | E]: [4, 6],
    },
  };
  // full tile between two slopes that sit directly under each other
  const BETWEEN = { 2: [4, 1], 3: [5, 1], 4: [4, 8], 5: [5, 8], 6: [6, 8], 7: [7, 8] };

  /* ---- state ---- */
  let G = new Uint8Array(W * H), // painted ground, 0 or 1
    O = [], // slope objects {x, y, n, k, d}: left end cell, steps, tiles per step (1 steep, 2 gentle), -1 up or 1 down to the right
    C = new Uint8Array(W * H), // shape code of every cell, made from G and O
    undo = [],
    redo = [],
    z = innerWidth < 700 ? 24 : 32,
    sxp = 0,
    syp = 1e9,
    tool = "ground",
    hover = null,
    drag = null;
  const st = { fill: true, xray: false };
  const at = (g, x, y) => g[y * W + x],
    inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

  /* ---- resources ---- */
  const SLOTS = [
    { id: "ts", t: "Tileset", sheet: 1 },
    { id: "mask", t: "Mask", sheet: 1 },
    { id: "fill", t: "Fill texture", fill: 1 },
  ];
  const res = {}; // id -> {name,url,img,keyOn,key,px,cv,warn}
  const img = (u) =>
    new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = no;
      i.src = u;
    });
  async function setRes(id, o) {
    const i = await img(o.url),
      c = mk(i.naturalWidth, i.naturalHeight),
      s = SLOTS.find((s) => s.id === id);
    cx(c).drawImage(i, 0, 0);
    if (s.sheet && (c.width % 16 || c.width < 256 || c.height < (c.width / 16) * 5))
      throw Error(
        `This image is ${c.width}×${c.height}. A tileset has to be 16 tiles wide and at least 5 tiles high. With slopes it is 15 tiles high, for example 256×240 or 512×480.`,
      );
    if (c.width > 4096 || c.height > 4096)
      throw Error("This image is too large. The limit is 4096 pixels per side.");
    const r = { ...o, raw: c };
    if (s.sheet) {
      r.px = c.width / 16;
      /* a fully opaque sheet with a lot of white: treat the white as transparent */
      const d = cx(c).getImageData(0, 0, c.width, c.height).data;
      let op = 1,
        wh = 0;
      for (let k = 0; k < d.length; k += 4) {
        if (d[k + 3] < 255) {
          op = 0;
          break;
        }
        if (d[k] + d[k + 1] + d[k + 2] === 765) wh++;
      }
      r.keyOn = !!(op && id === "ts" && wh > (d.length / 4) * 0.15);
    }
    if (s.fill) r.px = 32;
    res[id] = r;
    prep(id);
  }
  function prep(id) {
    const r = res[id],
      s = SLOTS.find((s) => s.id === id),
      c = mk(r.raw.width, r.raw.height),
      g = cx(c);
    g.drawImage(r.raw, 0, 0);
    r.warn = "";
    if (s.sheet) {
      const D = g.getImageData(0, 0, c.width, c.height),
        d = D.data;
      if (r.keyOn) {
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] === 765) d[i + 3] = 0;
        g.putImageData(D, 0, 0);
      }
      const p = r.px;
      r.blank = [];
      for (let y = 0; y < 5; y++)
        for (let x = 0; x < 16; x++) {
          let any = 0,
            all = 1;
          for (let j = 0; j < p; j++)
            for (let i = 0; i < p; i++) {
              const a = d[((y * p + j) * c.width + x * p + i) * 4 + 3];
              if (a) any = 1;
              if (a < 255) all = 0;
            }
          r.blank[y * 16 + x] = any ? (all ? 2 : 1) : 0;
        }
      r.slopes = c.height >= p * (SR + 10);
      if (id === "ts" && r.blank[4 * 16 + 6] === 2)
        r.warn = "The middle tile is fully opaque, so the fill is hidden behind it.";
      if (id === "mask") toMask(r, g, D);
      if (!r.slopes) r.warn += " No slope rows in this image, so the default slopes are used.";
    }
    if (s.fill && (c.width % r.px || c.height % r.px))
      r.warn = `${c.width}×${c.height} is not a multiple of ${r.px}, so the pattern will not line up with the tiles.`;
    r.cv = c;
  }

  /* Works like a Photoshop layer mask: white shows the fill, black hides it, greys are in between. */
  function toMask(r, g, D) {
    const d = D.data,
      p = r.px;
    for (let i = 0; i < d.length; i += 4)
      d[i + 3] = ((d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) * d[i + 3]) / 255;
    g.putImageData(D, 0, 0);
    if (d[(((4.5 * p) | 0) * D.width + ((6.5 * p) | 0)) * 4 + 3] < 8)
      r.warn = "The middle tile of the mask is black, so it hides the fill.";
  }

  /* ---- autotile ---- */
  const bit = (c, w, yes) => (c.includes(w) ? 0 : yes);
  const cellAt = (x, y) => (inb(x, y) ? C[y * W + x] : 1); // outside the stage counts as ground

  /* turn the painted ground and the slope objects into one shape per cell */
  function merge() {
    C = G.slice();
    const add = (x, y, v) => {
      if (inb(x, y)) C[y * W + x] = !C[y * W + x] || C[y * W + x] === v ? v : 1; // two different shapes fill the cell
    };
    for (const o of O) {
      const e = endOf(o);
      add(o.x, o.y, 1);
      add(e.x, e.y, 1);
      for (let j = 0; j < o.n; j++)
        for (let i = 0; i < o.k; i++) {
          const s = (o.k === 1 ? 2 : 4 + i) + (o.d > 0 ? o.k : 0),
            y = o.y + (o.d > 0 ? j : -1 - j);
          add(o.x + 1 + j * o.k + i, y, s);
          add(o.x + 1 + j * o.k + i, y + 1, s + 6);
        }
    }
  }

  /* exposed sides and inner corners of a full tile */
  function key(x, y, up, dn) {
    const f = (dx, dy) => cellAt(x + dx, y + dy),
      has = (dx, dy, w) => CORNERS[f(dx, dy)].includes(w);
    let k =
      bit(SIDES[f(0, -1)], "B", N) |
      bit(SIDES[f(1, 0)], "L", E) |
      bit(SIDES[f(0, 1)], "T", S) |
      bit(SIDES[f(-1, 0)], "R", Wt);
    // a corner is closed only when all three other cells are solid right up to that point,
    // except where the slope above or below starts there: its own tile draws that corner
    if (
      !(k & (N | Wt)) &&
      up !== 2 &&
      up !== 4 &&
      !(has(-1, -1, "br") && has(0, -1, "bl") && has(-1, 0, "tr"))
    )
      k |= nw;
    if (!(k & (N | E)) && up !== 3 && up !== 7 && !(has(1, -1, "bl") && has(0, -1, "br") && has(1, 0, "tl")))
      k |= ne;
    if (
      !(k & (S | Wt)) &&
      dn !== 9 &&
      dn !== 12 &&
      !(has(-1, 1, "tr") && has(0, 1, "tl") && has(-1, 0, "br"))
    )
      k |= sw;
    if (!(k & (S | E)) && dn !== 8 && dn !== 11 && !(has(1, 1, "tl") && has(0, 1, "tr") && has(1, 0, "bl")))
      k |= se;
    return k;
  }

  /* the tile for a cell: one [col, row], or four quarters [col, row, qx, qy] when the sheet has no such tile */
  function tileFor(x, y) {
    const parts = shapeTile(x, y);
    return parts.concat(cornerFix(x, y, parts.corners || 0, parts.square));
  }
  /* Inner corner dots at the bottom of a tile have two looks: square, where a level underside meets a wall, and sloped,
     where the underside of a slope runs into it. Most tiles have the square one, the tiles made for the downhill side
     of a slope have the sloped one. When the neighbour needs the other look, that corner is taken from a tile that has it. */
  function cornerFix(x, y, k, square) {
    const f = (dx, dy) => cellAt(x + dx, y + dy),
      own = cellAt(x, y) > 1 ? cellAt(x, y) : f(0, -1),
      out = [];
    for (const [dot, side, steep, gentle, sloped, ceiling] of [
      [sw, -1, 9, 13, [3, 6], [2, 5]],
      [se, 1, 8, 10, [2, 5], [3, 6]],
    ]) {
      if (!(k & dot)) continue;
      const nb = f(side, 0),
        want =
          nb === steep || ceiling[0] === f(side, 1) ? 1 : nb === gentle || ceiling[1] === f(side, 1) ? 2 : 0,
        has = square ? 0 : own === sloped[0] ? 1 : own === sloped[1] ? 2 : 0;
      if (want === has) continue;
      const t = want ? NEXT[sloped[want - 1]][dot] : MAP[dot];
      out.push({ c: t[0], r: t[1] + (want ? SR : 0), right: side > 0 });
    }
    return out;
  }
  function shapeTile(x, y) {
    const v = cellAt(x, y),
      f = (dx, dy) => cellAt(x + dx, y + dy),
      slope = (t) => [[t[0], t[1] + SR]];
    if (v > 1) {
      const top = v < 8,
        t = TRI[v],
        right = v === 2 || v === 5 || v === 9 || v === 13, // side that touches a full neighbour
        dy = top ? 1 : -1,
        dx = right ? 1 : -1;
      if (f(0, dy) === v + (top ? 6 : -6)) return slope(t[1]);
      const tb = top ? "t" : "b", // the corner where the three neighbours meet, seen from each of them
        bt = top ? "b" : "t",
        lr = right ? "l" : "r",
        rl = right ? "r" : "l",
        solid = (dx, dy, w) => CORNERS[f(dx, dy)].includes(w);
      const inner =
        t[2] &&
        SIDES[f(0, dy)].includes(tb.toUpperCase()) &&
        SIDES[f(dx, 0)].includes(lr.toUpperCase()) &&
        !(solid(dx, dy, tb + lr) && solid(0, dy, tb + rl) && solid(dx, 0, bt + lr));
      const tri = slope(inner ? t[2] : t[0]);
      if (inner && top) tri.corners = right ? se : sw;
      return tri;
    }
    const u = f(0, -1),
      d = f(0, 1),
      up = u > 1 && u < 8 ? u : 0,
      dn = d > 7 ? d : 0,
      k = key(x, y, up, dn);
    // the middle of a gentle slope only covers half of our side: the other half is an open edge
    const half = (s, list) => (list.includes(s) ? (s < 8 ? 0 : 1) : -1),
      open = [half(f(-1, 0), [4, 6, 10, 12]), half(f(1, 0), [5, 7, 11, 13])];
    const whole = open[0] < 0 && open[1] < 0;
    const withCorners = (p) => {
      p.corners = k & (sw | se);
      return p;
    };
    if (whole && !up && !dn) return withCorners([pick(res.ts, k, x, y)]);
    if (whole && up && dn && dn === up + 6 && !k) return slope(BETWEEN[up]);
    if (whole && !(up && dn) && NEXT[up || dn][k]) return withCorners(slope(NEXT[up || dn][k]));
    // whole slope tile first, so grass hanging past the middle is not cut off; then the quarters
    const out = [up, dn].filter(Boolean).map((s) => [...slope(NEXT[s][0])[0], -1]);
    for (const qy of [0, 1])
      for (const qx of [0, 1]) {
        const s = qy ? dn : up,
          side = qx ? E : Wt,
          edge = qy ? S : N,
          dot = [nw, ne, sw, se][qy * 2 + qx];
        const bits = open[qx] === qy ? side | (k & edge) : k & (side | edge | dot);
        const t = s && !(bits & (side | dot)) ? slope(NEXT[s][0])[0] : MAP[bits];
        out.push([...t, qx, qy]);
        // let the half edge reach the slope line it ends at
        if (open[qx] === qy) out.push([...t, qx, qy, true]);
      }
    out.square = true; // quarters with a corner come from the ground tiles
    return withCorners(out);
  }
  function pick(r, k, x, y) {
    const b = MAP[k];
    if (!VAR[k]) return b;
    let h = Math.imul((x * 374761393 + y * 668265263) | 0, 1274126177);
    h = (h ^ (h >>> 15)) >>> 0;
    if (h % 4) return b;
    const v = VAR[k][(h >>> 4) % VAR[k].length];
    return r.blank[v[1] * 16 + v[0]] || !r.blank[b[1] * 16 + b[0]] ? v : b;
  }

  /* ---- drawing at R pixels per tile ---- */
  let R = 32,
    stage,
    P;
  /* the fill repeated over the whole stage, starting at the bottom left corner */
  function sheetOf(f) {
    const c = mk(W * R, H * R),
      g = cx(c),
      k = R / f.px,
      w = Math.max(1, Math.round(f.cv.width * k)),
      h = Math.max(1, Math.round(f.cv.height * k)),
      t = mk(w, h);
    cx(t).drawImage(f.cv, 0, 0, w, h);
    for (let y = H * R - h; y > -h; y -= h) for (let x = 0; x < W * R; x += w) g.drawImage(t, x, y);
    return c;
  }
  function drawTile(g, id, parts, X, Y) {
    for (const part of parts) {
      if (part.c !== undefined) {
        const s = part.r >= SR && !res[id].slopes ? DEF[id] : res[id],
          p = s.px,
          sx = part.right ? 7 / 8 : 0;
        g.clearRect(X + sx * R, Y + (R * 7) / 8, R / 8, R / 8);
        g.drawImage(
          s.cv,
          (part.c + sx) * p,
          (part.r + 7 / 8) * p,
          p / 8,
          p / 8,
          X + sx * R,
          Y + (R * 7) / 8,
          R / 8,
          R / 8,
        );
        continue;
      }
      const [c, r, qx, qy, reach] = part;
      const s = r >= SR && !res[id].slopes ? DEF[id] : res[id],
        p = s.px;
      if (qx === -1 && id === "mask") continue; // the quarters alone decide the mask
      if (reach) {
        if (id === "mask") continue;
        const sx = qx ? 15 / 16 : 0,
          sy = qy ? 15 / 32 : 1 / 2;
        g.drawImage(s.cv, (c + sx) * p, (r + sy) * p, p / 16, p / 32, X + sx * R, Y + sy * R, R / 16, R / 32);
        continue;
      }
      if (qx === undefined || qx === -1) g.drawImage(s.cv, c * p, r * p, p, p, X, Y, R, R);
      else {
        const a = p / 2,
          b = R / 2;
        g.drawImage(s.cv, c * p + qx * a, r * p + qy * a, a, a, X + qx * b, Y + qy * b, b, b);
      }
    }
  }
  function build() {
    const ts = res.ts;
    if (!ts || !res.fill || !res.mask) return;
    R = Math.min(64, Math.max(16, ts.px, res.mask.px, res.fill.px));
    P = sheetOf(res.fill);
    merge();
    const T = mk(W * R, H * R),
      t = cx(T);
    stage = mk(W * R, H * R);
    const f = cx(stage);
    // the mask is tiled exactly like the tileset, then cuts the fill, then the tileset goes on top
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!C[y * W + x]) continue;
        const parts = tileFor(x, y);
        if (st.fill) drawTile(f, "mask", parts, x * R, y * R);
        drawTile(t, "ts", parts, x * R, y * R);
      }
    f.globalCompositeOperation = "source-in";
    if (st.fill) f.drawImage(P, 0, 0);
    f.globalCompositeOperation = "source-over";
    f.drawImage(T, 0, 0);
  }
  let dirty = true,
    queued = false;
  const ask = (d) => {
    if (d) dirty = true;
    if (!queued) {
      queued = true;
      requestAnimationFrame(paint);
    }
  };
  const cv = $("cv"),
    frame = $("frame");
  let vw = 0,
    vh = 0;
  /* Draw the visible part of a stage-sized picture. When a tile does not grow by a whole number (3x zoom,
     Windows display scaling), enlarge to the next whole number first and shrink from there: no uneven pixels. */
  function drawEven(g, src, ox, oy, pw, ph, q) {
    const k = Math.ceil(q / R);
    if (q < R || k * R === q) {
      g.drawImage(src, 0, 0, W * q, H * q);
      return;
    }
    const x = Math.floor((ox / q) * R),
      y = Math.floor((oy / q) * R),
      w = Math.min(W * R - x, Math.ceil((pw / q) * R) + 2),
      h = Math.min(H * R - y, Math.ceil((ph / q) * R) + 2),
      t = mk(w * k, h * k);
    cx(t).drawImage(src, x, y, w, h, 0, 0, w * k, h * k);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(t, (x * q) / R, (y * q) / R, (w * q) / R, (h * q) / R);
  }
  function paint() {
    queued = false;
    if (dirty) {
      build();
      dirty = false;
    }
    if (!stage) return;
    const d = Math.min(3, devicePixelRatio || 1);
    vw = frame.clientWidth;
    vh = Math.min(H * z, Math.max(300, Math.min(576, innerHeight - 190)));
    const pw = Math.round(vw * d),
      ph = Math.round(vh * d);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
      cv.style.height = vh + "px";
    }
    const mx = Math.max(0, W * z - vw),
      my = Math.max(0, H * z - vh);
    sxp = Math.min(mx, Math.max(0, sxp));
    syp = Math.min(my, Math.max(0, syp));
    const g = cv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#79aaff";
    g.fillRect(0, 0, pw, ph);
    const ox = Math.round(sxp * d),
      oy = Math.round(syp * d),
      q = z * d,
      SW = W * q,
      SH = H * q;
    g.translate(-ox, -oy);
    g.imageSmoothingEnabled = q < R;
    if (st.xray) {
      g.globalAlpha = 0.5;
      drawEven(g, P, ox, oy, pw, ph, q);
      g.globalAlpha = 1;
    }
    drawEven(g, stage, ox, oy, pw, ph, q);
    g.lineWidth = 2 * d;
    const box = (x, y, c) => {
      g.strokeStyle = c;
      g.strokeRect(x * q, y * q, q, q);
    };
    if (slopeTool())
      for (const o of O)
        for (const e of [o, endOf(o)]) {
          g.fillStyle = "#fff";
          g.strokeStyle = "#1d1230";
          g.beginPath();
          g.arc((e.x + 0.5) * q, (e.y + 0.5) * q, q * 0.2, 0, 7);
          g.fill();
          g.stroke();
        }
    if (hover && tool !== "move" && !(drag && drag.o)) {
      const er = tool === "erase" || (drag && drag.erase),
        { x, y } = hover;
      if (!er && st.fill && tool === "ground") {
        g.globalAlpha = 0.8;
        g.drawImage(P, x * R, y * R, R, R, x * q, y * q, q, q);
        g.globalAlpha = 1;
      }
      box(x, y, er ? "#ff3b1f" : "#fff");
    }
    const hb = $("hb"),
      vb = $("vb");
    hb.firstChild.style.width = hb.clientWidth + mx + "px";
    vb.hidden = my < 1;
    vb.style.height = vh + 6 + "px";
    vb.firstChild.style.height = vb.clientHeight + my + "px";
    if (Math.abs(hb.scrollLeft - sxp) > 1) hb.scrollLeft = sxp;
    if (Math.abs(vb.scrollTop - syp) > 1) vb.scrollTop = syp;
    $("zl").textContent = z / 16 + "×";
    $("zo").disabled = z <= 16;
    $("zi").disabled = z >= 64;
    $("undo").disabled = !undo.length;
    $("redo").disabled = !redo.length;
  }
  $("hb").onscroll = () => {
    if (Math.abs($("hb").scrollLeft - sxp) > 1) {
      sxp = $("hb").scrollLeft;
      ask();
    }
  };
  $("vb").onscroll = () => {
    if (Math.abs($("vb").scrollTop - syp) > 1) {
      syp = $("vb").scrollTop;
      ask();
    }
  };

  /* ---- editing ---- */
  const snap = () => ({ G: G.slice(), O: O.map((o) => ({ ...o })) });
  const slopeTool = () => tool === "steep" || tool === "gentle";
  const endOf = (o) => ({ x: o.x + o.n * o.k + 1, y: o.y + o.n * o.d });
  function line(a, b, er) {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a.x + ((b.x - a.x) * i) / n),
        y = Math.round(a.y + ((b.y - a.y) * i) / n),
        id = y * W + x;
      if (drag.seen.has(id)) continue;
      drag.seen.add(id);
      if (!er) G[id] = 1;
      else if (G[id]) G[id] = 0;
      else O = O.filter((o) => !covers(o, x, y));
    }
  }
  function covers(o, x, y) {
    const e = endOf(o);
    if ((x === o.x && y === o.y) || (x === e.x && y === e.y)) return true;
    if (x <= o.x || x >= e.x) return false;
    const top = o.y + (o.d > 0 ? 0 : -1) + o.d * Math.floor((x - o.x - 1) / o.k);
    return y === top || y === top + 1;
  }
  /* stretch slope o between a fixed end and the pointer */
  function stretch(o, a, p, up) {
    const right = p.x >= a.x,
      higher = p.y === a.y ? up : p.y < a.y,
      roomX = Math.floor(((right ? W - 1 - a.x : a.x) - 1) / o.k),
      roomY = higher ? a.y : H - 1 - a.y,
      n = Math.max(Math.round((Math.abs(p.x - a.x) - 1) / o.k), Math.abs(p.y - a.y), 1);
    if (roomX < 1 || roomY < 1) return higher;
    o.n = Math.min(n, roomX, roomY);
    o.d = right === higher ? -1 : 1;
    o.x = right ? a.x : a.x - o.n * o.k - 1;
    o.y = right ? a.y : a.y - o.n * o.d;
    return higher;
  }
  const cell = (e) => {
    const r = cv.getBoundingClientRect();
    return {
      x: Math.min(W - 1, Math.max(0, Math.floor((e.clientX - r.left + sxp) / z))),
      y: Math.min(H - 1, Math.max(0, Math.floor((e.clientY - r.top + syp) / z))),
    };
  };
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    hover = cell(e);
    if (tool === "move" || e.button === 1) {
      e.preventDefault();
      drag = { pan: 1, x: e.clientX, y: e.clientY, sx: sxp, sy: syp };
      return;
    }
    const er = tool === "erase" || e.button === 2;
    drag = { prev: hover, erase: er, old: snap(), seen: new Set() };
    if (slopeTool() && !er) startSlope(hover);
    else line(hover, hover, er);
    ask(true);
  };
  /* press on an end: resize, on the rest of a slope: move it, elsewhere: a new one */
  function startSlope(p) {
    const same = (a) => a.x === p.x && a.y === p.y;
    for (const o of [...O].reverse()) {
      const e = endOf(o);
      if (same(o) || same(e)) {
        drag.o = o;
        drag.fix = same(o) ? e : { x: o.x, y: o.y };
        drag.up = p.y < drag.fix.y;
        return;
      }
    }
    for (const o of [...O].reverse())
      if (covers(o, p.x, p.y)) {
        drag.o = o;
        drag.from = { x: o.x, y: o.y, px: p.x, py: p.y };
        return;
      }
    const o = { x: p.x, y: p.y, n: 0, k: tool === "steep" ? 1 : 2, d: -1 };
    drag.up = p.y > 0;
    drag.fix = { ...p };
    stretch(o, p, p.x + o.k + 1 < W ? p : { x: p.x - 1, y: p.y }, drag.up);
    if (!o.n) return;
    O.push(o);
    drag.o = o;
  }
  function dragSlope(p) {
    const { o, from: f } = drag;
    if (!f) {
      drag.up = stretch(o, drag.fix, p, drag.up);
      return;
    }
    const h = o.n * o.d;
    o.x = Math.min(W - 2 - o.n * o.k, Math.max(0, f.x + p.x - f.px));
    o.y = Math.min(H - 1 - Math.max(0, h), Math.max(Math.max(0, -h), f.y + p.y - f.py));
  }
  cv.onpointermove = (e) => {
    if (drag && drag.pan) {
      sxp = drag.sx - (e.clientX - drag.x);
      syp = drag.sy - (e.clientY - drag.y);
      ask();
      return;
    }
    const c = cell(e);
    if (hover && c.x === hover.x && c.y === hover.y) return;
    hover = c;
    if (drag) {
      if (drag.o) dragSlope(c);
      else if (drag.erase || !slopeTool()) line(drag.prev, c, drag.erase);
      drag.prev = c;
      ask(true);
    } else ask();
  };
  const end = () => {
    if (!drag) return;
    if (!drag.pan) {
      undo.push(drag.old);
      if (undo.length > 100) undo.shift();
      redo = [];
      save();
    }
    drag = null;
    ask();
  };
  cv.onpointerup = end;
  cv.onpointercancel = end;
  cv.onpointerleave = () => {
    if (!drag) {
      hover = null;
      ask();
    }
  };
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        zoom(e.deltaY < 0 ? 1 : -1, e);
        return;
      }
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (dx) {
        e.preventDefault();
        sxp += dx;
        ask();
      }
    },
    { passive: false },
  );
  function zoom(d, e) {
    const L = [16, 24, 32, 48, 64],
      n = L[Math.min(4, Math.max(0, L.indexOf(z) + d))];
    if (n === z) return;
    const r = cv.getBoundingClientRect(),
      px = e ? e.clientX - r.left : vw / 2,
      py = e ? e.clientY - r.top : vh;
    sxp = ((sxp + px) / z) * n - px;
    syp = ((syp + py) / z) * n - py;
    z = n;
    ask();
  }
  $("zi").onclick = () => zoom(1);
  $("zo").onclick = () => zoom(-1);
  const step = (a, b) => {
    if (!a.length) return;
    b.push(snap());
    ({ G, O } = a.pop());
    save();
    ask(true);
  };
  $("undo").onclick = () => step(undo, redo);
  $("redo").onclick = () => step(redo, undo);
  addEventListener("keydown", (e) => {
    if (/INPUT|SELECT/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) {
      e.preventDefault();
      k === "y" || e.shiftKey ? step(redo, undo) : step(undo, redo);
    } else if (e.target === cv && k.startsWith("arrow")) {
      e.preventDefault();
      sxp += k === "arrowright" ? z : k === "arrowleft" ? -z : 0;
      syp += k === "arrowdown" ? z : k === "arrowup" ? -z : 0;
      ask();
    }
  });
  const replace = (f) => {
    undo.push(snap());
    redo = [];
    G.fill(0);
    O = [];
    f && f();
    save();
    ask(true);
  };
  function sample() {
    const r = (x, y, w, h, v = 1) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) G[j * W + i] = v;
    };
    const s = (x, y, n, k, d) => O.push({ x, y, n, k, d });
    O = [];
    r(0, 14, 40, 4);
    s(8, 14, 2, 1, -1);
    r(11, 12, 8, 2);
    r(10, 13, 1, 1);
    s(18, 12, 2, 2, 1);
    r(19, 13, 2, 1);
    r(3, 6, 6, 4);
    r(5, 4, 2, 2);
    s(10, 8, 2, 2, -1);
    s(10, 9, 2, 2, -1);
    r(15, 6, 4, 2);
    s(21, 4, 3, 1, 1);
    r(25, 7, 2, 1);
    r(22, 10, 1, 1);
    r(28, 10, 12, 4);
    r(31, 12, 6, 2, 0);
    r(28, 9, 3, 1);
    r(33, 3, 5, 3);
    r(44, 14, 20, 4);
    s(45, 14, 1, 2, -1);
    r(48, 13, 16, 1);
    s(52, 13, 2, 1, -1);
    r(54, 12, 10, 1);
    r(55, 11, 9, 1);
    s(44, 7, 2, 1, -1);
    s(47, 5, 2, 1, 1);
    r(58, 5, 4, 2);
  }
  $("sample").onclick = () => replace(sample);
  $("empty").onclick = () => replace();

  /* ---- controls ---- */
  const ic = (p) => `<svg viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">${p}</svg>`;
  const TOOLS = [
    ["ground", "Ground", ic('<path d="M2 2h18v18H2z"/>')],
    ["steep", "Steep slope", ic('<path d="M2 20 20 2v18z"/>')],
    ["gentle", "Gentle slope", ic('<path d="M1 17 21 7v10z"/>')],
    ["erase", "Erase", ic('<path d="m4 2 7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z"/>')],
    [
      "move",
      "Move",
      ic('<path d="m11 0 4 4h-3v6h6V7l4 4-4 4v-3h-6v6h3l-4 4-4-4h3v-6H4v3l-4-4 4-4v3h6V4H7z"/>'),
    ],
  ];
  $("tl").innerHTML = TOOLS.map(
    ([k, n, i, o]) =>
      `<button data-t="${k}" ${o ? `class="ic" title="${n}" aria-label="${n}"` : ""}>${i}${o ? "" : n}</button>`,
  ).join("");
  const setTool = (t) => {
    tool = t;
    for (const b of $("tl").children) b.setAttribute("aria-pressed", b.dataset.t === t);
    cv.style.cursor = t === "move" ? "grab" : "crosshair";
    ask();
  };
  $("tl").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) setTool(b.dataset.t);
  };
  for (const [i, k] of [
    ["fillon", "fill"],
    ["xray", "xray"],
  ])
    $(i).onchange = (e) => {
      st[k] = e.target.checked;
      save();
      ask(true);
    };

  /* ---- slots ---- */
  const setErr = (id, m) => {
    $("msg-" + id).textContent = m;
  };
  function slots() {
    $("slots").innerHTML = SLOTS.map(
      (
        s,
      ) => `<div class="slot" id="slot-${s.id}"><h3>${s.t}</h3><div class="pv" id="pv-${s.id}"></div><small id="nm-${s.id}"></small>
 <div class="act"><label class="up">Upload<input type="file" accept="image/*" id="up-${s.id}" aria-label="Upload ${s.t}"></label><button id="rs-${s.id}">Reset</button></div>
 <div class="msg" id="msg-${s.id}" role="status"></div></div>`,
    ).join("");
    for (const s of SLOTS) {
      const id = s.id,
        el = $("slot-" + id),
        load = (f) => {
          if (!f) return;
          if (!/^image\//.test(f.type)) {
            setErr(id, "That file is not an image.");
            return;
          }
          const r = new FileReader();
          r.onload = () =>
            setRes(id, { name: f.name, url: r.result }).then(
              () => {
                show();
                save();
                ask(true);
              },
              (e) => setErr(id, e instanceof Error ? e.message : "The image could not be read."),
            );
          r.readAsDataURL(f);
        };
      $("up-" + id).onchange = (e) => {
        load(e.target.files[0]);
        e.target.value = "";
      };
      let depth = 0;
      el.ondragenter = (e) => {
        e.preventDefault();
        depth++;
        el.classList.add("drop");
      };
      el.ondragover = (e) => e.preventDefault();
      el.ondragleave = () => {
        if (--depth <= 0) {
          depth = 0;
          el.classList.remove("drop");
        }
      };
      el.ondrop = (e) => {
        e.preventDefault();
        depth = 0;
        el.classList.remove("drop");
        load(e.dataTransfer.files[0]);
      };
      $("rs-" + id).onclick = async () => {
        await defaults(id);
        show();
        save();
        ask(true);
      };
    }
  }
  function show() {
    for (const s of SLOTS) {
      const id = s.id,
        r = res[id],
        pv = $("pv-" + id);
      pv.textContent = "";
      if (r) {
        const c = mk(r.cv.width, r.cv.height);
        const view = id === "mask" ? r.raw : r.cv; // the mask is shown as the black and white image it is
        cx(c).drawImage(view, 0, 0);
        const k = s.fill ? Math.max(1, Math.floor(170 / c.height)) : 1;
        if (k > 1) {
          c.width = r.cv.width * k;
          c.height = r.cv.height * k;
          cx(c).drawImage(view, 0, 0, c.width, c.height);
        }
        pv.append(c);
      } else pv.textContent = "Drop an image here";
      $("nm-" + id).textContent = r ? `${r.name}, ${r.cv.width}×${r.cv.height}` : "Empty";
      setErr(id, r ? r.warn : "");
    }
  }
  const DEFAULTS = {
      ts: { name: "Grass outline", url: DEF_TS },
      mask: { name: "Mask", url: DEF_MASK },
      fill: { name: "Diamonds", url: DEF_FILL },
    },
    DEF = {}; // the default sheets, kept for images without slope rows
  const defaults = async (id) => {
    await setRes(id, { ...DEFAULTS[id], def: true });
    DEF[id] = res[id];
  };

  /* ---- remember in this browser ---- */
  function save() {
    const base = { g: [...G].join(""), o: O, s: st },
      o = {};
    for (const k in res) {
      const { name, url, def } = res[k];
      if (def) continue;
      o[k] = { name, url };
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...base, res: o }));
    } catch (e) {
      try {
        localStorage.setItem(KEY, JSON.stringify(base));
      } catch (e) {}
    }
  }
  (async () => {
    let d = null;
    try {
      d = JSON.parse(localStorage.getItem(KEY));
    } catch (e) {}
    slots();
    for (const id in DEFAULTS) await defaults(id);
    if (d && d.g && d.g.length === W * H) {
      G = Uint8Array.from(d.g, (v) => (+v ? 1 : 0));
      O = d.o || [];
      if (d.s) Object.assign(st, d.s);
      for (const k in DEFAULTS)
        if (d.res && d.res[k] && d.res[k].name !== DEFAULTS[k].name)
          try {
            await setRes(k, d.res[k]);
          } catch (e) {}
    } else sample();
    $("fillon").checked = st.fill;
    $("xray").checked = st.xray;
    setTool("ground");
    show();
    ask(true);
    const ro = new ResizeObserver(() => ask());
    ro.observe(frame);
    addEventListener("resize", () => ask());
  })();
}
