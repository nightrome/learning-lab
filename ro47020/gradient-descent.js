/* Gradient descent, momentum and Adam on a rotated quadratic or a curved valley, with mini-batch noise. Maths in gradient-descent-math.js. */
(function () {
  const C = TUD.col, M = GDMath;
  const P = TUD.page({
    course: 'ro47020', id: 'gradient-descent',
    goal: 'Predict how the learning rate, the shape of the loss, momentum, Adam and the batch size determine whether and how fast gradient descent converges.',
  });

  const START = [1.5, -1.5], MAXIT = 500, TOL = 1e-4;
  /* Default: eta = 1.8 lies between 1/lambda_max (exact step along the steep direction) and the stability limit 2/lambda_max, so every step overshoots across the valley: the typical zig-zag.
     With eta = 1 the steep direction is removed in a single step and the path looks like a straight line, which is not what happens on real losses. */
  const prob = { mode: 'quad', kappa: 30 };
  const ETA0 = 1.8;
  let eta = ETA0, mu = 0, opt = 'gd', B = Infinity, start = START.slice(), run = null, shown = 0, acc = 0, playing = false, segs = null;

  /* ---------- controls ---------- */
  const sMode = P.seg({ name: 'loss', value: 'quad', tip: 'Rosenbrock: a curved valley whose curvature changes along the path.',
    options: [{ v: 'quad', label: 'quadratic' }, { v: 'rosen', label: 'Rosenbrock' }], onPick: (v) => { prob.mode = v; changed(true); } });
  const sOpt = P.seg({ name: 'optimizer', value: opt, tip: 'GD: plain gradient descent (SGD with mini-batches). Adam: &beta;<sub>1</sub> = 0.9, &beta;<sub>2</sub> = 0.999. Switching sets a typical learning rate.',
    options: [{ v: 'gd', label: 'GD' }, { v: 'momentum', label: 'momentum' }, { v: 'adam', label: 'Adam' }],
    onPick: (v) => { opt = v; setEta(v === 'adam' ? 0.1 : ETA0); if (v === 'momentum' && mu === 0) { mu = 0.8; setExact(sMu, mu, TUD.fmt(mu, 2)); } changed(); } });
  const sB = P.seg({ sym: '<i>B</i>', name: 'batch size', value: 'full', tip: 'Mini-batch gradient = full gradient + noise with standard deviation &prop; 1/&radic;<i>B</i>.',
    options: [1, 8, 64, { v: 'full', label: 'full' }], onPick: (v) => { B = v === 'full' ? Infinity : v; changed(); } });
  const fEta = (v) => TUD.fmt(v, v < 0.1 ? 3 : 2);
  const sEta = P.slider({ sym: '&eta;', name: 'learning rate', tip: 'Logarithmic scale. Above 1/&lambda;<sub>max</sub> = 1 each step overshoots across the valley (zig-zag); above 2/&lambda;<sub>max</sub> = 2 it diverges.', min: -2, max: 0.6, step: 0.01, value: Math.log10(ETA0), fmt: (v) => fEta(Math.pow(10, v)),
    onInput: (v) => { eta = Math.pow(10, v); changed(); } });
  const sK = P.slider({ sym: '&kappa;', name: 'condition number', tip: '&lambda;<sub>max</sub> / &lambda;<sub>min</sub> of the quadratic, with &lambda;<sub>max</sub> = 1.', min: 1, max: 100, step: 1, value: prob.kappa,
    onInput: (v) => { prob.kappa = v; changed(true); } });
  const sMu = P.slider({ sym: '&mu;', name: 'momentum', tip: 'Used by the momentum optimizer: <i>v</i> &larr; &mu;<i>v</i> &minus; &eta;&nabla;<i>L</i>, &theta; &larr; &theta; + <i>v</i>.', min: 0, max: 0.95, step: 0.01, value: 0, fmt: (v) => TUD.fmt(v, 2),
    onInput: (v) => { mu = v; changed(); } });
  const player = TUD.player(P, {
    step: () => { player.setPlaying(false); if (shown >= run.path.length - 1) shown = 0; shown++; redrawAll(); },
    play: (on) => { playing = on; if (on) { if (shown >= run.path.length - 1) shown = 0; acc = 0; loop.start(); } },
    reset: () => setup({ kappa: 30, eta: ETA0 }),     // back to the default settings, full path shown (not an empty plot)
  });
  function setExact(s, v, text) { s.set(v, true); s.el.querySelector('output').innerHTML = text; }
  function setEta(v) { eta = v; setExact(sEta, Math.log10(v), fEta(v)); }
  const effMu = () => (opt === 'momentum' ? mu : 0);
  const rateOK = () => prob.mode === 'quad' && opt !== 'adam' && !isFinite(B);   // closed-form rate: quadratic, full batch, GD or momentum

  /* ---------- contour lines ---------- */
  const LEVELS = Array.from({ length: 15 }, (_, k) => 4 * Math.pow(0.5, k));
  function marching(f, n) {
    const xs = (i) => -2 + 4 * i / (n - 1), V = new Float64Array(n * n), out = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) V[j * n + i] = f(xs(i), xs(j));
    for (const lv of LEVELS) for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = V[j * n + i], b = V[j * n + i + 1], c = V[(j + 1) * n + i + 1], d = V[(j + 1) * n + i], pts = [];
      const edge = (v0, v1, x0, y0, x1, y1) => { if ((v0 < lv) !== (v1 < lv)) { const t = (lv - v0) / (v1 - v0); pts.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); } };
      edge(a, b, xs(i), xs(j), xs(i + 1), xs(j)); edge(b, c, xs(i + 1), xs(j), xs(i + 1), xs(j + 1));
      edge(c, d, xs(i + 1), xs(j + 1), xs(i), xs(j + 1)); edge(d, a, xs(i), xs(j + 1), xs(i), xs(j));
      for (let k = 0; k + 3 < pts.length; k += 4) out.push(pts[k], pts[k + 1], pts[k + 2], pts[k + 3]);
    }
    return out;
  }

  /* ---------- figure ---------- */
  const BOX = { x: 40, y: 48, w: 396, h: 396 }, S = BOX.w / 4;
  const W2S = (x, y) => [BOX.x + (x + 2) * S, BOX.y + (2 - y) * S];
  const S2W = (sx, sy) => [(sx - BOX.x) / S - 2, 2 - (sy - BOX.y) / S];
  const AX = { x: 540, y: 60, w: 430, h: 340 };

  const view = P.canvas(1000, 460, (g) => {
    const quad = prob.mode === 'quad', lams = M.lambdas(prob);
    const items = [{ label: 'path', color: C.accent, kind: 'line' }, { label: 'current iterate', color: C.hi, kind: 'dot' }, { label: 'minimum', color: C.good, kind: 'dot' }];
    if (rateOK()) items.push({ label: 'rate ρ²ᵏ L₀', color: C.q, kind: 'dash' });
    items.push({ label: 'L = 10⁻⁴', color: C.ink2, kind: 'dash' });
    TUD.legend(g, 16, 16, items);

    /* contour panel */
    g.save(); g.beginPath(); g.rect(BOX.x, BOX.y, BOX.w, BOX.h); g.clip();
    g.strokeStyle = TUD.a(C.ink2, 0.35); g.lineWidth = 1;
    if (quad) {
      const [cx, cy] = W2S(0, 0);
      LEVELS.forEach((c) => { g.beginPath(); g.ellipse(cx, cy, Math.sqrt(2 * c) * S, Math.sqrt(2 * c * prob.kappa) * S, -M.ROT, 0, 2 * Math.PI); g.stroke(); });
    } else if (segs) {
      g.beginPath();
      for (let k = 0; k < segs.length; k += 4) { const a = W2S(segs[k], segs[k + 1]), b = W2S(segs[k + 2], segs[k + 3]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      g.stroke();
    }
    const mn = W2S(...M.minimum(prob));
    g.fillStyle = C.good; g.beginPath(); g.arc(mn[0], mn[1], 5, 0, 7); g.fill();
    /* trajectory up to the current iterate */
    const path = run.path, n = Math.min(shown, path.length - 1);
    const noisy = isFinite(B);
    g.strokeStyle = C.accent; g.lineWidth = noisy ? 1 : 1.5; g.globalAlpha = noisy ? 0.45 : 1; g.lineJoin = 'round'; g.beginPath();
    for (let k = 0; k <= n; k++) { const [sx, sy] = W2S(path[k][0], path[k][1]); k ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }
    g.stroke(); g.globalAlpha = 1;
    g.fillStyle = C.accent;
    if (!noisy) for (let k = 1; k < n; k++) { const [sx, sy] = W2S(path[k][0], path[k][1]); g.beginPath(); g.arc(sx, sy, 2.5, 0, 7); g.fill(); }
    if (n > 0) { const [sx, sy] = W2S(path[n][0], path[n][1]); g.shadowColor = C.hi; g.shadowBlur = C.glow; g.fillStyle = C.hi; g.beginPath(); g.arc(sx, sy, 5, 0, 7); g.fill(); g.shadowBlur = 0; }
    g.restore();
    g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(BOX.x + 0.5, BOX.y + 0.5, BOX.w - 1, BOX.h - 1);
    const [hx, hy] = W2S(start[0], start[1]); TUD.handle(g, hx, hy, { active: n === 0 });
    TUD.label(g, 'θ₁', BOX.x + BOX.w - 4, BOX.y + BOX.h + 9, { align: 'right' });
    TUD.label(g, 'θ₂', BOX.x - 8, BOX.y + 8, { align: 'right' });

    /* loss versus iteration */
    const last = run.L.length - 1, xmax = Math.max(20, Math.ceil(last / (last > 200 ? 100 : 10)) * (last > 200 ? 100 : 10));
    const ax = TUD.axes(g, AX, { x: [0, xmax], y: [1e-6, 1e2], ylog: true, xlabel: 'iteration k', ylabel: 'L(θₖ) (log scale)', fy: (v) => '1e' + Math.round(Math.log10(v)) });
    TUD.refLine(g, ax, TOL, {});
    if (rateOK()) {
      const rho = M.rho(lams, eta, effMu()), ks = [], ys = [];
      /* the rate line ends where it meets the bottom axis (1e-6), like the loss curve */
      for (let k = 0; k <= xmax; k += Math.max(1, xmax / 100)) {
        const v = run.L[0] * Math.pow(rho, 2 * k);
        if (v < 1e-6) { const kc = Math.log(1e-6 / run.L[0]) / (2 * Math.log(rho)); if (isFinite(kc) && kc > 0) { ks.push(kc); ys.push(1e-6); } break; }
        ks.push(k); ys.push(Math.min(1e3, v));
      }
      TUD.plotLine(g, ax, ks, ys, { color: C.q, width: 1.5, dash: [5, 4] });
    }
    const ks = [], ls = [];
    for (let k = 0; k <= n; k++) { ks.push(k); ls.push(Math.max(1e-6, Math.min(1e3, run.L[k]))); }
    TUD.plotLine(g, ax, ks, ls, { color: C.accent, width: isFinite(B) ? 1.2 : 2 });
    const yc = Math.max(1e-6, Math.min(1e2, run.L[n]));
    g.fillStyle = C.hi; g.beginPath(); g.arc(ax.X(n), ax.Y(yc), 4.5, 0, 7); g.fill();
  }, { caption: 'loss contours with the optimizer path, and loss versus iteration', label: 'Contour lines of the loss with the optimizer path, and the loss versus iteration' });

  TUD.drag(view, {
    hit: (x, y) => (x >= BOX.x && x <= BOX.x + BOX.w && y >= BOX.y && y <= BOX.y + BOX.h ? 'start' : null),
    down: (id, x, y) => moveStart(x, y),
    move: (id, x, y) => moveStart(x, y),
  });
  function moveStart(x, y) { const [wx, wy] = S2W(x, y); start = [TUD.clamp(wx, -1.95, 1.95), TUD.clamp(wy, -1.95, 1.95)]; changed(); }

  const roK = P.readout('iteration');
  const roL = P.readout('<i>L</i>');
  const roHit = P.readout('iterations to <i>L</i> &lt; 10<sup>&minus;4</sup>');
  const roTail = P.readout('mean <i>L</i>, last 100 iterations');
  const roLim = P.readout('stability limit of &eta;');
  const roRho = P.readout('contraction factor &rho;');
  const sci = (v) => { if (!isFinite(v)) return '&infin;'; if (v === 0) return '0'; const e = Math.floor(Math.log10(Math.abs(v))); if (e >= -2 && e < 3) return TUD.fmt(v, 4); return TUD.fmt(v / Math.pow(10, e), 1) + '&times;10<sup>' + (e < 0 ? '&minus;' + -e : e) + '</sup>'; };

  function updateDom() {
    const n = Math.min(shown, run.path.length - 1), lams = M.lambdas(prob), noisy = isFinite(B);
    roK(String(n)); roL(sci(run.L[n]));
    roHit(run.diverged ? 'diverges' : noisy ? '&ndash;' : run.hit >= 0 ? String(run.hit) : '&gt; ' + MAXIT);
    const tail = run.L.slice(-100); roTail(noisy && !run.diverged ? sci(tail.reduce((a, b) => a + b, 0) / tail.length) : '&ndash;');
    roLim(opt === 'adam' ? '&ndash;' : TUD.fmt(M.limit(lams[0], effMu()), 2));
    roRho(rateOK() ? TUD.fmt(M.rho(lams, eta, effMu()), 3) : '&ndash;');
  }
  function redrawAll() { updateDom(); view.redraw(); }
  function changed(geom) {
    if (geom && prob.mode === 'rosen' && !segs) segs = marching((x, y) => M.loss({ mode: 'rosen' }, x, y), 121);
    run = M.run(prob, start[0], start[1], { opt, eta, mu, B, seed: 3 }, MAXIT, TOL);
    player.setPlaying(false); shown = run.path.length - 1;
    redrawAll();
  }
  const loop = TUD.loop((dt) => {
    if (!playing) return false;
    const rate = Math.max(30, (run.path.length - 1) / 1.8);
    acc += dt * rate; const add = Math.floor(acc); acc -= add;
    shown = Math.min(run.path.length - 1, shown + (TUD.reduceMotion ? run.path.length : add));
    redrawAll();
    if (shown >= run.path.length - 1) { player.setPlaying(false); return false; }
    return true;
  });

  function setup(o) {
    prob.mode = o.mode || 'quad'; sMode.set(prob.mode, true);
    prob.kappa = o.kappa || 10; sK.set(prob.kappa, true);
    opt = o.opt || 'gd'; sOpt.set(opt, true);
    B = o.B || Infinity; sB.set(isFinite(B) ? B : 'full', true);
    setEta(o.eta);
    mu = o.mu || 0; setExact(sMu, mu, TUD.fmt(mu, 2));
    start = START.slice(); changed(true);   // shows the full path, not playing, like a control change
    (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A one-parameter loss <i>L</i>(&theta;) = 2&theta;<sup>2</sup> has the gradient 4&theta;, so gradient descent gives &theta; &larr; (1 &minus; 4&eta;)&theta;. For which learning rates &eta; does it converge? What happens with &eta; = 0.6, and how does it show in the training curve?',
      a: 'It converges if |1 &minus; 4&eta;| &lt; 1, i.e. 0 &lt; &eta; &lt; 0.5 (in general &eta; &lt; 2/&lambda;<sub>max</sub>, with &lambda;<sub>max</sub> the largest curvature of the loss). With &eta; = 0.6 the factor is &minus;1.4: &theta; changes sign every step and grows by 1.4, so the loss grows by a factor 1.96 per step. The training loss rises instead of falling until it overflows; the remedy is a smaller learning rate.',
      show: () => setup({ kappa: 10, eta: 2.1, flash: [sEta] }) },
    { q: 'In the figure, gradient descent on a narrow valley (&kappa; = 50) zig-zags across the valley and advances only slowly along it. What does momentum change, and why does it help here?',
      a: 'Momentum steps along a running, exponentially decaying sum of past gradients instead of the current gradient alone. Across the valley the gradient changes sign every step, so these components cancel; along the valley they point the same way and add up, which enlarges the step there by up to 1/(1 &minus; &mu;). With &eta; = 1.9 the loss falls below 10<sup>&minus;4</sup> after 78 iterations without momentum and after 33 with &mu; = 0.8.',
      show: () => setup({ kappa: 50, eta: 1.9, opt: 'momentum', mu: 0.8, flash: [sOpt, sMu] }) },
    { q: 'Why is the training loss of mini-batch SGD noisy, and why does it stop decreasing above the minimum when the learning rate is fixed? Name two remedies.',
      a: 'Each step uses the gradient of a random mini-batch, an unbiased but noisy estimate of the full gradient whose variance is proportional to 1/<i>B</i>. Near the minimum the true gradient is small and the noise dominates, so the parameters keep jumping around the minimum at a distance set by &eta; and <i>B</i> (in the figure the mean loss is about 0.1 for <i>B</i> = 8 and 0.012 for <i>B</i> = 64). Remedies: decrease the learning rate during training (a schedule), or use larger batches.',
      show: () => setup({ kappa: 10, eta: 1, B: 8, flash: [sB] }) },
    { q: 'A colleague changes the loss from the mean over a batch of 100 samples to the sum, so all gradients become 100 times larger, and keeps the learning rate. What happens when training with SGD, and what with Adam?',
      a: 'SGD: every step becomes 100 times larger; a learning rate that was below the stability limit 2/&lambda;<sub>max</sub> is now likely above it, and training diverges unless &eta; is divided by 100. Adam: the first moment <i>m</i> and the root of the second moment &radic;<i>v</i> both grow by 100, so the update &eta; <i>m</i>/(&radic;<i>v</i> + &epsilon;) is unchanged. Adam normalizes the gradient per parameter, which makes it insensitive to the scale of the loss and of individual gradients.',
      show: () => setup({ kappa: 10, eta: 0.1, opt: 'adam', flash: [sOpt] }) },
    { q: 'True or false: doubling the batch size halves the number of iterations needed, because each gradient is twice as accurate. Justify.',
      a: 'False. The standard deviation of the gradient noise only falls by a factor &radic;2, while each iteration costs twice as much. Far from the minimum the gradient direction is already good and the number of iterations hardly changes; mainly the noise floor near the minimum drops. In practice the learning rate is retuned with the batch size, and the gain per doubling shrinks for large batches.',
      show: () => setup({ kappa: 10, eta: 1, B: 64, flash: [sB] }) },
    { q: 'For &kappa; = 10, which fixed learning rate minimizes the contraction factor &rho; = max<sub><i>i</i></sub> |1 &minus; &eta;&lambda;<sub><i>i</i></sub>| of gradient descent, and what is &rho;?', deeper: true,
      a: '&eta;* = 2/(&lambda;<sub>min</sub> + &lambda;<sub>max</sub>) = 2/1.1 = 1.82, where |1 &minus; &eta;&lambda;<sub>min</sub>| = |1 &minus; &eta;&lambda;<sub>max</sub>|, and &rho; = (&kappa; &minus; 1)/(&kappa; + 1) = 9/11 = 0.82. From the default start <i>L</i> &lt; 10<sup>&minus;4</sup> takes 21 iterations, against 37 with &eta; = 1 (&rho; = 0.9).',
      show: () => setup({ kappa: 10, eta: 2 / 1.1, flash: [sEta] }) },
    { q: 'True or false: momentum does not change the largest stable learning rate 2/&lambda;<sub>max</sub>.', deeper: true,
      a: 'False. With heavy-ball momentum each eigendirection follows <span class="math">&theta;<sub>k+1</sub> = (1 + &mu; &minus; &eta;&lambda;) &theta;<sub>k</sub> &minus; &mu; &theta;<sub>k&minus;1</sub></span>, which is stable for 0 &lt; &eta;&lambda; &lt; 2(1 + &mu;). With &kappa; = 10 and &mu; = 0.5, &eta; = 2.5 converges in 11 iterations, whereas plain gradient descent with the same &eta; diverges.',
      show: () => setup({ kappa: 10, eta: 2.5, opt: 'momentum', mu: 0.5, flash: [sMu, sEta] }) },
    { q: 'For &kappa; = 100, compare the best plain gradient descent with heavy-ball momentum tuned as &eta; = 4/(&radic;&lambda;<sub>max</sub> + &radic;&lambda;<sub>min</sub>)<sup>2</sup>, &mu; = ((&radic;&kappa; &minus; 1)/(&radic;&kappa; + 1))<sup>2</sup>.', deeper: true,
      a: 'Plain: &eta; = 2/1.01 = 1.98, &rho; = 99/101 = 0.980, 187 iterations to <i>L</i> &lt; 10<sup>&minus;4</sup>. Heavy ball: &eta; = 4/1.1<sup>2</sup> = 3.31, &mu; = (9/11)<sup>2</sup> = 0.67, &rho; = (&radic;&kappa; &minus; 1)/(&radic;&kappa; + 1) = 0.82, 40 iterations. The number of iterations grows with &radic;&kappa; instead of &kappa; (Polyak, 1964).',
      show: () => setup({ kappa: 100, eta: 4 / 1.21, opt: 'momentum', mu: 81 / 121, flash: [sK, sEta, sMu] }) },
  ]);

  setEta(ETA0);     // the slider rounds log10(1.8) to its step; show the exact value
  changed(true);
})();
