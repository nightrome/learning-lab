/* PointPillars: grouping a lidar or radar scan into pillars with caps on points per pillar and pillars per scan. Maths in pillars-math.js. */
(function () {
  const C = TUD.col, M = PillarMath;
  const P = TUD.page({
    course: 'ro47020', id: 'pillars',
    goal: 'Explain how PointPillars turns a point cloud into a pseudo-image, and how the pillar size and the maximum number of points per pillar trade resolution, memory and information loss.',
  });

  let key = 'lidar', pr = M.PRESETS[key], R = pr.range, sc = M.scanFor(key);
  let size = pr.size, Nmax = pr.N, Pmax = pr.P, res = null, hov = null, zc = [7.5, 0.4], dragZ = false;
  const BR = { x: 8, y: 34, w: 520, h: 422 }, IR = { x: 552, y: 34, w: 436, h: 248 }, HR = { x: 600, y: 324, w: 380, h: 94 }, ZS = 32;
  const zoomWin = () => { const hx = IR.h / ZS / 2, hy = IR.w / ZS / 2; return { x: [zc[0] - hx, zc[0] + hx], y: [zc[1] - hy, zc[1] + hy] }; };
  const full = (g) => TUD.bev(g, BR, { x: R.x, y: R.y, grid: 10 });
  const fmtInt = (v) => v.toLocaleString('en-US');
  const CAP = { lidar: 'simulated 64-beam lidar scan on the pillar grid, zoom near the sensor, and points per pillar',
    radar: 'simulated radar scan on the pillar grid, zoom near the sensor, and points per pillar' };

  /* ---------- controls ---------- */
  const sPre = P.seg({ name: 'configuration', tip: 'Final-assignment lidar and radar models (CenterPoint with a pillar encoder), or PointPillars on KITTI (Lang et al., 2019).', value: key,
    options: [{ v: 'lidar', label: 'FA lidar' }, { v: 'radar', label: 'FA radar' }, { v: 'kitti', label: 'KITTI' }],
    onPick: (v) => setAll({ preset: v }) });
  P.sep();
  const sSize = P.slider({ name: 'pillar size', tip: 'Edge length of a square pillar in the ground plane.', min: 0.08, max: 0.64, step: 0.04, value: size,
    fmt: (v) => TUD.fmt(v, 2) + ' m', onInput: (v) => { size = v; update(); } });
  const sN = P.slider({ sym: '<i>N</i>', name: 'max points per pillar', tip: '<code>max_num_points</code>: further points of a full pillar are dropped.', min: 1, max: 100, step: 1, value: Nmax,
    onInput: (v) => { Nmax = v; update(); } });
  const sP = P.slider({ sym: '<i>P</i>', name: 'max pillars', tip: '<code>max_voxels</code> at inference; pillars beyond this number are dropped. Training uses 16,000 (lidar) and 8,000 (radar) in the final assignment.', min: 1000, max: 40000, step: 1000, value: Pmax,
    fmt: fmtInt, onInput: (v) => { Pmax = v; update(); } });

  /* ---------- point image of the full grid (rebuilt when the grouping changes) ---------- */
  const off = document.createElement('canvas'), SC = 2;
  off.width = BR.w * SC; off.height = BR.h * SC;
  const rgb = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function rebuild() {
    const T = full(null), W = off.width, H = off.height, img = new ImageData(W, H), kept = new Uint16Array(W * H), drop = new Uint8Array(W * H);
    const rad = pr.sensor === 'radar' ? 2 : 1;   // radar points are few: draw them larger
    for (let i = 0; i < sc.n; i++) {
      const [px, py] = T.P(sc.x[i], sc.y[i]), u = Math.floor((px - BR.x) * SC), v = Math.floor((py - BR.y) * SC);
      for (let du = -rad + 1; du <= rad; du++) for (let dv = -rad + 1; dv <= rad; dv++) {
        const uu = u + du, vv = v + dv; if (uu < 0 || vv < 0 || uu >= W || vv >= H) continue;
        const k = vv * W + uu; if (res.state[i]) drop[k] = 1; else kept[k]++;
      }
    }
    const a = rgb(C.accent), b = rgb(C.neg), d = img.data;
    for (let k = 0; k < W * H; k++) {
      if (drop[k]) { d[4 * k] = b[0]; d[4 * k + 1] = b[1]; d[4 * k + 2] = b[2]; d[4 * k + 3] = 255; }
      else if (kept[k]) { d[4 * k] = a[0]; d[4 * k + 1] = a[1]; d[4 * k + 2] = a[2]; d[4 * k + 3] = Math.min(255, 150 + 40 * kept[k]); }
    }
    off.getContext('2d').putImageData(img, 0, 0);
  }

  /* ---------- figure ---------- */
  const binPos = (n) => { if (n <= 1) return 0; const k = Math.ceil(Math.log2(n) - 1e-9); return k - 0.5 + (n - Math.pow(2, k - 1)) / Math.pow(2, k - 1); };
  const view = P.canvas(1000, 460, (g) => {
    TUD.legend(g, 12, 16, [{ label: 'kept point', color: C.accent, kind: 'dot' }, { label: 'dropped point', color: C.neg, kind: 'dot' }]
      .concat(pr.fov < 90 ? [{ label: 'camera field of view', color: C.ink2, kind: 'dash' }] : [], [{ label: 'zoom window', color: C.hi }]));
    /* full grid */
    const T = full(g);
    g.drawImage(off, BR.x, BR.y, BR.w, BR.h);
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    if (pr.fov < 90) {
      const [ox, oy] = T.P(0, 0), [lx, ly] = T.P(R.y[1], R.y[1]), [rx, ry] = T.P(-R.y[0], R.y[0]);
      g.strokeStyle = C.ink2; g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(ox, oy); g.lineTo(lx, ly); g.moveTo(ox, oy); g.lineTo(rx, ry); g.stroke(); g.setLineDash([]);
    }
    const z = zoomWin(), [zx0, zy0] = T.P(z.x[1], z.y[1]), [zx1, zy1] = T.P(z.x[0], z.y[0]);
    g.strokeStyle = C.hi; g.lineWidth = dragZ ? 2.5 : 1.5; g.strokeRect(zx0, zy0, zx1 - zx0, zy1 - zy0);
    g.restore();

    /* zoom inset: pillars and individual points */
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(540.5, 30); g.lineTo(540.5, 456); g.stroke();
    const Z = TUD.bev(g, IR, { x: z.x, y: z.y, grid: 1, ego: false });
    g.save(); g.beginPath(); g.rect(IR.x, IR.y, IR.w, IR.h); g.clip();
    const ny = res.ny, cs = size * Z.s;
    const i0 = Math.max(0, Math.floor((z.x[0] - R.x[0]) / size)), i1 = Math.min(res.nx - 1, Math.floor((z.x[1] - R.x[0]) / size));
    const j0 = Math.max(0, Math.floor((z.y[0] - R.y[0]) / size)), j1 = Math.min(ny - 1, Math.floor((z.y[1] - R.y[0]) / size));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = i * ny + j, n = res.count[c]; if (!n) continue;
      const [px, py] = Z.P(R.x[0] + (i + 1) * size, R.y[0] + (j + 1) * size);
      g.fillStyle = res.slot[c] < 0 ? TUD.a(C.neg, 0.32) : n > Nmax ? TUD.a(C.neg, 0.16) : TUD.a(C.accent, 0.14);
      g.fillRect(px, py, cs, cs);
    }
    if (cs >= 4) {
      g.strokeStyle = TUD.a(C.ink2, 0.13); g.lineWidth = 1; g.beginPath();
      for (let i = i0; i <= i1 + 1; i++) { const [, py] = Z.P(R.x[0] + i * size, 0); g.moveTo(IR.x, Math.round(py) + 0.5); g.lineTo(IR.x + IR.w, Math.round(py) + 0.5); }
      for (let j = j0; j <= j1 + 1; j++) { const [px] = Z.P(0, R.y[0] + j * size); g.moveTo(Math.round(px) + 0.5, IR.y); g.lineTo(Math.round(px) + 0.5, IR.y + IR.h); }
      g.stroke();
    }
    const ps = pr.sensor === 'radar' ? 2 : 1;
    [0, 1].forEach((dropped) => {
      g.beginPath();
      for (let i = 0; i < sc.n; i++) {
        if (!!res.state[i] !== !!dropped) continue;
        const x = sc.x[i], y = sc.y[i]; if (x < z.x[0] || x > z.x[1] || y < z.y[0] || y > z.y[1]) continue;
        const [px, py] = Z.P(x, y); g.rect(px - ps, py - ps, 2 * ps, 2 * ps);
      }
      g.fillStyle = dropped ? C.neg : C.accent; g.fill();
    });
    if (hov != null) {
      const i = Math.floor(hov / ny), j = hov % ny, [px, py] = Z.P(R.x[0] + (i + 1) * size, R.y[0] + (j + 1) * size);
      g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(px - 1, py - 1, cs + 2, cs + 2);
    }
    g.restore();

    /* histogram of points per non-empty pillar */
    const h = M.hist(res), top = Math.max(10, ...h);
    const ax = TUD.axes(g, HR, { x: [-0.5, 10.5], y: [1, Math.pow(10, Math.ceil(Math.log10(top * 1.5)))], ylog: true,
      xticks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], fx: (v) => (v === 10 ? '>512' : String(Math.pow(2, v))), xlabel: 'points per pillar', ylabel: 'non-empty pillars' });
    h.forEach((v, k) => {
      if (!v) return; const lo = k === 0 ? 0 : Math.pow(2, k - 1);
      g.fillStyle = lo >= Nmax ? C.neg : C.accent; const xa = ax.X(k - 0.38), xb = ax.X(k + 0.38), y = ax.Y(v);
      g.fillRect(xa, y, xb - xa, ax.Y(1) - y);
    });
    TUD.refLine(g, ax, binPos(Nmax), { vertical: true, label: 'N' });   // the value is on the slider
  }, { caption: CAP.lidar, label: 'Points on the bird’s-eye-view pillar grid with dropped points, a zoomed view and a histogram of points per pillar' });

  /* drag the zoom window on the full grid, hover pillars in the zoom */
  TUD.drag(view, {
    hit: (x, y) => (x >= BR.x && x <= BR.x + BR.w && y >= BR.y && y <= BR.y + BR.h ? 'z' : null),
    down(id, x, y) { dragZ = true; moveZoom(x, y); },
    move(id, x, y) { moveZoom(x, y); },
    up() { dragZ = false; view.redraw(); },
    hover(x, y) {
      let c = null;
      if (x != null && x >= IR.x && x <= IR.x + IR.w && y >= IR.y && y <= IR.y + IR.h) {
        const z = zoomWin(), Z = TUD.bev(null, IR, { x: z.x, y: z.y }), [wx, wy] = Z.inv(x, y);
        if (wx >= R.x[0] && wx < R.x[1] && wy >= R.y[0] && wy < R.y[1]) { c = M.cellOf(wx, wy, size, res.ny, R); if (!res.count[c]) c = null; }
      }
      if (c !== hov) { hov = c; updateDom(); view.redraw(); }
    },
  });
  function moveZoom(x, y) {
    const [wx, wy] = full(null).inv(x, y), hx = IR.h / ZS / 2, hy = IR.w / ZS / 2;
    zc = [TUD.clamp(wx, R.x[0] + hx - 1, R.x[1] - hx), TUD.clamp(wy, R.y[0] + hy, R.y[1] - hy)]; hov = null; view.redraw();
  }

  /* ---------- readouts ---------- */
  const roGrid = P.readout('grid'), roNE = P.readout('non-empty pillars'), roKept = P.readout('points kept');
  const roT = P.readout('<i>P</i> &times; <i>N</i> &times; <i>D</i>'), roPil = P.readout('pillar');
  function updateDom() {
    roGrid(res.nx + ' &times; ' + res.ny + ' = ' + fmtInt(res.cells) + ' cells');
    /* occupancy of the grid and share of single-point pillars in one readout */
    roNE(fmtInt(res.nonEmpty) + ' (' + TUD.fmt(100 * res.nonEmpty / res.cells, 2) + '% of the grid, ' + TUD.fmt(100 * res.single / Math.max(1, res.nonEmpty), 0) + '% with one point)' + (res.nonEmpty > Pmax ? ', ' + fmtInt(res.nonEmpty - Pmax) + ' without a slot' : ''));
    const k = sc.n - res.dropN - res.dropP;
    roKept(TUD.fmt(100 * k / sc.n, 1) + '% of ' + fmtInt(sc.n));
    roT(fmtInt(Pmax) + ' &times; ' + Nmax + ' &times; ' + pr.D + ' = ' + TUD.fmt(Pmax * Nmax * pr.D * 4 / 1e6, 1) + ' MB (float32)');
    if (hov != null) { const n = res.count[hov]; roPil(n + ' point' + (n === 1 ? '' : 's') + (res.slot[hov] < 0 ? ', no slot, all dropped' : n > Nmax ? ', ' + (n - Nmax) + ' dropped' : '')); }
    else roPil('&ndash;');
  }
  function update() { res = M.pillarize(sc, size, Nmax, Pmax, R); hov = null; rebuild(); updateDom(); view.redraw(); }
  TUD.onTheme.push(() => { rebuild(); view.redraw(); });

  function setAll(o) {
    if (o.preset) {
      key = o.preset; pr = M.PRESETS[key]; R = pr.range; sc = M.scanFor(key); sPre.set(key, true);
      size = pr.size; Nmax = pr.N; Pmax = pr.P;
      const cap = view.cv.parentNode.querySelector('.cap'); if (cap) cap.textContent = CAP[pr.sensor];
    }
    if (o.size) size = o.size;
    if (o.N) Nmax = o.N;
    if (o.P) Pmax = o.P;
    sSize.set(size, true); sN.set(Nmax, true); sP.set(Pmax, true);
    zc = (o.zc || [7.5, 0.4]).slice();
    update(); (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'The final-assignment lidar model uses 0.16 m pillars over <i>x</i> from 0 to 51.2 m and <i>y</i> from &minus;25.6 to 25.6 m. How many cells does the pillar grid have, and how much memory does the dense input tensor take for <i>P</i> = 16,000 pillars, <i>N</i> = 10 points and <i>D</i> = 9 features per point in float32?',
      a: '51.2/0.16 = 320, so 320 &times; 320 = 102,400 cells. Tensor: 16,000 &times; 10 &times; 9 &times; 4 B = 5.76 MB. (At inference the final assignment allows 40,000 pillars: 14.4 MB.)',
      show: () => setAll({ preset: 'lidar', P: 16000, flash: [sP] }) },
    { q: 'Why does PointPillars run its PointNet only on the non-empty pillars and then scatter the features back into a grid, instead of processing every cell of the grid?',
      a: 'Most cells are empty (more than 90% in the simulated lidar scan, more than 99% in the radar scan), so computing features for them wastes memory and time. The PointNet runs on a dense <i>P</i> &times; <i>N</i> &times; <i>D</i> tensor of occupied pillars; scattering the <i>C</i>-dimensional pillar features to their grid positions gives a <i>C</i> &times; <i>H</i> &times; <i>W</i> pseudo-image with zeros elsewhere, which a standard 2-D CNN can process.',
      show: () => setAll({ preset: 'lidar', flash: [sPre] }) },
    { q: 'A team copies the lidar settings (0.16 m pillars, at most <i>N</i> = 10 points per pillar) to the radar model of the final assignment. Explain why the cap of 10 points is irrelevant for radar, and give one reason to use larger pillars (0.32 m) for radar.',
      a: 'A radar scan has about 100 times fewer points than a lidar scan, so almost every non-empty pillar holds one point and the cap is never reached; it only sets the zero-padded size of the tensor (hence <i>N</i> = 5 in the radar configuration). Larger pillars reduce the grid to 160 &times; 160 cells (4&times; fewer, so a cheaper backbone) and collect more of the sparse points per pillar, while the coarse angular resolution of radar would not use a finer grid.',
      show: () => setAll({ preset: 'radar', flash: [sPre] }) },
    { q: 'True or false: permuting the points inside a pillar changes the pillar feature computed by the PointNet of PointPillars. Justify.',
      a: 'False. Each point passes through the same linear layer, BatchNorm and ReLU, and the pillar feature is the maximum over the points in every channel. The maximum is a symmetric function, so the order of the points does not matter (Qi et al., 2017).' },
    { q: 'In the figure, the points dropped by the cap on points per pillar lie almost all close to the sensor. Why?',
      a: 'The laser beams diverge in azimuth and elevation, so the density of points on a surface falls roughly with 1/<i>r</i><sup>2</sup>: near the sensor many points share one pillar and exceed <i>N</i>, far away a pillar holds only a few. In the simulated final-assignment lidar scan, about 80% of the dropped points lie within 10 m of the sensor. Nearby objects can afford this loss, because they keep many points per pillar.',
      show: () => setAll({ preset: 'lidar', zc: [7.5, 0.4], flash: [sN] }) },
    { deeper: true, q: 'Halve the pillar size from 0.32 m to 0.16 m for the KITTI configuration. By what factor do the number of grid cells and the number of non-empty pillars grow?',
      a: 'The grid grows from 216 &times; 248 = 53,568 to 432 &times; 496 = 214,272 cells, a factor 4, and so do the pseudo-image and the cost of the 2-D backbone. In the simulated scan the non-empty pillars grow only from 1,737 to 3,953 (2.3&times;): in the BEV the points lie along curves (ground rings, outlines of objects), so the occupied cells scale closer to 1/<i>s</i> than to 1/<i>s</i><sup>2</sup>.',
      show: () => setAll({ preset: 'kitti', size: 0.32, flash: [sSize] }) },
    { deeper: true, q: 'Which features per point does the pillar encoder of the final assignment use for lidar and for radar?',
      a: 'The raw features (lidar: <i>x</i>, <i>y</i>, <i>z</i>, intensity; radar: <i>x</i>, <i>y</i>, <i>z</i>, RCS, <i>v</i><sub>r</sub>, compensated <i>v</i><sub>r</sub>, time) plus the offsets <i>x</i><sub>c</sub>, <i>y</i><sub>c</sub>, <i>z</i><sub>c</sub> to the mean of the points in the pillar and the offsets <i>x</i><sub>p</sub>, <i>y</i><sub>p</sub> to the pillar center: 4 + 5 = 9 for lidar and 7 + 5 = 12 for radar, as in PointPillars (Lang et al., 2019).' },
  ]);

  update();
})();
