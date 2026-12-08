/* Receptive field of a 1-D stack of convolutions, with the number of paths per input cell. Maths in receptive-field-math.js. */
(function () {
  const C = TUD.col, M = RFMath;
  const P = TUD.page({
    course: 'ro47020', id: 'receptive-field',
    goal: 'Compute the receptive field of a stack of convolutions and explain why its effective size is smaller than its theoretical size.',
  });

  const cfg = { L: 3, k: 3, stride: 'none', dil: 'none' };
  let N0 = 33, th, sizes, cnt, sel = 0, hover = -1;
  M.N0 = N0; sizes = M.sizes(cfg);

  /* ---------- controls ---------- */
  const sK =P.seg({ sym: '<i>k</i>', name: 'kernel size', value: 3, options: [3, 5], onPick: (v) => { cfg.k = v; changed(true); } });
  const sS = P.seg({ name: 'stride', tip: 'Stride 2 halves the number of units in that layer.', value: 'none',
    options: [{ v: 'none', label: '1' }, { v: 'first', label: '2 in layer 1' }, { v: 'all', label: '2 in every layer' }], onPick: (v) => { cfg.stride = v; changed(true); } });
  const sD = P.seg({ name: 'dilation', tip: 'Dilation <i>d</i><sub><i>l</i></sub> = 1, 2, 4, 8, then repeated.', value: 'none',
    options: [{ v: 'none', label: 'none' }, { v: 'cycle', label: '1-2-4-8' }], onPick: (v) => { cfg.dil = v; changed(true); } });
  const sL = P.slider({ sym: '<i>L</i>', name: 'layers', min: 1, max: 6, value: cfg.L, onInput: (v) => { cfg.L = v; changed(true); } });
  const sSel = P.slider({ name: 'selected output unit', tip: 'Also selectable by clicking a unit in the top row.', min: 0, max: 32, value: 16, fmt: (v) => String(v + 1) + ' / ' + sizes[cfg.L],
    onInput: (v) => { sel = v; changed(false); } });

  /* ---------- figure ---------- */
  const X0 = 35, WROW = 930, YTOP = 62, YIN = 276, AX = { x: X0, y: 338, w: WROW, h: 78 };
  const cw = () => WROW / N0, X = (pos) => X0 + (pos + 0.5) * cw(), rowY = (l) => YIN - l * (YIN - YTOP) / cfg.L;

  const view = P.canvas(1000, 460, (g) => {
    TUD.legend(g, 16, 16, [{ label: 'selected unit', color: C.hi, kind: 'dot' }, { label: 'connections', color: C.accent, kind: 'line' },
      { label: 'paths per input cell', color: C.accent, kind: 'box' }, { label: 'Gaussian with the same variance', color: C.q, kind: 'dash' }, { label: 'theoretical receptive field', color: C.ink2, kind: 'dash' }]);
    const w = cw(), u = Math.max(3, Math.min(w - 3, 11)), Ls = M.layers(cfg), half = (cfg.k - 1) / 2;
    const maxL = cnt.map((a) => Math.max(1e-9, ...a));
    /* connections of all units on a path to the selected unit */
    g.strokeStyle = C.accent; g.lineWidth = 1;
    for (let l = cfg.L; l >= 1; l--) {
      const J = th.per[l].J, Jp = th.per[l - 1].J, { s, d } = Ls[l - 1];
      for (let i = 0; i < sizes[l]; i++) {
        if (!cnt[l][i]) continue;
        g.globalAlpha = 0.15 + 0.55 * cnt[l][i] / maxL[l];
        for (let j = 0; j < cfg.k; j++) {
          const t = i * s + d * (j - half); if (t < 0 || t >= sizes[l - 1]) continue;
          g.beginPath(); g.moveTo(X(i * J), rowY(l) + u / 2); g.lineTo(X(t * Jp), rowY(l - 1) - (l === 1 ? w / 2 : u / 2)); g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
    /* units of the hidden and output layers */
    for (let l = 1; l <= cfg.L; l++) {
      const J = th.per[l].J, y = rowY(l);
      for (let i = 0; i < sizes[l]; i++) {
        const x = X(i * J) - u / 2, c = cnt[l][i];
        g.fillStyle = C.surface2; g.fillRect(x, y - u / 2, u, u);
        if (c) { g.fillStyle = TUD.seq(0.25 + 0.75 * c / maxL[l]); g.fillRect(x, y - u / 2, u, u); }
        if (l === cfg.L && i === sel) { g.shadowColor = C.hi; g.shadowBlur = C.glow; g.strokeStyle = C.hi; g.lineWidth = 2.5; g.strokeRect(x - 2, y - u / 2 - 2, u + 4, u + 4); g.shadowBlur = 0; }
      }
      TUD.label(g, l === cfg.L ? 'output' : 'layer ' + l, X0 - 6, y - u / 2 - 9, { size: 11 });
    }
    /* input row coloured by the number of paths; the count of one cell is in the readout on hover */
    TUD.cells(g, X0, YIN - w / 2, N0, 1, w, (i) => (cnt[0][i] ? TUD.seq(0.15 + 0.85 * cnt[0][i] / maxL[0]) : null), { gap: w > 10 ? 1 : 0.5 });
    if (hover >= 0) { g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(X0 + hover * w + 1, YIN - w / 2 + 1, w - 2, w - 2); }
    TUD.label(g, 'input', X0 - 6, YIN - w / 2 - 9, { size: 11 });
    /* theoretical receptive field of the selected unit */
    const c0 = sel * th.J, a = X0 + (c0 - (th.r - 1) / 2) * w, b = X0 + (c0 + (th.r - 1) / 2 + 1) * w, yb = YIN + w / 2 + 8;
    g.save(); g.beginPath(); g.rect(X0, 0, WROW, 460); g.clip();
    g.strokeStyle = C.ink2; g.lineWidth = 1.5; g.setLineDash([5, 4]);
    g.beginPath(); g.moveTo(a, yb - 5); g.lineTo(a, yb); g.lineTo(b, yb); g.lineTo(b, yb - 5); g.stroke(); g.setLineDash([]);
    g.restore();
    /* bar chart of the path counts with a Gaussian of the same variance */
    const total = cnt[0].reduce((p, q) => p + q, 0), ymax = Math.max(1, ...cnt[0]) * 1.15;
    const ax = TUD.axes(g, AX, { x: [-0.5, N0 - 0.5], y: [0, ymax], xticks: Array.from({ length: Math.floor((N0 - 1) / (N0 > 65 ? 16 : 8)) + 1 }, (_, i) => i * (N0 > 65 ? 16 : 8)), yticks: 2, xlabel: 'input position', ylabel: 'paths' });
    TUD.plotBars(g, ax, Array.from({ length: N0 }, (_, i) => i), Array.from(cnt[0]), { color: (i) => (i === hover ? C.hi : C.accent) });
    if (total > 0) {
      let m = 0; cnt[0].forEach((v, i) => { m += v * i; }); m /= total;
      let vr = 0; cnt[0].forEach((v, i) => { vr += v * (i - m) * (i - m); }); vr /= total;
      if (vr > 0) {
        const xs = [], ys = [];
        const sd = Math.sqrt(vr);
        for (let x = Math.max(-0.5, m - 4 * sd); x <= Math.min(N0 - 0.5, m + 4 * sd); x += 0.25) { xs.push(x); ys.push(total * Math.exp(-((x - m) ** 2) / (2 * vr)) / Math.sqrt(2 * Math.PI * vr)); }
        TUD.plotLine(g, ax, xs, ys, { color: C.q, width: 1.5, dash: [5, 4] });
      }
    }
  }, { caption: 'connections to the selected output unit and paths per input cell', label: 'Units of each layer connected to the selected output unit, input cells colored by the number of paths, and a bar chart of the path counts' });

  TUD.drag(view, {
    hit: (x, y) => { const i = Math.round((x - X0) / cw() - 0.5) / th.J; return Math.abs(y - rowY(cfg.L)) < 14 && Number.isInteger(i) && i >= 0 && i < sizes[cfg.L] ? i : null; },
    down: (i) => { sel = i; sSel.set(i, true); changed(false); },
    hover: (x, y) => {
      const w = cw(), i = Math.floor((x - X0) / w), inRow = y != null && ((Math.abs(y - YIN) <= w / 2) || (y >= AX.y && y <= AX.y + AX.h));
      const h = inRow && i >= 0 && i < N0 ? i : -1; if (h !== hover) { hover = h; updateDom(); view.redraw(); }
    },
  });

  const roR = P.readout('receptive field <i>r</i><sub><i>L</i></sub>');
  const roJ = P.readout('jump');
  const roW = P.readout('weights per channel pair');
  const roP = P.readout('paths');
  const roH = P.readout('hovered cell');
  function updateDom() {
    const Ls = M.layers(cfg), terms = Ls.map(({ d }, i) => d * th.per[i].J);
    roR('1 + ' + (cfg.k - 1) + '&middot;(' + terms.join(' + ') + ') = ' + th.r);
    roJ(String(th.J));
    roW(cfg.L * cfg.k + ' (1-D), ' + cfg.L * cfg.k * cfg.k + ' (2-D)');
    const tot = cnt[0].reduce((p, q) => p + q, 0), all = Math.pow(cfg.k, cfg.L);
    roP(tot === all ? String(tot) : tot + ' of ' + all);
    roH(hover >= 0 ? 'Position ' + hover + ': ' + cnt[0][hover] + ' paths' : '&ndash;');
  }
  function changed(geom) {
    th = M.theory(cfg);
    if (geom) {
      N0 = [33, 65, 129].find((n) => th.r <= n - 4 && ((n - 1) / 2) % th.J === 0) || 129;
      M.N0 = N0; sizes = M.sizes(cfg);
      sel = Math.min(sizes[cfg.L] - 1, Math.round((N0 - 1) / 2 / th.J));
      sSel.setRange(0, sizes[cfg.L] - 1); sSel.set(sel, true); hover = -1;
    }
    cnt = M.paths(cfg, sel);
    updateDom(); view.redraw();
  }

  function setup(o) {
    cfg.L = o.L; sL.set(cfg.L, true); cfg.k = o.k || 3; sK.set(cfg.k, true);
    cfg.stride = o.stride || 'none'; sS.set(cfg.stride, true); cfg.dil = o.dil || 'none'; sD.set(cfg.dil, true);
    changed(true); (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A small CNN applies two 3 &times; 3 convolutions (stride 1), a 2 &times; 2 max pool with stride 2, and another 3 &times; 3 convolution. How large is the receptive field of one unit of the last layer in the input image?',
      a: 'Each layer adds (<i>k</i> &minus; 1) times the product of the strides before it: 3 after the first convolution, 5 after the second, 5 + 1 = 6 after the pool (stride 2 from here on), and 6 + 2 &middot; 2 = 10 after the last convolution. One unit sees 10 &times; 10 input pixels.' },
    { q: 'VGG replaces one 7 &times; 7 convolution by three stacked 3 &times; 3 convolutions (stride 1). Compare the two options for <i>C</i> input and <i>C</i> output channels: receptive field, number of weights and non-linearities.',
      a: 'Both see 7 &times; 7 input pixels (3 + 2 + 2). The stack has 3 &middot; 9<i>C</i><sup>2</sup> = 27<i>C</i><sup>2</sup> weights against 49<i>C</i><sup>2</sup>, 45% fewer, and it applies three non-linearities instead of one, so it can represent more complex functions of the same window (Simonyan and Zisserman, 2015).',
      show: () => setup({ L: 3, flash: [sL] }) },
    { q: 'A BEV detector on 0.16 m pillars detects cars well but often splits 12 m buses into several detections. Explain how this can follow from the receptive field of the detection head, and propose two changes to the network.',
      a: 'A bus spans 75 pillars. If the receptive field of the cell at its center (and even more so the effective receptive field) is much smaller, that cell cannot see both ends of the bus, so it cannot regress the full length, and cells at different parts of the bus each predict a shorter object. After a stride-2 layer every further 3 &times; 3 layer adds only 4 pillars (0.64 m), so about 18 layers would be needed. Changes: downsample more (more strided stages) and fuse features from several scales, or use dilated convolutions or larger kernels in the head.',
      show: () => setup({ L: 6, stride: 'first', flash: [sS] }) },
    { q: 'In the figure, the input cells near the edge of the receptive field are reached by far fewer paths than the cells in its center. Why, and what does this mean for the effective receptive field?',
      a: 'An input cell influences the output through every chain of kernel taps that leads to it. For three 3-tap layers there are 3<sup>3</sup> = 27 paths: 7 reach the center cell but only 1 reaches each outermost cell. The gradient of the output with respect to the input follows the same pattern, roughly a Gaussian, so the cells near the border contribute little: the effective receptive field is much smaller than the theoretical one, and it grows only with &radic;<i>L</i> while the theoretical one grows with <i>L</i> (Luo et al., 2016).',
      show: () => setup({ L: 3, flash: [sL] }) },
    { q: 'True or false: three 3-tap layers with dilations 1, 2 and 4 have the same number of weights as three undilated 3-tap layers and a receptive field more than twice as large. Justify.',
      a: 'True. Dilation only spaces the taps, so both stacks have 3 &middot; 3 = 9 weights per channel pair in 1-D. The receptive field is 1 + 2 &middot; (1 + 2 + 4) = 15 against 1 + 2 &middot; 3 = 7, and the three dilations together still reach every input cell in between, without downsampling the feature map.',
      show: () => setup({ L: 3, dil: 'cycle', flash: [sD] }) },
    { q: 'True or false: the stride of the last layer changes the receptive field of its units.', deeper: true,
      a: 'False. In <span class="math">r<sub>L</sub> = r<sub>L&minus;1</sub> + (k &minus; 1) d<sub>L</sub> &prod;<sub>i&lt;L</sub> s<sub>i</sub></span> only the strides of earlier layers appear. With two 3-tap layers, stride 2 in layer 1 only or in both layers gives <i>r</i> = 1 + 2 &middot; (1 + 2) = 7 in both cases; the last stride only changes the jump (2 or 4), i.e. which output positions are computed, and it enlarges the receptive field of any layer added on top.',
      show: () => setup({ L: 2, stride: 'all', flash: [sS] }) },
    { q: 'For six stacked 3-tap layers (stride 1), why is the distribution of the path counts close to a Gaussian, and what is its standard deviation?', deeper: true,
      a: 'The input offset of a path is the sum of 6 independent tap offsets, each uniform over {&minus;1, 0, 1} with variance 2/3. By the central limit theorem the sum is close to a Gaussian with <span class="math">&sigma; = &radic;(6 &middot; 2/3) = 2</span> cells, while the theoretical receptive field is 13 cells: 98% of the 729 paths lie within &plusmn;2&sigma;, and only 1 path reaches each outermost cell.',
      show: () => setup({ L: 6, flash: [sL] }) },
  ]);

  changed(true);
})();
