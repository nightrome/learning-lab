/* Projecting lidar into the image: BEV scene with the camera frustum, projected points, and the pixel shift caused by calibration errors.
   Maths and scene in camera-projection-math.js. */
(function () {
  const C = TUD.col, M = CamMath, D2R = Math.PI / 180, IMG = M.IMG;
  const P = TUD.page({
    course: 'ro47020', id: 'camera-projection',
    goal: 'Project lidar points into an image with the intrinsic and extrinsic calibration, and estimate how a calibration error or a time offset between the sensors shifts the points as a function of depth.',
  });

  /* scan once; flat arrays for fast projection */
  const PTS = M.scan(0.3), N = PTS.length;
  const PX = new Float32Array(N), PY = new Float32Array(N), PZ = new Float32Array(N);
  const GND = new Uint8Array(N);
  PTS.forEach((p, i) => { PX[i] = p.x; PY[i] = p.y; PZ[i] = p.z; GND[i] = p.id === -2 ? 1 : 0; });
  const U = new Float32Array(N), V = new Float32Array(N), ZC = new Float32Array(N), VIS = new Uint8Array(N);

  let err = 'yaw', f = 721, h = 1.65, dpsi = 0.5, dt = 0.1, tau = 50, keepBehind = false, hov = -1;
  const disp = { f, h, dpsi: dpsi * D2R, dt: 0, tau: 0 };
  const target = () => ({ f, h, dpsi: err === 'yaw' ? dpsi * D2R : 0, dt: err === 'lateral' ? dt : 0, tau: err === 'time' ? tau / 1000 : 0 });

  /* ---------- controls ---------- */
  const sE = P.seg({ name: 'error', tip: 'Calibration error of the extrinsics (yaw, lateral), or time offset between the lidar and the camera capture.', value: err,
    options: [{ v: 'none', label: 'none' }, { v: 'yaw', label: 'yaw' }, { v: 'lateral', label: 'lateral' }, { v: 'time', label: 'time' }], onPick: (v) => { err = v; update(); } });
  P.sep();
  const sF = P.slider({ sym: '<i>f</i>', name: 'focal length', tip: 'In pixels; KITTI uses about 721 px for 1242 &times; 375 images.', min: 400, max: 1400, value: f, fmt: (v) => v + ' px', onInput: (v) => { f = v; update(); } });
  const sH = P.slider({ sym: '<i>h</i>', name: 'camera height', tip: 'Height of the camera above the ground; the lidar is at 1.73 m.', min: 1, max: 2.5, step: 0.05, value: h, fmt: (v) => v.toFixed(2) + ' m', onInput: (v) => { h = v; update(); } });
  const sPsi = P.slider({ sym: '&delta;&psi;', name: 'yaw error', tip: 'Rotation error of the extrinsics about the vertical axis.', min: -2, max: 2, step: 0.05, value: dpsi, fmt: (v) => v.toFixed(2) + '&deg;',
    onInput: (v) => { dpsi = v; if (err !== 'yaw') { err = 'yaw'; sE.set('yaw', true); } update(); } });
  const sT = P.slider({ sym: '&delta;<i>t</i>', name: 'lateral error', tip: 'Translation error of the extrinsics along the camera <i>X</i> axis.', min: -0.5, max: 0.5, step: 0.01, value: dt, fmt: (v) => v.toFixed(2) + ' m',
    onInput: (v) => { dt = v; if (err !== 'lateral') { err = 'lateral'; sE.set('lateral', true); } update(); } });
  const sTau = P.slider({ sym: '&Delta;<i>t</i>', name: 'time offset', tip: 'The camera captures &Delta;<i>t</i> after the lidar; moving objects have moved. Ego vehicle at rest.', min: 0, max: 100, step: 5, value: tau, fmt: (v) => v + ' ms',
    onInput: (v) => { tau = v; if (err !== 'time') { err = 'time'; sE.set('time', true); } update(); } });
  P.sep();
  const tB = P.toggle({ name: 'keep points with <i>Z</i> &le; 0', tip: 'Projects points behind the camera as well, without the depth test.', value: false, onChange: (v) => { keepBehind = v; update(); } });

  /* ---------- projection of all points with the displayed parameters ---------- */
  function project() {
    const cal = { h: disp.h, dpsi: disp.dpsi, dt: disp.dt }, c = Math.cos(cal.dpsi), s = Math.sin(cal.dpsi), ff = disp.f;
    for (let i = 0; i < N; i++) {
      const x = c * PX[i] - s * PY[i], y = s * PX[i] + c * PY[i];
      const X = -y + cal.dt, Y = cal.h - PZ[i], Z = x;
      ZC[i] = Z; VIS[i] = 0;
      if (Z === 0) continue;
      const u = IMG.cu + ff * X / Z, v = IMG.cv + ff * Y / Z;
      U[i] = u; V[i] = v;
      if (u >= 0 && u < IMG.w && v >= 0 && v < IMG.h) VIS[i] = Z > 0 ? 1 : 2;
    }
  }

  /* depth colors: q (near) to accent (far), 5 m to 60 m */
  let LUT = [];
  const rgb = (hex) => { const n = parseInt(hex.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function makeLut() { const a = rgb(C.q), b = rgb(C.accent); LUT = []; for (let k = 0; k < 64; k++) { const t = k / 63; LUT.push('rgb(' + a.map((v, j) => Math.round(v + (b[j] - v) * t)).join(',') + ')'); } }
  const depthCol = (Z) => LUT[Math.round(TUD.clamp((Z - 5) / 55, 0, 1) * 63)];

  /* ---------- figure ---------- */
  const BR = { x: 10, y: 34, w: 250, h: 416 }, BO = { x: [-10, 60], y: [-21, 21], grid: 10 };
  const IX = 282, IY = 42, IS = 0.56, AR = { x: 330, y: 304, w: 590, h: 106 };
  let cache = null;
  function bevCache(T) {
    const off = document.createElement('canvas'); off.width = BR.w * 2; off.height = BR.h * 2;
    const og = off.getContext('2d'); og.scale(2, 2); og.translate(-BR.x, -BR.y); og.fillStyle = TUD.a(C.ink2, 0.45);
    for (let i = 0; i < N; i++) { const [x, y] = T.P(PX[i], PY[i]); if (x >= BR.x && x < BR.x + BR.w && y >= BR.y && y < BR.y + BR.h) og.fillRect(x - 0.5, y - 0.5, 1, 1); }
    return off;
  }
  function frustum(g, T, ff, psi, y0, col, dash) {
    const half = [IMG.cu / ff, -(IMG.w - IMG.cu) / ff];
    g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash(dash);
    half.forEach((tq) => {
      const a = Math.atan(tq) - psi, [x0, yy0] = T.P(0, y0), [x1, y1] = T.P(75 * Math.cos(a), y0 + 75 * Math.sin(a));
      g.beginPath(); g.moveTo(x0, yy0); g.lineTo(x1, y1); g.stroke();
    });
    g.setLineDash([]);
  }

  const view = P.canvas(1000, 460, (g) => {
    /* legend and depth color bar */
    const errOn = disp.dpsi !== 0 || disp.dt !== 0;
    TUD.legend(g, 16, 16, [{ label: 'ground-truth box', color: C.good, kind: 'box' }, { label: 'true frustum', color: C.ink2, kind: 'dash' }]
      .concat(errOn ? [{ label: 'frustum with error', color: C.neg, kind: 'dash' }] : []).concat(err === 'time' ? [{ label: 'velocity (1 s)', color: C.hi, kind: 'line' }] : [])
      .concat(keepBehind ? [{ label: 'point with Z ≤ 0', color: C.neg, kind: 'dot' }] : []));
    const gx = 830; TUD.label(g, 'depth', gx - 6, 16, { align: 'right' });
    for (let k = 0; k < 64; k++) { g.fillStyle = LUT[k]; g.fillRect(gx + k * 1.6, 11, 1.7, 10); }
    TUD.label(g, '5', gx, 29, { align: 'center', size: 11, mono: true }); TUD.label(g, '60 m', gx + 102, 29, { align: 'center', size: 11, mono: true });

    /* bird's-eye view: all points (gray), points that reach the image (depth color), boxes, frustums */
    let T = TUD.bev(null, BR, BO);
    if (!cache) cache = bevCache(T);
    g.drawImage(cache, BR.x, BR.y, BR.w, BR.h);
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    for (let pass = 1; pass >= 0; pass--) {
      g.globalAlpha = pass ? 0.4 : 1;
      for (let i = 0; i < N; i++) { if (VIS[i] !== 1 || GND[i] !== pass) continue; const [x, y] = T.P(PX[i], PY[i]); g.fillStyle = depthCol(ZC[i]); g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6); }
    }
    g.globalAlpha = 1;
    g.restore();
    g.fillStyle = TUD.a(C.bg, 0.85); g.fillRect(BR.x + 4, BR.y + BR.h - 23, 104, 22);
    T = TUD.bev(g, BR, BO);
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    M.objects.forEach((b) => TUD.box(g, T, b, { color: C.good, width: 1.5 }));
    frustum(g, T, disp.f, 0, 0, C.ink2, [6, 4]);
    if (errOn) frustum(g, T, disp.f, disp.dpsi, disp.dt, C.neg, [3, 3]);
    if (err === 'time') M.objects.forEach((b) => { if (!b.v) return; const [x0, y0] = T.P(b.x, b.y), [x1, y1] = T.P(b.x + b.v * Math.cos(b.yaw), b.y + b.v * Math.sin(b.yaw)); TUD.arrow(g, x0, y0, x1, y1, C.hi, 1.5, 7); });
    if (hov >= 0) { const [x, y] = T.P(PX[hov], PY[hov]); g.strokeStyle = C.hi; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); }
    g.restore();

    /* image plane */
    const iw = IMG.w * IS, ih = IMG.h * IS;
    g.fillStyle = TUD.a(C.ink2, 0.07); g.fillRect(IX, IY, iw, ih);
    g.save(); g.beginPath(); g.rect(IX, IY, iw, ih); g.clip();
    for (let pass = 1; pass >= 0; pass--) {
      g.globalAlpha = pass ? 0.4 : 1;
      for (let i = 0; i < N; i++) {
        if (!VIS[i] || (VIS[i] === 2 && !keepBehind) || GND[i] !== pass) continue;
        g.fillStyle = VIS[i] === 2 ? C.neg : depthCol(ZC[i]); g.fillRect(IX + U[i] * IS - 0.8, IY + V[i] * IS - 0.8, 1.6, 1.6);
      }
    }
    g.globalAlpha = 1;
    M.objects.forEach((b) => { const bb = M.box2d(b, disp.f, disp.h, disp.tau); if (!bb) return; g.strokeStyle = C.good; g.lineWidth = 1.5; g.strokeRect(IX + bb[0] * IS, IY + bb[1] * IS, (bb[2] - bb[0]) * IS, (bb[3] - bb[1]) * IS); });
    if (hov >= 0) { g.strokeStyle = C.hi; g.lineWidth = 2; g.beginPath(); g.arc(IX + U[hov] * IS, IY + V[hov] * IS, 6, 0, 7); g.stroke(); }
    g.restore();
    g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(IX + 0.5, IY + 0.5, iw - 1, ih - 1);
    const cx = IX + IMG.cu * IS, cy = IY + IMG.cv * IS; g.strokeStyle = C.ink2; g.beginPath(); g.moveTo(cx - 5, cy); g.lineTo(cx + 5, cy); g.moveTo(cx, cy - 5); g.lineTo(cx, cy + 5); g.stroke();
    TUD.label(g, 'image, ' + IMG.w + ' × ' + IMG.h + ' px', IX, IY + ih + 13);
    TUD.label(g, '(u, v) = (0, 0)', IX + iw, IY + ih + 13, { align: 'right', size: 11, mono: true });

    /* pixel shift versus depth for the three errors (current magnitudes); the active one highlighted.
       Yaw: a band from the principal point (lower line) to the image edge (upper line), the same at every depth. */
    const ax = TUD.axes(g, AR, { x: [0, 80], y: [0, 40], xticks: [0, 10, 20, 30, 40, 50, 60, 70, 80], yticks: [0, 10, 20, 30, 40], xlabel: 'depth Z (m)', ylabel: 'pixel shift (px)' });
    const zs = []; for (let z = 1; z <= 80; z += 0.5) zs.push(z);
    const yc = M.shift('yaw', disp.f, dpsi * D2R, 0, 1), ye = M.shiftYawEdge(disp.f, dpsi * D2R);
    const curves = [{ k: 'yaw', ys: zs.map(() => yc) }, { k: 'lateral', ys: zs.map((z) => M.shift('lateral', disp.f, 0, dt, z)) },
      { k: 'time', ys: zs.map((z) => M.shift('time', disp.f, 0, 0, z, tau / 1000)) }];
    [10, 50].forEach((z) => TUD.refLine(g, ax, z, { vertical: true }));
    const yon = err === 'yaw', Yc = ax.Y(Math.min(40, yc)), Ye = ax.Y(Math.min(40, ye));
    g.fillStyle = TUD.a(yon ? C.hi : C.ink2, yon ? 0.16 : 0.07); g.fillRect(AR.x + 1, Ye, AR.w - 1, Yc - Ye);
    TUD.plotLine(g, ax, [0, 80], [ye, ye], { color: yon ? C.hi : C.ink2, width: 1, dash: [2, 3] });
    const labs = curves.map((c, j) => ({ j, y: ax.Y(Math.min(39, j === 0 ? (yc + ye) / 2 : c.ys[c.ys.length - 1])) })).sort((p, q) => p.y - q.y);
    for (let i = labs.length - 2; i >= 0; i--) if (labs[i + 1].y - labs[i].y < 13) labs[i].y = labs[i + 1].y - 13;
    curves.forEach((c, j) => {
      const on = c.k === err;
      TUD.plotLine(g, ax, zs, c.ys, { color: on ? C.hi : C.ink2, width: on ? 2.5 : 1.5, dash: on ? [] : [5, 4] });
      TUD.label(g, c.k, ax.X(80) + 6, labs.find((l) => l.j === j).y, { color: on ? C.hi : C.ink2 });
    });
    if (yon) TUD.label(g, 'from principal point (lower) to image edge (upper)', ax.X(79), Ye - 9, { size: 11, color: C.hi, align: 'right' });
    if (err !== 'none') [10, 50].forEach((z) => { const v = M.shift(err, disp.f, dpsi * D2R, dt, z, tau / 1000); if (v <= 40) { g.fillStyle = C.hi; g.beginPath(); g.arc(ax.X(z), ax.Y(v), 4.5, 0, 7); g.fill(); } });
  }, { caption: 'bird’s-eye view, image plane and pixel shift versus depth', label: 'Bird’s-eye view of the lidar scan with the camera frustum, the projected points in the image, and the pixel shift caused by the calibration error' });

  /* hover in the image: inspect the nearest projected point */
  TUD.drag(view, {
    hover: (x, y) => {
      let best = -1, bd = 36;
      if (x != null && x >= IX && x <= IX + IMG.w * IS && y >= IY && y <= IY + IMG.h * IS) {
        for (let i = 0; i < N; i++) { if (VIS[i] !== 1 && !(VIS[i] === 2 && keepBehind)) continue; const dx = IX + U[i] * IS - x, dy = IY + V[i] * IS - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
      }
      if (best !== hov) { hov = best; updateDom(); view.redraw(); }
    },
  });

  /* ---------- readouts ---------- */
  const roK = P.readout('<i>K</i>');
  const ro10 = P.readout('pixel shift at 10 m');
  const ro50 = P.readout('pixel shift at 50 m');
  const roM = P.readout('error at 50 m');
  const roPt = P.readout('point');
  const f2 = (v) => TUD.fmt(v, 2), sg = (v, d) => (v < 0 ? '&minus;' : '') + TUD.fmt(Math.abs(v), d);
  function updateDom() {
    roK('[' + f + ' 0 ' + IMG.cu + '; 0 ' + f + ' ' + IMG.cv + '; 0 0 1]');
    const p = dpsi * D2R;
    const ta = tau / 1000, sh = (z) => (err === 'yaw' ? f2(M.shift('yaw', f, p, 0, z)) + ' to ' + f2(M.shiftYawEdge(f, p)) : f2(M.shift(err, f, p, dt, z, ta))) + ' px';
    const note = err === 'time' ? ' (crossing at ' + M.VREF + ' m/s)' : '';
    ro10(sh(10)); ro50(sh(50)); roM(f2(M.metric(err, p, dt, 50, ta)) + ' m' + note);
    roPt(hov < 0 ? '&ndash;' : '(' + sg(PX[hov], 1) + ', ' + sg(PY[hov], 1) + ', ' + sg(PZ[hov], 1) + ') m &rarr; <i>Z</i> = ' + sg(ZC[hov], 1) + ' m, (' + TUD.fmt(U[hov], 0) + ', ' + TUD.fmt(V[hov], 0) + ') px');
  }

  const run = TUD.loop((dt2) => {
    const k = TUD.reduceMotion ? 1 : 1 - Math.exp(-10 * dt2), t = target();
    let moving = false;
    ['f', 'h', 'dpsi', 'dt', 'tau'].forEach((key) => { const d = t[key] - disp[key], eps = key === 'f' ? 0.05 : 1e-5; if (Math.abs(d) > eps) { disp[key] += d * k; moving = true; } else disp[key] = t[key]; });
    project(); view.redraw();
    return moving;
  });
  function update() { updateDom(); run.start(); }
  TUD.onTheme.push(() => { makeLut(); cache = null; updateDom(); });

  function setup(o) {
    err = o.err; sE.set(err, true);
    f = o.f || 721; sF.set(f, true); h = 1.65; sH.set(h, true);
    if (o.dpsi != null) { dpsi = o.dpsi; sPsi.set(dpsi, true); }
    if (o.dt != null) { dt = o.dt; sT.set(dt, true); }
    if (o.tau != null) { tau = o.tau; sTau.set(tau, true); }
    keepBehind = !!o.behind; tB.set(keepBehind, true); hov = -1;
    (o.flash || []).forEach((c) => c.flash()); update();
  }

  P.questions([
    { q: 'A camera has <i>f</i> = 800 px and principal point (<i>c<sub>u</sub></i>, <i>c<sub>v</sub></i>) = (640, 360). A lidar point, transformed into the camera frame, has coordinates (<i>X</i>, <i>Y</i>, <i>Z</i>) = (3, 1.2, 15) m. Compute its pixel coordinates (<i>u</i>, <i>v</i>).',
      a: '<span class="math">u = c<sub>u</sub> + f X/Z</span> = 640 + 800 &middot; 3/15 = 800, and <span class="math">v = c<sub>v</sub> + f Y/Z</span> = 360 + 800 &middot; 1.2/15 = 424. In matrix form, <span class="math">(u, v, 1)<sup>T</sup> &sim; K (X, Y, Z)<sup>T</sup></span>, after the extrinsics have mapped the lidar point into the camera frame.' },
    { q: 'In the figure, a 0.5&deg; yaw error of the extrinsics shifts the projected points by about the same number of pixels at 10 m and at 50 m, while a 0.1 m lateral error mostly shifts nearby points. Why? Which of the two errors matters more for distant objects?',
      a: 'A rotation turns every viewing ray by the same angle, so the shift does not depend on the depth: about <span class="math">f tan &delta;&psi;</span> = 721 &middot; tan 0.5&deg; = 6.3 px near the principal point, up to about 11 px at the left and right image edges. A translation moves the camera center, and the shift <span class="math">f &delta;t / Z</span> falls with depth (7.2 px at 10 m, 1.4 px at 50 m). In meters the rotation error grows with depth (0.44 m at 50 m) while the translation error stays 0.1 m, so the rotation error dominates for distant objects.',
      show: () => setup({ err: 'yaw', dpsi: 0.5, dt: 0.1, flash: [sPsi] }) },
    { q: 'A team trains a PointPainting model, which gives every lidar point the semantic scores of the pixel it projects to. After the camera was remounted, the detection of pedestrians beyond about 30 m becomes much worse, while cars and nearby pedestrians are still detected well. Give a likely cause and explain why distant pedestrians suffer first.',
      a: 'A small rotation error in the extrinsics after remounting. It shifts the projected points by a roughly constant number of pixels, while a 0.5 m wide pedestrian at 40 m spans only 721 &middot; 0.5/40 = 9 px (<i>f</i> = 721 px); once the shift exceeds that (above about 0.7&deg;), its points take the scores of the background. Cars and nearby objects are wide enough in the image to keep most of their points. Fix: recalibrate, and check by overlaying the projected points on the image.',
      show: () => setup({ err: 'yaw', dpsi: 1, flash: [sPsi] }) },
    { q: 'On a test vehicle, the lidar and the camera are not synchronized, so an image can be taken up to 50 ms after the lidar scan it is fused with. The vehicle stands still. Which points get wrong image features, how far off is a cyclist crossing at 6 m/s at 15 m depth (<i>f</i> = 721 px), and how can the problem be avoided?',
      a: 'Only points on moving objects: static scene parts do not move between the two captures. The cyclist moves 6 &middot; 0.05 = 0.3 m, which shifts it by 721 &middot; 0.3/15 = 14 px in the image, about a sixth of its 1.8 m length (87 px). Avoid it by triggering the camera from the lidar so the capture times match (KITTI triggers the cameras when the lidar faces forward). When the ego vehicle moves, all points shift as well; that part can be compensated with the vehicle&rsquo;s odometry, the motion of other objects cannot.',
      show: () => setup({ err: 'time', tau: 50, flash: [sTau] }) },
    { q: 'True or false: when lidar points are projected into an image, the depth test <i>Z</i> &gt; 0 can be skipped, because points behind the camera fall outside the image anyway. Justify in one or two sentences.',
      a: 'False. Dividing by a negative <i>Z</i> flips the signs of <i>X</i>/<i>Z</i> and <i>Y</i>/<i>Z</i>, so a point behind the camera lands at the point reflection through the principal point, often inside the image (ground points behind the car end up above the horizon), and points with <i>Z</i> near 0 go to arbitrarily large coordinates. The depth test must come before the division.',
      show: () => setup({ err: 'none', behind: true, flash: [tB] }) },
    { deeper: true, q: 'Show that a yaw error &delta;&psi; shifts a point seen at viewing angle &alpha; from the optical axis by about <span class="math">f &delta;&psi; / cos<sup>2</sup>&alpha;</span> pixels, and evaluate it at the edge of a 1242 px wide image with <i>f</i> = 721 px and <i>c<sub>u</sub></i> = 621 px.',
      a: 'The column is <span class="math">u = c<sub>u</sub> + f tan &alpha;</span>, so <span class="math">du/d&alpha; = f / cos<sup>2</sup>&alpha;</span> and a small rotation shifts it by <span class="math">f &delta;&psi; / cos<sup>2</sup>&alpha;</span>. At the edge, tan&nbsp;&alpha; = 621/721, &alpha; = 40.7&deg; and cos<sup>2</sup>&alpha; = 0.574, so 0.5&deg; gives 6.29/0.574 = 11.0 px instead of 6.3 px at the principal point. The shift still does not depend on the depth.',
      show: () => setup({ err: 'yaw', dpsi: 0.5, flash: [sPsi] }) },
    { deeper: true, q: 'Below which depth does a 0.10 m lateral error shift points near the principal point more than a 0.5&deg; yaw error?',
      a: 'The shifts are equal where <span class="math">f &delta;t / Z = f tan &delta;&psi;</span>, at <i>Z</i> = 0.10/tan 0.5&deg; = 0.10/0.00873 = 11.5 m, independent of <i>f</i>. Closer than that, the translation error dominates.',
      show: () => setup({ err: 'lateral', dt: 0.1, flash: [sT] }) },
  ]);

  makeLut(); project(); update();
})();
