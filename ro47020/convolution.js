/* Convolution: a 3x3 kernel slides over a 10x10 image (stride, padding and padding mode, dilation), and the same layer in 1-D
   written as a sparse weight matrix with shared weights. Maths in convolution-math.js. */
(function () {
  const C = TUD.col, M = ConvMath, N = 10, K = 3, CS = 28, N1 = 6;
  const P = TUD.page({
    course: 'ro47020', id: 'convolution',
    goal: 'Relate the kernel weights to what a convolution computes, explain weight sharing and locality from its weight matrix, and compute how stride, padding and dilation set the output size.',
  });

  let img, ker = [-1, 0, 1, -2, 0, 2, -1, 0, 1];     // default Sobel x: signed output shows what the kernel does at a glance
  /* The whole output is always shown at once. `playing` runs an optional animation that reveals the output pixel by pixel (reveal = true);
     any change of a setting, a click on the output or the slider ends it and shows the full output again. */
  let S = 1, Pd = 0, D = 1, mode = 'zeros', idx = 0, playing = false, reveal = false, acc = 0, brush = 1, row1 = 0;
  const cur = { x: 0, y: 0 };
  let out = [], O = 8, scale = 1;

  const IMAGES = {
    shapes() { const a = new Float32Array(N * N); for (let r = 1; r <= 5; r++) for (let c = 1; c <= 4; c++) a[r * N + c] = 1;
      for (let t = 0; t < 4; t++) a[(6 + t) * N + 5 + t] = 1; a[2 * N + 8] = 1; return a; },
    line() { const a = new Float32Array(N * N); for (let r = 1; r < N - 1; r++) a[r * N + 5] = 1; return a; },
    impulse() { const a = new Float32Array(N * N); a[4 * N + 5] = 1; return a; },
    edge() { const a = new Float32Array(N * N); for (let r = 3; r < N; r++) for (let c = 0; c < N; c++) a[r * N + c] = 1; return a; },
    noise() { const rnd = TUD.rand(7), a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = Math.round(rnd() * 4) / 4; return a; },
  };
  /* cross-correlation: output(i, j) = sum k(m, n) x(i + m, j + n); a single 1 at offset (m, n) copies x(i + m, j + n), so the image moves by (-m, -n) */
  const KERNELS = {
    identity: [0, 0, 0, 0, 1, 0, 0, 0, 0],
    up: [0, 0, 0, 0, 0, 0, 0, 1, 0], down: [0, 1, 0, 0, 0, 0, 0, 0, 0], left: [0, 0, 0, 0, 0, 1, 0, 0, 0], right: [0, 0, 0, 1, 0, 0, 0, 0, 0],
    box: Array(9).fill(1 / 9),
    sobelx: [-1, 0, 1, -2, 0, 2, -1, 0, 1],
    sobely: [-1, -2, -1, 0, 0, 0, 1, 2, 1],
  };
  img = IMAGES.shapes();

  const at = (r, c) => M.value(img, N, r, c, mode);
  const tap = (oy, ox, ky, kx) => M.tap(oy, ox, ky, kx, S, Pd, D);
  function recompute() {
    const R = M.conv2d(img, N, ker, K, S, Pd, D, mode);
    O = R.O; out = R.out;
    scale = Math.max(0.25, ...out.map(Math.abs));
    idx = Math.min(idx, O * O - 1);
    pos.setRange(0, O * O - 1);
  }

  /* ---------- controls ---------- */
  const sIn = P.seg({ name: 'input', tip: 'Click or drag on the input to paint or erase pixels.', value: 'shapes',
    options: [{ v: 'shapes', label: 'shapes' }, { v: 'line', label: 'line' }, { v: 'impulse', label: 'impulse' }, { v: 'edge', label: 'edge' }, { v: 'noise', label: 'noise' }],
    onPick: (v) => { img = IMAGES[v](); changed(); } });
  const sK = P.seg({ name: 'kernel', tip: 'Arrows: kernels that move the image by one pixel. Every weight can also be edited below.', value: 'sobelx',
    options: [{ v: 'identity', label: 'identity' }, { v: 'up', label: '&uarr;' }, { v: 'down', label: '&darr;' }, { v: 'left', label: '&larr;' }, { v: 'right', label: '&rarr;' },
      { v: 'box', label: 'box' }, { v: 'sobelx', label: 'Sobel <i>x</i>' }, { v: 'sobely', label: 'Sobel <i>y</i>' }],
    onPick: (v) => { ker = KERNELS[v].slice(); syncKernel(); changed(); } });
  const kgrid = TUD.el('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin:-2px 0 10px' });
  const kin = ker.map((_, i) => {
    const e = TUD.el('input', { type: 'number', step: '0.1', 'aria-label': 'kernel weight ' + (i + 1),
      style: 'width:100%;min-width:0;font:600 14px var(--mono);text-align:center;color:var(--ink);background:var(--surface2);border:1px solid var(--line);border-radius:6px;padding:5px 2px' });
    e.addEventListener('input', () => { const v = parseFloat(e.value); ker[i] = isFinite(v) ? v : 0; changed(); });
    kgrid.append(e); return e;
  });
  P.ctl.append(kgrid);
  function syncKernel() { kin.forEach((e, i) => { e.value = +ker[i].toFixed(3); }); }
  const sS = P.slider({ sym: 'S', name: 'stride', tip: 'Step between neighboring windows.', min: 1, max: 3, value: 1, onInput: (v) => { S = v; changed(); } });
  const sP = P.slider({ sym: 'P', name: 'padding', tip: 'Rings of values added around the input.', min: 0, max: 2, value: 0, onInput: (v) => { Pd = v; changed(); } });
  const sM = P.seg({ name: 'padding mode', value: mode, tip: 'Values in the padding: zeros, mirrored without the edge (reflect), copies of the edge (replicate), or wrapped around (circular).',
    options: [{ v: 'zeros', label: 'zeros' }, { v: 'reflect', label: 'reflect' }, { v: 'replicate', label: 'replicate' }, { v: 'circular', label: 'circular' }],
    onPick: (v) => { mode = v; changed(); } });
  const sD = P.slider({ sym: 'D', name: 'dilation', tip: 'Spacing between the taps of the kernel.', min: 1, max: 3, value: 1, onInput: (v) => { D = v; changed(); } });
  const pos = P.slider({ name: 'output pixel', min: 0, max: 63, value: 0, fmt: (v) => (O > 0 ? (v + 1) + ' / ' + O * O : '&ndash;'),
    onInput: (v) => { idx = v; stopAnim(); updateDom(); } });
  /* standard Step / Play / Reset: Step moves the window to the next output pixel (full output stays visible),
     Play reveals the output pixel by pixel from the first one, Pause or any change shows the full output again */
  const player = TUD.player(P, {
    step: () => { stopAnim(); if (O > 0) { idx = (idx + 1) % (O * O); updateDom(); run.start(); } },
    play: (on) => {
      if (on && O > 0) { idx = 0; acc = 0; reveal = true; playing = true; } else { playing = false; reveal = false; }
      updateDom(); run.start();
    },
    reset: () => setAll({ img: 'shapes', k: 'sobelx' }),     // Reset means the default settings on every page, with the full result shown
  });
  function stopAnim() { if (playing) player.setPlaying(false); reveal = false; run.start(); }

  /* ---------- 2-D figure ---------- */
  const TOP = 60, IX = 24 + 2 * CS, IY = TOP + 2 * CS, KX = 478, KY = TOP + 150, OX = 640;
  const outCell = () => Math.min(CS, 330 / Math.max(1, O));
  const outOrigin = () => { const co = outCell(); return [OX, TOP + (14 * CS - O * co) / 2, co]; };
  const f1 = (v) => TUD.fmt(v, 1);

  const view = P.canvas(1000, TOP + 14 * CS + 12, (g) => {
    TUD.legend(g, 16, 16, [{ label: '> 0', color: C.accent, kind: 'box' }, { label: '< 0', color: C.neg, kind: 'box' }, { label: 'padding', color: C.ink2, kind: 'dash' },
      { label: 'current window and output pixel', color: C.hi, kind: 'box' }]);
    TUD.label(g, 'input', 24, TOP - 12, { weight: 600, size: 13 }); TUD.label(g, 'kernel', KX, KY - 18, { weight: 600, size: 13 }); TUD.label(g, 'output', OX, TOP - 12, { weight: 600, size: 13 });
    /* padding ring: the values the padding mode puts there, dashed outline */
    for (let r = -Pd; r < N + Pd; r++) for (let c = -Pd; c < N + Pd; c++) {
      if (r >= 0 && r < N && c >= 0 && c < N) continue;
      const x = IX + c * CS, y = IY + r * CS;
      g.globalAlpha = 0.55; g.fillStyle = TUD.gray(at(r, c)); g.fillRect(x + 1, y + 1, CS - 2, CS - 2); g.globalAlpha = 1;
      g.strokeStyle = C.ink2; g.lineWidth = 1; g.setLineDash([3, 3]); g.strokeRect(x + 0.5, y + 0.5, CS - 1, CS - 1); g.setLineDash([]);
    }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { g.fillStyle = TUD.gray(img[r * N + c]); g.fillRect(IX + c * CS + 1, IY + r * CS + 1, CS - 2, CS - 2); }
    if (O <= 0) { TUD.label(g, 'kernel larger than the padded input', OX, 200, { color: C.neg }); return; }

    const oy = (idx / O) | 0, ox = idx % O, near = Math.hypot(cur.x - ox, cur.y - oy) < 0.02;
    const taps = [];
    for (let ky = 0; ky < K; ky++) for (let kx = 0; kx < K; kx++) taps.push([IX + (cur.x * S - Pd + kx * D) * CS, IY + (cur.y * S - Pd + ky * D) * CS, ky, kx]);
    const x0 = taps[0][0], y0 = taps[0][1], x1 = taps[8][0] + CS, y1 = taps[8][1] + CS;
    /* one highlight color (hi) marks "what is being computed now": the window on the input, its link to the output pixel, and that output pixel.
       The blue and red of the kernel and the output only mean the sign of a value. */
    g.fillStyle = TUD.a(C.hi, 0.10); g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.strokeStyle = TUD.a(C.hi, 0.5); g.setLineDash([5, 4]); g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1); g.setLineDash([]);
    g.shadowColor = C.hi; g.shadowBlur = C.glow; g.strokeStyle = C.hi; g.lineWidth = 2.5;
    taps.forEach(([x, y]) => g.strokeRect(x + 1.5, y + 1.5, CS - 3, CS - 3));
    g.shadowBlur = 0;
    /* no numbers on the image: the window values and the sum are in the strip under the figure */

    const kc = 34;
    for (let ky = 0; ky < K; ky++) for (let kx = 0; kx < K; kx++) {
      const w = ker[ky * K + kx], x = KX + kx * (kc + 3), y = KY + ky * (kc + 3);
      g.fillStyle = C.surface2; g.fillRect(x, y, kc, kc); g.fillStyle = TUD.div(w, 2); g.fillRect(x, y, kc, kc);
      TUD.label(g, TUD.fmt(w, Math.abs(w) < 1 && w !== 0 ? 2 : 0), x + kc / 2, y + kc / 2, { align: 'center', weight: 600, mono: true, color: C.ink });
    }

    const [ox0, oy0, co] = outOrigin();
    const tx = ox0 + (cur.x + 0.5) * co, ty = oy0 + (cur.y + 0.5) * co;
    g.strokeStyle = TUD.a(C.hi, 0.6); g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x1 + 2, (y0 + y1) / 2); g.bezierCurveTo(x1 + 60, (y0 + y1) / 2, KX - 40, KY + 55, KX - 6, KY + 55); g.stroke();
    g.beginPath(); g.moveTo(KX + 3 * (kc + 3) + 4, KY + 55); g.bezierCurveTo(tx - 90, KY + 55, tx - 60, ty, tx - co / 2 - 3, ty); g.stroke();

    for (let r = 0; r < O; r++) for (let c = 0; c < O; c++) {
      const i = r * O + c, x = ox0 + c * co, y = oy0 + r * co;
      if (!reveal || i <= idx) {
        g.fillStyle = C.surface2; g.fillRect(x + 1, y + 1, co - 2, co - 2);
        g.fillStyle = TUD.div(out[i], scale); g.fillRect(x + 1, y + 1, co - 2, co - 2);
      } else { g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, co - 1, co - 1); }
    }
    g.shadowColor = C.hi; g.shadowBlur = C.glow; g.strokeStyle = C.hi; g.lineWidth = 2.5;
    g.strokeRect(ox0 + cur.x * co + 1, oy0 + cur.y * co + 1, co - 2, co - 2); g.shadowBlur = 0;
  }, { caption: 'input, kernel and output', label: 'Input image with padding, kernel and output' });

  /* painting on the input (toggles: the first cell decides paint or erase), hovering on the output */
  let painting = false;
  function cellAt(ev) { const [x, y] = view.pos(ev), c = Math.floor((x - IX) / CS), r = Math.floor((y - IY) / CS); return r >= 0 && r < N && c >= 0 && c < N ? r * N + c : -1; }
  function paintAt(ev) { const i = cellAt(ev); if (i >= 0 && img[i] !== brush) { img[i] = brush; changed(true); } }
  function hoverOut(ev) {
    const [x, y] = view.pos(ev), [ox0, oy0, co] = outOrigin(), c = Math.floor((x - ox0) / co), r = Math.floor((y - oy0) / co);
    if (r >= 0 && r < O && c >= 0 && c < O && !painting) { idx = r * O + c; stopAnim(); updateDom(); }
  }
  view.cv.addEventListener('pointerdown', (e) => {
    const i = cellAt(e);
    if (i >= 0) { painting = true; brush = img[i] > 0.5 ? 0 : 1; view.cv.setPointerCapture(e.pointerId); paintAt(e); } else hoverOut(e);
  });
  view.cv.addEventListener('pointermove', (e) => { if (painting) paintAt(e); else hoverOut(e); });
  view.cv.addEventListener('pointerup', () => { painting = false; });

  /* arithmetic strip under the canvas */
  const calc = TUD.el('div', { style: 'display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font:13px var(--mono)' });
  P.fig.append(calc);
  function g3(cap) {
    const w = TUD.el('div', { style: 'text-align:center' }, TUD.el('div', { class: 'cap' }, cap)), gr = TUD.el('div', { style: 'display:grid;grid-template-columns:repeat(3,40px);gap:2px' });
    const cells = []; for (let i = 0; i < 9; i++) { const s = TUD.el('span', { style: 'display:block;height:24px;line-height:24px;border-radius:4px;background:var(--surface2)' }); gr.append(s); cells.push(s); }
    w.append(gr); calc.append(w); return cells;
  }
  const op = (t) => calc.append(TUD.el('span', { style: 'font-size:20px;color:var(--ink2)' }, t));
  const cp = g3('window'); op('⊙'); const ck = g3('kernel'); op('→');
  const csum = TUD.el('span', { style: 'font-size:19px;font-weight:700;padding:6px 12px;border-radius:8px;border:1.5px solid var(--hi);color:var(--hi)' });
  calc.append(TUD.el('div', { style: 'text-align:center' }, TUD.el('div', { class: 'cap' }, 'sum'), csum));

  /* ---------- 1-D convolution as a matrix: y = W x for an input of length 6 and a 3-tap kernel, same S, P, D and padding mode ---------- */
  const TAPC = () => [C.q, C.accent2, C.ink2];     // tap identity only; accent (positive) and good (ground truth) keep their meaning elsewhere
  const SUBS = ['₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
  const MX = 130, MY = 64, MW = 64, MH = 28, PX0 = 610, XC = MX + N1 * MW + 40;
  let mat = M.matrix1d(N1, K, S, Pd, D, mode);
  const mview = P.canvas(1000, 290, (g) => {
    const tc = TAPC();
    TUD.legend(g, 16, 16, [{ label: 'w₁', color: tc[0], kind: 'box' }, { label: 'w₂', color: tc[1], kind: 'box' }, { label: 'w₃', color: tc[2], kind: 'box' },
      { label: 'same color = same parameter, empty = 0', color: C.line, kind: 'box' }]);
    const Om = mat.O;
    if (Om <= 0) { TUD.label(g, 'kernel larger than the padded input', MX, 120, { color: C.neg }); return; }
    const rsel = Math.min(row1, Om - 1);
    /* output vector y, matrix W, input vector x */
    TUD.cells(g, 56, MY, 1, Om, MH, (c, r) => (r === rsel ? TUD.a(C.hi, 0.25) : null));
    for (let r = 0; r < Om; r++) TUD.label(g, 'y' + SUBS[r], 56 + MH / 2, MY + r * MH + MH / 2, { align: 'center', size: 14, mono: true, color: C.ink });
    TUD.label(g, '=', 104, MY + Om * MH / 2, { align: 'center', size: 20, color: C.ink });
    for (let r = 0; r < Om; r++) for (let i = 0; i < N1; i++) {
      const t = mat.rows[r][i], x = MX + i * MW, y = MY + r * MH;
      g.fillStyle = C.surface2; g.fillRect(x + 1, y + 1, MW - 2, MH - 2);
      if (t.length) {
        g.fillStyle = t.length === 1 ? TUD.a(tc[t[0]], 0.4) : TUD.a(C.ink2, 0.25); g.fillRect(x + 1, y + 1, MW - 2, MH - 2);
        TUD.label(g, t.map((k) => 'w' + SUBS[k]).join('+'), x + MW / 2, y + MH / 2, { align: 'center', size: t.length > 1 ? 13 : 14, mono: true, color: C.ink });
      }
    }
    g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(MX + 0.5, MY + rsel * MH + 0.5, N1 * MW - 1, MH - 1);
    for (let i = 0; i < N1; i++) TUD.label(g, 'x' + SUBS[i], MX + i * MW + MW / 2, MY - 12, { align: 'center', size: 13, mono: true });
    TUD.label(g, 'W', MX + N1 * MW / 2, MY + Om * MH + 16, { align: 'center', weight: 600, mono: true, size: 14, color: C.ink });
    TUD.label(g, '·', MX + N1 * MW + 20, MY + Om * MH / 2, { align: 'center', size: 24, color: C.ink });
    TUD.cells(g, XC, MY, 1, N1, MH, () => null);
    for (let r = 0; r < N1; r++) TUD.label(g, 'x' + SUBS[r], XC + MH / 2, MY + r * MH + MH / 2, { align: 'center', size: 14, mono: true, color: C.ink });

    /* padded input sequence and the window of the selected output */
    TUD.label(g, 'padded input (' + mode + ')', PX0, MY - 12, { size: 13 });
    const cw = 36, n2 = N1 + 2 * Pd;
    for (let q = 0; q < n2; q++) {
      const i = q - Pd, src = M.padIndex(i, N1, mode), x = PX0 + q * cw, y = MY;
      g.fillStyle = C.surface2; g.fillRect(x + 1, y + 1, cw - 2, MH - 2);
      if (i < 0 || i >= N1) { g.strokeStyle = C.ink2; g.lineWidth = 1; g.setLineDash([3, 3]); g.strokeRect(x + 0.5, y + 0.5, cw - 1, MH - 1); g.setLineDash([]); }
      TUD.label(g, src < 0 ? '0' : 'x' + SUBS[src], x + cw / 2, y + MH / 2, { align: 'center', size: 14, mono: true, color: src < 0 ? C.ink2 : C.ink });
    }
    for (let t = 0; t < K; t++) {
      const q = rsel * S + t * D, x = PX0 + q * cw;
      g.strokeStyle = tc[t]; g.lineWidth = 2.5; g.strokeRect(x + 2, MY + 2, cw - 4, MH - 4);
      TUD.label(g, 'w' + SUBS[t], x + cw / 2, MY + MH + 15, { align: 'center', size: 14, mono: true, color: tc[t] });
    }
    TUD.label(g, 'y' + SUBS[rsel] + ' = ' + Array.from({ length: K }, (_, t) => { const s = M.padIndex(rsel * S - Pd + t * D, N1, mode); return 'w' + SUBS[t] + '·' + (s < 0 ? '0' : 'x' + SUBS[s]); }).join(' + '),
      PX0, MY + MH + 50, { mono: true, size: 14, color: C.ink });
  }, { caption: 'the same layer in 1-D, written as a matrix', label: 'Weight matrix of a 1-D convolution with shared weights, the padded input and the window of the selected output' });
  TUD.drag(mview, { hit: () => null, hover: (x, y) => { if (y == null) return; const r = Math.floor((y - MY) / MH); if (x >= 50 && x < MX + N1 * MW && r >= 0 && r < mat.O && r !== row1) { row1 = r; mview.redraw(); } } });

  const roSize = P.readout('output size', 'math');
  const roW = P.readout('weights: convolution');
  const roFC = P.readout('fully connected');
  const roM = P.readout('1-D matrix: nonzero entries');
  function updateDom() {
    if (O > 0) {
      const oy = (idx / O) | 0, ox = idx % O; let s = 0;
      for (let ky = 0; ky < K; ky++) for (let kx = 0; kx < K; kx++) {
        const i = ky * K + kx, [r, c] = tap(oy, ox, ky, kx), v = at(r, c), w = ker[i]; s += v * w;
        cp[i].textContent = f1(v); cp[i].style.background = TUD.gray(v); cp[i].style.color = TUD.grayText(v);
        ck[i].textContent = TUD.fmt(w, Math.abs(w) < 1 && w !== 0 ? 2 : 0); ck[i].style.background = TUD.div(w, 2);
      }
      csum.textContent = TUD.fmt(s, 2); csum.style.borderColor = csum.style.color = s >= 0 ? C.hi : C.neg;
      pos.set(idx, true);
    }
    roSize('&lfloor;(' + N + ' + 2&middot;' + Pd + ' &minus; ' + D + '&middot;' + (K - 1) + ' &minus; 1) / ' + S + '&rfloor; + 1 = ' + Math.max(0, O));
    roW(String(K * K));
    roFC((N * N * Math.max(0, O) * Math.max(0, O)).toLocaleString('en-US'));
    const nz = mat.rows.reduce((a, r) => a + r.filter((c) => c.length).length, 0);
    roM(nz + ' of ' + mat.O * N1 + ', 3 distinct weights');
  }

  const run = TUD.loop((dt) => {
    if (playing && O > 0) {
      acc += dt * 3;
      while (acc >= 1 && playing) { acc -= 1; if (idx >= O * O - 1) player.setPlaying(false); else idx++; }
      updateDom();
    }
    const oy = O > 0 ? (idx / O) | 0 : 0, ox = O > 0 ? idx % O : 0, k = TUD.reduceMotion ? 1 : 1 - Math.exp(-16 * dt);
    cur.x += (ox - cur.x) * k; cur.y += (oy - cur.y) * k;
    const moving = Math.hypot(cur.x - ox, cur.y - oy) > 0.005;
    if (!moving) { cur.x = ox; cur.y = oy; }
    view.redraw();
    return (playing && O > 0) || moving;
  });
  function changed(keep) {
    if (playing) player.setPlaying(false); reveal = false;
    recompute(); mat = M.matrix1d(N1, K, S, Pd, D, mode); row1 = Math.min(row1, Math.max(0, mat.O - 1));
    if (!keep) idx = Math.min(idx, O * O - 1);
    updateDom(); run.start(); view.redraw(); mview.redraw();
  }
  TUD.onTheme.push(updateDom);

  function setAll(o) {
    if (o.img) { img = IMAGES[o.img](); sIn.set(o.img, true); }
    if (o.k) { ker = KERNELS[o.k].slice(); sK.set(o.k, true); syncKernel(); }
    S = o.S || 1; sS.set(S, true); Pd = o.P || 0; sP.set(Pd, true); D = o.D || 1; sD.set(D, true);
    mode = o.mode || 'zeros'; sM.set(mode, true); row1 = o.row || 0;
    recompute(); mat = M.matrix1d(N1, K, S, Pd, D, mode);
    idx = o.idx != null ? Math.min(o.idx, O * O - 1) : Math.max(0, Math.min(2 * O + 2, O * O - 1)); if (playing) player.setPlaying(false); reveal = false; updateDom(); run.start(); mview.redraw();
    (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A camera image of 375 &times; 1242 pixels with 3 channels enters a convolution with 64 kernels of size 7 &times; 7, stride 2 and padding 3. What is the size of the output, and how many parameters does the layer have?',
      a: 'Height &lfloor;(375 + 2&middot;3 &minus; 7)/2&rfloor; + 1 = 188, width &lfloor;(1242 + 6 &minus; 7)/2&rfloor; + 1 = 621, so 64 &times; 188 &times; 621. Parameters: 7 &middot; 7 &middot; 3 &middot; 64 = 9,408 weights plus 64 biases = 9,472, independent of the image size.',
      show: () => setAll({ img: 'shapes', k: 'box', S: 2, P: 1, flash: [sS, sP] }) },
    { q: 'A spinning lidar is stored as a range image: rows are the laser beams, columns the azimuth from 0&deg; to 360&deg;. Which padding would you use along the columns and which along the rows of a CNN on this image? Justify.',
      a: 'Along the azimuth the image wraps around: the first and the last column are neighbors. Circular padding gives the kernel the true neighbors across the seam, so an object at the seam gets the same features as anywhere else; zero padding would create an artificial border there and reflect padding would invent wrong neighbors. Along the rows there is no wrap-around (top and bottom beam), so zero or replicate padding is appropriate.',
      show: () => setAll({ img: 'shapes', k: 'box', P: 1, mode: 'circular', flash: [sM] }) },
    { q: 'In the figure, the 1-D convolution is written as a matrix <i>W</i> with <i>y</i> = <i>Wx</i>. Why are most entries zero, and why do the same three values repeat along the diagonals? For an input of length 8 and a 3-tap kernel without padding, compare the number of free parameters with a fully connected layer.',
      a: 'Zeros: each output depends only on 3 neighboring inputs (locality). Repeated diagonals: every output uses the same kernel (weight sharing), so <i>W</i> is a Toeplitz matrix with only 3 free parameters. For length 8 the output has 6 entries; <i>W</i> is 6 &times; 8 with 18 nonzero entries but 3 parameters, while a fully connected layer from 8 to 6 has 48 weights.',
      show: () => setAll({ img: 'shapes', k: 'box', row: 2, flash: [] }) },
    { q: 'True or false: because the same kernel is applied everywhere, the output of a convolutional layer does not change when the input image is shifted by a few pixels. Justify.',
      a: 'False. A convolution is translation <i>equivariant</i>: shifting the input shifts the output by the same amount (exactly for stride 1, away from the border). The output values move with the object; they do not stay in place. Invariance only arises after pooling over positions, e.g. global average pooling.',
      show: () => setAll({ img: 'impulse', k: 'box', P: 1 }) },
    { q: 'Compare a 3 &times; 3 kernel with dilation 2 and a 5 &times; 5 kernel. Both cover a 5 &times; 5 window: what is the advantage of the dilated kernel, and what is its disadvantage?',
      a: 'The dilated kernel has 9 instead of 25 weights per channel pair, so it enlarges the receptive field without extra parameters or computation and without downsampling. Its disadvantage: it only sees every second pixel of the window, so it cannot respond to fine patterns in between, and stacked layers with the same dilation leave gaps in the receptive field (gridding).',
      show: () => setAll({ img: 'shapes', k: 'box', P: 2, D: 2, flash: [sD] }) },
    { q: 'The kernel that moves the image one pixel down has its single 1 in the top row, not in the bottom row. Why?', deeper: true,
      a: 'Deep learning libraries compute a cross-correlation, <span class="math">y(i, j) = &Sigma; k(m, n) x(i + m, j + n)</span>. A 1 at <i>m</i> = &minus;1 (top row) gives <i>y</i>(<i>i</i>, <i>j</i>) = <i>x</i>(<i>i</i> &minus; 1, <i>j</i>): every output pixel copies the pixel above it, so the content moves down. A convolution in the signal-processing sense flips the kernel; for learned kernels the distinction does not matter.',
      show: () => setAll({ img: 'impulse', k: 'down', P: 1, idx: 99, flash: [sK] }) },
    { q: 'A Sobel <i>y</i> filter (horizontal edges) on the edge image with one ring of zero padding reports an edge of &minus;4 along the bottom border, where the image is uniform. Why, and what do reflect and circular padding give there?', deeper: true,
      a: 'Below the last row the zero padding is darker than the bright image, which the filter sees as a bright-to-dark edge: (1 + 2 + 1) &middot; 0 &minus; (1 + 2 + 1) &middot; 1 = &minus;4. Reflect (and replicate) padding continue the image, so the response is 0. Circular padding wraps the dark top rows below the bottom row and produces the same false edge, which is why it is only right for data that really wraps around.',
      show: () => setAll({ img: 'edge', k: 'sobely', P: 1, mode: 'zeros', idx: 99, flash: [sM] }) },
  ]);

  syncKernel(); recompute(); idx = Math.min(2 * O + 2, O * O - 1); updateDom(); run.start();
})();
