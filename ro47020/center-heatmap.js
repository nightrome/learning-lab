/* CenterPoint heatmap targets and peak extraction on a crop of the BEV grid. Maths in center-heatmap-math.js. */
(function () {
  const C = TUD.col, M = HeatMath;
  const P = TUD.page({
    course: 'ro47020', id: 'center-heatmap', twoCol: true,
    goal: 'Explain how CenterPoint turns boxes into Gaussian heatmap targets, and how the radius depends on object size, the minimum overlap and the grid resolution.',
  });

  const CLS = ['car', 'pedestrian', 'cyclist'], X0 = 6.4, Y0 = -5.12, SIDE = 10.24;
  const START = [
    { cls: 'car', x: 11.0, y: 2.3, l: 4.5, w: 1.8 }, { cls: 'cyclist', x: 8.8, y: -2.9, l: 1.8, w: 0.6 },
    { cls: 'pedestrian', x: 14.3, y: -1.5, l: 0.8, w: 0.6 }, { cls: 'pedestrian', x: 14.3, y: -2.9, l: 0.8, w: 0.6, below: true },
  ];
  let objs = START.map((o) => Object.assign({}, o));
  let ch = 'all', factor = 2, mo = 0.1, minR = 2, sigma = 0.1, thr = 0.1, active = -1, hovCell = null, sensor = 'lidar', method = 'circle';
  const cellSize = () => M.VOXEL[sensor] * factor;
  let n = 40, tg = null, pred = {}, peaks = [], noise = {};
  const BR = { x: 20, y: 34, w: 380, h: 380 };
  const frame = (g) => TUD.bev(g, BR, { x: [X0, X0 + SIDE], y: [Y0, Y0 + SIDE], grid: 1.28, ego: false });
  const sel = (c) => ch === 'all' || ch === c;

  /* ---------- controls ---------- */
  const sSen = P.seg({ name: 'sensor', tip: 'Pillar size of the final-assignment configurations: 0.16 m for lidar, 0.32 m for radar.', value: sensor,
    options: [{ v: 'lidar', label: 'lidar 0.16 m' }, { v: 'radar', label: 'radar 0.32 m' }], onPick: (v) => { sensor = v; newGrid(); update(); } });
  const sCh = P.seg({ name: 'class channel', tip: 'CenterPoint predicts one heatmap per class.', value: ch,
    options: [{ v: 'car', label: 'car' }, { v: 'pedestrian', label: 'pedestrian' }, { v: 'cyclist', label: 'cyclist' }, { v: 'all', label: 'all' }],
    onPick: (v) => { ch = v; update(); } });
  const sF = P.seg({ name: 'downsampling factor', tip: '<code>out_size_factor</code>: one feature cell covers the pillar size &times; factor (2 in the final assignment).', value: factor,
    options: [1, 2, 4], onPick: (v) => { factor = v; newGrid(); update(); } });
  const sPk = P.seg({ name: 'peak extraction', tip: 'Final assignment: top 350 cells per class above the score threshold, then circle NMS (4, 0.3, 0.85 m&sup2;). CenterNet: 3 &times; 3 max pool. Detections sit at cell centers; sub-cell offsets are not simulated.', value: method,
    options: [{ v: 'circle', label: 'top-K + circle NMS' }, { v: 'pool', label: '3 &times; 3 max pool' }], onPick: (v) => { method = v; setCaption(); update(); } });
  P.sep();
  const sMo = P.slider({ name: 'minimum overlap', tip: '<code>gaussian_overlap</code>: IoU that a box with a displaced center must still reach.', min: 0.05, max: 0.7, step: 0.05, value: mo,
    fmt: (v) => TUD.fmt(v, 2), onInput: (v) => { mo = v; update(); } });
  const sR = P.slider({ name: 'minimum radius', tip: '<code>min_radius</code>: lower bound on the radius, in feature cells.', min: 0, max: 4, value: minR,
    onInput: (v) => { minR = v; update(); } });
  const sN = P.slider({ sym: '&sigma;', name: 'prediction noise', tip: 'Noise of the simulated network output, largest near objects.', min: 0, max: 0.3, step: 0.01, value: sigma,
    fmt: (v) => TUD.fmt(v, 2), onInput: (v) => { sigma = v; update(); } });
  const sT = P.slider({ sym: '&tau;', name: 'score threshold', tip: 'Cells with a lower heatmap value are discarded (0.1 in the final assignment).', min: 0, max: 0.5, step: 0.01, value: thr,
    fmt: (v) => TUD.fmt(v, 2), onInput: (v) => { thr = v; update(); } });
  P.sep();
  /* Reset: default settings of the page and the start positions of the objects */
  P.buttons([{ label: 'Reset', onClick: () => setAll({ sen: 'lidar', pm: 'circle', ch: 'all', f: 2, mo: 0.1, minR: 2, sigma: 0.1, thr: 0.1 }) }]);

  /* ---------- state ---------- */
  function newGrid() { n = Math.round(SIDE / (cellSize())); CLS.forEach((c, k) => { noise[c] = M.noise(n, 17 + 31 * k + 101 * factor + (sensor === 'radar' ? 7 : 0)); }); }
  function update() {
    tg = M.targets(objs, CLS, { x0: X0, y0: Y0, n, cell: cellSize(), mo, minR });
    peaks = [];
    CLS.forEach((c) => {
      pred[c] = M.predict(tg.H[c], noise[c], sigma);
      if (sel(c)) (method === 'circle' ? M.circlePeaks(pred[c], n, thr, cellSize(), M.CIRCLE[c]) : M.peaks(pred[c], n, thr)).forEach((p) => peaks.push(p.concat(c)));
    });
    updateDom(); hm.redraw(); pm.redraw();
  }
  const valAt = (A, i, j) => { let v = 0; CLS.forEach((c) => { if (sel(c)) v = Math.max(v, A[c][i * n + j]); }); return v; };

  /* ---------- figures ---------- */
  function cellsLayer(g, T, A, color) {
    const cell = cellSize(), cs = cell * T.s;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = valAt(A, i, j); if (v <= 0.004) continue;
      const [x, y] = T.P(X0 + (i + 1) * cell, Y0 + (j + 1) * cell);
      g.fillStyle = TUD.seq(v, color); g.fillRect(x, y, cs + 0.3, cs + 0.3);
    }
    if (factor > 1) {
      g.strokeStyle = TUD.a(C.ink2, 0.1); g.lineWidth = 1; g.beginPath();
      for (let k = 0; k <= n; k++) { const [x] = T.P(0, Y0 + k * cell), [, y] = T.P(X0 + k * cell, 0); g.moveTo(Math.round(x) + 0.5, BR.y); g.lineTo(Math.round(x) + 0.5, BR.y + BR.h); g.moveTo(BR.x, Math.round(y) + 0.5); g.lineTo(BR.x + BR.w, Math.round(y) + 0.5); }
      g.stroke();
    }
  }
  function cellRect(T, i, j) { const cell = cellSize(), [x, y] = T.P(X0 + (i + 1) * cell, Y0 + (j + 1) * cell); return [x, y, cell * T.s]; }
  function hoverMark(g, T) {
    if (!hovCell) return; const [x, y, cs] = cellRect(T, hovCell[0], hovCell[1]);
    g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(x - 1, y - 1, cs + 2, cs + 2);
  }
  const hm = P.canvas(420, 420, (g) => {
    const T = frame(g), cell = cellSize();
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    cellsLayer(g, T, tg.H, C.good);
    objs.forEach((o, k) => {
      const inf = tg.info[k], on = sel(o.cls);
      g.globalAlpha = on ? 1 : 0.3;
      if (on) {
        const [x, y] = T.P(X0 + (inf.ci + inf.r + 1) * cell, Y0 + (inf.cj + inf.r + 1) * cell), sz = (2 * inf.r + 1) * cell * T.s;
        g.strokeStyle = C.ink2; g.lineWidth = 1; g.setLineDash([4, 3]); g.strokeRect(x + 0.5, y + 0.5, sz, sz); g.setLineDash([]);
        const [cx, cy, cs] = cellRect(T, inf.ci, inf.cj); g.strokeStyle = C.good; g.lineWidth = 2; g.strokeRect(cx, cy, cs, cs);
      }
      TUD.box(g, T, o, { color: C.good, width: 1.5 });
      const [lx, ly] = T.P(o.below ? o.x - o.l / 2 : o.x + o.l / 2, o.y);
      TUD.label(g, o.cls, lx, o.below ? ly + 11 : ly - 10, { align: 'center', color: C.ink2 });
      g.globalAlpha = 1;
    });
    objs.forEach((o, k) => { const [x, y] = T.P(o.x, o.y); TUD.handle(g, x, y, { active: k === active }); });
    hoverMark(g, T);
    g.restore();
    TUD.legend(g, 20, 16, [{ label: 'target', color: C.good, kind: 'box' }, { label: 'center cell', color: C.good }, { label: 'Gaussian support', color: C.ink2, kind: 'dash' }]);
  }, { caption: 'heatmap targets', label: 'Ground-truth boxes and their Gaussian heatmap targets on the feature grid' });

  const pm = P.canvas(420, 420, (g) => {
    const T = frame(g);
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    cellsLayer(g, T, pred, C.accent);
    objs.forEach((o) => { g.globalAlpha = sel(o.cls) ? 0.8 : 0.25; TUD.box(g, T, o, { color: C.good, width: 1, heading: false }); g.globalAlpha = 1; });
    peaks.forEach(([i, j, , c]) => {
      const [x, y, cs] = cellRect(T, i, j), cx = x + cs / 2, cy = y + cs / 2;
      if (method === 'circle') { g.strokeStyle = TUD.a(C.hi, 0.7); g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.arc(cx, cy, Math.sqrt(M.CIRCLE[c]) * T.s, 0, 7); g.stroke(); g.setLineDash([]); }
      g.shadowColor = C.hi; g.shadowBlur = C.glow; g.strokeStyle = C.hi; g.lineWidth = 2;
      g.beginPath(); g.arc(cx, cy, Math.max(5, Math.min(cs * 0.75, 9)), 0, 7); g.stroke(); g.shadowBlur = 0;
      g.fillStyle = C.hi; g.beginPath(); g.arc(cx, cy, 2.5, 0, 7); g.fill();
    });
    hoverMark(g, T);
    g.restore();
    TUD.legend(g, 20, 16, [{ label: 'prediction', color: C.accent, kind: 'box' }, { label: 'detection', color: C.hi, kind: 'dot' }].concat(method === 'circle' ? [{ label: 'NMS radius', color: C.hi, kind: 'dash' }] : [], [{ label: 'ground truth', color: C.good }]));
  }, { caption: 'predicted heatmap, top-K and circle NMS', label: 'Simulated network output with the extracted detections' });
  function setCaption() { const cap = pm.cv.parentNode.querySelector('.cap'); if (cap) cap.textContent = method === 'circle' ? 'predicted heatmap, top-K and circle NMS' : 'predicted heatmap and 3 × 3 max-pool peaks (CenterNet)'; }

  /* ---------- interaction: drag objects on the left, hover cells on both ---------- */
  function cellAt(x, y) {
    if (x == null || x < BR.x || x > BR.x + BR.w || y < BR.y || y > BR.y + BR.h) return null;
    const [wx, wy] = frame(null).inv(x, y), cell = cellSize();
    return [Math.floor((wx - X0) / cell), Math.floor((wy - Y0) / cell)];
  }
  function setHover(c) { const same = (hovCell && c && hovCell[0] === c[0] && hovCell[1] === c[1]) || (!hovCell && !c); if (!same) { hovCell = c; updateDom(); hm.redraw(); pm.redraw(); } }
  TUD.drag(hm, {
    hit(x, y) {
      const T = frame(null); let best = -1, bd = 14;
      objs.forEach((o, k) => { const [px, py] = T.P(o.x, o.y), d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = k; } });
      if (best < 0) objs.forEach((o, k) => { const [wx, wy] = T.inv(x, y); if (Math.abs(wx - o.x) <= o.l / 2 && Math.abs(wy - o.y) <= o.w / 2) best = k; });
      return best >= 0 ? best : null;
    },
    down(k) { active = k; hm.redraw(); },
    move(k, x, y) {
      const [wx, wy] = frame(null).inv(x, y), o = objs[k];
      o.x = +TUD.clamp(Math.round(wx / 0.04) * 0.04, X0 + 0.5, X0 + SIDE - 0.5).toFixed(2); o.y = +TUD.clamp(Math.round(wy / 0.04) * 0.04, Y0 + 0.5, Y0 + SIDE - 0.5).toFixed(2);
      update();
    },
    up() { active = -1; hm.redraw(); },
    hover(x, y) { setHover(cellAt(x, y)); },
  });
  TUD.drag(pm, { hit: () => null, hover(x, y) { setHover(cellAt(x, y)); } });

  /* ---------- readouts ---------- */
  const roMap = P.readout('feature map');
  const roC = P.readout('object size, target radius');   // one readout: the class of the selected channel, or the radii of all classes
  const roPk = P.readout('detections');
  const roCell = P.readout('cell');
  function updateDom() {
    const cell = cellSize(), N = Math.round((M.PC.x[1] - M.PC.x[0]) / cell);
    roMap(N + ' &times; ' + N + ' cells of ' + TUD.fmt(cell, 2) + ' m');
    const rad = (c) => { const o = START.find((s) => s.cls === c); return M.objRadius(o.l, o.w, cellSize(), mo, minR); };
    if (ch === 'all') roC('<i>r</i> = ' + CLS.map((c) => rad(c).r + ' (' + c + ')').join(', ') + ' cells');
    else { const R = rad(ch); roC(TUD.cap(ch) + ' ' + TUD.fmt(R.L, 1) + ' &times; ' + TUD.fmt(R.W, 1) + ' cells, <i>r</i> = max(' + minR + ', &lfloor;' + TUD.fmt(R.raw, 2) + '&rfloor;) = ' + R.r); }
    const nObj = objs.filter((o) => sel(o.cls)).length;
    roPk(peaks.length + ' for ' + nObj + ' object' + (nObj === 1 ? '' : 's'));
    if (hovCell && hovCell[0] >= 0 && hovCell[1] >= 0 && hovCell[0] < n && hovCell[1] < n) {
      const [i, j] = hovCell, isPk = peaks.some((p) => p[0] === i && p[1] === j);
      roCell('Target ' + TUD.fmt(valAt(tg.H, i, j), 3) + ', prediction ' + TUD.fmt(valAt(pred, i, j), 3) + (isPk ? ', peak' : ''));
    } else roCell('&ndash;');
  }
  TUD.onTheme.push(updateDom);

  function setAll(o) {
    sensor = o.sen || 'lidar'; sSen.set(sensor, true); method = o.pm || 'circle'; sPk.set(method, true); setCaption();
    if (!o.f) newGrid();
    if (o.ch) { ch = o.ch; sCh.set(ch, true); }
    if (o.f) { factor = o.f; sF.set(factor, true); newGrid(); }
    if (o.mo != null) { mo = o.mo; sMo.set(mo, true); }
    if (o.minR != null) { minR = o.minR; sR.set(minR, true); }
    if (o.sigma != null) { sigma = o.sigma; sN.set(sigma, true); }
    if (o.thr != null) { thr = o.thr; sT.set(thr, true); }
    objs = START.map((s) => Object.assign({}, s));
    if (o.pedGap != null) objs[3].y = +(objs[2].y - o.pedGap).toFixed(2);
    update(); (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'The final assignment uses 0.16 m pillars for lidar and 0.32 m pillars for radar, both with <code>out_size_factor</code> 2, over a 51.2 m &times; 51.2 m range. Compute the size of the heatmap for each sensor, and how many cells a 4.5 m &times; 1.8 m car covers.',
      a: 'Lidar: cells of 0.16 &times; 2 = 0.32 m, heatmap 51.2/0.32 = 160 &times; 160, car 14.1 &times; 5.6 cells. Radar: cells of 0.64 m, heatmap 80 &times; 80, car 7.0 &times; 2.8 cells.',
      show: () => setAll({ sen: 'radar', ch: 'car', f: 2, mo: 0.1, minR: 2, flash: [sSen] }) },
    { q: 'Why does CenterPoint train its heatmap with a Gaussian around each object center instead of a single positive cell?',
      a: 'A peak one cell next to the true center still gives a good box, so it should not be punished like background. The penalty-reduced focal loss (CornerNet, CenterNet) weights a negative cell by (1 &minus; <i>Y</i>)<sup>4</sup>, with <i>Y</i> the Gaussian target, so near misses cost little. With a single positive cell, the loss would push down cells that are almost correct as hard negatives.',
      show: () => setAll({ ch: 'pedestrian', f: 2, mo: 0.1, minR: 2 }) },
    { q: 'CenterNet extracts detections from the heatmap with a 3 &times; 3 max pool; the final assignment instead takes the top-scoring cells and applies circle NMS. Explain both, and give one advantage of circle NMS for a bird&rsquo;s-eye-view grid.',
      a: 'Max pool: a cell is a detection if it is the maximum of its 3 &times; 3 neighborhood and above the score threshold, so the suppression range is one cell for every class. Top-K + circle NMS: the K highest cells (350 per class) are decoded to metric centers and, in score order, a center within a class-specific distance of a kept one is removed. Advantage: the distance is set in meters per class (about 2 m for cars, 0.55 m for pedestrians), independent of the grid resolution.',
      show: () => setAll({ ch: 'all', f: 2, mo: 0.1, minR: 2, flash: [sPk] }) },
    { q: 'A team trains the final-assignment radar model (0.32 m pillars, <code>out_size_factor</code> 2) and notices pedestrian detections in clusters about 0.64 m apart. Explain this with the circle NMS setting for pedestrians (0.3), and propose one fix.',
      a: 'Circle NMS suppresses a center only if its squared distance to a kept center is at most 0.3 m&sup2;, i.e. within 0.55 m. Neighboring cells are 0.64 m apart (0.41 m&sup2;), so a neighboring cell above the score threshold is never suppressed. Fixes: raise the pedestrian threshold above 0.41 (e.g. 0.5), raise the score threshold, or use a finer heatmap (<code>out_size_factor</code> 1).',
      show: () => setAll({ sen: 'radar', ch: 'pedestrian', f: 2, mo: 0.1, minR: 2, sigma: 0.1, thr: 0.1, flash: [sSen] }) },
    { q: 'In the figure, the Gaussian support of the pedestrian target covers 5 &times; 5 cells at <code>out_size_factor</code> 2 and still 5 &times; 5 cells at factor 4. Why?',
      a: 'The Gaussian radius of a 0.8 m &times; 0.6 m pedestrian is below one cell at both resolutions (0.93 cells at 0.32 m, 0.47 at 0.64 m), so <code>min_radius</code> = 2 sets <i>r</i> = 2 in both cases: 2<i>r</i> + 1 = 5 cells. In meters the target doubles, from 1.6 m to 3.2 m.',
      show: () => setAll({ ch: 'pedestrian', f: 4, mo: 0.1, minR: 2, flash: [sF] }) },
    { deeper: true, q: 'For <i>r</i> = 2, compute the target <i>Y</i> of a cell next to the center and its weight (1 &minus; <i>Y</i>)<sup>4</sup> in the penalty-reduced focal loss.',
      a: '&sigma; = (2<i>r</i> + 1)/6 = 0.83 cells, <i>Y</i> = exp(&minus;1/(2 &middot; 0.83&sup2;)) = 0.49, weight 0.51<sup>4</sup> = 0.07: a wrong peak there costs about 7% of a background error (Law and Deng, 2018; Zhou et al., 2019; Yin et al., 2021).' },
    { deeper: true, q: 'Which change reduces the radius of the lidar car target at <code>out_size_factor</code> 2: (a) <code>gaussian_overlap</code> 0.1 &rarr; 0.7, (b) <code>out_size_factor</code> 2 &rarr; 1, (c) <code>min_radius</code> 2 &rarr; 3?',
      a: '(a) only: the smallest root drops from 3.72 to 2.23 cells, so <i>r</i> goes from 3 to 2. A higher required overlap tolerates a smaller center displacement. (b) increases the radius to 7 cells (1.12 m instead of 0.96 m), and (c) leaves it at max(3, 3) = 3.',
      show: () => setAll({ ch: 'car', f: 2, mo: 0.7, minR: 2, flash: [sMo] }) },
  ]);

  newGrid(); update();
})();
