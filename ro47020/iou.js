/* Intersection over union of two BEV boxes, axis-aligned or rotated. Maths in iou-math.js. */
(function () {
  const C = TUD.col, M = IoUMath;
  const P = TUD.page({
    course: 'ro47020', id: 'iou',
    goal: 'Compute the intersection over union of two boxes and explain why a fixed IoU threshold is harder to meet for small objects.',
  });

  const SIZES = { car: [4.5, 1.8], cyclist: [1.8, 0.6], pedestrian: [0.8, 0.6] };
  /* 3-D IoU thresholds per class: KITTI, and View-of-Delft as computed by the final-assignment evaluation (vod-tudelft) */
  const THR = { car: { kitti: 0.7, vod: 0.5 }, cyclist: { kitti: 0.5, vod: 0.25 }, pedestrian: { kitti: 0.5, vod: 0.25 } };
  let cls = 'car';
  const gt = { x: 0, y: 0, l: 4.5, w: 1.8, yaw: 0 }, pr = { x: 0.6, y: 0.3, l: 4.5, w: 1.8 };
  let rotated = false, yawDeg = 30, half = 5.2, halfT = 5.2, active = null, hov = null, grab = [0, 0];
  const pred = () => ({ x: pr.x, y: pr.y, l: pr.l, w: pr.w, yaw: rotated ? yawDeg * Math.PI / 180 : 0 });
  const BR = { x: 0, y: 34, w: 610, h: 426 }, AR = { x: 700, y: 52, w: 280, h: 350 }, RX = 3;
  const gridStep = (h) => { const s = BR.h / (2 * h); return [0.1, 0.2, 0.25, 0.5, 1, 2].find((st) => st * s >= 40) || 5; };
  const snapStep = () => { const st = gridStep(halfT); return st >= 1 ? 0.05 : st >= 0.5 ? 0.02 : 0.01; };
  const snap = (v) => { const q = snapStep(); return +(Math.round(v / q) * q).toFixed(3); };
  const frame = (g) => TUD.bev(g, BR, { x: [-half, half], y: [-half * BR.w / BR.h, half * BR.w / BR.h], grid: gridStep(half), ego: false });

  /* ---------- controls ---------- */
  const sSize = P.seg({ name: 'object class', tip: 'Sets a typical size and the IoU thresholds of the class. Drag a box or its handles to move or resize it.', value: 'car',
    options: [{ v: 'car', label: 'car' }, { v: 'cyclist', label: 'cyclist' }, { v: 'pedestrian', label: 'pedestrian' }],
    onPick: (v) => { cls = v; const sz = SIZES[v]; gt.l = pr.l = sz[0]; gt.w = pr.w = sz[1]; zoomTo(); clampAll(); changed(); } });
  const sMode = P.seg({ name: 'box type', tip: 'Rotated boxes need polygon clipping to compute the intersection.', value: 'aa',
    options: [{ v: 'aa', label: 'axis-aligned' }, { v: 'rot', label: 'rotated' }],
    onPick: (v) => { rotated = v === 'rot'; syncYaw(); changed(); } });
  P.sep();
  const sYaw = P.slider({ sym: '&theta;', name: 'prediction yaw', tip: 'Rotation of the prediction about its center, counter-clockwise from <i>x</i>.', min: -180, max: 180, value: yawDeg,
    fmt: (v) => v + '&deg;', onInput: (v) => { yawDeg = v; changed(); } });
  function syncYaw() { sYaw.input.disabled = !rotated; sYaw.el.style.opacity = rotated ? 1 : 0.45; }
  P.sep();
  P.buttons([{ label: 'Reset', onClick: () => setAll({ preset: 'car', dx: 0.6, dy: 0.3 }) }]);

  /* ---------- figure ---------- */
  let res = null, curve = null;
  const XS = Array.from({ length: 241 }, (_, i) => -RX + i * 2 * RX / 240);
  function handles(T) {
    const out = [];
    [['p', pred()], ['g', gt]].forEach(([k, b]) => {
      const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0);
      out.push([k + 'm', T.P(b.x, b.y)], [k + 'r', T.P(b.x + c * b.l / 2 - s * b.w / 2, b.y + s * b.l / 2 + c * b.w / 2)]);
    });
    return out;
  }
  const view = P.canvas(1000, 460, (g) => {
    const T = frame(g), pb = pred();
    const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => { const p = T.P(x, y); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); };
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    g.beginPath();
    [res.pa, res.pb].forEach((pts) => pts.forEach(([x, y], i) => { const p = T.P(x, y); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }));
    g.fillStyle = TUD.a(C.ink2, 0.14); g.fill('nonzero');
    if (res.poly.length >= 3) { poly(res.poly); g.fillStyle = TUD.a(C.accent, 0.45); g.fill(); }
    TUD.box(g, T, gt, { color: C.good, width: 2 });
    g.shadowColor = C.accent; g.shadowBlur = C.glow; TUD.box(g, T, pb, { color: C.accent, width: 2.5 }); g.shadowBlur = 0;
    handles(T).forEach(([id, p]) => TUD.handle(g, p[0], p[1], { active: id === active || id === hov }));
    g.restore();
    TUD.legend(g, 12, 16, [{ label: 'ground truth', color: C.good }, { label: 'prediction', color: C.accent },
      { label: 'intersection', color: C.accent, kind: 'box' }, { label: 'union', color: C.ink2, kind: 'box' }]);
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(640.5, 8); g.lineTo(640.5, 452); g.stroke();

    const ax = TUD.axes(g, AR, { x: [-RX, RX], y: [0, 1], xticks: [-3, -2, -1, 0, 1, 2, 3], yticks: [0, 0.25, 0.5, 0.75, 1], xlabel: 'longitudinal offset Δx (m)', ylabel: 'IoU' });
    const th = THR[cls];
    TUD.refLine(g, ax, th.kitti, { label: 'KITTI ' + th.kitti }); TUD.refLine(g, ax, th.vod, { label: 'VoD ' + th.vod });
    TUD.plotLine(g, ax, XS, curve.ys, { color: C.accent, width: 2.5 });
    [curve.iv, curve.ik].forEach((iv, k) => {
      if (!iv) return; const t = k ? th.kitti : th.vod;
      iv.forEach((d) => { if (Math.abs(d) <= RX) { g.fillStyle = C.accent; g.beginPath(); g.arc(ax.X(d), ax.Y(t), 3.5, 0, 7); g.fill(); } });
    });
    const dx = pr.x - gt.x;
    if (Math.abs(dx) <= RX) {
      g.shadowColor = C.hi; g.shadowBlur = C.glow; g.fillStyle = C.hi; g.beginPath(); g.arc(ax.X(dx), ax.Y(res.iou), 6, 0, 7); g.fill(); g.shadowBlur = 0;
    }
  }, { caption: 'bird’s-eye view and IoU as a function of the longitudinal offset', label: 'Ground-truth and predicted box in a bird’s-eye view, and IoU versus offset' });

  /* ---------- interaction ---------- */
  const inside = (pts, x, y) => { let sg = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c !== 0) { if (sg === 0) sg = Math.sign(c); else if (Math.sign(c) !== sg) return false; } } return true; };
  function hit(x, y) {
    if (x > BR.x + BR.w || y < BR.y) return null;
    const T = frame(null);
    for (const [id, p] of handles(T)) if (Math.hypot(p[0] - x, p[1] - y) < 12) return id;
    const scr = (pts) => pts.map(([a, b]) => T.P(a, b));
    if (inside(scr(res.pb), x, y)) return 'pm';
    if (inside(scr(res.pa), x, y)) return 'gm';
    return null;
  }
  const hy = () => half * BR.w / BR.h;
  function clampBox(b) { b.x = TUD.clamp(b.x, -half * 0.92, half * 0.92); b.y = TUD.clamp(b.y, -hy() * 0.95, hy() * 0.95); }
  function clampAll() { const h0 = half; half = halfT; clampBox(gt); clampBox(pr); half = h0; }
  TUD.drag(view, {
    hit,
    down(id, x, y) {
      active = id; const [wx, wy] = frame(null).inv(x, y), b = id[0] === 'p' ? pr : gt;
      grab = [wx - b.x, wy - b.y]; view.redraw();
    },
    move(id, x, y) {
      const [wx, wy] = frame(null).inv(x, y), b = id[0] === 'p' ? pr : gt;
      if (id[1] === 'm') { b.x = snap(wx - grab[0]); b.y = snap(wy - grab[1]); clampBox(b); }
      else {
        const yaw = id[0] === 'p' ? pred().yaw : 0, c = Math.cos(yaw), s = Math.sin(yaw), ux = wx - b.x, uy = wy - b.y;
        const u = c * ux + s * uy, v = -s * ux + c * uy, mx = half * 1.6;
        b.l = TUD.clamp(snap(2 * Math.abs(u)), 0.1, mx); b.w = TUD.clamp(snap(2 * Math.abs(v)), 0.1, mx);
      }
      changed();
    },
    up() { active = null; view.redraw(); },
    hover(x, y, id) { if (id !== hov) { hov = id; view.redraw(); } },
  });

  /* ---------- readouts ---------- */
  const roOff = P.readout('offset (&Delta;<i>x</i>, &Delta;<i>y</i>)');
  const roI = P.readout('intersection');
  const roU = P.readout('union');
  const roIoU = P.readout('IoU');
  const roTh = P.readout('IoU threshold, KITTI / View-of-Delft');
  const roK = P.readout('true positive (KITTI)');
  const roV = P.readout('true positive (View-of-Delft)');
  const area = (v) => TUD.fmt(v, v < 1 ? 3 : 2) + ' m&sup2;';
  const ivs = (iv) => (!iv ? 'for no &Delta;<i>x</i>' : 'for &Delta;<i>x</i> within ' + (Math.abs(iv[0] + iv[1]) < 0.005 ? '&plusmn;' + TUD.fmt(iv[1], 2) + ' m' : TUD.fmt(iv[0], 2).replace('-', '&minus;') + ' to ' + TUD.fmt(iv[1], 2).replace('-', '&minus;') + ' m'));
  const tp = (t, iv) => (res.iou > t ? 'yes' : 'no') + '; holds ' + ivs(iv);

  const sgn = (v) => TUD.fmt(v, 2).replace('-', '&minus;');

  function changed() {
    const pb = pred();
    res = M.iou(gt, pb);
    const th = THR[cls];
    curve = { ys: XS.map((d) => M.atDx(gt, pb, d)), iv: M.interval(gt, pb, th.vod), ik: M.interval(gt, pb, th.kitti) };
    roOff('(' + sgn(pr.x - gt.x) + ', ' + sgn(pr.y - gt.y) + ') m');
    roI(area(res.inter)); roU(area(res.union)); roIoU(TUD.fmt(res.iou, 3));
    roTh(th.kitti + ' / ' + th.vod + ' (' + cls + ')'); roK(tp(th.kitti, curve.ik)); roV(tp(th.vod, curve.iv));
    run.start(); view.redraw();
  }
  function zoomTo() {
    const ext = (b) => Math.abs(b.x) + Math.hypot(b.l, b.w) / 2;
    halfT = Math.max(0.75 * Math.max(gt.l, gt.w), 1.12 * Math.max(Math.abs(gt.x) + gt.l / 2, rotated ? ext(pr) : Math.abs(pr.x) + pr.l / 2));
    if (TUD.reduceMotion) half = halfT;
  }
  const run = TUD.loop((dt) => {
    const k = TUD.reduceMotion ? 1 : 1 - Math.exp(-10 * dt);
    half = Math.exp(Math.log(half) + (Math.log(halfT) - Math.log(half)) * k);
    const moving = Math.abs(half / halfT - 1) > 1e-3; if (!moving) half = halfT;
    view.redraw(); return moving;
  });

  function setAll(o) {
    const sz = o.size || SIZES[o.preset];
    gt.x = 0; gt.y = 0; gt.l = pr.l = sz[0]; gt.w = pr.w = sz[1]; pr.x = o.dx || 0; pr.y = o.dy || 0;
    cls = o.preset || cls; sSize.set(cls, true);
    rotated = !!o.rot; sMode.set(rotated ? 'rot' : 'aa', true);
    if (o.yaw != null) { yawDeg = o.yaw; sYaw.set(yawDeg, true); }
    syncYaw(); zoomTo(); changed();
    (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A ground-truth car and its prediction are axis-aligned 4 m &times; 2 m boxes of equal height, offset by 1 m along the length. Compute the IoU. Is the prediction a true positive at the KITTI car threshold, and at the View-of-Delft car threshold of the final assignment?',

      a: 'Intersection 3 &times; 2 = 6 m&sup2;, union 8 + 8 &minus; 6 = 10 m&sup2;, IoU = 0.6 (equal heights, so the 3-D IoU is the same). KITTI requires 0.7 for cars: false positive, and the car counts as missed. View-of-Delft requires 0.5 for cars: true positive.',
      show: () => setAll({ preset: 'car', size: [4, 2], dx: 1, dy: 0 }) },
    { q: 'Why is a fixed IoU threshold harder to meet for a pedestrian than for a car? Compute the largest longitudinal center error that still gives IoU 0.5 for a correctly sized car of 4.5 m length and a pedestrian of 0.8 m length.',
      a: 'For equal boxes shifted by <i>d</i> along a side of length <i>L</i>, IoU = (<i>L</i> &minus; <i>d</i>)/(<i>L</i> + <i>d</i>), so IoU &ge; 0.5 needs <i>d</i> &le; <i>L</i>/3: 1.5 m for the car, 0.27 m for the pedestrian. The tolerated error scales with the object size, while the localization error of a sensor does not. Benchmarks therefore use lower thresholds for small classes: KITTI 0.7 for cars and 0.5 for pedestrians and cyclists, View-of-Delft 0.5 and 0.25.',
      show: () => setAll({ preset: 'pedestrian', dx: 0.25, dy: 0, flash: [sSize] }) },
    { q: 'A published lidar detector reaches 50% pedestrian AP on KITTI. A student team reaches 45% pedestrian AP with their radar detector in the final assignment and concludes that radar is almost as good as lidar for pedestrians. Give two reasons why this comparison is not valid.',
      a: 'Any two of: (1) the IoU thresholds differ: View-of-Delft counts a pedestrian at IoU 0.25, KITTI at 0.5, which tolerates much smaller errors; (2) different datasets, scenes, sensors and annotated areas; (3) different AP variants (the View-of-Delft evaluation reports the 11-point AP, KITTI the 40-point AP since 2019). A fair comparison needs the same data, split and metric for both sensors.' },
    { q: 'In the figure, a 0.5 m lateral error lowers the IoU of a car much more than a 0.5 m longitudinal error. Why?',
      a: 'Across the width: (1.8 &minus; 0.5)/(1.8 + 0.5) = 0.57; along the length: (4.5 &minus; 0.5)/(4.5 + 0.5) = 0.80. IoU measures an error relative to the extent of the box in the direction of the error, so errors across the narrow side cost more.',
      show: () => setAll({ preset: 'car', dx: 0, dy: 0.5 }) },
    { q: 'True or false: a car prediction with the correct center and size but a heading error of 180&deg; counts as a false positive in an IoU-based AP. Justify.',
      a: 'False. A rectangle rotated by 180&deg; about its center covers the same area, so IoU = 1 and the detection is a true positive. IoU-based AP ignores a reversed heading; KITTI and the View-of-Delft evaluation therefore also compute the average orientation similarity (AOS).',
      show: () => setAll({ preset: 'car', dx: 0, dy: 0, rot: true, yaw: 180, flash: [sYaw] }) },
    { deeper: true, q: 'Derive the tolerated longitudinal offset <i>d</i> for a threshold <i>t</i> and evaluate it for the car and the pedestrian at the KITTI and the View-of-Delft thresholds.',
      a: '(<i>L</i> &minus; <i>d</i>)/(<i>L</i> + <i>d</i>) = <i>t</i> gives <span class="math"><i>d</i> = <i>L</i>(1 &minus; <i>t</i>)/(1 + <i>t</i>)</span>. Car (4.5 m): 0.79 m at 0.7 and 1.50 m at 0.5. Pedestrian (0.8 m): 0.27 m at 0.5 and 0.48 m at 0.25. At 0.25 the pedestrian tolerates a smaller absolute error than the car at 0.7, but a much larger one relative to its size.',
      show: () => setAll({ preset: 'pedestrian', dx: 0, dy: 0 }) },
    { deeper: true, q: 'Why is 1 &minus; IoU unusable as a box regression loss when the boxes do not overlap, and what does GIoU add? Compute GIoU for the state shown.',
      a: 'For disjoint boxes the intersection stays zero under small changes of position or size, so the loss is constant and its gradient is zero. GIoU = IoU &minus; (|<i>C</i>| &minus; |<i>A</i> &cup; <i>B</i>|)/|<i>C</i>|, with <i>C</i> the smallest enclosing box (Rezatofighi et al., 2019). Here <i>C</i> = 5.5 m &times; 4.0 m = 22 m&sup2; and the union is 16.2 m&sup2;, so GIoU = &minus;5.8/22 = &minus;0.26; it increases as the prediction approaches.',
      show: () => setAll({ preset: 'car', dx: 1, dy: 2.2 }) },
  ]);

  syncYaw(); zoomTo(); half = halfT; changed();
})();
