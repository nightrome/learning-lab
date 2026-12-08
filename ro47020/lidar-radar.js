/* Lidar and radar point density: a car at a given range, the lidar rays and returns, radar cells with Doppler, and counts versus range.
   Maths in lidar-radar-math.js. */
(function () {
  const C = TUD.col, M = LRMath, D2R = Math.PI / 180;
  const P = TUD.page({
    course: 'ro47020', id: 'lidar-radar',
    goal: 'Estimate how many lidar and radar points fall on a car as a function of range and angular resolution, and explain what the radar Doppler velocity measures with and without ego-motion compensation.',
  });

  const st = { r: 20, psi: 30, v: 10, ve: 10, daz: 0.2, nb: 64, fov: 26.8, rdaz: 2 };
  let dop = 'measured';
  const disp = { r: st.r, psi: st.psi };
  const RS = []; for (let k = 0; k <= 48; k++) RS.push(5 * Math.pow(20, k / 48));
  let sweep = [], cur = null;
  const lid = () => ({ daz: st.daz, nb: st.nb, fov: st.fov }), rad = () => ({ daz: st.rdaz, v: st.v });

  /* ---------- controls ---------- */
  const sl = (key, o) => P.slider(Object.assign({ value: st[key], onInput: (v) => { st[key] = v; update(key); } }, o));
  const sR = sl('r', { sym: '<i>r</i>', name: 'range', tip: 'Distance from the sensors to the closest point of the car.', min: 5, max: 100, step: 0.5, fmt: (v) => v.toFixed(1) + ' m' });
  const sPsi = sl('psi', { sym: '&psi;', name: 'heading', tip: '0&deg;: driving away along the line of sight; 90&deg;: crossing it.', min: 0, max: 180, step: 5, fmt: (v) => v + '&deg;' });
  const sV = sl('v', { sym: '<i>v</i>', name: 'speed', tip: 'Speed of the car along its heading, over the ground.', min: 0, max: 30, step: 0.5, fmt: (v) => v.toFixed(1) + ' m/s' });
  const sVe = sl('ve', { sym: '<i>v</i><sub>ego</sub>', name: 'ego speed', tip: 'Speed of the sensor vehicle, driving along the line of sight.', min: 0, max: 20, step: 0.5, fmt: (v) => v.toFixed(1) + ' m/s' });
  P.sep();
  const sAz = sl('daz', { sym: '&Delta;&phi;', name: 'lidar azimuth step', tip: 'Angle between neighboring rays of one beam.', min: 0.08, max: 0.4, step: 0.01, fmt: (v) => v.toFixed(2) + '&deg;' });
  const sNb = sl('nb', { sym: '<i>N</i>', name: 'lidar beams', tip: 'Beams spread evenly over the vertical field of view.', min: 16, max: 128, step: 16 });
  P.sep();
  const sRaz = sl('rdaz', { sym: '&Delta;&phi;<sub>r</sub>', name: 'radar azimuth resolution', tip: 'One detection per azimuth cell that contains part of the car; range cells of 0.4 m.', min: 1, max: 5, step: 0.1, fmt: (v) => v.toFixed(1) + '&deg;' });
  const sDop = P.seg({ name: 'Doppler arrows', tip: 'Measured radial velocity <i>v</i><sub>r</sub>, or <i>v</i><sub>r,comp</sub> after removing the ego motion.', value: dop,
    options: [{ v: 'measured', label: 'measured <i>v</i><sub>r</sub>' }, { v: 'comp', label: 'compensated' }], onPick: (v) => { dop = v; update('v'); } });

  /* ---------- figure ---------- */
  const AR = { x: 10, y: 40, w: 290, h: 410 }, SC = 30;
  const BR = { x: 372, y: 64, w: 250, h: 250 }, CR = { x: 716, y: 64, w: 256, h: 318 };
  let axC = null, drag = false;

  function sector(g, T, r0, r1, a0, a1) {
    g.beginPath();
    for (let k = 0; k <= 6; k++) { const a = a0 + (a1 - a0) * k / 6, [x, y] = T.P(r0 * Math.cos(a), r0 * Math.sin(a)); k ? g.lineTo(x, y) : g.moveTo(x, y); }
    for (let k = 6; k >= 0; k--) { const a = a0 + (a1 - a0) * k / 6, [x, y] = T.P(r1 * Math.cos(a), r1 * Math.sin(a)); g.lineTo(x, y); }
    g.closePath();
  }
  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  const view = P.canvas(1000, 460, (g) => {
    const car = cur.car, L = cur.L, R = cur.R;
    TUD.legend(g, 16, 16, [{ label: 'lidar', color: C.accent, kind: 'dot' }, { label: 'lidar, one beam', color: C.accent, kind: 'dash' },
      { label: 'radar', color: C.q, kind: 'dot' }, { label: 'radar cell', color: C.q, kind: 'box' }, { label: 'car', color: C.good, kind: 'box' },
      { label: 'static clutter', color: C.ink2, kind: 'dot' }, { label: 'false detection', color: C.neg, kind: 'dot' }]);

    /* top view around the car: rays of one beam, lidar returns, radar cells with Doppler arrows */
    const x0 = car.x - 6.5, xr = [x0, x0 + AR.h / SC], yr = [-AR.w / SC / 2, AR.w / SC / 2];
    const bo = { x: xr, y: yr, grid: 2, ego: x0 < -0.3 }, T = TUD.bev(null, AR, bo);
    g.save(); g.beginPath(); g.rect(AR.x, AR.y, AR.w, AR.h); g.clip();
    const daz = st.daz * D2R, ext = M.extent(car), pad = Math.max(3 * daz, 0.15 * (ext[1] - ext[0])), [o0, o1] = T.P(0, 0);
    g.strokeStyle = TUD.a(C.accent, 0.35); g.lineWidth = 1; g.beginPath();
    for (let k = Math.ceil((ext[0] - pad) / daz - 0.5); (k + 0.5) * daz <= ext[1] + pad; k++) {
      const a = (k + 0.5) * daz, iv = M.ray2d(car, a), d = iv ? iv[0] : (xr[1] + 1) / Math.cos(a), [x1, y1] = T.P(d * Math.cos(a), d * Math.sin(a));
      g.moveTo(o0, o1); g.lineTo(x1, y1);
    }
    g.stroke();
    g.fillStyle = TUD.a(C.bg, 0.85); g.fillRect(AR.x + 4, AR.y + AR.h - 23, 64, 22);
    g.restore(); TUD.bev(g, AR, bo);
    g.save(); g.beginPath(); g.rect(AR.x, AR.y, AR.w, AR.h); g.clip();
    R.forEach((d) => { sector(g, T, d.i * M.DR, (d.i + 1) * M.DR, (d.j - 0.5) * st.rdaz * D2R, (d.j + 0.5) * st.rdaz * D2R); g.fillStyle = TUD.a(C.q, 0.12); g.fill(); g.strokeStyle = TUD.a(C.q, 0.7); g.lineWidth = 1; g.stroke(); });
    TUD.box(g, T, car, { color: C.good, fill: 0.1 });
    const [cx, cy] = T.P(car.x, car.y), ve = T.P(car.x + st.v * 0.2 * Math.cos(car.yaw), car.y + st.v * 0.2 * Math.sin(car.yaw));
    if (st.v > 0) TUD.arrow(g, cx, cy, ve[0], ve[1], C.good, 1.5, 8);
    /* radar detections with Doppler arrows (0.2 s of radial motion): measured or ego-motion compensated */
    const vel = (d) => (dop === 'comp' ? d.vrc : M.measured(d.vrc, d.x, d.y, st.ve));
    const dopArrow = (d, col, w) => { const [x, y] = T.P(d.x, d.y), r = Math.hypot(d.x, d.y), len = vel(d) * 0.2;
      if (Math.abs(len) > 0.01) { const [x2, y2] = T.P(d.x + len * d.x / r, d.y + len * d.y / r); TUD.arrow(g, x, y, x2, y2, col, w, 7); } };
    cur.K.forEach((d) => { const col = d.kind === 'static' ? C.ink2 : C.neg; dopArrow(d, col, 1.5); const [x, y] = T.P(d.x, d.y); g.fillStyle = col; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); });
    R.forEach((d) => { dopArrow(d, C.q, 2); const [x, y] = T.P(d.x, d.y); g.fillStyle = C.q; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); });
    g.fillStyle = C.accent; L.hits.forEach((h) => { const [x, y] = T.P(h.x, h.y); g.fillRect(x - 1.25, y - 1.25, 2.5, 2.5); });
    g.restore();

    /* sensor view: lidar returns in horizontal angle and elevation, equal scale on both axes */
    const cs = [], c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    for (const u of [-1, 1]) for (const w of [-1, 1]) for (const z of [0, car.h]) {
      const x = car.x + u * car.l / 2 * c - w * car.w / 2 * s, y = car.y + u * car.l / 2 * s + w * car.w / 2 * c;
      cs.push([-Math.atan2(y, x) / D2R, Math.atan2(z - M.HS, Math.hypot(x, y)) / D2R]);
    }
    const hx = [Math.min(...cs.map((p) => p[0])), Math.max(...cs.map((p) => p[0]))], hy = [Math.min(...cs.map((p) => p[1])), Math.max(...cs.map((p) => p[1]))];
    const span = Math.max(hx[1] - hx[0], hy[1] - hy[0]) * 1.4, mx = (hx[0] + hx[1]) / 2, my = (hy[0] + hy[1]) / 2;
    const axB = TUD.axes(g, BR, { x: [mx - span / 2, mx + span / 2], y: [my - span / 2, my + span / 2], xticks: 4, yticks: 4, xlabel: 'horizontal angle (deg)', ylabel: 'elevation (deg)' });
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    const pxDeg = BR.w / span, sx = st.daz * pxDeg, els = M.beams(lid()), sy = st.fov / (st.nb - 1) * pxDeg;
    g.strokeStyle = TUD.a(C.ink2, 0.2); g.lineWidth = 1;
    if (sy >= 6) els.forEach((e) => { const y = axB.Y(e / D2R); g.beginPath(); g.moveTo(BR.x, y); g.lineTo(BR.x + BR.w, y); g.stroke(); });
    if (sx >= 6) for (let k = Math.ceil((mx - span / 2) / st.daz - 0.5); (k + 0.5) * st.daz <= mx + span / 2; k++) { const x = axB.X((k + 0.5) * st.daz); g.beginPath(); g.moveTo(x, BR.y); g.lineTo(x, BR.y + BR.h); g.stroke(); }
    const hl = hull(cs);
    g.beginPath(); hl.forEach((p, i) => (i ? g.lineTo(axB.X(p[0]), axB.Y(p[1])) : g.moveTo(axB.X(p[0]), axB.Y(p[1])))); g.closePath();
    g.fillStyle = TUD.a(C.good, 0.1); g.fill(); g.strokeStyle = C.good; g.lineWidth = 1.5; g.stroke();
    [2, 2 - st.fov].forEach((e) => TUD.refLine(g, axB, e, {}));
    const pr = TUD.clamp(Math.min(sx, sy) / 3, 1, 3);
    g.fillStyle = C.accent; L.hits.forEach((h) => { g.beginPath(); g.arc(axB.X(-h.a / D2R), axB.Y(h.e / D2R), pr, 0, 7); g.fill(); });
    g.restore();
    [[2, -9], [2 - st.fov, 9]].forEach(([e, o]) => { const y = axB.Y(e); if (y > BR.y + 12 && y < BR.y + BR.h - 12) TUD.label(g, 'field of view', BR.x + BR.w - 2, y + o, { align: 'right', size: 11 }); });

    /* counts versus range */
    axC = TUD.axes(g, CR, { x: [5, 100], y: [1, 30000], xlog: true, ylog: true, xticks: [5, 10, 20, 50, 100], xlabel: 'range (m)', ylabel: 'points on the car' });
    const rs = sweep.map((p) => p.r);
    const ref = (k, pw, lab) => { const ys = rs.map((r) => k * Math.pow(20 / r, pw)); TUD.plotLine(g, axC, rs, ys, { color: C.ink2, width: 1, dash: [2, 3] }); TUD.label(g, lab, axC.X(7), axC.Y(k * Math.pow(20 / 7, pw)) - 10, { size: 11 }); };
    const at20 = sweep.reduce((a, b) => (Math.abs(b.r - 20) < Math.abs(a.r - 20) ? b : a));
    ref(at20.total * 2.2, 2, '∝ 1/r²'); ref(at20.perBeam * 2.2, 1, '∝ 1/r');
    TUD.plotLine(g, axC, rs, sweep.map((p) => p.total || null), { color: C.accent });
    TUD.plotLine(g, axC, rs, sweep.map((p) => p.perBeam || null), { color: C.accent, dash: [5, 4] });
    TUD.plotLine(g, axC, rs, sweep.map((p) => p.radar || null), { color: C.q });
    const xr0 = axC.X(disp.r);
    g.strokeStyle = C.hi; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xr0, CR.y); g.lineTo(xr0, CR.y + CR.h); g.stroke();
    [[L.total, C.accent], [L.perBeam, C.accent], [R.length, C.q]].forEach(([v, col]) => { if (v > 0) { g.fillStyle = col; g.beginPath(); g.arc(xr0, axC.Y(v), 4.5, 0, 7); g.fill(); } });
    TUD.handle(g, xr0, CR.y + CR.h, { active: drag });
  }, { caption: 'top view, lidar returns seen from the sensor, and points versus range', label: 'Top view of the car with lidar rays and radar cells, the lidar returns in angle coordinates, and the number of points on the car versus range' });

  TUD.drag(view, {
    hit: (x, y) => (axC && x >= CR.x - 8 && x <= CR.x + CR.w + 8 && y >= CR.y && y <= CR.y + CR.h + 16 ? 'r' : null),
    down: (id, x, y) => { drag = true; setR(x, y); }, move: (id, x, y) => setR(x, y), up: () => { drag = false; view.redraw(); },
  });
  function setR(x, y) { const r = Math.round(TUD.clamp(axC.inv(x, y)[0], 5, 100) * 2) / 2; st.r = r; sR.set(r, true); update('r'); }

  /* ---------- readouts ---------- */
  const roL = P.readout('lidar points');
  const roB = P.readout('per beam (max)');
  const roN = P.readout('beams on the car');
  const roR = P.readout('radar detections');
  const roV = P.readout('<i>v</i><sub>r</sub>, <i>v</i><sub>r,comp</sub> at the center');
  const roK = P.readout('static clutter, false detections in view');
  function compute() {
    const car = M.place(disp.r, disp.psi * D2R);
    const R = M.radar(car, rad()).map((d) => Object.assign(d, { vrc: d.vr })), gh = M.ghost(R);
    cur = { car, L: M.lidar(car, lid(), true), R, K: M.clutter(car).concat(gh ? [gh] : []) };
  }
  function updateDom() {
    const car = M.place(st.r, st.psi * D2R), L = M.lidar(car, lid()), R = M.radar(car, rad());
    roL(String(L.total)); roB(String(L.perBeam)); roN(String(L.beamsHit)); roR(String(R.length));
    const sg = (v) => (v < -0.005 ? '&minus;' : '') + TUD.fmt(Math.abs(v), 2), vrc = M.vrCenter(car, st.v);
    roV(sg(vrc - st.ve) + ', ' + sg(vrc) + ' m/s');
    const x0 = car.x - 6.5, x1 = x0 + 410 / 30, K = M.clutter(car).filter((p) => p.x > x0 && p.x < x1 && Math.abs(p.y) < 290 / 60);
    roK(K.filter((p) => p.kind === 'static').length + ', ' + (K.length - K.filter((p) => p.kind === 'static').length + (R.length ? 1 : 0)));
  }

  const run = TUD.loop((dt) => {
    const k = TUD.reduceMotion ? 1 : 1 - Math.exp(-10 * dt);
    let moving = false;
    ['r', 'psi'].forEach((key) => { const d = st[key] - disp[key]; if (Math.abs(d) > 0.01) { disp[key] += d * k; moving = true; } else disp[key] = st[key]; });
    compute(); view.redraw();
    return moving;
  });
  function update(key) {
    if (key !== 'r' && key !== 'v') sweep = M.sweep(st.psi * D2R, lid(), rad(), RS);
    updateDom(); run.start();
  }
  TUD.onTheme.push(updateDom);

  function setup(o) {
    const all = { r: sR, psi: sPsi, v: sV, ve: sVe, daz: sAz, nb: sNb, rdaz: sRaz };
    const def = { r: 20, psi: 0, v: 10, ve: 0, daz: 0.2, nb: 64, rdaz: 2 };
    dop = o.dop || 'measured'; sDop.set(dop, true);
    Object.keys(all).forEach((k) => { st[k] = o[k] != null ? o[k] : def[k]; all[k].set(st[k], true); });
    (o.flash || []).forEach((k) => (k === 'dop' ? sDop : all[k]).flash());
    update();
  }

  P.questions([
    { q: 'A lidar with an azimuth step of 0.1&deg; sees the 1.8 m wide rear of a car at 30 m. About how many points does one beam place on it? How do the points per beam and the total number of points change when the car is at 60 m?',
      a: 'The rear subtends 1.8/30 = 0.06 rad = 3.44&deg;, so 3.44/0.1 &asymp; 34 points per beam. At 60 m the angular width halves (about 17 points per beam), and so does the angular height, so the number of beams on the car halves as well: the total drops about fourfold (1/<i>r</i> per beam, 1/<i>r</i><sup>2</sup> in total).',
      show: () => setup({ r: 30, psi: 0, daz: 0.1, flash: ['r', 'daz'] }) },
    { q: 'Your vehicle drives at 15 m/s. The radar reports a detection straight ahead with radial velocity <i>v</i><sub>r</sub> = &minus;15 m/s. Is the object moving? Explain what the ego-motion-compensated radial velocity <i>v</i><sub>r,comp</sub> is, and why it is the more useful input feature for a detector.',
      a: 'No: a static object straight ahead approaches at the ego speed, so <i>v</i><sub>r</sub> = &minus;15 m/s, and <i>v</i><sub>r,comp</sub> = <i>v</i><sub>r</sub> + <i>v</i><sub>ego</sub> cos&nbsp;&phi; = 0 (&phi; the azimuth of the detection). <i>v</i><sub>r,comp</sub> is the radial velocity over the ground: it is about zero for all static background and non-zero only for moving objects, independent of the ego speed and the azimuth, so it separates moving road users from static clutter. The measured <i>v</i><sub>r</sub> mixes both motions.',
      show: () => setup({ r: 20, psi: 0, v: 0, ve: 15, flash: ['ve', 'dop'] }) },
    { q: 'Give three differences between a radar point cloud, as in View-of-Delft, and a lidar point cloud of the same scene, and for each the consequence for a pillar-based detector such as the one in the final assignment.',
      a: 'Any three of: (1) about 100 times sparser, often only a few points per object, so larger pillars (0.32 m instead of 0.16 m), fewer points per pillar and multi-scan accumulation help; (2) extra channels per point (RCS, <i>v</i><sub>r</sub>, <i>v</i><sub>r,comp</sub>, time), so the pillar encoder takes 7 input features instead of 4; (3) more false detections (clutter, multipath ghosts) and larger position errors, so single points are less reliable; (4) poor elevation accuracy, so object heights are hard to estimate.' },
    { q: 'To reduce sparsity, a team merges the last five radar scans, 0.1 s apart, into one point cloud. What must they do to the older scans first, what still goes wrong for a car driving at 10 m/s, and how can the network be told which points are old?',
      a: 'Transform the older scans into the current vehicle frame with the ego motion (odometry); otherwise static objects smear by the distance the vehicle drove. Moving objects still smear: the oldest points of the car lag 10 &middot; 0.4 = 4 m behind its current position. Adding the time index of each point as an input channel (and <i>v</i><sub>r,comp</sub>) lets the network separate old from new points; the number of scans trades density against smearing.' },
    { q: 'True or false: a car that crosses the line of sight of a stationary radar at 10 m/s produces detections with almost zero radial velocity. Justify in one or two sentences.',
      a: 'True. <span class="math">v<sub>r</sub> = v cos &phi;</span>, with &phi; the angle between the velocity and the line of sight, which is close to 90&deg; for a crossing car; the ends of a 4.5 m car at 20 m are seen 6.4&deg; off center and show at most 10 sin 6.4&deg; = 1.1 m/s. Such a car looks almost static in the Doppler channel, and its velocity must come from tracking over several scans.',
      show: () => setup({ r: 20, psi: 90, v: 10, dop: 'comp', flash: ['psi', 'v'] }) },
    { deeper: true, q: 'A radar has 2&deg; azimuth resolution. How many azimuth cells does the 1.8 m wide rear of a car at 20 m occupy, and beyond which range does the whole rear fit into a single cell centered on the line of sight?',
      a: '1.8/20 rad = 5.16&deg; and 5.16&deg;/2&deg; = 2.6, so three cells and three detections. The rear fits into the cell [&minus;1&deg;, 1&deg;] when 0.9/<i>r</i> &lt; tan 1&deg;, that is beyond 51.6 m; from there on the car is a single detection.',
      show: () => setup({ r: 20, psi: 0, rdaz: 2, flash: ['rdaz'] }) },
    { deeper: true, q: 'A lidar mounted 1.73 m above the ground has 64 beams spread evenly from +2&deg; to &minus;24.8&deg;. About how many beams hit a 1.5 m high car whose rear is 20 m away? Why do lidar datasheets quote a finer horizontal than vertical resolution?',
      a: 'The rear spans elevations from atan(&minus;0.23/20) = &minus;0.66&deg; to atan(&minus;1.73/20) = &minus;4.94&deg;, that is 4.28&deg;; the beam spacing is 26.8&deg;/63 = 0.43&deg;, so about 10 beams (11 in the figure, depending on where the beams fall). Each beam needs its own laser and detector, while the azimuth step only depends on the firing rate, so the horizontal step (here 0.2&deg;) is finer than the vertical spacing.',
      show: () => setup({ r: 20, psi: 0, flash: ['nb'] }) },
  ]);

  sweep = M.sweep(st.psi * D2R, lid(), rad(), RS); compute(); update();
})();
