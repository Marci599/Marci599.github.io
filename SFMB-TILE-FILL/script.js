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
  /* ---- state ---- */
  let G = new Uint8Array(W * H),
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
    { id: "fill", t: "Fill texture", fill: 1 },
  ]; // the two images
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
        `This image is ${c.width}×${c.height}. A tileset has to be 16 tiles wide and at least 5 tiles high, for example 256×80 or 512×160.`,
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
      r.keyOn = !!(op && wh > (d.length / 4) * 0.15);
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
      if (r.blank[4 * 16 + 6] === 2)
        r.warn = "The middle tile is fully opaque, so the fill is hidden behind it.";
      r.out = {};
    }
    if (s.fill && (c.width % r.px || c.height % r.px))
      r.warn = `${c.width}×${c.height} is not a multiple of ${r.px}, so the pattern will not line up with the tiles.`;
    r.cv = c;
  }

  /* transparent pixels outside the outline, found by flooding in from the exposed sides */
  function outside(r, c, row, k) {
    const id = c + "," + row + "," + k;
    if (id in r.out) return r.out[id];
    const p = r.px,
      d = cx(r.cv).getImageData(c * p, row * p, p, p).data,
      m = new Uint8Array(p * p),
      q = [],
      add = (x, y) => {
        if (x < 0 || y < 0 || x >= p || y >= p) return;
        const i = y * p + x;
        if (!m[i] && d[i * 4 + 3] < 8) {
          m[i] = 1;
          q.push(i);
        }
      };
    for (let i = 0; i < p; i++) {
      if (k & N) add(i, 0);
      if (k & S) add(i, p - 1);
      if (k & Wt) add(0, i);
      if (k & E) add(p - 1, i);
    }
    if (k & nw) add(0, 0);
    if (k & ne) add(p - 1, 0);
    if (k & sw) add(0, p - 1);
    if (k & se) add(p - 1, p - 1);
    while (q.length) {
      const i = q.pop(),
        x = i % p,
        y = (i / p) | 0;
      add(x - 1, y);
      add(x + 1, y);
      add(x, y - 1);
      add(x, y + 1);
    }
    let n = 0;
    for (const v of m) n += v;
    if (!n || m[(p >> 1) * p + (p >> 1)]) return (r.out[id] = null); // no outline on that side: keep the fill
    const o = mk(p, p),
      g = cx(o),
      D = g.createImageData(p, p);
    m.forEach((v, i) => (D.data[i * 4 + 3] = v * 255));
    g.putImageData(D, 0, 0);
    return (r.out[id] = o);
  }

  /* ---- autotile ---- */
  function key(x, y) {
    const f = (X, Y) => (inb(X, Y) ? at(G, X, Y) : 1); // outside the stage counts as ground
    let k = (f(x, y - 1) ? 0 : N) | (f(x + 1, y) ? 0 : E) | (f(x, y + 1) ? 0 : S) | (f(x - 1, y) ? 0 : Wt);
    if (!(k & (N | Wt)) && !f(x - 1, y - 1)) k |= nw;
    if (!(k & (N | E)) && !f(x + 1, y - 1)) k |= ne;
    if (!(k & (S | Wt)) && !f(x - 1, y + 1)) k |= sw;
    if (!(k & (S | E)) && !f(x + 1, y + 1)) k |= se;
    return k;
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
  function build() {
    const ts = res.ts;
    if (!ts || !res.fill) return;
    const p = ts.px;
    R = Math.min(64, Math.max(16, p, res.fill.px));
    P = sheetOf(res.fill);
    stage = mk(W * R, H * R);
    const f = cx(stage),
      T = mk(W * R, H * R),
      t = cx(T);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!at(G, x, y)) continue;
        const X = x * R,
          Y = y * R,
          k = key(x, y),
          [c, r] = pick(ts, k, x, y);
        if (st.fill) {
          f.drawImage(P, X, Y, R, R, X, Y, R, R);
          const o = outside(ts, c, r, k);
          if (o) {
            f.globalCompositeOperation = "destination-out";
            f.drawImage(o, X, Y, R, R);
            f.globalCompositeOperation = "source-over";
          }
        }
        t.drawImage(ts.cv, c * p, r * p, p, p, X, Y, R, R);
      }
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
      g.drawImage(P, 0, 0, SW, SH);
      g.globalAlpha = 1;
    }
    g.drawImage(stage, 0, 0, SW, SH);
    if (hover && tool !== "move") {
      const er = tool === "erase" || (drag && drag.erase),
        { x, y } = hover;
      if (!er && st.fill) {
        g.globalAlpha = 0.8;
        g.drawImage(P, x * R, y * R, R, R, x * q, y * q, q, q);
        g.globalAlpha = 1;
      }
      g.lineWidth = 2 * d;
      g.strokeStyle = er ? "#ff3b1f" : "#fff";
      g.strokeRect(x * q, y * q, q, q);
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
  const snap = () => G.slice();
  function line(a, b, er) {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    for (let i = 0; i <= n; i++)
      G[Math.round(a.y + ((b.y - a.y) * i) / n) * W + Math.round(a.x + ((b.x - a.x) * i) / n)] = er ? 0 : 1;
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
    drag = { prev: hover, erase: er, old: snap() };
    line(hover, hover, er);
    ask(true);
  };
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
      line(drag.prev, c, drag.erase);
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
    G = a.pop();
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
    f && f();
    save();
    ask(true);
  };
  function sample() {
    const r = (x, y, w, h, v = 1) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) G[j * W + i] = v;
    };
    r(0, 14, 30, 4);
    r(10, 13, 12, 1);
    r(12, 12, 7, 1);
    r(3, 6, 6, 4);
    r(5, 4, 2, 2);
    r(12, 5, 7, 2);
    r(14, 7, 3, 2);
    r(22, 9, 1, 1);
    r(25, 7, 1, 3);
    r(28, 10, 12, 8);
    r(31, 12, 6, 3, 0);
    r(33, 3, 5, 3);
    r(28, 9, 3, 1);
    r(44, 14, 20, 4);
    r(48, 13, 16, 1);
    r(55, 11, 9, 2);
    r(46, 7, 7, 3);
    r(48, 8, 3, 1, 0);
    r(57, 5, 4, 2);
  }
  $("sample").onclick = () => replace(sample);
  $("empty").onclick = () => replace();

  /* ---- controls ---- */
  const ic = (p) => `<svg viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">${p}</svg>`;
  const TOOLS = [
    ["ground", "Ground", ic('<path d="M2 2h18v18H2z"/>')],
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
        cx(c).drawImage(r.cv, 0, 0);
        const k = s.fill ? Math.max(1, Math.floor(170 / c.height)) : 1;
        if (k > 1) {
          c.width = r.cv.width * k;
          c.height = r.cv.height * k;
          cx(c).drawImage(r.cv, 0, 0, c.width, c.height);
        }
        pv.append(c);
      } else pv.textContent = "Drop an image here";
      $("nm-" + id).textContent = r ? `${r.name}, ${r.cv.width}×${r.cv.height}` : "Empty";
      setErr(id, r ? r.warn : "");
    }
  }
  const defaults = (id) =>
    id === "ts"
      ? setRes("ts", { name: "Grass outline", url: DEF_TS })
      : setRes("fill", { name: "Diamonds", url: DEF_FILL });

  /* ---- remember in this browser ---- */
  function save() {
    const base = { g: [...G].join(""), s: st },
      o = {};
    for (const k in res) {
      const { name, url } = res[k];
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
    await defaults("ts");
    await defaults("fill");
    if (d && d.g && d.g.length === W * H) {
      G = Uint8Array.from(d.g, (v) => (+v ? 1 : 0));
      if (d.s) Object.assign(st, d.s);
      for (const k of ["ts", "fill"])
        if (d.res && d.res[k])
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
