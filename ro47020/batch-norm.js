/* Normalization layers: (1) which elements of an N x C x (H x W) tensor share one mean and variance,
   (2) BatchNorm of one feature over a batch, in training and inference mode. Maths in batch-norm-math.js. */
(function () {
  const C = TUD.col, M = BNMath;
  const P = TUD.page({
    course: 'ro47020', id: 'batch-norm',
    goal: 'Explain over which elements BatchNorm, LayerNorm, InstanceNorm and GroupNorm compute their statistics, and how BatchNorm behaves for small batches and at inference.',
  });
  /* tensor view state */
  const D = { N: 4, C: 8, S: 9 }; // S = H x W = 3 x 3 positions
  let norm = 'bn', G = 4, cell = { n: 1, c: 2, s: 4 };
  /* BatchNorm channel state: data drawn from N(mu, sd^2), mu and sd fixed */
  const mu = 1, sd = 1.5;
  let lb = 5, delta = 0, gamma = 1, beta = 0, infer = false, seed = 6, sel = 0;
  let run = M.newRunning(), pending = 0, acc = 0, trained = 0, z = M.normals(seed, 256), F = null;
  const nB = () => Math.pow(2, lb);
  const jit = (() => { const r = TUD.rand(99), a = []; for (let i = 0; i < 256; i++) a.push(r()); return a; })();
  const f2 = (v) => TUD.fmt(v, 2), f1 = (v) => TUD.fmt(v, 1);

  /* ---------- controls ---------- */
  const sNorm = P.seg({ name: 'normalization', tip: 'Which elements share one mean and variance in the tensor view.', value: norm,
    options: Object.keys(M.KINDS).map((k) => ({ v: k, label: M.KINDS[k] })), onPick: (v) => { norm = v; tv.redraw(); updateDom(); } });
  const sG = P.seg({ sym: '<i>G</i>', name: 'groups', tip: 'Channel groups of GroupNorm. <i>G</i> = 1 gives the statistics of LayerNorm, <i>G</i> = <i>C</i> those of InstanceNorm.', value: G,
    options: [1, 2, 4, 8], onPick: (v) => { G = v; norm = 'gn'; sNorm.set('gn', true); tv.redraw(); updateDom(); } });
  P.sep();
  const sB = P.slider({ sym: '<i>B</i>', name: 'batch size', tip: 'Samples in the mini-batch of the BatchNorm view.', min: 0, max: 8, step: 1, value: lb, fmt: (v) => String(Math.pow(2, v)), onInput: (v) => { lb = v; update(); } });
  const sDel = P.slider({ sym: '&delta;', name: 'test shift', tip: 'Added to the shown batch only, not to the batches of the running statistics.', min: -3, max: 3, step: 0.1, value: delta, fmt: f1, onInput: (v) => { delta = v; update(); } });
  const sGa = P.slider({ sym: '&gamma;', name: 'scale', tip: 'Learnable scale of the feature.', min: 0, max: 3, step: 0.01, value: gamma, fmt: f2, onInput: (v) => { gamma = v; update(); } });
  const sBe = P.slider({ sym: '&beta;', name: 'offset', tip: 'Learnable offset of the feature.', min: -4, max: 4, step: 0.01, value: beta, fmt: f2, onInput: (v) => { beta = v; update(); } });
  const tInf = P.toggle({ name: 'inference mode', tip: 'Normalize with the running statistics, updated per training batch as <i>m</i> &larr; 0.9<i>m</i> + 0.1&mu;<sub>B</sub>.', value: infer, onChange: (v) => { infer = v; update(); } });
  P.buttons([
    { label: 'Resample', onClick: () => { seed++; z = M.normals(seed, 256); update(); } },
    { label: 'Run 20 batches', primary: true, onClick: () => { pending += 20; loop.start(); } },
    { label: 'Reset', onClick: resetAll },
  ]);

  /* ---------- figure 1: the tensor, unfolded into one C x (H x W) panel per sample ---------- */
  const CS = 18, PW = D.S * CS, PH = D.C * CS, GAP = 56, X0 = (1000 - (D.N * PW + (D.N - 1) * GAP)) / 2, Y0 = 64;
  const px = (n) => X0 + n * (PW + GAP);
  const dims = () => ({ N: D.N, C: D.C, S: D.S, G });
  const tv = P.canvas(1000, 236, (g) => {
    const d = dims(), id0 = M.groupId(norm, cell.n, cell.c, cell.s, d);
    TUD.legend(g, 16, 16, [{ label: 'shares one mean and variance with the selected element', color: C.hi, kind: 'box' }, { label: 'other groups', color: C.accent, kind: 'box' }, { label: 'selected element', color: C.ink, kind: 'dot' }]);
    for (let n = 0; n < D.N; n++) {
      TUD.label(g, 'sample ' + (n + 1), px(n) + PW / 2, Y0 - 13, { align: 'center', color: C.ink });
      TUD.cells(g, px(n), Y0, D.S, D.C, CS, (s, c) => { const k = M.groupId(norm, n, c, s, d); return k === id0 ? TUD.a(C.hi, 0.85) : TUD.a(C.accent, k % 2 ? 0.36 : 0.14); });
      const rows = []; for (let c = 0; c < D.C; c++) if (M.groupId(norm, n, c, 0, d) === id0) rows.push(c);
      if (rows.length) { g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(px(n) - 1.5, Y0 + rows[0] * CS - 1.5, PW + 3, rows.length * CS + 3); }
      TUD.label(g, 'positions, H × W = 3 × 3', px(n) + PW / 2, Y0 + PH + 15, { align: 'center', size: 11 });
    }
    for (let c = 0; c < D.C; c++) TUD.label(g, String(c + 1), X0 - 8, Y0 + c * CS + CS / 2, { align: 'right', size: 11, mono: true });
    TUD.label(g, 'channel', X0 - 24, Y0 + PH / 2, { align: 'right' });
    const cx = px(cell.n) + cell.s * CS + CS / 2, cy = Y0 + cell.c * CS + CS / 2;
    g.fillStyle = C.ink; g.beginPath(); g.arc(cx, cy, 3.5, 0, 7); g.fill();
  }, { caption: 'N × C × H × W feature map, one panel per sample', label: 'Feature map tensor; the elements that share one mean and variance are highlighted' });
  function pickCell(ev) {
    const [x, y] = tv.pos(ev);
    for (let n = 0; n < D.N; n++) {
      if (x >= px(n) && x < px(n) + PW && y >= Y0 && y < Y0 + PH) {
        const s = Math.floor((x - px(n)) / CS), c = Math.floor((y - Y0) / CS);
        if (n !== cell.n || c !== cell.c || s !== cell.s) { cell = { n, c, s }; tv.redraw(); updateDom(); }
        tv.cv.style.cursor = 'pointer'; return;
      }
    }
    tv.cv.style.cursor = 'default';
  }
  tv.cv.addEventListener('pointermove', pickCell);
  tv.cv.addEventListener('pointerdown', pickCell);

  /* ---------- figure 2: BatchNorm of one feature, three strip plots on a common value axis ---------- */
  const R = { x: 50, w: 920, h: 72 }, ROWS = [50, 166, 282], XR = [-8, 8], XT = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
  const dotY = (i) => 0.14 + 0.6 * jit[i];
  const msd = (a) => { const s = M.stats(a); return [s.mean, Math.sqrt(s.var)]; };
  let axes = [];
  function bracket(g, ax, m, s, y, col, dash) {
    g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash ? [5, 4] : []);
    const xa = ax.X(TUD.clamp(m - s, XR[0], XR[1])), xb = ax.X(TUD.clamp(m + s, XR[0], XR[1])), py = ax.Y(y), xm = ax.X(TUD.clamp(m, XR[0], XR[1]));
    g.beginPath(); g.moveTo(xm, ax.Y(0)); g.lineTo(xm, ax.Y(1)); g.stroke();
    g.beginPath(); g.moveTo(xa, py); g.lineTo(xb, py); g.moveTo(xa, py - 5); g.lineTo(xa, py + 5); g.moveTo(xb, py - 5); g.lineTo(xb, py + 5); g.stroke();
    g.setLineDash([]);
  }
  function curve(g, ax, m, s) {
    if (s < 0.02) return;
    const xs = [], ys = [];
    for (let i = 0; i <= 400; i++) { const x = XR[0] + (XR[1] - XR[0]) * i / 400; xs.push(x); ys.push(0.92 * Math.exp(-0.5 * ((x - m) / s) * ((x - m) / s))); }
    TUD.plotLine(g, ax, xs, ys, { color: C.ink2, width: 1.5, dash: [5, 4] });
  }
  const view = P.canvas(1000, 400, (g) => {
    const B = nB(), vals = [F.x, F.xh, F.y];
    TUD.legend(g, R.x, 16, [{ label: 'batch', color: C.accent, kind: 'dot' }, { label: 'batch mean ± std', color: C.accent, kind: 'line' },
      { label: 'running mean ± std', color: C.q, kind: 'dash' }, { label: 'reference distribution', color: C.ink2, kind: 'dash' }, { label: 'selected', color: C.hi, kind: 'dot' }]);
    const labs = ['pre-activation x', 'normalized x̂, ' + (infer ? 'running statistics' : 'batch statistics'), 'output y = γ x̂ + β'];
    axes = ROWS.map((y, i) => TUD.axes(g, Object.assign({ y }, R), { x: XR, y: [0, 1], xticks: XT, yticks: [], ylabel: labs[i], xlabel: i === 2 ? 'value' : null, grid: false }));
    curve(g, axes[0], mu + delta, sd); curve(g, axes[1], 0, 1); curve(g, axes[2], beta, gamma);
    bracket(g, axes[0], run.mean, Math.sqrt(run.var), 0.97, C.q, true);
    vals.forEach((a, k) => { const [m, s] = msd(a); bracket(g, axes[k], m, s, 0.04, C.accent, false); });
    /* path of the selected sample through the three rows */
    const pt = (k) => [axes[k].X(TUD.clamp(vals[k][sel], XR[0], XR[1])), axes[k].Y(dotY(sel))];
    g.strokeStyle = TUD.a(C.hi, 0.6); g.lineWidth = 1.5; g.beginPath();
    [0, 1, 2].forEach((k) => { const [x, y] = pt(k); if (k) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
    const rad = B <= 16 ? 5 : B <= 64 ? 4 : 3;
    vals.forEach((a, k) => {
      g.fillStyle = TUD.a(C.accent, 0.8);
      a.forEach((v, i) => { g.beginPath(); g.arc(axes[k].X(TUD.clamp(v, XR[0], XR[1])), axes[k].Y(dotY(i)), rad, 0, 7); g.fill(); });
      const [x, y] = pt(k);
      g.shadowColor = C.hi; g.shadowBlur = C.glow; g.fillStyle = C.hi; g.beginPath(); g.arc(x, y, rad + 2, 0, 7); g.fill(); g.shadowBlur = 0;
    });
  }, { caption: 'BatchNorm of one feature over a batch of B samples', label: 'Pre-activations of one feature, their normalized values and the output' });
  function pick(ev) {
    const [x, y] = view.pos(ev); let best = -1, bd = 14;
    [F.x, F.xh, F.y].forEach((a, k) => { if (!axes[k]) return; a.forEach((v, i) => { const dd = Math.hypot(axes[k].X(TUD.clamp(v, XR[0], XR[1])) - x, axes[k].Y(dotY(i)) - y); if (dd < bd) { bd = dd; best = i; } }); });
    if (best >= 0 && best !== sel) { sel = best; view.redraw(); updateDom(); }
  }
  view.cv.addEventListener('pointermove', pick);
  view.cv.addEventListener('pointerdown', pick);

  /* ---------- readouts ---------- */
  const roGrp = P.readout('one mean and variance over');
  const roPairs = P.readout('mean-variance pairs');
  /* batch and output statistics in one readout; the standard error is left to the brackets in the figure */
  const roB = P.readout('mean, std of <i>x</i> (&mu;<sub>B</sub>, &sigma;<sub>B</sub>) and of <i>y</i>');
  const roRun = P.readout('running mean, variance');
  const roSel = P.readout('selected');
  const GRP = {
    bn: () => '<i>N</i>&middot;<i>H</i>&middot;<i>W</i> = 4&middot;9 = 36 values',
    ln: () => '<i>C</i>&middot;<i>H</i>&middot;<i>W</i> = 8&middot;9 = 72 values',
    in: () => '<i>H</i>&middot;<i>W</i> = 9 values',
    gn: () => '(<i>C</i>/<i>G</i>)&middot;<i>H</i>&middot;<i>W</i> = ' + (D.C / G) + '&middot;9 = ' + (D.C / G) * D.S + ' values',
  };
  const PAIRS = {
    bn: () => '<i>C</i> = 8, each uses all samples',
    ln: () => '<i>N</i> = 4, one per sample',
    in: () => '<i>N</i>&middot;<i>C</i> = 32, per sample and channel',
    gn: () => '<i>N</i>&middot;<i>G</i> = ' + D.N * G + ', per sample and group',
  };
  function updateDom() {
    roGrp(GRP[norm]()); roPairs(PAIRS[norm]());
    const [mx, sx] = msd(F.x), [my, sy] = msd(F.y);
    roB(f2(mx) + ', ' + f2(sx) + ' &rarr; ' + f2(my) + ', ' + f2(sy));
    roRun(f2(run.mean) + ', ' + f2(run.var) + ' (' + run.n + (run.n === 1 ? ' batch)' : ' batches)'));
    roSel('<i>x</i> = ' + f2(F.x[sel]) + ' &rarr; <i>x&#770;</i> = ' + f2(F.xh[sel]) + ' &rarr; <i>y</i> = ' + f2(F.y[sel]));
  }

  function compute() {
    const x = z.slice(0, nB()).map((v) => mu + delta + sd * v);
    F = M.forward(x, gamma, beta, !infer, run); F.x = x;
    sel = Math.min(sel, x.length - 1);
  }
  function update() { compute(); updateDom(); view.redraw(); }
  function trainStep() { trained++; M.update(run, M.normals(5000 + trained, nB()).map((v) => mu + sd * v)); }
  function trainNow(k) { pending = 0; for (let i = 0; i < k; i++) trainStep(); }   // k batches at once, no animation
  const loop = TUD.loop((dt) => {
    acc += TUD.reduceMotion ? 1e9 : dt;
    while (pending > 0 && acc >= 0.05) { acc -= 0.05; trainStep(); pending--; }
    if (pending <= 0) { pending = 0; acc = 0; }
    update();
    return pending > 0;
  });
  /* Reset: default settings and the running statistics of the page load (50 batches), never the empty state */
  function resetAll() {
    norm = 'bn'; sNorm.set(norm, true); G = 4; sG.set(G, true); cell = { n: 1, c: 2, s: 4 }; tv.redraw();
    seed = 6; z = M.normals(seed, 256); sel = 0;
    pending = 0; acc = 0; trained = 0; run = M.newRunning(); trainNow(50);
    setAll({ lb: 5, delta: 0, gamma: 1, beta: 0, infer: false });
  }
  TUD.onTheme.push(updateDom);

  /* question states */
  function setNorm(k, g2) { if (g2) { G = g2; sG.set(G, true); } norm = k; sNorm.set(k, true); sNorm.flash(); tv.redraw(); updateDom(); }
  function setAll(o) {
    const set = (sl, v) => { sl.set(v, true); return v; };
    lb = set(sB, o.lb); delta = set(sDel, o.delta || 0);
    infer = !!o.infer; tInf.set(infer, true); sel = 0;
    if (o.reset) { pending = 0; trained = 0; run = M.newRunning(); }
    if (o.run) trainNow(o.run);   // final state at once; only the button animates
    gamma = set(sGa, o.gamma); beta = set(sBe, o.beta);
    update();
    (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A convolutional layer outputs a tensor of shape <i>N</i> &times; <i>C</i> &times; <i>H</i> &times; <i>W</i>. Over which elements do BatchNorm, LayerNorm, InstanceNorm and GroupNorm each compute one mean and variance, and how many mean-variance pairs does each compute?',
      a: 'BatchNorm: per channel over <i>N</i>, <i>H</i> and <i>W</i> (<i>C</i> pairs). LayerNorm: per sample over <i>C</i>, <i>H</i> and <i>W</i> (<i>N</i> pairs). InstanceNorm: per sample and channel over <i>H</i> and <i>W</i> (<i>N</i>&middot;<i>C</i> pairs). GroupNorm: per sample over <i>H</i>, <i>W</i> and the <i>C</i>/<i>G</i> channels of a group (<i>N</i>&middot;<i>G</i> pairs). Only BatchNorm combines different samples of the batch.',
      show: () => setNorm('bn') },
    { q: 'In training mode, a BatchNorm layer after a fully connected layer receives the values 1, 5, 1, 5 for one feature (a batch of four). With <i>&gamma;</i> = 2, <i>&beta;</i> = 0.5 and negligible <i>&epsilon;</i>, compute the four outputs. How many learnable parameters does <code>nn.BatchNorm2d(32)</code> have?',
      a: '&mu;<sub>B</sub> = 3 and &sigma;<sub>B</sub><sup>2</sup> = (4 + 4 + 4 + 4)/4 = 4, so <i>x&#770;</i> = (&minus;1, 1, &minus;1, 1) and <i>y</i> = 2<i>x&#770;</i> + 0.5 = (&minus;1.5, 2.5, &minus;1.5, 2.5). <code>BatchNorm2d(32)</code> has 2 &middot; 32 = 64 learnable parameters, one <i>&gamma;</i> and one <i>&beta;</i> per channel; its running mean and variance are buffers, not parameters.' },
    { q: 'A student fine-tunes a lidar detector on one GPU that fits only two BEV pseudo-images per batch. The backbone has BatchNorm after every convolution. Training is unstable, and in evaluation mode the detector is much worse than the training loss suggests. Explain both observations and propose a fix.',
      a: 'The batch statistics of each channel come from only two scenes, so they change strongly from batch to batch, and the running averages used in evaluation mode differ from the statistics the network saw during training. In the extreme case of a fully connected layer with a batch of one, &mu;<sub>B</sub> = <i>x</i>, so <i>x&#770;</i> = 0 and the output is <i>&beta;</i> for every input. Fixes: GroupNorm instead of BatchNorm (statistics per sample, the same in training and inference), frozen statistics of a pretrained backbone, or BatchNorm synchronized over several GPUs. Gradient accumulation does not help, because the statistics are still computed per forward pass.',
      show: () => setAll({ lb: 0, gamma: 1.5, beta: 0.5, flash: [sB] }) },
    { q: 'Why do transformers normalize with LayerNorm rather than BatchNorm? Over which elements does the LayerNorm in a transformer block compute its statistics?',
      a: 'It computes one mean and variance per token, over the <i>d</i><sub>model</sub> features of that token. The result therefore does not depend on the batch size or on the other sequences in the batch, needs no running statistics (training and inference behave the same), and is not disturbed by padding tokens or by sequences of different lengths. During autoregressive generation it also works on a single token.' },
    { q: 'A colleague claims: &ldquo;Our camera network has BatchNorm after every convolution, so at test time every channel has mean 0 and variance 1, also on night images.&rdquo; Give two reasons why this is wrong.',
      a: 'First, after normalizing, BatchNorm scales and shifts each channel with the learned <i>&gamma;</i> and <i>&beta;</i>, so even in training the outputs have mean <i>&beta;</i> and standard deviation <i>&gamma;</i>; these parameters let the layer keep any useful scale and offset, including the identity (<i>&gamma;</i> = &sigma;<sub>B</sub>, <i>&beta;</i> = &mu;<sub>B</sub>). Second, at test time the layer normalizes with the running mean and variance of the training data; night images have different statistics, so their normalized values are shifted and scaled by the mismatch.',
      show: () => setAll({ lb: 6, gamma: 1.5, beta: 0.5, delta: 2, infer: true, reset: true, run: 40, flash: [sDel, tInf] }) },
    { deeper: true, q: 'The running mean starts at 0 and is updated as <i>m</i> &larr; 0.9<i>m</i> + 0.1&mu;<sub>B</sub> (PyTorch momentum 0.1). Which fraction of the data mean does it reach after 20 batches, and after how many batches is it within 1%?',
      a: 'For a constant batch mean &mu;, <i>m</i> = (1 &minus; 0.9<sup><i>k</i></sup>)&mu; after <i>k</i> batches: 0.88&mu; after 20 batches (the figure: data mean 1, running mean about 0.88 up to sampling noise). Within 1% needs 0.9<sup><i>k</i></sup> &lt; 0.01, i.e. <i>k</i> = 44 batches.',
      show: () => setAll({ lb: 8, gamma: 1, beta: 0, infer: true, reset: true, run: 20, flash: [tInf] }) },
    { deeper: true, q: 'At inference, BatchNorm is a fixed affine map per channel. Show that it can be folded into the preceding convolution.',
      a: 'With the running statistics <i>m</i> and <i>v</i> of a channel and <i>z</i> = <i>w</i> &lowast; <i>x</i> + <i>b</i>, the output is <i>y</i> = <i>&gamma;</i>(<i>z</i> &minus; <i>m</i>)/&radic;(<i>v</i> + <i>&epsilon;</i>) + <i>&beta;</i>. This is a convolution with weights <i>w</i>&prime; = <i>&gamma;w</i>/&radic;(<i>v</i> + <i>&epsilon;</i>) and bias <i>b</i>&prime; = <i>&gamma;</i>(<i>b</i> &minus; <i>m</i>)/&radic;(<i>v</i> + <i>&epsilon;</i>) + <i>&beta;</i>, so a deployed detector pays nothing for the normalization.' },
    { deeper: true, q: 'Show that GroupNorm with <i>G</i> = 1 and with <i>G</i> = <i>C</i> computes the statistics of LayerNorm and of InstanceNorm, and that BatchNorm in training mode with a batch of one image computes those of InstanceNorm.',
      a: 'With <i>G</i> = 1 one group holds all channels, so the statistics are taken over <i>C</i>, <i>H</i> and <i>W</i> per sample, as in LayerNorm; with <i>G</i> = <i>C</i> each group is one channel, as in InstanceNorm. BatchNorm with <i>N</i> = 1 averages each channel over the <i>H</i> &times; <i>W</i> positions of the single image, which is the InstanceNorm group; at inference it switches to running statistics. Wu and He (2018) use <i>G</i> = 32.',
      show: () => setNorm('gn', 1) },
  ]);

  trainNow(50);   // realistic running statistics at load; Reset returns to this state
  update();
})();
