/* Pooling and translation: a 1-D signal is shifted, pooled, and compared with the pooled unshifted signal. Maths in max-pooling-math.js. */
(function () {
  const C = TUD.col, M = PoolMath, N = M.N;
  const P = TUD.page({
    course: 'ro47020', id: 'max-pooling',
    goal: 'Explain in which sense max pooling makes a feature map invariant to small translations, and why downsampling with a stride is not shift-invariant.',
  });
  let op = 'max', sig = 'binary', k = 2, s = 2, d = 1, sel = 3, S = M.signals.binary(), res = null, dispD = d;

  /* ---------- controls ---------- */
  const sSig = P.seg({ name: 'signal', tip: 'Binary: random, half of the samples are 1. Smooth: a sum of Gaussian bumps.', value: sig,
    options: [{ v: 'binary', label: 'binary' }, { v: 'bumps', label: 'smooth' }], onPick: (v) => { sig = v; S = M.signals[v](); update(); } });
  const sOp = P.seg({ name: 'operation', tip: 'Subsampling keeps every <i>s</i>-th sample, i.e. it uses a window of 1.', value: op,
    options: [{ v: 'max', label: 'max pool' }, { v: 'avg', label: 'average pool' }, { v: 'sub', label: 'subsample' }], onPick: (v) => { op = v; update(); } });
  const sK = P.seg({ sym: '<i>k</i>', name: 'window', tip: 'Number of input samples per output.', value: k, options: [2, 3, 4], onPick: (v) => { k = v; update(); } });
  const sS = P.seg({ sym: '<i>s</i>', name: 'stride', tip: 'Step between neighboring windows.', value: s, options: [1, 2, 3, 4], onPick: (v) => { s = v; update(); } });
  const sD = P.slider({ sym: '&Delta;', name: 'shift', tip: 'Shift of the input to the right, in samples.', min: 0, max: 8, value: d, onInput: (v) => { d = v; update(); } });

  /* ---------- figure: three stacked plots over the sample index ---------- */
  const R = { x: 64, w: 916, h: 78 }, ROWS = [50, 186, 322];
  const axOpt = (ylabel, last) => ({ x: [-0.5, N - 0.5], y: [0, 1], xticks: [0, 4, 8, 12, 16, 20, 24, 28], yticks: [0, 1], ylabel, xlabel: last ? 'sample n' : null });
  const mid = (j, kk) => j * s + (kk - 1) / 2;

  function bar(g, ax, xc, wid, v, fill, edge) {
    const x0 = ax.X(xc - wid / 2), x1 = ax.X(xc + wid / 2), y = ax.Y(0), h = Math.max(2, y - ax.Y(v));
    g.fillStyle = fill; g.fillRect(x0, y - h, x1 - x0, h);
    if (edge) { g.strokeStyle = edge; g.lineWidth = 1.5; g.strokeRect(x0 + 0.75, y - h + 0.75, x1 - x0 - 1.5, h - 1.5); }
  }
  function outRow(g, ax, vals, kk, shiftBy, style, selJ) {
    const wid = Math.min(s, kk) - 0.2;
    vals.forEach((v, j0) => {
      const j = j0 + shiftBy; if (j >= res.L) return;
      const xc = mid(j, kk), st = style(j), xa = ax.X(xc - wid / 2), xb = ax.X(xc + wid / 2);
      if (st.bg) { g.fillStyle = st.bg; g.fillRect(xa, ax.r.y, xb - xa, ax.r.h); }
      bar(g, ax, xc, wid, v, st.bar, st.edge);
      if (j === selJ) { g.shadowColor = C.hi; g.shadowBlur = C.glow; g.strokeStyle = C.hi; g.lineWidth = 2.5; g.strokeRect(xa - 2, ax.r.y - 2, xb - xa + 4, ax.r.h + 4); g.shadowBlur = 0; }
    });
  }

  const view = P.canvas(1000, 460, (g) => {
    const r = res, kk = M.win(op, k), L = r.L, m = r.m, settled = Math.abs(dispD - d) < 0.02;
    TUD.legend(g, R.x, 16, [{ label: 'shifted input and its output', color: C.accent, kind: 'box' }, { label: 'Δ = 0', color: C.q, kind: 'box' },
      { label: 'changed', color: C.neg, kind: 'box' }].concat(op !== 'avg' ? [{ label: 'sample taken', color: C.ink, kind: 'dot' }] : []));
    const A = TUD.axes(g, Object.assign({ y: ROWS[0] }, R), axOpt('input x[n − Δ]'));
    const B = TUD.axes(g, Object.assign({ y: ROWS[1] }, R), axOpt('output, shifted input'));
    const D = TUD.axes(g, Object.assign({ y: ROWS[2] }, R), axOpt('output for Δ = 0, moved by ⌊Δ/s⌋ cells', true));

    /* stride grid (start of every window) and the selected window */
    g.strokeStyle = C.line; g.lineWidth = 1;
    for (let j = 0; j < L; j++) { const x = Math.round(A.X(j * s - 0.5)) + 0.5; g.beginPath(); g.moveTo(x, A.r.y); g.lineTo(x, A.r.y + A.r.h); g.stroke(); }
    const js = sel * s, wx0 = A.X(js - 0.5), wx1 = A.X(js + kk - 0.5);
    g.fillStyle = TUD.a(C.hi, 0.14); g.fillRect(wx0, A.r.y, wx1 - wx0, A.r.h);

    /* input bars (sliding while the shift animates), clipped to the visible samples; outline: unshifted input */
    g.save(); g.beginPath(); g.rect(A.r.x, 0, A.r.w, 460); g.clip();
    for (let i = 0; i < S.length; i++) {
      const n = i - M.PAD + dispD; if (n < -1.5 || n > N + 0.5) continue;
      if (S[i] > 0) bar(g, A, n, 0.78, S[i], TUD.a(C.accent, 0.45), C.accent);
    }
    g.strokeStyle = C.q; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath();
    for (let n = 0; n < N; n++) { const y = A.Y(S[n + M.PAD]); if (n === 0) g.moveTo(A.X(-0.5), y); else g.lineTo(A.X(n - 0.5), y); g.lineTo(A.X(n + 0.5), y); }
    g.stroke(); g.setLineDash([]); g.restore();

    /* the sample each output takes (max pool: argmax, routes the gradient; subsample: every s-th) */
    if (op !== 'avg' && settled) {
      const cnt = {};
      r.argd.forEach((a) => { cnt[a] = (cnt[a] || 0) + 1; });
      Object.keys(cnt).forEach((a) => {
        const n = +a, x = A.X(n), y = A.Y(r.xd[n]) - 8, isSel = n === r.argd[sel];
        g.fillStyle = isSel ? C.hi : C.ink; g.beginPath(); g.arc(x, y, isSel ? 4.5 : 3.5, 0, 7); g.fill();
        if (cnt[a] > 1) TUD.label(g, '×' + cnt[a], x, y - 13, { align: 'center', color: C.ink, weight: 600 });
      });
    }

    /* outputs: shifted input, and the unshifted reference moved by m cells */
    outRow(g, B, r.yd, kk, 0, (j) => {
      if (r.same[j] === null) return { bar: TUD.a(C.ink2, 0.35) };
      return r.same[j] ? { bar: C.accent } : { bg: TUD.a(C.neg, 0.16), bar: C.neg, edge: C.neg };
    }, sel);
    outRow(g, D, r.y0, kk, m, () => ({ bar: TUD.a(C.q, 0.75) }), sel >= m ? sel : -1);
  }, { caption: 'shifted input and pooled outputs', label: 'Shifted input, its pooled output, and the pooled output of the unshifted input' });

  function pick(ev) {
    const [x, y] = view.pos(ev), kk = M.win(op, k);
    if (y < 40) return;
    const n = -0.5 + (x - R.x) / R.w * N;
    const j = TUD.clamp(Math.round((n - (kk - 1) / 2) / s), 0, res.L - 1);
    if (j !== sel) { sel = j; view.redraw(); updateDom(); }
  }
  view.cv.addEventListener('pointermove', pick);
  view.cv.addEventListener('pointerdown', pick);

  /* ---------- readouts ---------- */
  const roL = P.readout('output length', 'math');
  const roSame = P.readout('unchanged outputs');
  const roMax = P.readout('largest change');
  const roM = P.readout('reference moved by &lfloor;&Delta;/<i>s</i>&rfloor;');
  const roSel = P.readout('selected output');
  const v2 = (v) => String(+v.toFixed(2));
  function updateDom() {
    const kk = M.win(op, k), r = res;
    roL('&lfloor;(' + N + ' &minus; ' + kk + ') / ' + s + '&rfloor; + 1 = ' + r.L);
    roSame(r.nSame + ' / ' + r.total + ' (' + Math.round(100 * r.nSame / r.total) + '%)');
    roMax(TUD.fmt(r.maxChange, 2));
    roM(r.m + (r.m === 1 ? ' cell' : ' cells'));
    roSel('<i>j</i> = ' + sel + ': ' + v2(r.yd[sel]) + (sel >= r.m ? ' (&Delta; = 0: ' + v2(r.y0[sel - r.m]) + ')' : ''));
  }

  const run = TUD.loop((dt) => {
    const a = TUD.reduceMotion ? 1 : 1 - Math.exp(-12 * dt);
    dispD += (d - dispD) * a;
    const moving = Math.abs(d - dispD) > 0.005; if (!moving) dispD = d;
    view.redraw();
    return moving;
  });
  function update() {
    res = M.compare(S, op, k, s, d);
    sel = Math.min(sel, res.L - 1);
    updateDom(); run.start();
  }
  TUD.onTheme.push(updateDom);

  function setAll(o) {
    op = o.op; sOp.set(op, true); sig = o.sig || 'binary'; sSig.set(sig, true); S = M.signals[sig]();
    k = o.k; sK.set(k, true); s = o.s; sS.set(s, true); d = o.d; sD.set(d, true);
    if (o.sel != null) sel = o.sel;
    update(); (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'Apply a 2 &times; 2 max pool and a 2 &times; 2 average pool, both with stride 2, to the feature map with the rows (1, 3, 2, 0), (4, 2, 1, 1), (0, 1, 5, 2), (2, 0, 3, 4). How many trainable parameters does each pooling layer have?',
      a: 'Max pool: rows (4, 2) and (2, 5). Average pool: rows (2.5, 1) and (0.75, 3.5). Both have no trainable parameters: pooling is a fixed operation applied to each channel separately.' },
    { q: 'In the figure, a shift of the input by one sample changes only about a quarter of the max-pooled outputs (<i>k</i> = <i>s</i> = 2). Why do most outputs keep their value, and why not all of them?',
      a: 'Output <i>j</i> takes the maximum of a window of two samples; after the shift the window holds one of the old samples and one new one. The output keeps its value if the shared sample was already the maximum or if the new sample equals the one that left (here 12 of 16 outputs). It changes when the maximum leaves the window, so max pooling gives invariance to small shifts only approximately, and only for shifts smaller than the window.',
      show: () => setAll({ op: 'max', k: 2, s: 2, d: 1, sel: 3, flash: [sOp, sD] }) },
    { q: 'How does the gradient &part;<i>L</i>/&part;<i>y</i><sub><i>j</i></sub> of a pooled output reach the inputs of its window in the backward pass, for a max pool and for an average pool?',
      a: 'Max pool: the whole gradient goes to the input that attained the maximum (marked in the figure), the other inputs of the window receive zero, because locally <i>y</i><sub><i>j</i></sub> equals that input. Average pool: every input of the window receives &part;<i>L</i>/&part;<i>y</i><sub><i>j</i></sub>/<i>k</i>. With overlapping windows an input that is the maximum of two windows receives the sum of both gradients.',
      show: () => setAll({ op: 'max', sig: 'bumps', k: 3, s: 2, d: 0, sel: 11, flash: [sK] }) },
    { q: 'A BEV backbone on 0.16 m pillars downsamples in three stages with stride 2. Between two frames a parked car moves by 0.5 m relative to the grid (ego motion). Is the deepest feature map of the second frame a shifted copy of the first? For which shifts would it be, and how can the detector still place the box more precisely than one cell?',
      a: 'The total stride is 2<sup>3</sup> = 8, so one deep cell covers 8 &times; 0.16 = 1.28 m. A strided network is only equivariant to shifts by multiples of its total stride, here 1.28 m; a shift by 0.5 m (about 3 pillars) changes the deep features. The head therefore regresses the box center as an offset within its cell, and random translations during training teach it to give consistent boxes for all sub-cell positions. (The figure shows the same effect for one stride of 4: a shift by 4 samples moves every output by one cell, a shift by 3 changes them.)',
      show: () => setAll({ op: 'max', sig: 'bumps', k: 4, s: 4, d: 3, flash: [sS, sD] }) },
    { q: 'True or false: replacing the max pool by an average pool with the same <i>k</i> = <i>s</i> = 2 makes the layer equivariant to a shift by one sample. Justify.',
      a: 'False. Equivariance is lost through the stride, not through the maximum: the average pool also changes for a shift by one sample (8 of 16 outputs in the figure). Averaging only bounds the change, here to 0.5 instead of 1, which is why anti-aliased pooling blurs before subsampling (Zhang, 2019).',
      show: () => setAll({ op: 'avg', k: 2, s: 2, d: 1, flash: [sOp] }) },
    { q: 'For a random binary input with P(1) = 1/2, derive the probability that a max-pooled output (<i>k</i> = <i>s</i> = 2) keeps its value after a shift by one sample, and compare with plain subsampling.', deeper: true,
      a: 'Output <i>j</i> changes from max(<i>x</i><sub>2<i>j</i></sub>, <i>x</i><sub>2<i>j</i>+1</sub>) to max(<i>x</i><sub>2<i>j</i>&minus;1</sub>, <i>x</i><sub>2<i>j</i></sub>). It keeps its value if the shared sample is 1 (probability 1/2) or else if <i>x</i><sub>2<i>j</i>&minus;1</sub> = <i>x</i><sub>2<i>j</i>+1</sub> (1/4): 3/4 in total. Subsampling keeps its output only if <i>x</i><sub>2<i>j</i>&minus;1</sub> = <i>x</i><sub>2<i>j</i></sub>, probability 1/2 (8 of 16 in the figure).',
      show: () => setAll({ op: 'sub', k: 2, s: 2, d: 1, sel: 3, flash: [sOp] }) },
    { q: 'Compare a 2 &times; 2 max pool on 256 channels with a 2 &times; 2 convolution with stride 2 from 256 to 256 channels, which also halves the resolution.', deeper: true,
      a: 'The max pool has no parameters. The strided convolution has 2 &middot; 2 &middot; 256 &middot; 256 = 262,144 weights plus 256 biases, 262,400 parameters, and learns its downsampling filter, which can mix channels and include an anti-aliasing blur (all-convolutional net, Springenberg et al., 2015).' },
  ]);

  update();
})();
