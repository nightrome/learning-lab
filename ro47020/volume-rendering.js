/* Volume rendering: one camera ray through a 1-D scene, samples, density, transmittance, weights and the composited color.
   Maths in volume-rendering-math.js. */
(function () {
  const C = TUD.col, M = VolMath;
  const P = TUD.page({
    course: 'ro47020', id: 'volume-rendering',
    goal: 'Explain how NeRF renders a pixel by alpha compositing the densities and colors predicted at samples along the ray, why this needs many network evaluations, and why few samples miss thin structures.',
  });

  const sc = { slab: { p: 1.15, th: 0.05, s: 20 }, blob: { p: 2.1, s: 3 }, wall: { p: 3.0 } };
  let N = 32, strat = false, hier = false, seed = 7, hov = -1, dragId = null;
  let rnd = TUD.rand(seed), res = null, ref = null, fineTs = [];
  const KEYS = ['slab', 'blob', 'wall'];
  const objCol = () => [C.q, C.accent2, C.accent];   // slab, blob, wall; hi is kept for the hovered sample

  /* ---------- controls ---------- */
  const sN = P.slider({ sym: '<i>N</i>', name: 'samples per ray', tip: 'Samples between 0 and 4 m; with hierarchical sampling 2<i>N</i> more follow.', min: 4, max: 128, step: 4, value: N, onInput: (v) => { N = v; update(); } });
  const sTh = P.slider({ name: 'slab thickness', tip: 'Thickness of the thin slab.', min: 0.01, max: 0.5, step: 0.01, value: sc.slab.th, fmt: (v) => v.toFixed(2) + ' m', onInput: (v) => { sc.slab.th = v; update(); } });
  const sS = P.slider({ sym: '&sigma;<sub>s</sub>', name: 'slab density', tip: 'Opacity of the slab: 1 &minus; exp(&minus;&sigma;<sub>s</sub> &middot; thickness).', min: 0.5, max: 100, step: 0.1, value: sc.slab.s, fmt: (v) => v.toFixed(1) + ' m<sup>&minus;1</sup>', onInput: (v) => { sc.slab.s = v; update(); } });
  const sB = P.slider({ sym: '&sigma;<sub>b</sub>', name: 'blob peak density', tip: 'Gaussian blob with a standard deviation of 0.15 m; 0 removes it.', min: 0, max: 10, step: 0.1, value: sc.blob.s, fmt: (v) => v.toFixed(1) + ' m<sup>&minus;1</sup>', onInput: (v) => { sc.blob.s = v; update(); } });
  P.sep();
  const tS = P.toggle({ name: 'stratified sampling', tip: 'One uniformly random sample per bin instead of the bin center.', value: false, onChange: (v) => { strat = v; bRe.disabled = !v; update(); } });
  const tH = P.toggle({ name: 'hierarchical sampling', tip: 'Draws 2<i>N</i> more samples from the weights of the coarse pass; a second network is evaluated at all 3<i>N</i> (Mildenhall et al., 2020).', value: false, onChange: (v) => { hier = v; update(); } });
  P.sep();
  const [bRe] = P.buttons([{ label: 'Resample', onClick: () => { seed++; update(); } }]);
  bRe.disabled = true;

  /* ---------- figure ---------- */
  const X0 = 80, X1 = 770, tx = (t) => X0 + (t - M.TN) / (M.TF - M.TN) * (X1 - X0), RY = 48, HY = 80;
  const RS = { x: X0, y: 108, w: X1 - X0, h: 66 }, RT = { x: X0, y: 202, w: X1 - X0, h: 56 }, RW = { x: X0, y: 286, w: X1 - X0, h: 116 };
  const rgb = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (r) => { const cs = objCol().map(rgb), bg = rgb(C.bg), bw = 1 - r.acc; return 'rgb(' + [0, 1, 2].map((j) => Math.round(TUD.clamp(r.wk[0] * cs[0][j] + r.wk[1] * cs[1][j] + r.wk[2] * cs[2][j] + bw * bg[j], 0, 255))).join(',') + ')'; };
  const sampleCol = (t) => { const sk = M.sigmaK(sc, t), m = Math.max(...sk); return m > 0 ? objCol()[sk.indexOf(m)] : C.ink2; };
  const objRange = (k) => (k === 'slab' ? [sc.slab.p, sc.slab.p + sc.slab.th] : k === 'wall' ? [sc.wall.p, sc.wall.p + M.WALL.th] : [sc.blob.p - 2 * M.BLOB_SD, sc.blob.p + 2 * M.BLOB_SD]);
  const handleX = (k) => { const [a, b] = objRange(k); return tx((a + b) / 2); };

  const view = P.canvas(1000, 460, (g) => {
    const cols = objCol(), isFine = new Set(fineTs);
    TUD.legend(g, 16, 16, [{ label: 'slab', color: cols[0], kind: 'box' }, { label: 'blob', color: cols[1], kind: 'box' }, { label: 'wall', color: cols[2], kind: 'box' },
      { label: 'reference, 4000 samples', color: C.good, kind: 'line' }, { label: 'samples', color: C.ink, kind: 'dot' }].concat(hier ? [{ label: 'fine samples, below the ray', color: C.ink, kind: 'dot' }] : []));

    /* the ray: camera, objects as bands, samples */
    g.fillStyle = C.ink2; g.beginPath(); g.moveTo(X0 - 8, RY); g.lineTo(X0 - 34, RY - 11); g.lineTo(X0 - 34, RY + 11); g.closePath(); g.fill();
    TUD.label(g, 'camera', X0 - 21, RY + 24, { align: 'center', size: 11 });
    const smax = 10;
    for (let x = X0; x < X1; x++) {
      const t = M.TN + (x - X0 + 0.5) / (X1 - X0) * (M.TF - M.TN), sk = M.sigmaK(sc, t), s = sk[0] + sk[1] + sk[2];
      if (s <= 0) continue; const k = sk.indexOf(Math.max(...sk));
      g.fillStyle = TUD.a(cols[k], Math.min(1, 0.2 + 0.8 * s / smax)); g.fillRect(x, RY - 12, 1.3, 24);
    }
    g.fillStyle = TUD.a(cols[0], 1); const [sa, sb] = objRange('slab'); g.fillRect(tx(sa), RY - 12, Math.max(1.5, tx(sb) - tx(sa)), 24);
    TUD.arrow(g, X0, RY, X1 + 12, RY, C.ink2, 1.2, 8);
    TUD.label(g, 't', X1 + 18, RY, { serif: true, size: 14 });
    const dr = TUD.clamp((X1 - X0) / res.t.length / 3, 1.5, 3.5);
    res.t.forEach((t, i) => {
      const fine = isFine.has(t), x = tx(t);
      g.fillStyle = sampleCol(t); g.strokeStyle = C.ink; g.lineWidth = 1;
      if (fine) { g.beginPath(); g.arc(x, RY + 19, Math.min(2.5, dr), 0, 7); g.fillStyle = C.ink; g.fill(); }
      else { g.beginPath(); g.arc(x, RY, dr, 0, 7); g.fill(); if (dr > 2) g.stroke(); }
      if (i === hov) { g.strokeStyle = C.hi; g.lineWidth = 2; g.beginPath(); g.arc(x, fine ? RY + 19 : RY, 7, 0, 7); g.stroke(); }
    });
    KEYS.forEach((k, j) => { if (k !== 'blob' || sc.blob.s > 0) TUD.handle(g, handleX(k), HY, { active: dragId === k, color: cols[j] }); });

    /* density on a log axis */
    const axS = TUD.axes(g, RS, { x: [M.TN, M.TF], y: [0.1, 100], ylog: true, xticks: [], yticks: [0.1, 1, 10, 100], fy: (v) => String(v), ylabel: 'density σ (1/m)' });
    g.save(); g.beginPath(); g.rect(RS.x, RS.y, RS.w, RS.h); g.clip();
    KEYS.forEach((k, j) => {
      g.beginPath(); g.moveTo(X0, axS.Y(0.1));
      for (let x = X0; x <= X1; x++) { const t = M.TN + (x - X0) / (X1 - X0) * (M.TF - M.TN), s = M.sigmaK(sc, t)[j]; g.lineTo(x, axS.Y(Math.max(0.1, s))); }
      g.lineTo(X1, axS.Y(0.1)); g.closePath(); g.fillStyle = TUD.a(cols[j], 0.25); g.fill(); g.strokeStyle = cols[j]; g.lineWidth = 1.5; g.stroke();
    });
    g.restore();
    res.t.forEach((t, i) => { const s = res.sigma[i]; g.fillStyle = i === hov ? C.hi : s >= 0.1 ? C.ink : C.ink2; g.beginPath(); g.arc(tx(t), axS.Y(Math.max(0.1, Math.min(100, s))), i === hov ? 4.5 : Math.min(2.5, dr), 0, 7); g.fill(); });

    /* transmittance */
    const axT = TUD.axes(g, RT, { x: [M.TN, M.TF], y: [0, 1], xticks: [], yticks: [0, 0.5, 1], ylabel: 'transmittance T' });
    const rt = []; for (let i = 0; i < ref.t.length; i += 8) rt.push(i);
    TUD.plotLine(g, axT, rt.map((i) => ref.t[i]), rt.map((i) => ref.T[i]), { color: C.good, width: 1.5 });
    const xs = [], ys = [];
    res.t.forEach((t, i) => { xs.push(t, i < res.t.length - 1 ? res.t[i + 1] : M.TF); ys.push(res.T[i], res.T[i]); });
    TUD.plotLine(g, axT, [M.TN].concat(xs), [1].concat(ys), { color: C.ink, width: 2 });

    /* weights */
    /* the weight axis adapts to the largest weight, so many small weights stay visible */
    const wmax = Math.max(...res.w), wtop = [0.02, 0.05, 0.1, 0.2, 0.5, 1].find((v) => v >= wmax) || 1;
    const axW = TUD.axes(g, RW, { x: [M.TN, M.TF], y: [0, wtop], xticks: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], yticks: [0, wtop / 2, wtop], xlabel: 't (m)', ylabel: 'weight wᵢ' });
    const bw = TUD.clamp((X1 - X0) / res.t.length / 2, 2, 7);
    res.t.forEach((t, i) => {
      const x = tx(t), y = axW.Y(res.w[i]), y0 = axW.Y(0);
      g.fillStyle = sampleCol(t); g.fillRect(x - bw / 2, Math.min(y, y0 - 1), bw, Math.max(1, y0 - y));
      if (i === hov) { g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(x - bw / 2 - 2, Math.min(y, y0 - 1) - 2, bw + 4, Math.max(1, y0 - y) + 4); }
    });

    /* composited colors */
    const SX = 836;
    TUD.label(g, 'rendered', SX + 40, 118, { align: 'center' });
    g.fillStyle = mix(res); g.fillRect(SX, 130, 80, 80); g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(SX + 0.5, 130.5, 79, 79);
    TUD.label(g, 'reference', SX + 40, 250, { align: 'center' });
    g.fillStyle = mix(ref); g.fillRect(SX, 262, 80, 80); g.strokeRect(SX + 0.5, 262.5, 79, 79);
  }, { caption: 'one ray: scene, density, transmittance, weights and composited color', label: 'A camera ray through a slab, a blob and a wall, with the samples, the density, the transmittance, the weights and the composited color' });

  TUD.drag(view, {
    hit: (x, y) => { if (y < HY - 14 || y > HY + 14) return null; let best = null, bd = 14; KEYS.forEach((k) => { if (k === 'blob' && sc.blob.s <= 0) return; const d = Math.abs(x - handleX(k)); if (d < bd) { bd = d; best = k; } }); return best; },
    down: (id) => { dragId = id; view.redraw(); },
    move: (id, x) => {
      const t = M.TN + (x - X0) / (X1 - X0) * (M.TF - M.TN), [a, b] = objRange(id), half = (b - a) / 2;
      const c = TUD.clamp(t, M.TN + 0.3 + half, M.TF - half - 0.02);
      if (id === 'blob') sc.blob.p = c; else sc[id].p = c - half;
      update();
    },
    up: () => { dragId = null; view.redraw(); },
    hover: (x, y) => {
      let best = -1;
      if (x != null && y > RY - 20 && x > X0 - 6 && x < X1 + 6) { let bd = 10; res.t.forEach((t, i) => { const d = Math.abs(tx(t) - x); if (d < bd) { bd = d; best = i; } }); }
      if (best !== hov) { hov = best; updateDom(); view.redraw(); }
    },
  });

  /* ---------- readouts ---------- */
  const roA = P.readout('&Sigma; <i>w<sub>i</sub></i>');
  const roD = P.readout('expected depth &Sigma; <i>w<sub>i</sub> t<sub>i</sub></i>');
  const roK = P.readout('weight of slab, blob, wall');   // the background takes 1 &minus; &Sigma; w_i
  const roE = P.readout('network evaluations per ray, per 800 &times; 800 image');
  const roS = P.readout('sample');
  const f3 = (v) => TUD.fmt(v, 3), f2 = (v) => TUD.fmt(v, 2);
  function updateDom() {
    roA(f3(res.acc) + ' <span style="color:var(--ink2);font-weight:400">(reference ' + f3(ref.acc) + ')</span>');
    roD(f2(res.depth) + ' m <span style="color:var(--ink2);font-weight:400">(reference ' + f2(ref.depth) + ' m)</span>');
    roK(res.wk.map(f2).join(', '));
    const ev = hier ? 4 * N : N;
    roE(ev + ', ' + TUD.fmt(ev * 640000 / 1e6, 1) + ' million');
    if (hov < 0 || hov >= res.t.length) roS('&ndash;');
    else roS('<i>t</i> = ' + f2(res.t[hov]) + ' m, &sigma; = ' + TUD.fmt(res.sigma[hov], 1) + ', &delta; = ' + f3(res.delta[hov]) + ', &alpha; = ' + f3(res.alpha[hov]) + ', <i>T</i> = ' + f3(res.T[hov]) + ', <i>w</i> = ' + f3(res.w[hov]));
  }

  function update() {
    rnd = TUD.rand(seed * 7919 + N);
    const coarseTs = M.samples(N, strat, rnd), coarse = M.render(sc, coarseTs);
    if (hier) { fineTs = M.fine(coarse, 2 * N, strat, rnd); res = M.render(sc, coarseTs.concat(fineTs).sort((a, b) => a - b)); } else { fineTs = []; res = coarse; }
    ref = M.reference(sc); hov = -1;
    updateDom(); view.redraw();
  }
  TUD.onTheme.push(updateDom);

  function setup(o) {
    sc.slab.p = o.sp != null ? o.sp : 1.15; sc.slab.th = o.th || 0.05; sTh.set(sc.slab.th, true); sc.slab.s = o.ss; sS.set(o.ss, true);
    sc.blob.p = 2.1; sc.blob.s = o.bs != null ? o.bs : 3; sB.set(sc.blob.s, true); sc.wall.p = 3.0;
    N = o.N; sN.set(N, true); strat = !!o.strat; tS.set(strat, true); bRe.disabled = !strat; hier = !!o.hier; tH.set(hier, true); seed = 7;
    (o.flash || []).forEach((c) => c.flash()); update();
  }

  P.questions([
    { q: 'What are the inputs and the outputs of the network in a neural radiance field (NeRF), and what data is needed to train one?',
      a: 'Input: a 3D position (<i>x</i>, <i>y</i>, <i>z</i>) and a viewing direction, both positionally encoded. Output: a volume density &sigma;, which depends on the position only, and an RGB color, which also depends on the viewing direction. Training needs many images of one static scene with known camera intrinsics and poses (for example from structure from motion); the loss compares the rendered and the observed pixel colors.' },
    { q: 'NeRF renders an 800 &times; 800 image with 64 coarse samples per ray, evaluated by a coarse network, and 128 additional fine samples; the fine network is evaluated at all 192 samples. How many network evaluations does one image need, and why is this slow compared with rasterization?',
      a: 'Per ray 64 + 192 = 256 evaluations; 800 &middot; 800 = 640,000 rays, so 256 &middot; 640,000 &asymp; 1.6 &times; 10<sup>8</sup> forward passes of an MLP per image. Most samples fall in empty space or behind the first surface and contribute little. Rasterization (meshes, Gaussian splatting) projects each primitive once and only touches the pixels it covers.',
      show: () => setup({ N: 64, ss: 20, hier: true, flash: [sN, tH] }) },
    { q: 'A team trains a NeRF on images from a 20&nbsp;s drive through one street. They now want to render images of a different street, and new views of the same street from a lane 3&nbsp;m to the left of the recorded trajectory. Which of the two can the trained model do, and why?',
      a: 'Only the second, and even that degrades the farther the views are from the training cameras. NeRF is optimized per scene: the network weights are the representation of that one street, so another street needs a new optimization with its own posed images. A lane 3&nbsp;m away is a novel view of the same scene, but surfaces that were never observed are not reconstructed, and moving objects violate the static-scene assumption and blur.' },
    { q: 'NeRF is called an implicit scene representation, while a point cloud or a set of 3D Gaussians is explicit. Explain the difference, and give one advantage of each.',
      a: 'Implicit: the scene is stored in the weights of a network that is queried at any continuous 3D position; it is compact (a few MB) and has no fixed resolution, but every query costs a network evaluation and the scene is hard to edit. Explicit: the scene is a list of primitives with directly stored parameters; it renders fast and can be edited (objects moved or removed), but needs more memory and its detail is limited by the number of primitives.' },
    { q: 'In the figure, the thin slab disappears from the rendered color when the ray is sampled at 16 evenly spaced points. Why, and what does NeRF do about it?',
      a: 'The spacing is 4/16 = 0.25 m, larger than the 5 cm slab, so no sample falls inside it: its weight is zero and the network receives no gradient there. Stratified sampling draws one random sample per bin, so over many iterations every depth is visited (here with probability 0.05/0.25 = 0.2 per ray); hierarchical sampling then places more samples where the coarse weights are high, but only once the coarse pass has hit the structure.',
      show: () => setup({ N: 16, ss: 60, flash: [sN] }) },
    { deeper: true, q: 'Show that the weights <span class="math">w<sub>i</sub> = T<sub>i</sub> (1 &minus; e<sup>&minus;&sigma;<sub>i</sub>&delta;<sub>i</sub></sup>)</span> sum to 1 &minus; <i>T</i><sub><i>N</i>+1</sub>, and relate the rendering sum to classic alpha compositing.',
      a: 'Since <span class="math">T<sub>i+1</sub> = T<sub>i</sub> e<sup>&minus;&sigma;<sub>i</sub>&delta;<sub>i</sub></sup></span>, each weight is <span class="math">T<sub>i</sub> &minus; T<sub>i+1</sub></span> and the sum telescopes to <span class="math">1 &minus; T<sub>N+1</sub></span>; the remainder is the weight of the background. With <span class="math">&alpha;<sub>i</sub> = 1 &minus; e<sup>&minus;&sigma;<sub>i</sub>&delta;<sub>i</sub></sup></span>, the color <span class="math">&Sigma; T<sub>i</sub> &alpha;<sub>i</sub> c<sub>i</sub></span> is front-to-back compositing with the over operator (Porter and Duff, 1984), the same formula that Gaussian splatting uses.' },
    { deeper: true, q: 'A sample has density &sigma; = 60 m<sup>&minus;1</sup>. Compute its opacity for a sample spacing &delta; = 0.05 m and for &delta; = 0.25 m, and explain what this means for coarse sampling.',
      a: '1 &minus; e<sup>&minus;3</sup> = 0.950 and 1 &minus; e<sup>&minus;15</sup> = 1.000. The quadrature treats the density as constant over the interval, so a coarse sample that lands in a thin slab makes the whole 0.25 m interval opaque, and the slab looks thicker than it is.',
      show: () => setup({ N: 16, ss: 60, sp: 1.1, flash: [sS] }) },
    { deeper: true, q: 'A half-transparent slab (opacity 0.5) lies at 1.5 m in front of an opaque wall at 3.0 m. Estimate the expected depth <span class="math">&Sigma; w<sub>i</sub> t<sub>i</sub></span> and explain why it is a poor depth estimate here.',
      a: 'About 0.5 &middot; 1.5 + 0.5 &middot; 3.05 = 2.3 m (2.28 m in the reference), where there is no surface: the mean of a bimodal weight distribution lies between its modes. The median depth, where the accumulated weight reaches 0.5, or the depth of the largest weight is more robust; the same mixing occurs at object edges when neural fields render lidar depth.',
      show: () => setup({ N: 128, ss: 13.9, sp: 1.5, bs: 0, flash: [sS, sB] }) },
  ]);

  update();
})();
