/* One transformer layer as a block diagram with tensor shapes, the attention pattern of one head, and parameter counts.
   Maths in attention-math.js. */
(function () {
  const C = TUD.col, M = AttnMath;
  const P = TUD.page({
    course: 'ro47020', id: 'attention',
    goal: 'Compute the tensor shapes, parameter counts and attention-matrix sizes of one transformer layer, and explain how an attention block updates each token.',
  });
  const NL = [2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32, 64, 128, 256, 512, 1024, 2048];
  const RATIOS = [0.5, 1, 2, 4];
  let mode = 'enc', d = 64, h = 4, ni = 4, mi = 6, r = 4, bias = true, hov = null, qsel = null;
  const n = () => NL[ni], m = () => NL[mi];
  const o = () => ({ d, h, r, bias, mode, n: n(), m: m() });
  const nf = (v) => Math.round(v).toLocaleString('en-US');

  /* ---------- controls ---------- */
  const sMode = P.seg({ name: 'layer type', tip: 'Encoder: no mask. Decoder: causal mask. Cross: decoder layer whose second attention takes keys and values from the encoder output.', value: mode,
    options: [{ v: 'enc', label: 'encoder' }, { v: 'dec', label: 'decoder, causal' }, { v: 'cross', label: 'cross-attention' }], onPick: (v) => { mode = v; update(); } });
  const sD = P.seg({ sym: '<i>d</i><sub>model</sub>', name: 'model width', tip: 'Features per token, the same at the input and the output of the layer.', value: d,
    options: [16, 64, 256, 512, 768, 12288], onPick: (v) => { d = v; update(); } });
  const sH = P.seg({ sym: '<i>h</i>', name: 'heads', tip: 'Each head works in <i>d</i><sub>k</sub> = <i>d</i><sub>model</sub>/<i>h</i> dimensions.', value: h,
    options: [1, 2, 4, 8, 12, 96], onPick: (v) => { h = v; update(); } });
  const sR = P.seg({ sym: '<i>d</i><sub>ff</sub>', name: 'feed-forward width', tip: 'Hidden width of the feed-forward network as a multiple of <i>d</i><sub>model</sub>; 4 in most transformers.', value: r,
    options: RATIOS.map((v) => ({ v, label: (v === 0.5 ? '&frac12;' : v) + '&thinsp;<i>d</i>' })), onPick: (v) => { r = v; update(); } });
  const sN = P.slider({ sym: '<i>n</i>', name: 'tokens', tip: 'Length of the sequence that is updated (the queries).', min: 0, max: NL.length - 1, value: ni, fmt: (i) => String(NL[i]), onInput: (v) => { ni = v; qsel = null; update(); } });
  const sM = P.slider({ sym: '<i>m</i>', name: 'source tokens', tip: 'Cross-attention only: length of the sequence that provides keys and values.', min: 0, max: NL.length - 1, value: mi, fmt: (i) => String(NL[i]), onInput: (v) => { mi = v; update(); } });
  const tB = P.toggle({ name: 'count biases', tip: 'Biases of the linear layers, as in PyTorch. The formulas of the 2017 paper omit them.', value: bias, onChange: (v) => { bias = v; update(); } });

  /* ---------- figure 1: block diagram of one layer ---------- */
  const SHAPES = ': tensor shapes (tokens × features) and weight shapes';
  const CAPS = { enc: 'encoder layer' + SHAPES, dec: 'decoder layer, decoder-only with causal mask' + SHAPES, cross: 'decoder layer, cross-attention and feed-forward sublayers' + SHAPES };
  const B = {};
  function layout() {
    const cross = mode === 'cross';
    Object.assign(B, {
      X: { x: 30, y: cross ? 58 : 100, w: 90, h: cross ? 50 : 60, t: 'tensor' },
      S: cross ? { x: 30, y: 168, w: 90, h: 50, t: 'tensor' } : null,
      WQ: { x: 160, y: 58, w: 80, h: 40, t: 'weight' }, WK: { x: 160, y: 110, w: 80, h: 40, t: 'weight' }, WV: { x: 160, y: 162, w: 80, h: 40, t: 'weight' },
      Q: { x: 280, y: 58, w: 110, h: 40, t: 'tensor' }, K: { x: 280, y: 110, w: 110, h: 40, t: 'tensor' }, V: { x: 280, y: 162, w: 110, h: 40, t: 'tensor' },
      A: null,
      CAT: { x: 610, y: 105, w: 90, h: 50, t: 'tensor' },
      WO: { x: 728, y: 110, w: 84, h: 40, t: 'weight' },
      LN1: { x: 880, y: 110, w: 95, h: 40, t: 'norm' },
      Z: { x: 880, y: 300, w: 95, h: 60, t: 'tensor' },
      W1: { x: 745, y: 310, w: 95, h: 40, t: 'weight' },
      H: { x: 565, y: 300, w: 140, h: 60, t: 'tensor' },
      W2: { x: 430, y: 310, w: 95, h: 40, t: 'weight' },
      LN2: { x: 245, y: 310, w: 105, h: 40, t: 'norm' },
      Y: { x: 30, y: 300, w: 90, h: 60, t: 'tensor' },
    });
    /* rows = queries (n), columns = keys (m in cross-attention, else n) */
    const side = (v) => 24 + 9 * Math.log2(v), cw = side(mode === 'cross' ? m() : n()), ch = side(n());
    const copies = Math.min(h, 5) - 1;
    B.A = { x: 440, y: 130 - ch / 2, w: cw + copies * 5, h: ch + copies * 5, cw, ch, copies, t: 'attn' };
  }
  const sub = (g, base, s, cx, cy, o2) => {
    o2 = o2 || {}; g.font = TUD.font(o2.size || 14, 600); const w1 = g.measureText(base).width; g.font = TUD.font(11, 600); const w2 = s ? g.measureText(s).width : 0;
    const x0 = cx - (w1 + w2) / 2;
    TUD.label(g, base, x0, cy, { color: o2.color || C.ink, size: o2.size || 14, weight: 600 });
    if (s) TUD.label(g, s, x0 + w1 + 1, cy + 4, { color: o2.color || C.ink, size: 11, weight: 600 });
  };
  const COL = { tensor: () => C.accent, weight: () => C.q, norm: () => C.ink2, attn: () => C.accent };
  function box(g, id, name, s, shape) {
    const b = B[id]; if (!b) return;
    const col = hov === id ? C.hi : COL[b.t]();
    g.fillStyle = TUD.a(col, hov === id ? 0.22 : 0.10); g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeStyle = col; g.lineWidth = hov === id ? 2.5 : 1.5; g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    sub(g, name, s, b.x + b.w / 2, b.y + (shape ? b.h / 2 - 8 : b.h / 2));
    if (shape) {
      /* 12 px, at least 11 px; drop the thousands separators if the shape is still too wide (12,288×12,288 in an 80 px box) */
      const fits = (t, f) => { g.font = TUD.font(f, 400, 'mono'); return g.measureText(t).width <= b.w - 6; };
      let t = shape, fs = 12;
      if (!fits(t, 12)) { fs = 11; if (!fits(t, 11)) t = shape.replace(/,/g, ''); }
      TUD.label(g, t, b.x + b.w / 2, b.y + b.h / 2 + 9, { align: 'center', size: fs, mono: true, color: C.ink2 });
    }
  }
  const ar = (g, pts) => {
    g.strokeStyle = C.ink2; g.lineWidth = 1.3; g.beginPath(); pts.slice(0, -1).forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    const a = pts[pts.length - 2], b = pts[pts.length - 1]; TUD.arrow(g, a[0], a[1], b[0], b[1], C.ink2, 1.3, 7);
  };
  function plus(g, x, y) {
    g.strokeStyle = C.ink; g.lineWidth = 1.5; g.fillStyle = C.surface; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.stroke();
  }
  function heads(g, b, k) {
    if (!sh().divisible) return;
    const nh = Math.min(h, 24), w = (b.w - 2) / nh;
    /* head 1 (the head drawn in the second figure) at full alpha; hi only while a query of that figure is hovered */
    for (let i = 0; i < nh; i++) { g.fillStyle = i === 0 ? (qsel != null ? C.hi : C.accent) : TUD.a(C.accent, i % 2 ? 0.55 : 0.3); g.fillRect(b.x + 1 + i * w, b.y + b.h - 6, Math.max(1, w - (nh > 12 ? 0 : 1)), 5); }
  }
  const sh = () => M.shape(o());
  /* causal mask: keys after the query, i.e. the triangle above the diagonal (rows = queries, columns = keys) */
  function hatchTri(g, x, y, w, hh, col) {
    g.save(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + hh); g.closePath(); g.clip();
    g.fillStyle = TUD.a(col, 0.12); g.fillRect(x, y, w, hh); g.strokeStyle = TUD.a(col, 0.55); g.lineWidth = 1;
    for (let t = -hh; t < w; t += 6) { g.beginPath(); g.moveTo(x + t, y + hh); g.lineTo(x + t + hh, y); g.stroke(); }
    g.restore();
  }
  const diag = P.canvas(1000, 420, (g) => {
    layout();
    const S = sh(), N = n(), Mm = m(), cross = mode === 'cross';
    TUD.legend(g, 16, 16, [{ label: 'tensor', color: C.accent, kind: 'box' }, { label: 'weight', color: C.q, kind: 'box' }, { label: 'LayerNorm', color: C.ink2, kind: 'box' }]
      .concat(mode === 'dec' ? [{ label: 'masked', color: C.neg, kind: 'box' }] : []));
    /* residual paths */
    g.strokeStyle = C.ink2; g.lineWidth = 1.3; g.setLineDash([5, 4]);
    g.beginPath(); g.moveTo(75, B.X.y); g.lineTo(75, 34); g.lineTo(845, 34); g.lineTo(845, 119); g.stroke();
    g.beginPath(); g.moveTo(927, B.Z.y + B.Z.h); g.lineTo(927, 398); g.lineTo(395, 398); g.lineTo(395, 341); g.stroke(); g.setLineDash([]);
    TUD.label(g, 'residual', 470, 26, { size: 11 }); TUD.label(g, 'residual', 640, 410, { size: 11 });
    /* data flow */
    const yQ = B.WQ.y + 20, yK = B.WK.y + 20, yV = B.WV.y + 20, X = B.X, Sx = B.S || B.X;
    ar(g, [[X.x + X.w, X.y + X.h / 2], [140, X.y + X.h / 2], [140, yQ], [B.WQ.x, yQ]]);
    ar(g, [[Sx.x + Sx.w, Sx.y + Sx.h / 2], [146, Sx.y + Sx.h / 2], [146, yK], [B.WK.x, yK]]);
    ar(g, [[146, yK], [146, yV], [B.WV.x, yV]]);
    ['Q', 'K', 'V'].forEach((k, i) => ar(g, [[B.WQ.x + 80, [yQ, yK, yV][i]], [B[k].x, [yQ, yK, yV][i]]]));
    const A = B.A, ay = 130;
    ar(g, [[390, yQ], [415, yQ], [415, ay - 8], [A.x, ay - 8]]);
    ar(g, [[390, yK], [420, yK], [420, ay + 8], [A.x, ay + 8]]);
    ar(g, [[390, yV], [410, yV], [410, 234], [655, 234], [655, B.CAT.y + B.CAT.h]]);
    ar(g, [[A.x + A.w, ay], [B.CAT.x, ay]]);
    ar(g, [[B.CAT.x + B.CAT.w, ay], [B.WO.x, ay]]);
    ar(g, [[B.WO.x + B.WO.w, ay], [834, ay]]);
    ar(g, [[856, ay], [B.LN1.x, ay]]);
    ar(g, [[927, B.LN1.y + B.LN1.h], [927, B.Z.y]]);
    ar(g, [[B.Z.x, 330], [B.W1.x + B.W1.w, 330]]);
    ar(g, [[B.W1.x, 330], [B.H.x + B.H.w, 330]]);
    ar(g, [[B.H.x, 330], [B.W2.x + B.W2.w, 330]]);
    ar(g, [[B.W2.x, 330], [406, 330]]);
    ar(g, [[384, 330], [B.LN2.x + B.LN2.w, 330]]);
    ar(g, [[B.LN2.x, 330], [B.Y.x + B.Y.w, 330]]);
    plus(g, 845, ay); plus(g, 395, 330);
    /* blocks */
    const sz = (a, b) => nf(a) + '×' + nf(b);
    box(g, 'X', 'X', '', sz(N, d)); if (cross) box(g, 'S', 'S', '', sz(Mm, d));
    if (cross) { TUD.label(g, 'decoder tokens', 75, B.X.y + B.X.h + 10, { align: 'center', size: 11 }); TUD.label(g, 'encoder output', 75, B.S.y + B.S.h + 10, { align: 'center', size: 11 }); }
    box(g, 'WQ', 'W', 'Q', sz(d, d)); box(g, 'WK', 'W', 'K', sz(d, d)); box(g, 'WV', 'W', 'V', sz(d, d));
    const kv = cross ? Mm : N;
    box(g, 'Q', 'Q', '', sz(N, d)); box(g, 'K', 'K', '', sz(kv, d)); box(g, 'V', 'V', '', sz(kv, d));
    ['Q', 'K', 'V'].forEach((k) => heads(g, B[k], k));
    /* d_k is in the readouts; the label only names the stripes */
    TUD.label(g, S.divisible ? 'split into heads' : 'width not divisible by h', 335, 222, { align: 'center', size: 11, color: S.divisible ? C.ink2 : C.neg });
    /* attention matrices: one per head, queries in rows, keys in columns */
    const col = hov === 'A' ? C.hi : C.accent;
    for (let c = A.copies; c >= 0; c--) {
      const x = A.x + c * 5, y = A.y + c * 5;
      g.fillStyle = C.surface; g.fillRect(x, y, A.cw, A.ch);
      g.fillStyle = TUD.a(col, c ? 0.10 : 0.16); g.fillRect(x, y, A.cw, A.ch);
      g.strokeStyle = col; g.lineWidth = c ? 1 : (hov === 'A' ? 2.5 : 1.5); g.strokeRect(x + 0.5, y + 0.5, A.cw - 1, A.ch - 1);
      if (!c && mode === 'dec') hatchTri(g, x + 1, y + 1, A.cw - 2, A.ch - 2, C.neg);
    }
    TUD.label(g, 'attention weights', A.x + A.cw / 2, A.y - 10, { align: 'center', size: 11 });
    TUD.label(g, h + ' × ' + nf(N) + '×' + nf(kv), A.x + A.w / 2, Math.max(A.y + A.h + 11, 0), { align: 'center', size: 11, mono: true });
    box(g, 'CAT', 'concat', '', sz(N, d));
    box(g, 'WO', 'W', 'O', sz(d, d));
    box(g, 'LN1', 'LayerNorm', '', '');
    box(g, 'Z', 'Z', '', sz(N, d));
    const dff = S.dff;
    box(g, 'W1', 'W', '1', sz(d, dff)); box(g, 'H', 'ReLU', '', sz(N, dff)); box(g, 'W2', 'W', '2', sz(dff, d));
    box(g, 'LN2', 'LayerNorm', '', ''); box(g, 'Y', 'output', '', sz(N, d));
    TUD.label(g, cross ? 'cross-attention' : 'multi-head self-attention', 500, 250, { align: 'center', color: C.ink2 });
    TUD.label(g, 'feed-forward network, applied to every token separately', 640, 284, { align: 'center', color: C.ink2 });
  }, { caption: CAPS.enc, label: 'Block diagram of one transformer layer with the shapes of all tensors and weight matrices' });
  TUD.drag(diag, {
    hit: () => null,
    hover: (x, y) => {
      let id = null; if (x != null) Object.keys(B).forEach((k) => { const b = B[k]; if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) id = k; });
      if (id !== hov) { hov = id; diag.redraw(); side.redraw(); updateDom(); }
    },
  });

  /* ---------- figure 2: attention pattern of one head and parameters per component ---------- */
  let pat = null, patKey = '', GR = null, bars = [];
  function pattern() {
    const N = n(), K = mode === 'cross' ? m() : N, key = [N, K, mode].join();
    if (N > 32 || K > 32) { pat = null; patKey = key; return; }
    if (key !== patKey) { pat = M.pattern(N, K, sh().dk, mode === 'dec', 11 + N * 37 + K); patKey = key; }
  }
  function components() {
    const p = M.params(o()), cross = mode === 'cross';
    const L = [];
    if (cross) L.push({ id: 'SELF', name: 'masked self-attention', v: p.attn, col: C.q });
    L.push({ id: 'WQ', name: 'W_Q', v: p.proj, col: C.q }, { id: 'WK', name: 'W_K', v: p.proj, col: C.q }, { id: 'WV', name: 'W_V', v: p.proj, col: C.q }, { id: 'WO', name: 'W_O', v: p.proj, col: C.q });
    L.push({ id: 'W1', name: 'W_1', v: p.W1, col: C.q }, { id: 'W2', name: 'W_2', v: p.W2, col: C.q });
    L.push({ id: 'LN', name: p.nLN + ' × LayerNorm', v: p.norm, col: C.ink2 });
    return L;
  }
  const side = P.canvas(1000, 270, (g) => {
    pattern();
    const N = n(), K = mode === 'cross' ? m() : N, x0 = 70, y0 = 46, S = 200;
    TUD.label(g, 'attention weights of head 1', x0, 16, { color: C.ink, weight: 600 });
    TUD.label(g, 'keys →', x0, 34, { size: 11 });
    TUD.label(g, 'queries ↓', x0 - 8, y0 + 8, { size: 11, align: 'right' });
    if (pat) {
      /* rows = queries, columns = keys; pat[key][query] (attention-math.js) */
      const c = Math.min(S / Math.max(N, K), 26), gap = c > 8 ? 1 : 0;
      TUD.cells(g, x0, y0, K, N, c, (i, j) => (mode === 'dec' && i > j ? TUD.a(C.neg, 0.12) : TUD.seq(Math.sqrt(pat[i][j]))), { gap });
      if (qsel != null && qsel < N) { g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(x0 + 0.5, y0 + qsel * c + 0.5, K * c - 1, c - 1); }
      GR = { x0, y0, c, N, K };
    } else {
      const w = S * Math.min(1, K / N), hh = S * Math.min(1, N / K);
      g.fillStyle = TUD.a(C.accent, 0.18); g.fillRect(x0, y0, w, hh); g.strokeStyle = C.accent; g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, hh - 1);
      if (mode === 'dec') hatchTri(g, x0 + 1, y0 + 1, w - 2, hh - 2, C.neg);
      TUD.label(g, 'too large to draw', x0 + w / 2, y0 + hh / 2, { align: 'center', color: C.ink });
      GR = null;
    }
    /* parameter bars */
    const L = components(), bx = 520, bw = 300, top = 46, rh = Math.min(24, 200 / L.length), vmax = Math.max(...L.map((c) => c.v));
    TUD.label(g, 'parameters per component', 400, 16, { color: C.ink, weight: 600 });
    bars = [];
    L.forEach((c, k) => {
      const y = top + k * rh, sel = hov === c.id;
      const parts = c.name.split('_');
      if (parts.length === 2) sub2(g, parts[0], parts[1], bx - 12, y + rh / 2, sel); else TUD.label(g, c.name, bx - 12, y + rh / 2, { align: 'right', color: sel ? C.hi : C.ink });
      const w = Math.max(1, bw * c.v / vmax);
      g.fillStyle = sel ? C.hi : TUD.a(c.col, 0.75); g.fillRect(bx, y + 4, w, rh - 8);
      if (sel) TUD.label(g, nf(c.v), bx + w + 8, y + rh / 2, { mono: true, size: 11, color: C.hi });   // value of the hovered bar only
      bars.push({ id: c.id, y0: y, y1: y + rh });
    });
    const p = M.params(o()), tot = p.total;
    TUD.label(g, 'feed-forward ' + Math.round(100 * p.ffn / tot) + '%, attention ' + Math.round(100 * p.attnAll / tot) + '%, LayerNorm ' + (100 * p.norm / tot < 1 ? '< 1' : Math.round(100 * p.norm / tot)) + '% of the parameters', 400, top + L.length * rh + 14, { size: 11 });
  }, { caption: 'one head with random weights (each row sums to 1), and the parameters of the layer', label: 'Attention weights of one head and the number of parameters per component' });
  function sub2(g, base, s, xr, y, sel) {
    g.font = TUD.font(12, 400); const w1 = g.measureText(base).width; g.font = TUD.font(11, 400); const w2 = g.measureText(s).width;
    TUD.label(g, base, xr - w1 - w2 - 1, y, { color: sel ? C.hi : C.ink }); TUD.label(g, s, xr - w2, y + 4, { size: 11, color: sel ? C.hi : C.ink });
  }
  TUD.drag(side, {
    hit: () => null,
    hover: (x, y) => {
      let q = null, id = null;
      if (x != null && GR && x >= GR.x0 && x < GR.x0 + GR.K * GR.c && y >= GR.y0 && y < GR.y0 + GR.N * GR.c) q = Math.floor((y - GR.y0) / GR.c);
      if (x != null && x >= 400 && x <= 980) bars.forEach((b) => { if (y >= b.y0 && y < b.y1) id = b.id; });
      if (q !== qsel || id !== hov) { qsel = q; hov = id; side.redraw(); diag.redraw(); updateDom(); }
    },
  });

  /* ---------- readouts ---------- */
  const roDk = P.readout('<i>d</i><sub>k</sub> = <i>d</i><sub>model</sub>/<i>h</i>');
  const roAt = P.readout('attention parameters');
  const roFf = P.readout('feed-forward parameters');
  const roTot = P.readout('parameters per layer');
  const roEn = P.readout('attention-matrix entries');
  const roSel = P.readout('selected');
  const DESC = {
    X: () => 'input tokens, ' + n() + ' × ' + d + ' = ' + nf(n() * d) + ' values',
    S: () => 'encoder output, ' + m() + ' × ' + d + '; provides keys and values',
    WQ: () => 'query projection, ' + projTxt(), WK: () => 'key projection, ' + projTxt(), WV: () => 'value projection, ' + projTxt(),
    WO: () => 'output projection, mixes the concatenated heads, ' + projTxt(),
    Q: () => 'queries, split into ' + h + ' heads of ' + (sh().divisible ? sh().dk : '?') + ' features',
    K: () => 'keys, split into ' + h + ' heads', V: () => 'values, split into ' + h + ' heads',
    A: () => h + ' matrices of ' + n() + ' queries × ' + (mode === 'cross' ? m() : n()) + ' keys, no parameters',
    CAT: () => 'head outputs (weighted sums of values) placed side by side',
    LN1: () => 'per token over ' + d + ' features, γ and β: ' + nf(2 * d) + ' parameters', LN2: () => 'per token over ' + d + ' features, γ and β: ' + nf(2 * d) + ' parameters',
    LN: () => M.params(o()).nLN + ' × 2' + '·' + d + ' = ' + nf(M.params(o()).norm),
    Z: () => 'LayerNorm(X + attention output), ' + n() + ' × ' + d,
    W1: () => d + ' × ' + sh().dff + ' weights' + (bias ? ' + ' + sh().dff + ' biases' : '') + ' = ' + nf(M.params(o()).W1),
    W2: () => sh().dff + ' × ' + d + ' weights' + (bias ? ' + ' + d + ' biases' : '') + ' = ' + nf(M.params(o()).W2),
    H: () => 'hidden layer of the feed-forward network, ' + n() + ' × ' + sh().dff,
    Y: () => 'output tokens, same shape as the input: ' + n() + ' × ' + d,
    SELF: () => '<i>W</i><sub>Q</sub>, <i>W</i><sub>K</sub>, <i>W</i><sub>V</sub>, <i>W</i><sub>O</sub> of the masked self-attention = ' + nf(M.params(o()).attn),
  };
  const projTxt = () => d + ' × ' + d + ' weights' + (bias ? ' + ' + d + ' biases' : '') + ' = ' + nf(M.params(o()).proj);
  function updateDom() {
    const S = sh(), p = M.params(o()), e = M.entries(o());
    roDk(S.divisible ? String(S.dk) : '<span style="color:var(--neg)">not an integer</span>');
    roAt((p.nAttn === 2 ? '2 × ' : '') + '4 × ' + nf(p.proj) + ' = ' + nf(p.attnAll));
    roFf(nf(p.ffn)); roTot(nf(p.total));   // LayerNorm count: hover its bar
    roEn(h + ' × ' + nf(e.perHead) + ' = ' + nf(e.total) + (mode === 'dec' ? ', ' + nf(e.allowed) + ' not masked' : ''));
    let s = '&ndash;';
    if (hov && DESC[hov]) s = DESC[hov]();
    else if (qsel != null && pat) { const wq = pat.map((keyRow) => keyRow[qsel]), k = wq.indexOf(Math.max(...wq)); s = 'query ' + (qsel + 1) + ' (row): largest weight ' + TUD.fmt(wq[k], 2) + ' on key ' + (k + 1) + ', row sum ' + TUD.fmt(wq.reduce((a, b) => a + b, 0), 2) + (mode === 'dec' ? ', keys 1 to ' + (qsel + 1) : ''); }
    roSel(TUD.cap(s));
  }

  const capEl = diag.cv.parentNode.querySelector('.cap');
  function update() {
    if (capEl) capEl.textContent = CAPS[mode];
    sM.el.style.opacity = mode === 'cross' ? 1 : 0.45; sM.input.disabled = mode !== 'cross';
    diag.redraw(); side.redraw(); updateDom();
  }
  TUD.onTheme.push(updateDom);
  function setAll(s) {
    if (s.mode) { mode = s.mode; sMode.set(mode, true); }
    if (s.d) { d = s.d; sD.set(d, true); }
    if (s.h) { h = s.h; sH.set(h, true); }
    if (s.r) { r = s.r; sR.set(r, true); }
    if (s.n) { ni = NL.indexOf(s.n); sN.set(ni, true); }
    if (s.m) { mi = NL.indexOf(s.m); sM.set(mi, true); }
    if (s.bias != null) { bias = s.bias; tB.set(bias, true); }
    qsel = null; hov = null; update(); (s.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A transformer encoder layer has <i>d</i><sub>model</sub> = 256, <i>h</i> = 8 heads and a feed-forward network with <i>d</i><sub>ff</sub> = 1024. Ignoring biases, compute (a) the dimension <i>d</i><sub>k</sub> per head, (b) the number of weights in <i>W</i><sub>Q</sub>, <i>W</i><sub>K</sub>, <i>W</i><sub>V</sub> and <i>W</i><sub>O</sub> together, (c) the number of weights of the feed-forward network. (d) Does (b) change with 16 heads?',
      a: '(a) 256/8 = 32. (b) 4 &middot; 256 &middot; 256 = 262,144. (c) 2 &middot; 256 &middot; 1024 = 524,288, two thirds of the layer. (d) No: the heads split the same <i>d</i><sub>model</sub> &times; <i>d</i><sub>model</sub> projections into slices of <i>d</i><sub>k</sub> columns, so the count does not depend on <i>h</i>.',
      show: () => setAll({ mode: 'enc', d: 256, h: 8, r: 4, bias: false, flash: [sD, sH, tB] }) },
    { q: 'Describe how one self-attention head computes the new representation of token <i>i</i> from the token vectors <i>x</i><sub>1</sub>, &hellip;, <i>x</i><sub><i>n</i></sub>. What do the other heads, <i>W</i><sub>O</sub> and the residual connection add?',
      a: 'The head computes the query <i>q</i><sub><i>i</i></sub> = <i>W</i><sub>Q</sub><i>x</i><sub><i>i</i></sub> and, for every token <i>j</i>, a key <i>k</i><sub><i>j</i></sub> = <i>W</i><sub>K</sub><i>x</i><sub><i>j</i></sub> and a value <i>v</i><sub><i>j</i></sub> = <i>W</i><sub>V</sub><i>x</i><sub><i>j</i></sub>. The scores <i>q</i><sub><i>i</i></sub>&middot;<i>k</i><sub><i>j</i></sub>/&radic;<i>d</i><sub>k</sub> go through a softmax over <i>j</i>, giving weights that sum to 1, and the output is the weighted sum of the values. The <i>h</i> heads do this in parallel with their own projections; their outputs are concatenated and mixed by <i>W</i><sub>O</sub>, and the result is added to <i>x</i><sub><i>i</i></sub> and normalized.' },
    { q: 'A team trains a decoder-only transformer for next-token prediction but forgets the causal mask. The training loss quickly drops to almost zero, yet the generated text is useless. Explain, and state how the mask is applied.',
      a: 'Without the mask, the query at position <i>t</i> can attend to the token at position <i>t</i> + 1, which is exactly the token it must predict, so the network learns to copy it. At generation time future tokens do not exist, so this shortcut fails. The mask sets the scores of all later positions to &minus;&infin; before the softmax, which gives them weight 0.',
      show: () => setAll({ mode: 'dec', n: 6, flash: [sMode] }) },
    { q: 'A camera-lidar detector refines 200 object queries from the lidar BEV branch by cross-attention to an image feature map of 32 &times; 88 cells. Which sequence provides the queries, and which the keys and values? How many entries does the attention matrix of one head have, and do the parameters of the attention block depend on the feature-map size?',
      a: 'The 200 object queries provide the queries; the 32 &middot; 88 = 2,816 image cells provide the keys and values. One head has 200 &middot; 2,816 = 563,200 attention weights. The parameters (<i>W</i><sub>Q</sub>, <i>W</i><sub>K</sub>, <i>W</i><sub>V</sub>, <i>W</i><sub>O</sub>) depend only on the feature dimension, not on the number of queries or image cells.' },
    { q: 'True or false: doubling the number of tokens <i>n</i> doubles the number of parameters of a transformer layer. Justify in one or two sentences.',
      a: 'False. The parameters depend only on <i>d</i><sub>model</sub> and <i>d</i><sub>ff</sub>, because the same weights are applied to every token. What grows is the computation: the attention matrices grow with <i>n</i><sup>2</sup> (four times as many entries), the projections and the feed-forward network with <i>n</i>.',
      show: () => setAll({ mode: 'enc', d: 64, h: 4, r: 4, n: 512, bias: true, flash: [sN] }) },
    { deeper: true, q: 'Why are the scores divided by &radic;<i>d</i><sub>k</sub>?',
      a: 'For query and key entries with zero mean and unit variance, <i>q</i>&middot;<i>k</i> is a sum of <i>d</i><sub>k</sub> products and has variance <i>d</i><sub>k</sub>. Without the factor the scores grow with &radic;<i>d</i><sub>k</sub>, the softmax becomes almost one-hot and its gradients vanish; dividing by &radic;<i>d</i><sub>k</sub> keeps the score variance at 1 (Vaswani et al., 2017).' },
    { deeper: true, q: 'Practicum 3 uses <code>nn.TransformerEncoderLayer(d_model=64, nhead=4, dim_feedforward=32)</code>. How many parameters does it have with biases? How many does the corresponding <code>nn.TransformerDecoderLayer</code> have?',
      a: 'Encoder layer: attention 4(64&middot;64 + 64) = 16,640, feed-forward (64&middot;32 + 32) + (32&middot;64 + 64) = 4,192, two LayerNorms 2&middot;128 = 256, in total 21,088. The decoder layer adds a cross-attention block (16,640) and a third LayerNorm (128): 37,856.',
      show: () => setAll({ mode: 'enc', d: 64, h: 4, r: 0.5, n: 6, bias: true, flash: [sD, sH, sR, tB] }) },
    { deeper: true, q: 'GPT-3 has 96 layers with <i>d</i><sub>model</sub> = 12,288, 96 heads, <i>d</i><sub>ff</sub> = 4<i>d</i><sub>model</sub> and a context of 2,048 tokens. Estimate its parameter count from one layer, and the number of attention weights per layer.',
      a: 'Without biases one layer has 4<i>d</i><sup>2</sup> + 8<i>d</i><sup>2</sup> = 12<i>d</i><sup>2</sup> &asymp; 1.81&middot;10<sup>9</sup> parameters, so 96 layers give about 1.74&middot;10<sup>11</sup>, close to the reported 175 billion (the rest is mainly the token embedding). Each layer computes 96 &middot; 2,048<sup>2</sup> &asymp; 4.0&middot;10<sup>8</sup> attention weights per sequence, almost half of them masked.',
      show: () => setAll({ mode: 'dec', d: 12288, h: 96, r: 4, n: 2048, bias: false, flash: [sD, sH, sN] }) },
  ]);

  update();
})();
