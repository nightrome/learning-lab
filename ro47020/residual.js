/* Residual connections: gradient norm and activation std per layer of a deep MLP, plain and residual. Maths in residual-math.js. */
(function () {
  const C = TUD.col, M = ResMath, SQ2 = Math.SQRT2;
  const P = TUD.page({
    course: 'ro47020', id: 'residual',
    goal: 'Explain how the identity path of a residual block keeps gradients from vanishing in a deep network, and why the residual branches must start small.',
  });
  let act = 'relu', branch = 'scaled', L = 32, g = 1, hov = null, plain = null, res = null;
  const alpha = () => (branch === 'full' ? 1 : branch === 'scaled' ? 1 / Math.sqrt(L) : 0);

  /* ---------- controls ---------- */
  const sAct = P.seg({ name: 'activation', tip: 'Plain layer: <i>h</i> &larr; <i>W</i> &phi;(<i>h</i>).', value: act,
    options: [{ v: 'tanh', label: 'tanh' }, { v: 'relu', label: 'ReLU' }], onPick: (v) => { act = v; update(); } });
  const sBr = P.seg({ name: 'residual branch', tip: 'Residual layer: <i>h</i> &larr; <i>h</i> + &alpha; <i>W</i> &phi;(<i>h</i>). Zero-init starts with <i>W</i> = 0.', value: branch,
    options: [{ v: 'full', label: 'full, &alpha; = 1' }, { v: 'scaled', label: '&alpha; = 1/&radic;<i>L</i>' }, { v: 'zero', label: 'zero-init' }], onPick: (v) => { branch = v; update(); } });
  const sL = P.slider({ sym: '<i>L</i>', name: 'layers', tip: 'Number of layers, each with a 32 &times; 32 weight matrix.', min: 2, max: 64, value: L, onInput: (v) => { L = v; hov = null; update(); } });
  const gName = (v) => (Math.abs(v - 1) < 0.005 ? ' Xavier' : Math.abs(v - SQ2) < 0.005 ? ' He' : '');
  const sG = P.slider({ sym: '<i>g</i>', name: 'init gain', tip: 'Weights drawn from N(0, <i>g</i><sup>2</sup>/32). Ticks: Xavier, <i>g</i> = 1, and He, <i>g</i> = &radic;2.', min: 0.5, max: 2.5, step: 0.01, value: g,
    fmt: (v) => v.toFixed(2) + gName(v), onInput: (v) => { g = Math.abs(v - SQ2) < 0.005 ? SQ2 : v; update(); } });
  const dl = TUD.el('datalist', { id: 'res-gain-ticks' }, TUD.el('option', { value: '1' }), TUD.el('option', { value: '1.41' }));
  P.ctl.append(dl); sG.input.setAttribute('list', 'res-gain-ticks');

  /* ---------- figure: two log plots over the layer index ---------- */
  const RL = { x: 84, y: 64, w: 370, h: 330 }, RR = { x: 600, y: 64, w: 370, h: 330 };
  let axL = null, axR = null;
  function range(arrs) {
    let lo = Infinity, hi = -Infinity;
    arrs.forEach((a) => a.forEach((v) => { if (v > 0 && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
    lo = Math.floor(Math.log10(Math.min(lo, 1)) - 1e-9); hi = Math.ceil(Math.log10(Math.max(hi, 1)) + 1e-9);
    if (hi - lo < 2) { lo -= 1; hi += 1; }
    const st = Math.max(1, Math.ceil((hi - lo) / 6)), ticks = [];
    for (let e = Math.ceil(lo / st) * st; e <= hi; e += st) ticks.push(Math.pow(10, e));
    return { y: [Math.pow(10, lo), Math.pow(10, hi)], ticks };
  }
  const fy = (v) => { const e = Math.round(Math.log10(v)); return e === 0 ? '1' : e === 1 ? '10' : e === -1 ? '0.1' : '1e' + e; };
  const xt = () => (L <= 10 ? Array.from({ length: L }, (_, i) => i + 1) : [1].concat(Array.from({ length: 8 }, (_, i) => Math.round((i + 1) * L / 8 / 2) * 2).filter((v, i, a) => v > 1 && v <= L && a.indexOf(v) === i)));

  function panel(g2, r, key, ylabel) {
    const rg = range([plain[key], res[key]]);
    const ax = TUD.axes(g2, r, { x: [0.5, L + 0.5], y: rg.y, ylog: true, yticks: rg.ticks, fy, xticks: xt(), xlabel: 'layer l', ylabel });
    TUD.refLine(g2, ax, 1, {});
    const xs = plain[key].map((_, i) => i + 1);
    if (hov != null) { const x = ax.X(hov); g2.strokeStyle = TUD.a(C.hi, 0.6); g2.lineWidth = 1.5; g2.beginPath(); g2.moveTo(x, r.y); g2.lineTo(x, r.y + r.h); g2.stroke(); }
    [[plain[key], C.q], [res[key], C.accent]].forEach(([ys, col]) => {
      TUD.plotLine(g2, ax, xs, ys, { color: col, width: 2 });
      if (L <= 32) TUD.plotDots(g2, ax, xs, ys, { color: col, r: 3 });
      if (hov != null) { g2.fillStyle = C.hi; g2.beginPath(); g2.arc(ax.X(hov), ax.Y(ys[hov - 1]), 5, 0, 7); g2.fill(); }
    });
    return ax;
  }
  const view = P.canvas(1000, 460, (g2) => {
    TUD.legend(g2, RL.x, 16, [{ label: 'plain', color: C.q, kind: 'line' }, { label: 'residual', color: C.accent, kind: 'line' }, { label: 'value 1', color: C.ink2, kind: 'dash' }]);
    axL = panel(g2, RL, 'grad', 'gradient norm ‖∂L/∂h‖ (log scale)');
    axR = panel(g2, RR, 'std', 'activation std (log scale)');
  }, { caption: 'gradient and activation scale per layer, one batch of 32 inputs', label: 'Gradient norm and activation standard deviation per layer, plain and residual' });

  function hover(ev) {
    const [x, y] = view.pos(ev); let l = null;
    [axL, axR].forEach((ax) => { if (ax && x >= ax.r.x - 6 && x <= ax.r.x + ax.r.w + 6 && y >= ax.r.y - 10 && y <= ax.r.y + ax.r.h + 20) l = TUD.clamp(Math.round(ax.inv(x, y)[0]), 1, L); });
    if (l !== hov) { hov = l; view.redraw(); updateDom(); }
  }
  view.cv.addEventListener('pointermove', hover);
  view.cv.addEventListener('pointerdown', hover);
  view.cv.addEventListener('pointerleave', () => { hov = null; view.redraw(); updateDom(); });

  /* ---------- readouts ---------- */
  const sci = (v) => { if (v >= 0.01 && v < 1000) return v.toPrecision(3); const e = Math.floor(Math.log10(v)), m = v / Math.pow(10, e); return m.toFixed(1) + '&middot;10<sup>' + (e < 0 ? '&minus;' + -e : e) + '</sup>'; };
  const roP = P.readout('gradient ratio ‖&part;<i>L</i>/&part;<i>h</i><sub>1</sub>‖ / ‖&part;<i>L</i>/&part;<i>h</i><sub><i>L</i></sub>‖, plain');
  const roR = P.readout('residual');
  const roS = P.readout('activation std at layer <i>L</i>, plain / residual');
  const roH = P.readout('layer');
  function updateDom() {
    roP(sci(plain.ratio)); roR(sci(res.ratio));
    roS(sci(plain.std[L - 1]) + ' / ' + sci(res.std[L - 1]));
    roH(hov == null ? '&ndash;' :'<i>l</i> = ' + hov + ': gradient ' + sci(plain.grad[hov - 1]) + ' / ' + sci(res.grad[hov - 1]) + ', std ' + sci(plain.std[hov - 1]) + ' / ' + sci(res.std[hov - 1]));
  }

  function update() {
    plain = M.run({ L, act, g, residual: false });
    res = M.run({ L, act, g, residual: true, alpha: alpha() });
    updateDom(); view.redraw();
  }
  TUD.onTheme.push(updateDom);

  function setAll(o) {
    act = o.act; sAct.set(act, true); branch = o.branch; sBr.set(branch, true);
    L = o.L; sL.set(L, true); g = o.g; sG.set(g === SQ2 ? 1.41 : g, true); hov = null;
    update(); (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'Why can a network built from residual blocks <i>y</i> = <i>x</i> + <i>F</i>(<i>x</i>) be trained with more than 100 layers, while a plain network of the same depth often cannot? Refer to the backward pass.',
      a: 'The local derivative of a residual block is &part;<i>y</i>/&part;<i>x</i> = <i>I</i> + &part;<i>F</i>/&part;<i>x</i>. The identity term carries the gradient of the loss directly to early layers, instead of only through a product of many layer Jacobians that can shrink (vanish) or grow from layer to layer. In addition, a block represents the identity with <i>F</i> = 0, so extra blocks do not have to make the starting point worse.' },
    { q: 'Ten scalar blocks with weight <i>w</i> = 0.2 and tanh are applied to the input <i>h</i><sub>0</sub> = 0. Plain: <i>h</i> &larr; <i>w</i> tanh(<i>h</i>). Residual: <i>h</i> &larr; <i>h</i> + <i>w</i> tanh(<i>h</i>). Compute &part;<i>h</i><sub>10</sub>/&part;<i>h</i><sub>0</sub> for both.',
      a: 'All intermediate values stay at 0 and tanh&prime;(0) = 1. Plain: each block contributes <i>w</i> = 0.2, so the product is 0.2<sup>10</sup> &asymp; 1.0&middot;10<sup>&minus;7</sup> (vanishing). Residual: each block contributes 1 + <i>w</i> = 1.2, so the product is 1.2<sup>10</sup> &asymp; 6.2; it stays of order 1 only while the branches are small.' },
    { q: 'A student extends a working 20-layer CNN with 30 more plain convolution layers (no shortcuts). After training, both the training and the validation error are higher than before. Is this overfitting? What would you change?',
      a: 'No: overfitting would lower the training error. The deeper network could represent the shallower one (extra layers as the identity) but the optimizer does not find that solution; this is the degradation problem (He et al., 2016). Use residual blocks, so that every added block starts close to the identity, together with BatchNorm and He initialization.' },
    { q: 'A ResNet block maps a 64 &times; 100 &times; 100 feature map to 128 &times; 50 &times; 50 with two 3 &times; 3 convolutions, the first with stride 2. Why can the input not be added to the output directly? How many parameters (with bias) does a 1 &times; 1 projection shortcut add?',
      a: 'The shapes differ in both the number of channels (64 vs 128) and the resolution (100 vs 50), so the sum is undefined. A 1 &times; 1 convolution with stride 2 and 128 output channels fixes both: 64 &middot; 128 + 128 = 8,320 parameters.' },
    { q: 'In the figure, a residual ReLU network with He initialization and unscaled branches (&alpha; = 1) has a gradient ratio of about 3&middot;10<sup>4</sup> at 32 layers. Why does the identity path alone not keep the gradients at the same scale?',
      a: 'Each branch adds a term with the same variance as its input, so the variance doubles per block and activations and gradients grow by about &radic;2 per layer (2<sup>15.5</sup> &asymp; 5&middot;10<sup>4</sup> over 31 layers). Residual networks therefore keep the branches small: BatchNorm in the branch, a zero-initialized last layer or <i>&gamma;</i> per branch, or a branch scale that decreases with depth.',
      show: () => setAll({ act: 'relu', branch: 'full', L: 32, g: SQ2, flash: [sBr] }) },
    { deeper: true, q: 'Give the Jacobian of the residual layer <i>h</i><sub><i>l</i></sub> = <i>h</i><sub><i>l</i>&minus;1</sub> + &alpha;<i>W</i><sub><i>l</i></sub>&phi;(<i>h</i><sub><i>l</i>&minus;1</sub>), and explain why the gradient at layer 1 stays close to the gradient at the output when &alpha; is small.',
      a: '&part;<i>h</i><sub><i>l</i></sub>/&part;<i>h</i><sub><i>l</i>&minus;1</sub> = <i>I</i> + &alpha;<i>W</i><sub><i>l</i></sub> diag(&phi;&prime;(<i>h</i><sub><i>l</i>&minus;1</sub>)). Expanding the product of these Jacobians gives the identity (the path through all shortcuts) plus terms of order &alpha;. With &alpha; = 1/&radic;<i>L</i> and He initialization the figure gives a ratio between 1.2 and 1.6 for every depth from 2 to 64.',
      show: () => setAll({ act: 'relu', branch: 'scaled', L: 64, g: SQ2, flash: [sBr, sL] }) },
    { deeper: true, q: 'A plain ReLU network is initialized with gain <i>g</i> = 1 (weight variance 1/<i>n</i>). By which factor does the activation standard deviation change per layer, and which gain keeps it constant?',
      a: 'The ReLU zeroes half of its inputs, so the mean square is multiplied by <i>g</i><sup>2</sup>/2 per layer: a factor 1/&radic;2 in standard deviation, 2<sup>&minus;25</sup> &asymp; 3&middot;10<sup>&minus;8</sup> after 50 layers (the figure: about 3&middot;10<sup>&minus;9</sup>, since the factors of a width-32 network fluctuate). He initialization, <i>g</i> = &radic;2, keeps it at 1 (He et al., 2015).',
      show: () => setAll({ act: 'relu', branch: 'scaled', L: 50, g: 1, flash: [sG, sL] }) },
    { deeper: true, q: 'With zero-init, the last weight layer of every branch starts at 0. Why is the gradient ratio exactly 1, and why do the branches still learn?',
      a: 'Every block starts as the identity, so the gradient passes unchanged through all shortcuts. The branch weights still receive &part;<i>L</i>/&part;<i>W</i><sub><i>l</i></sub> = &part;<i>L</i>/&part;<i>h</i><sub><i>l</i></sub> &phi;(<i>h</i><sub><i>l</i>&minus;1</sub>)<sup>T</sup> &ne; 0, so the first updates move them away from zero. Initializing the last BatchNorm <i>&gamma;</i> of each ResNet block to zero uses the same idea (Goyal et al., 2017).',
      show: () => setAll({ act: 'relu', branch: 'zero', L: 64, g: SQ2, flash: [sBr] }) },
  ]);

  update();
})();
