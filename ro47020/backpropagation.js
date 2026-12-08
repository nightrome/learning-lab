/* Backpropagation through one linear layer with an activation and a loss (z = Wx + b, a = f(z), L), with PyTorch-style
   gradient accumulation in W.grad and b.grad. Maths in backpropagation-math.js. */
(function () {
  const C = TUD.col, M = BackpropMath;
  const P = TUD.page({
    course: 'ro47020', id: 'backpropagation',
    goal: 'Compute the gradients of a linear layer with an activation by multiplying local derivatives along the backward pass, and explain why PyTorch accumulates them.',
  });

  const BASE = { x: [1, 0.5], W: [[0.8, -0.4], [0.3, 0.6]], b: [0.1, -0.2], y: [0.5, 1.0] };
  let p = M.clone(BASE), act = 'relu', loss = 'l2', eta = 0.1;
  let R = M.backward(p, act, loss);
  const zero = () => ({ W: [[0, 0], [0, 0]], b: [0, 0] });
  let stored = zero(), base = zero(), k = 0;          // W.grad and b.grad (accumulated), value before the running backward pass, passes since zero_grad
  let pf = 3, pb = 4, anim = null, fresh = false, queued = false;   // forward stage 0..3, backward stage 0..4; fresh: graph not yet used by a backward pass

  /* ---------- graph layout (logical canvas 1000 x 460) ---------- */
  const N = {
    x1: { x: 150, y: 150, kind: 'data', sym: 'x₁', side: 'left' }, x2: { x: 150, y: 350, kind: 'data', sym: 'x₂', side: 'left' },
    z1: { x: 390, y: 150, kind: 'op', sym: 'z₁' }, z2: { x: 390, y: 350, kind: 'op', sym: 'z₂' },
    a1: { x: 540, y: 150, kind: 'op', sym: 'a₁' }, a2: { x: 540, y: 350, kind: 'op', sym: 'a₂' },
    L: { x: 690, y: 250, kind: 'op', sym: 'L', side: 'right' },
    y1: { x: 690, y: 85, kind: 'data', sym: 'y₁', side: 'right' }, y2: { x: 690, y: 415, kind: 'data', sym: 'y₂', side: 'right' },
  };
  const RAD = 22;
  /* edges: from, to, local derivative (kind and index), label position t, forward stage fs, backward stage bs (0: no gradient flows) */
  const E = [
    { a: 'x1', b: 'z1', kind: 'w', i: 0, j: 0, t: 0.5, fs: 1, bs: 3 }, { a: 'x2', b: 'z1', kind: 'w', i: 0, j: 1, t: 0.3, fs: 1, bs: 3 },
    { a: 'x1', b: 'z2', kind: 'w', i: 1, j: 0, t: 0.3, fs: 1, bs: 4 }, { a: 'x2', b: 'z2', kind: 'w', i: 1, j: 1, t: 0.5, fs: 1, bs: 4 },
    { a: 'z1', b: 'a1', kind: 'act', i: 0, t: 0.5, fs: 2, bs: 2 }, { a: 'z2', b: 'a2', kind: 'act', i: 1, t: 0.5, fs: 2, bs: 2 },
    { a: 'a1', b: 'L', kind: 'loss', i: 0, t: 0.55, fs: 3, bs: 1 }, { a: 'a2', b: 'L', kind: 'loss', i: 1, t: 0.55, fs: 3, bs: 1 },
    { a: 'y1', b: 'L', kind: 'none', fs: 3, bs: 0 }, { a: 'y2', b: 'L', kind: 'none', fs: 3, bs: 0 },
  ];
  const FSTAGE = { z1: 1, z2: 1, a1: 2, a2: 2, L: 3 };

  function ends(e) {
    const A = N[e.a], B = N[e.b], d = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / d, uy = (B.y - A.y) / d;
    return [[A.x + ux * RAD, A.y + uy * RAD], [B.x - ux * (RAD + 3), B.y - uy * (RAD + 3)]];
  }
  function at(e, t) { const [p0, p1] = ends(e); return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]; }

  const mi = (s) => s.replace(/^-/, '−');
  const fv = (v) => mi(TUD.fmt(v, 3));
  const fg = (v) => (v !== 0 && Math.abs(v) < 0.001 ? mi(v.toExponential(1).replace('e-', 'e−').replace('e+', 'e')) : fv(v));
  const f2 = (v) => mi(TUD.fmt(v, Math.abs(v) >= 10 ? 1 : 2));
  const SUB = ['₁', '₂'];
  function nodeVal(k) {
    const i = +k[1] - 1;
    if (k[0] === 'x') return p.x[i]; if (k[0] === 'y') return p.y[i]; if (k[0] === 'z') return R.f.z[i]; if (k[0] === 'a') return R.f.a[i]; return R.f.L;
  }
  function nodeGrad(k) {     // gradient label of a node at the current backward stage, or ''
    const i = +k[1] - 1;
    if (k === 'L') return pb > 0 ? fg(1) : '';
    if (k[0] === 'a') return pb >= 1 ? fg(R.g.a[i]) : '';
    if (k[0] === 'z') return pb >= 2 ? fg(R.g.z[i]) : '';
    if (k[0] === 'x') return pb >= 4 ? fg(R.g.x[i]) : pb >= 3 ? fg(R.g.xTerms[i][0]) + ' + …' : '';
    return '';
  }
  function edgeText(e) {
    if (e.kind === 'w') return 'w' + SUB[e.i] + SUB[e.j] + ' = ' + f2(p.W[e.i][e.j]);
    if (e.kind === 'act') { const d = R.loc.za[e.i]; return act === 'relu' ? 'ReLU′ = ' + d : 'σ′ = ' + mi(TUD.fmt(d, 3)); }
    if (e.kind === 'loss') { const d = R.loc.aL[e.i]; return loss === 'l2' ? 'a' + SUB[e.i] + '−y' + SUB[e.i] + ' = ' + f2(d) : 'sgn(a' + SUB[e.i] + '−y' + SUB[e.i] + ') = ' + d; }
    return '';
  }
  /* W.grad and b.grad as shown: during a backward pass row i is added when the gradient reaches z_i (stage 3 for i = 0, 4 for i = 1) */
  function shownGrad() {
    if (anim !== 'b') return stored;
    const s = { W: base.W.map((r) => r.slice()), b: base.b.slice() };
    [0, 1].forEach((i) => { if (pb >= 3 + i) { s.W[i][0] += R.g.W[i][0]; s.W[i][1] += R.g.W[i][1]; s.b[i] += R.g.b[i]; } });
    return s;
  }

  const PX = 790, CW = 48;
  const view = P.canvas(1000, 460, (g) => {
    TUD.legend(g, 16, 16, [{ label: 'value (forward)', color: C.accent, kind: 'dot' }, { label: '∂L/∂node (this backward pass)', color: C.q, kind: 'dot' },
      { label: 'local derivative', color: C.line, kind: 'box' }]);
    /* edges with a moving dot while a stage runs */
    E.forEach((e) => {
      const fA = anim === 'f' && Math.ceil(pf) === e.fs && pf < e.fs, bA = anim === 'b' && e.bs && Math.ceil(pb) === e.bs && pb < e.bs;
      const active = fA || bA, w11 = e.kind === 'w' && e.i === 0 && e.j === 0;
      const col = active ? (fA ? C.accent : C.q) : w11 ? C.ink : C.ink2;   // w11 (the weight of the readouts) in ink; hi only marks what is being computed
      g.strokeStyle = col; g.lineWidth = active || w11 ? 2.5 : 1.4; g.globalAlpha = active || w11 ? 1 : 0.75;
      if (e.kind === 'none') g.setLineDash([4, 3]);
      const [p0, p1] = ends(e); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); g.setLineDash([]);
      g.globalAlpha = 1; const q1 = at(e, 0.97); TUD.arrow(g, q1[0], q1[1], p1[0], p1[1], col, 0.1, 9);
      if (active) {
        const t = fA ? pf - (e.fs - 1) : 1 - (pb - (e.bs - 1)), d = at(e, TUD.clamp(t, 0, 1));
        g.shadowColor = col; g.shadowBlur = C.glow; g.fillStyle = col; g.beginPath(); g.arc(d[0], d[1], 5, 0, 7); g.fill(); g.shadowBlur = 0;
      }
    });
    /* local derivatives on the edges (weights are always known; the others once the forward pass has reached them) */
    g.font = TUD.font(13, 500, 'mono');
    E.forEach((e) => {
      if (e.kind === 'none' || (e.kind !== 'w' && pf < e.fs)) return;
      const [x, y] = at(e, e.t), txt = edgeText(e), w = g.measureText(txt).width + 12, w11 = e.kind === 'w' && e.i === 0 && e.j === 0;
      g.fillStyle = C.bg; g.strokeStyle = w11 ? C.ink : C.line; g.lineWidth = w11 ? 2 : 1;
      g.beginPath(); g.roundRect(x - w / 2, y - 10, w, 20, 6); g.fill(); g.stroke();
      TUD.label(g, txt, x, y + 0.5, { mono: true, size: 13, weight: 500, color: C.ink, align: 'center' });
    });
    /* nodes: value (accent) and gradient of this backward pass (q) */
    Object.keys(N).forEach((k) => {
      const n = N[k], busyF = anim === 'f' && FSTAGE[k] === Math.ceil(pf) && pf < FSTAGE[k];
      g.fillStyle = C.bg; g.beginPath(); g.arc(n.x, n.y, RAD, 0, 7); g.fill();
      g.fillStyle = n.kind === 'op' ? TUD.a(C.accent, 0.16) : C.surface2; g.fill();
      g.lineWidth = busyF ? 2.5 : n.kind === 'op' ? 2 : 1.5; g.strokeStyle = busyF ? C.hi : n.kind === 'op' ? C.accent : C.ink2;
      if (n.kind === 'data') g.setLineDash([4, 3]);
      g.stroke(); g.setLineDash([]);
      TUD.label(g, n.sym, n.x, n.y + 1, { serif: true, size: 19, color: C.ink, align: 'center' });
      const vs = !(k in FSTAGE) || pf >= FSTAGE[k] ? fv(nodeVal(k)) : '?', gs = nodeGrad(k);
      const o = (color, align) => ({ mono: true, size: 14, weight: 600, color, align });
      if (n.side === 'left') {
        TUD.label(g, vs, n.x - RAD - 8, n.y - 9, o(C.accent, 'right'));
        if (gs) TUD.label(g, gs, n.x - RAD - 8, n.y + 10, o(C.q, 'right'));
        if (pb >= 4) { const t = R.g.xTerms[+k[1] - 1]; TUD.label(g, '= ' + fg(t[0]) + (t[1] < 0 ? ' − ' + fg(-t[1]) : ' + ' + fg(t[1])), n.x - RAD - 8, n.y + 29, { mono: true, align: 'right' }); }
      } else if (n.side === 'right') {
        TUD.label(g, vs, n.x + RAD + 8, n.y - 9, o(C.accent, 'left'));
        if (gs) TUD.label(g, gs, n.x + RAD + 8, n.y + 10, o(C.q, 'left'));
      } else {
        TUD.label(g, vs, n.x, n.y - RAD - 13, o(C.accent, 'center'));
        if (gs) TUD.label(g, gs, n.x, n.y + RAD + 14, o(C.q, 'center'));
      }
    });
    TUD.label(g, 'z = Wx + b,   a = ' + (act === 'relu' ? 'ReLU' : 'σ') + '(z),   L = ' + (loss === 'l2' ? '½ Σᵢ (aᵢ − yᵢ)²' : 'Σᵢ |aᵢ − yᵢ|'), 16, 442, { serif: true, size: 15 });

    /* parameters and their stored gradients */
    const s = shownGrad();
    const grid = (x, y, cols, val, color, adding) => TUD.cells(g, x, y, cols, 2, CW, (c, r) => (adding && adding(r) ? TUD.a(C.q, 0.2) : null),
      { text: (c, r) => f2(val(c, r)), textColor: () => color });
    const addRow = (r) => anim === 'b' && pb >= 3 + r;
    TUD.label(g, 'W', PX, 62, { color: C.ink, weight: 600, mono: true, size: 14 });
    TUD.label(g, 'b', PX + 2 * CW + 20, 62, { color: C.ink, weight: 600, mono: true, size: 14 });
    grid(PX, 74, 2, (c, r) => p.W[r][c], C.accent);
    grid(PX + 2 * CW + 20, 74, 1, (c, r) => p.b[r], C.accent);
    TUD.label(g, 'W.grad', PX, 196, { color: C.ink, weight: 600, mono: true, size: 14 });
    TUD.label(g, 'b.grad', PX + 2 * CW + 20, 196, { color: C.ink, weight: 600, mono: true, size: 14 });
    grid(PX, 208, 2, (c, r) => s.W[r][c], C.q, addRow);
    grid(PX + 2 * CW + 20, 208, 1, (c, r) => s.b[r], C.q, addRow);
    g.strokeStyle = C.ink; g.lineWidth = 2; g.strokeRect(PX + 1, 75, CW - 2, CW - 2); g.strokeRect(PX + 1, 209, CW - 2, CW - 2);
    const kk = anim === 'b' ? k + 1 : k;
    TUD.label(g, 'backward passes since zero_grad: ' + kk, PX, 330, { color: C.ink });
    TUD.label(g, 'W.grad += (∂L/∂z) xᵀ', PX, 354, { mono: true });
    TUD.label(g, 'step: W ← W − η W.grad', PX, 376, { mono: true });
  }, { caption: 'computation graph of a layer with two inputs and two outputs', label: 'Computation graph of a linear layer with activation and loss, with forward values, gradients, local derivatives and the stored gradients' });

  /* ---------- controls ---------- */
  const graphStart = P.ctl.children.length;     // the pixel-view controls are moved in front of these below
  const sAct = P.seg({ name: 'activation', value: act, options: [{ v: 'relu', label: 'ReLU' }, { v: 'sigmoid', label: 'sigmoid' }],
    onPick: (v) => { act = v; iteration(); pixUpdate(); } });
  const sLoss = P.seg({ name: 'loss', value: loss, options: [{ v: 'l2', label: '½(<i>a</i> &minus; <i>y</i>)&sup2;' }, { v: 'l1', label: '|<i>a</i> &minus; <i>y</i>|' }],
    onPick: (v) => { loss = v; iteration(); pixUpdate(); } });
  const tipX = 'Changing it starts a new iteration: zero_grad, forward, backward.';
  const sX = [0, 1].map((j) => P.slider({ sym: '<i>x</i><sub>' + (j + 1) + '</sub>', name: 'input', tip: tipX, min: -4, max: 4, step: 0.1, value: p.x[j],
    fmt: (v) => TUD.fmt(v, 1), onInput: (v) => { p.x[j] = v; iteration(); } }));
  P.slider({ sym: '&eta;', name: 'learning rate', tip: 'Used by both Step buttons: <i>W</i> &larr; <i>W</i> &minus; &eta; W.grad, same for <i>b</i>.', min: 0.01, max: 1, step: 0.01, value: eta,
    fmt: (v) => TUD.fmt(v, 2), onInput: (v) => { eta = v; pixUpdate(); } });
  P.buttons([{ label: 'Forward', primary: true, onClick: () => play('f') }, { label: 'Backward', primary: true, onClick: backward }]);
  P.buttons([{ label: 'Zero grad', onClick: zeroGrad }, { label: 'Step', onClick: step }, { label: 'Reset', onClick: reset }]);

  const roL = P.readout('<i>L</i>');
  const roBp = P.readout('&part;<i>L</i>/&part;<i>w</i><sub>11</sub> backprop');
  const roFd = P.readout('central difference');
  const roSt = P.readout('stored W.grad[0, 0]');
  const roRel = P.readout('relative difference, stored vs central');
  const sci = (v) => { if (v === 0) return '0'; const e = Math.floor(Math.log10(Math.abs(v))), m = v / Math.pow(10, e); return TUD.fmt(m, 1) + '&times;10<sup>' + (e < 0 ? '&minus;' + -e : e) + '</sup>'; };
  const num = (v) => (v !== 0 && Math.abs(v) < 0.001 ? sci(v) : TUD.fmt(v, 4)).replace(/^-/, '&minus;');
  function updateDom() {
    const fd = M.fd(p, act, loss, 'W', 0, 0, 1e-4), st = stored.W[0][0];
    roL(num(R.f.L)); roBp(pb >= 3 ? num(R.g.W[0][0]) : '&ndash;'); roFd(num(fd)); roSt(num(st));
    const rd = M.relDiff(st, fd); roRel(rd < 1e-3 ? sci(rd) : TUD.fmt(rd, 3));
  }

  /* ---------- actions ---------- */
  function iteration() {        // new input or model: zero_grad, forward, backward, without animation
    R = M.backward(p, act, loss); stored = { W: R.g.W.map((r) => r.slice()), b: R.g.b.slice() }; k = 1;
    pf = 3; pb = 4; anim = null; queued = false; fresh = false; updateDom(); view.redraw();
  }
  function play(kind) {
    if (anim) return;
    if (kind === 'f') { pf = 0; pb = 0; fresh = true; }
    else { base = { W: stored.W.map((r) => r.slice()), b: stored.b.slice() }; pb = 0; }
    anim = kind;
    if (TUD.reduceMotion) { if (kind === 'f') pf = 3; else pb = 4; finish(); return; }
    run.start();
  }
  function finish() {
    const was = anim; anim = null;
    if (was === 'b') {
      [0, 1].forEach((i) => { [0, 1].forEach((j) => { stored.W[i][j] = base.W[i][j] + R.g.W[i][j]; }); stored.b[i] = base.b[i] + R.g.b[i]; });
      k += 1; fresh = false;
    }
    updateDom(); view.redraw();
    if (was === 'f' && queued) { queued = false; play('b'); }
  }
  function backward() {         // PyTorch frees the graph after backward(): a second backward needs a new forward pass first
    if (anim) return;
    if (!fresh) { queued = true; play('f'); } else play('b');
  }
  function zeroGrad() { if (anim) return; stored = zero(); k = 0; updateDom(); view.redraw(); }
  function step() {
    if (anim) return;
    const cl = (v) => TUD.clamp(v, -9.9, 9.9);
    [0, 1].forEach((i) => { [0, 1].forEach((j) => { p.W[i][j] = cl(p.W[i][j] - eta * stored.W[i][j]); }); p.b[i] = cl(p.b[i] - eta * stored.b[i]); });
    R = M.backward(p, act, loss); pf = 3; pb = 0; fresh = true; updateDom(); view.redraw();
  }
  function reset(o) {
    o = o || {};
    p = M.clone(BASE); if (o.x) p.x = o.x.slice();
    act = o.act || 'relu'; sAct.set(act, true); loss = o.loss || 'l2'; sLoss.set(loss, true);
    sX.forEach((s, j) => s.set(p.x[j], true));
    anim = null; iteration(); pixUpdate();
  }
  const run = TUD.loop((dt) => {
    const sp = 2 * dt;
    if (anim === 'f') { pf = Math.min(3, pf + sp); if (pf >= 3) finish(); }
    else if (anim === 'b') { pb = Math.min(4, pb + sp); if (pb >= 4) finish(); }
    view.redraw();
    return !!anim;
  });
  TUD.onTheme.push(updateDom);

  /* ---------- pixel view: the same kind of layer with a 4 x 4 image as input and two outputs ----------
     Each row of W has one weight per pixel, so it can be drawn as an image (a template), and so can its gradient
     dL/dW_i = (dL/dz_i) x: the input image, scaled by the error signal of output i. */
  const PN = 4, PIX = PN * PN;
  const IMGS = {
    vertical: () => Array.from({ length: PIX }, (_, j) => (j % PN === 1 ? 1 : 0)),
    horizontal: () => Array.from({ length: PIX }, (_, j) => ((j / PN | 0) === 2 ? 1 : 0)),
    diagonal: () => Array.from({ length: PIX }, (_, j) => ((j / PN | 0) === j % PN ? 1 : 0)),
  };
  function pixInit() {
    const rnd = TUD.rand(11);
    return { x: IMGS.vertical(), y: [1, 0], b: [0.1, 0.1], W: [0, 1].map(() => Array.from({ length: PIX }, () => 0.1 + 0.3 * (rnd() - 0.5))) };
  }
  let q = pixInit(), G = null, hov = -1, pbrush = 1, ppaint = false, pimg = 'vertical', ptgt = [1, 0], steps = 0, pview = null;
  function pixUpdate() { if (!pview) return; G = M.layerBackward(q, act, loss); pview.redraw(); }

  const XL = 16, XC = 32, WL = 176, WC = 26, FT = 300, BT = 492, GL = 690, NL = 838, R0 = 78, R1 = 246;
  const rowY = [R0, R1], WSZ = PN * WC;
  pview = P.canvas(1000, 410, (g) => {
    if (!G) G = M.layerBackward(q, act, loss);
    const qn = M.layerStep(q, G, eta), fA = act === 'relu' ? 'ReLU' : 'σ';
    TUD.legend(g, 16, 16, [{ label: 'pixel value 0 to 1', color: C.ink2, kind: 'box' }, { label: 'weight or gradient > 0', color: C.accent, kind: 'box' },
      { label: '< 0', color: C.neg, kind: 'box' }, { label: '∂L/∂ (backward)', color: C.q, kind: 'dot' }]);
    const head = (t, x) => TUD.label(g, t, x, 48, { weight: 600, size: 13, color: C.ink });
    head('input x', XL); head('weights W', WL); head('forward', FT); head('backward', BT); head('W.grad = (∂L/∂z) xᵀ', GL); head('W after Step', NL);
    const ring = (x0, y0, cs) => { if (hov < 0) return; g.strokeStyle = C.hi; g.lineWidth = 2.5; g.strokeRect(x0 + (hov % PN) * cs + 1, y0 + (hov / PN | 0) * cs + 1, cs - 2, cs - 2); };
    const img = (x0, y0, cs, val, gray, scale) => {
      TUD.cells(g, x0, y0, PN, PN, cs, (c, r) => (gray ? TUD.gray(val(r * PN + c)) : TUD.div(val(r * PN + c), scale)));
      g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, PN * cs - 1, PN * cs - 1); ring(x0, y0, cs);
    };
    /* input, and dL/dx below it: the gradient that would flow on to a previous layer */
    img(XL, R0, XC, (j) => q.x[j], true);
    TUD.label(g, 'click to paint', XL, R0 + PN * XC + 14, { size: 11 });
    TUD.label(g, '∂L/∂x = Σᵢ (∂L/∂zᵢ) Wᵢ', XL, R1 + 8, { weight: 600, size: 13, color: C.q });
    img(XL, R1 + 20, XC, (j) => G.gx[j], false, 0.3);
    const mono = (t, x, y, color, w) => TUD.label(g, t, x, y, { mono: true, size: 13, weight: w || 500, color: color || C.ink });
    [0, 1].forEach((i) => {
      const y0 = rowY[i], s = SUB[i], cy = y0 + WSZ / 2;
      TUD.label(g, 'W' + s + ' (output ' + (i + 1) + ')', WL, y0 - 6, { size: 11 });
      img(WL, y0 + 4, WC, (j) => q.W[i][j], false, 0.5);
      /* few numbers: one output value with its target, and one error signal; the images carry the rest */
      mono('a' + s + ' = ' + fA + '(W' + s + '·x + b' + s + ')', FT, cy - 14, C.accent);
      mono('= ' + f2(G.a[i]) + '   (target ' + TUD.fmt(q.y[i], 0) + ')', FT, cy + 8, C.accent, 600);
      mono('∂L/∂z' + s + ' = ' + (loss === 'l2' ? '(a' + s + '−y' + s + ')' : 'sgn(a' + s + '−y' + s + ')') + '·' + fA + '′', BT, cy - 14, C.q);
      mono('= ' + f2(G.gz[i]), BT, cy + 8, C.q, 700);
      img(GL, y0 + 4, WC, (j) => G.gW[i][j], false, 0.5);
      TUD.label(g, '∂L/∂z' + s + ' × input', GL, y0 + WSZ + 18, { size: 11 });
      img(NL, y0 + 4, WC, (j) => qn.W[i][j], false, 0.5);
      TUD.label(g, '→', GL - 26, cy + 4, { size: 18, color: C.ink2 }); TUD.label(g, '→', NL - 24, cy + 4, { size: 18, color: C.ink2 });
    });
    mono('L = ' + f2(G.L) + (steps ? '   (after ' + steps + ' step' + (steps > 1 ? 's' : '') + ')' : ''), FT, 372, C.ink, 700);
    if (hov >= 0) {
      const r = hov / PN | 0, c = hov % PN;
      mono('pixel (' + (r + 1) + ', ' + (c + 1) + '):  x = ' + f2(q.x[hov]) + ',  W.grad₁ = ' + f2(G.gz[0]) + ' × ' + f2(q.x[hov]) + ' = ' + f2(G.gW[0][hov]) +
        ',  W.grad₂ = ' + f2(G.gW[1][hov]), FT, 396, C.hi, 600);
    }
  }, { caption: 'the same kind of layer on a 4 × 4 image: every weight row and its gradient is itself an image',
    label: 'Input image, the two weight rows drawn as images, forward and backward values, the weight gradients as images and the weights after one step' });
  P.fig.prepend(pview.cv.parentNode);

  /* paint pixels (the first pixel decides paint or erase); hover shows the values of one pixel in every image */
  function pixAt(ev) {
    const [x, y] = pview.pos(ev);
    const boxes = [[XL, R0, XC], [XL, R1 + 20, XC], [WL, R0 + 4, WC], [WL, R1 + 4, WC], [GL, R0 + 4, WC], [GL, R1 + 4, WC], [NL, R0 + 4, WC], [NL, R1 + 4, WC]];
    for (let k = 0; k < boxes.length; k++) {
      const [x0, y0, cs] = boxes[k], c = Math.floor((x - x0) / cs), r = Math.floor((y - y0) / cs);
      if (c >= 0 && c < PN && r >= 0 && r < PN) return { j: r * PN + c, input: k === 0 };
    }
    return null;
  }
  pview.cv.addEventListener('pointerdown', (e) => {
    const h = pixAt(e); if (!h || !h.input) return;
    ppaint = true; pbrush = q.x[h.j] > 0.5 ? 0 : 1; pview.cv.setPointerCapture(e.pointerId); q.x[h.j] = pbrush; hov = h.j; pixUpdate();
  });
  pview.cv.addEventListener('pointermove', (e) => {
    const h = pixAt(e), j = h ? h.j : -1;
    if (ppaint && h && h.input && q.x[j] !== pbrush) { q.x[j] = pbrush; hov = j; pixUpdate(); return; }
    if (j !== hov) { hov = j; pview.redraw(); }
  });
  pview.cv.addEventListener('pointerup', () => { ppaint = false; });
  pview.cv.addEventListener('pointerleave', () => { if (!ppaint && hov >= 0) { hov = -1; pview.redraw(); } });

  const pixStart = P.ctl.children.length;
  P.seg({ name: 'image', tip: 'Input of the pixel view. You can also paint on it.', value: pimg,
    options: [{ v: 'vertical', label: 'vertical' }, { v: 'horizontal', label: 'horizontal' }, { v: 'diagonal', label: 'diagonal' }],
    onPick: (v) => { pimg = v; q.x = IMGS[v](); pixUpdate(); } });
  P.seg({ name: 'target', tip: 'Desired outputs y of the pixel view: output 1 or output 2 should be 1, the other 0.', value: 'o1',
    options: [{ v: 'o1', label: 'output 1' }, { v: 'o2', label: 'output 2' }], onPick: (v) => { ptgt = v === 'o1' ? [1, 0] : [0, 1]; q.y = ptgt.slice(); pixUpdate(); } });
  P.buttons([{ label: 'Step', onClick: () => { q = M.layerStep(q, G, eta); steps++; pixUpdate(); } },
    { label: 'Reset', onClick: () => { q = pixInit(); q.x = IMGS[pimg](); q.y = ptgt.slice(); steps = 0; pixUpdate(); } }]);
  /* controls in the order of the figures: pixel view first, then the computation graph; shared settings sit with the graph */
  {
    const pixNodes = [...P.ctl.children].slice(pixStart), first = P.ctl.children[graphStart];
    const head = (t) => TUD.el('div', { class: 'cap', style: 'margin:2px 0 6px' }, t);
    P.ctl.insertBefore(head('pixel view'), first); pixNodes.forEach((n) => P.ctl.insertBefore(n, first));
    P.ctl.insertBefore(TUD.el('hr'), first); P.ctl.insertBefore(head('computation graph (activation, loss and learning rate apply to both)'), first);
  }
  pixUpdate();

  P.questions([
    { q: 'A single neuron computes <i>z</i> = <i>wx</i> + <i>b</i>, <i>a</i> = ReLU(<i>z</i>) and the loss <i>L</i> = &frac12;(<i>a</i> &minus; <i>y</i>)<sup>2</sup>. For <i>x</i> = 2, <i>w</i> = 0.75, <i>b</i> = &minus;0.5 and <i>y</i> = 0.25, write &part;<i>L</i>/&part;<i>w</i> as a product of local derivatives and evaluate it. What is &part;<i>L</i>/&part;<i>w</i> if <i>b</i> = &minus;2 instead?',
      a: '<span class="math">&part;L/&part;w = &part;L/&part;a &middot; &part;a/&part;z &middot; &part;z/&part;w = (a &minus; y) &middot; ReLU&prime;(z) &middot; x</span>. Forward: <i>z</i> = 1.5 &minus; 0.5 = 1, <i>a</i> = 1, so &part;<i>L</i>/&part;<i>w</i> = 0.75 &middot; 1 &middot; 2 = 1.5. With <i>b</i> = &minus;2, <i>z</i> = &minus;0.5 &lt; 0, ReLU&prime;(<i>z</i>) = 0 and &part;<i>L</i>/&part;<i>w</i> = 0: this sample does not update <i>w</i>, although the loss is not zero.',
      show: () => reset({ x: [1, -0.5] }) },
    { q: 'A student&rsquo;s training loop calls <code>loss.backward()</code> and <code>optimizer.step()</code> for every mini-batch but never <code>optimizer.zero_grad()</code>. Training starts normally and becomes unstable after a few hundred iterations. Explain what goes wrong.',
      a: 'PyTorch adds every new gradient to the <code>.grad</code> buffer of each parameter instead of overwriting it. Without <code>zero_grad()</code> the buffer holds the sum of the gradients of all previous mini-batches, most of them computed at old parameter values, so the update grows with the number of iterations and points in a stale direction. The effective learning rate keeps increasing until training oscillates or diverges. Calling <code>optimizer.zero_grad()</code> once per iteration, before <code>backward()</code>, fixes it.',
      show: () => { reset(); backward(); } },
    { q: 'Why do gradients tend to vanish in a deep network with sigmoid activations, and why does ReLU reduce this problem? Name one shortcoming of ReLU.',
      a: 'The backward pass multiplies one activation derivative per layer. &sigma;&prime;(<i>z</i>) = &sigma;(<i>z</i>)(1 &minus; &sigma;(<i>z</i>)) is at most 0.25 and close to 0 for large |<i>z</i>| (saturation), so the product shrinks exponentially with depth. ReLU&prime; is 1 for <i>z</i> &gt; 0, so active units pass the gradient on unchanged. Shortcoming: ReLU&prime; is 0 for <i>z</i> &lt; 0, so a unit whose pre-activation is negative for all inputs no longer receives any gradient (dying ReLU); ReLU is also not zero-centered.',
      show: () => reset({ act: 'sigmoid', x: [4, -4] }) },
    { q: 'In the figure, the gradient at <i>x</i><sub>1</sub> is the sum of two terms. Why? Give &part;<i>L</i>/&part;<i>x</i>, &part;<i>L</i>/&part;<i>W</i> and &part;<i>L</i>/&part;<i>b</i> of a linear layer <i>z</i> = <i>Wx</i> + <i>b</i> in terms of &part;<i>L</i>/&part;<i>z</i>.',
      a: '<i>x</i><sub>1</sub> feeds both <i>z</i><sub>1</sub> and <i>z</i><sub>2</sub>, and the multivariate chain rule adds the contributions of all paths: <span class="math">&part;L/&part;x<sub>1</sub> = w<sub>11</sub> &part;L/&part;z<sub>1</sub> + w<sub>21</sub> &part;L/&part;z<sub>2</sub></span> = 0.8 &middot; 0.2 + 0.3 &middot; (&minus;0.6) = &minus;0.02. In matrix form <span class="math">&part;L/&part;x = W<sup>T</sup> &part;L/&part;z</span> (passed to the previous layer), <span class="math">&part;L/&part;W = (&part;L/&part;z) x<sup>T</sup></span> and <span class="math">&part;L/&part;b = &part;L/&part;z</span>.',
      show: () => { reset(); zeroGrad(); backward(); } },
    { q: 'True or false: <code>loss.backward()</code> computes the gradient by changing every parameter by a small amount and measuring the change of the loss. Justify.',
      a: 'False. PyTorch uses reverse-mode automatic differentiation: during the forward pass every operation records its backward function, and <code>backward()</code> applies the chain rule from the loss to all parameters in one pass, at a cost of a small multiple of one forward pass. Finite differences would need two forward passes per parameter (2 &times; 10<sup>6</sup> for a million parameters) and are only approximate; they serve to check a backward implementation on a few parameters, as the readouts do.',
      show: () => reset() },
    { q: 'The readout uses a central difference with <i>h</i> = 10<sup>&minus;4</sup>. Why central rather than one-sided, and why not <i>h</i> = 10<sup>&minus;12</sup>?', deeper: true,
      a: 'By Taylor expansion the one-sided difference has an error <i>h L</i>&Prime;/2 = O(<i>h</i>), while in the central difference the even terms cancel and the error is O(<i>h</i><sup>2</sup>). For the default setup the one-sided difference is off by 2.5 &times; 10<sup>&minus;4</sup> (relative), the central one agrees to about 10<sup>&minus;12</sup>. With <i>h</i> = 10<sup>&minus;12</sup> the two losses agree in almost all digits, the subtraction cancels them, and the error grows to about 4 &times; 10<sup>&minus;5</sup> in double precision.',
      show: () => reset() },
    { q: 'With the loss |<i>a</i> &minus; <i>y</i>| instead of &frac12;(<i>a</i> &minus; <i>y</i>)<sup>2</sup>, how does &part;<i>L</i>/&part;<i>a</i> change, and what does this mean close to the target and for outliers?', deeper: true,
      a: '&part;<i>L</i>/&part;<i>a</i> becomes sign(<i>a</i> &minus; <i>y</i>) instead of <i>a</i> &minus; <i>y</i>. Its magnitude does not shrink near the target, so with a fixed learning rate the output keeps jumping around <i>y</i>; and a sample with a large error pulls no harder than one with a small error, which makes the L1 loss less sensitive to outliers. The smooth L1 (Huber) loss used for box regression combines both: quadratic near zero, linear for large errors.',
      show: () => reset({ loss: 'l1' }) },
    { q: 'Accumulation is also used on purpose. How can you train with an effective batch of 64 samples when only 16 fit into GPU memory?', deeper: true,
      a: 'Run four forward and backward passes on mini-batches of 16 without <code>zero_grad()</code> in between, then one <code>optimizer.step()</code> and <code>zero_grad()</code>. If the loss is a mean over the mini-batch, divide it by 4 so that the accumulated gradient equals the gradient of the mean over all 64 samples. BatchNorm statistics are still computed over 16 samples.' },
  ]);

  iteration();

})();
