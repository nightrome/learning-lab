/* Orientation regression: a BEV box with ground-truth and predicted yaw, the loss of three encodings, and the label
   transform under mirror and rotation augmentation. Maths in yaw-encoding-math.js. */
(function () {
  const C = TUD.col, M = YawMath, D2R = Math.PI / 180, TH = '<span class="math">&theta;&#770;</span>';
  const P = TUD.page({
    course: 'ro47020', id: 'yaw-encoding',
    goal: 'Compare encodings of the box orientation for regression, explain the wrap-around at &plusmn;&pi; and the 180&deg; ambiguity, and transform the yaw label consistently with mirror and rotation augmentation.',
  });

  let gt = 170, pr = -170, flip = 'none', rot = 0, upd = true;
  const CAR = { x: 4.2, y: 2.8, l: 4.5, w: 1.8 };
  const truth = () => M.augYaw(gt * D2R, flip, rot * D2R);              // heading of the augmented car
  const label = () => (upd ? truth() : M.wrap(gt * D2R));                // what the loader writes into the label
  const center = () => M.augPoint(CAR.x, CAR.y, flip, rot * D2R);
  const disp = { g: gt * D2R, p: pr * D2R, a: 0, sx: 1, sy: 1 };      // displayed state, eased toward the targets
  let pts = [], ptsFor = null;
  const carPoints = () => { if (ptsFor !== gt) { pts = M.visiblePoints(Object.assign({ yaw: gt * D2R }, CAR), 0.2, 11); ptsFor = gt; } return pts; };
  const dispXY = (x, y) => { const mx = x * disp.sx, my = y * disp.sy, c = Math.cos(disp.a), s = Math.sin(disp.a); return [c * mx - s * my, s * mx + c * my]; };

  /* ---------- controls ---------- */
  const deg = (v) => v + '&deg;';
  const sF = P.seg({ name: 'mirror augmentation', tip: 'Mirrors the points and the box; the yaw label must be transformed with them.', value: 'none',
    options: [{ v: 'none', label: 'none' }, { v: 'y', label: '<i>y</i> &#8614; &minus;<i>y</i>' }, { v: 'x', label: '<i>x</i> &#8614; &minus;<i>x</i>' }],
    onPick: (v) => { flip = v; update(); } });
  P.sep();
  const sR = P.slider({ sym: '<i>a</i>', name: 'rotation augmentation', tip: 'Rotates points and boxes about the vertical axis through the sensor, counter-clockwise positive, after the mirror.', min: -45, max: 45, value: rot, fmt: deg, onInput: (v) => { rot = v; update(); } });
  const sG = P.slider({ sym: '&theta;', name: 'ground-truth yaw', tip: 'Counter-clockwise from the <i>x</i> axis (forward), before augmentation.', min: -180, max: 180, value: gt, fmt: deg, onInput: (v) => { gt = v; update(); } });
  const sP = P.slider({ sym: '&theta;&#770;', name: 'predicted yaw', tip: 'Drag the handle on the box or in the loss plot.', min: -180, max: 180, value: pr, fmt: deg, onInput: (v) => { pr = v; update(); } });
  const tU = P.toggle({ name: 'transform the yaw label', value: upd, tip: 'Off: points and box centers are augmented, the yaw label is not.', onChange: (v) => { upd = v; update(); } });

  /* ---------- figure ---------- */
  const BR = { x: 10, y: 34, w: 440, h: 416 }, BEVO = { x: [-8, 8], y: [-8.46, 8.46], grid: 2 };
  const AR = { x: 566, y: 50, w: 404, h: 300 }, SY0 = 410, SY1 = 430;
  let T = TUD.bev(null, BR, BEVO), ax = null;
  const CURVES = () => [
    { f: M.raw, c: C.q, name: 'L1 on θ' },
    { f: M.sincos, c: C.ink, name: 'L1 on (sin θ, cos θ)' },
    { f: M.sindiff, c: C.ink2, dash: [5, 4], name: '|sin Δθ|' },
  ];
  const tip = (c, a, d) => T.P(c[0] + d * Math.cos(a), c[1] + d * Math.sin(a));

  function heading(g, c, a, col, w) {
    const [x0, y0] = T.P(c[0], c[1]), [x1, y1] = tip(c, a, CAR.l / 2 + 1.2);
    TUD.arrow(g, x0, y0, x1, y1, col, w, 10);
  }
  /* heading on the unit circle, (cos, sin) and the two direction bins */
  function inset(g) {
    const IX = 380, IY = 382, R = 44, uc = (a) => [IX - R * Math.sin(a), IY - R * Math.cos(a)];
    g.fillStyle = TUD.a(C.canvas || C.surface, 0.94); g.fillRect(312, 316, 134, 130); g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(312.5, 316.5, 133, 129);
    g.fillStyle = TUD.a(C.ink2, 0.2); g.beginPath(); g.moveTo(IX, IY); g.arc(IX, IY, R, -135 * D2R, 45 * D2R, true); g.closePath(); g.fill();
    g.strokeStyle = C.ink2; g.beginPath(); g.arc(IX, IY, R, 0, 7); g.stroke();
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(IX - R - 6, IY); g.lineTo(IX + R + 6, IY); g.moveTo(IX, IY - R - 6); g.lineTo(IX, IY + R + 6); g.stroke();
    TUD.label(g, 'cos', IX + 5, IY - R - 12); TUD.label(g, 'sin', IX - R - 4, IY + 10, { align: 'right' });
    TUD.label(g, '0', IX - 18, IY + 18, { color: C.ink, weight: 600, align: 'center' }); TUD.label(g, '1', IX + 18, IY - 18, { color: C.ink, weight: 600, align: 'center' });
    const qg = uc(disp.g), qp = uc(disp.p);
    g.strokeStyle = C.accent; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(qg[0], qg[1]); g.lineTo(qg[0], qp[1]); g.lineTo(qp[0], qp[1]); g.stroke(); g.setLineDash([]);
    g.fillStyle = C.good; g.beginPath(); g.arc(qg[0], qg[1], 4.5, 0, 7); g.fill();
    g.fillStyle = C.accent; g.beginPath(); g.arc(qp[0], qp[1], 4.5, 0, 7); g.fill();
  }
  let drag = null;

  const view = P.canvas(1000, 460, (g) => {
    /* bird's-eye view */
    T = TUD.bev(g, BR, BEVO);
    const [ox, oy] = T.P(0, 0), s = T.s;
    TUD.arrow(g, ox, oy - 12, ox, oy - 12 - 2.4 * s, C.ink2, 1.2, 7); TUD.arrow(g, ox - 9, oy, ox - 9 - 2.4 * s, oy, C.ink2, 1.2, 7);
    TUD.label(g, 'x', ox + 7, oy - 12 - 2.2 * s, { serif: true, size: 14 }); TUD.label(g, 'y', ox - 9 - 2.3 * s, oy + 11, { serif: true, size: 14 });
    inset(g);
    const aug = flip !== 'none' || rot !== 0;
    if (flip !== 'none') {
      g.strokeStyle = C.ink2; g.lineWidth = 1; g.setLineDash([6, 5]); g.beginPath();
      if (flip === 'y') { g.moveTo(ox, BR.y); g.lineTo(ox, BR.y + BR.h); } else { g.moveTo(BR.x, oy); g.lineTo(BR.x + BR.w, oy); }
      g.stroke(); g.setLineDash([]);
      if (flip === 'y') TUD.label(g, 'mirror', ox + 6, BR.y + BR.h - 12); else TUD.label(g, 'mirror', BR.x + BR.w - 6, oy - 10, { align: 'right' });
    }
    if (aug) TUD.box(g, T, { x: CAR.x, y: CAR.y, l: CAR.l, w: CAR.w, yaw: gt * D2R }, { color: C.ink2, width: 1.2, dash: [4, 4] });
    /* rotation about the vertical axis through the sensor: arc from the mirrored to the rotated center */
    if (Math.abs(disp.a) > 0.5 * D2R) {
      const m0 = [CAR.x * disp.sx, CAR.y * disp.sy], R0 = Math.hypot(m0[0], m0[1]) * s, f0 = Math.atan2(m0[1], m0[0]), f1 = f0 + disp.a;
      g.strokeStyle = C.ink2; g.lineWidth = 1.2; g.setLineDash([3, 3]); g.beginPath(); g.arc(ox, oy, R0, -Math.PI / 2 - f0, -Math.PI / 2 - f1, disp.a > 0); g.stroke(); g.setLineDash([]);
      const fm = (f0 + f1) / 2; TUD.label(g, 'a', ox - (R0 + 12) * Math.sin(fm), oy - (R0 + 12) * Math.cos(fm), { serif: true, size: 14, align: 'center' });
    }
    /* lidar points on the visible sides of the car; they always move with the augmentation */
    g.fillStyle = C.ink;
    carPoints().forEach(([x, y]) => { const [sx, sy] = T.P(...dispXY(x, y)); g.beginPath(); g.arc(sx, sy, 2.2, 0, 7); g.fill(); });
    const c = dispXY(CAR.x, CAR.y);
    g.shadowColor = C.good; g.shadowBlur = C.glow;
    TUD.box(g, T, { x: c[0], y: c[1], l: CAR.l, w: CAR.w, yaw: disp.g }, { color: C.good, fill: 0.14, heading: false });
    heading(g, c, disp.g, C.good, 2);
    g.shadowColor = C.accent;
    TUD.box(g, T, { x: c[0], y: c[1], l: CAR.l, w: CAR.w, yaw: disp.p }, { color: C.accent, heading: false });
    heading(g, c, disp.p, C.accent, 2);
    g.shadowBlur = 0;
    const [hx, hy] = tip(c, disp.p, CAR.l / 2 + 1.2); TUD.handle(g, hx, hy, { active: drag === 'bev' });
    TUD.legend(g, 16, 16, [{ label: 'label', color: C.good, kind: 'box' }, { label: 'prediction', color: C.accent, kind: 'box' }, { label: 'points', color: C.ink, kind: 'dot' }]
      .concat(aug ? [{ label: 'before augmentation', color: C.ink2, kind: 'dash' }] : []));

    /* loss as a function of the predicted yaw */
    ax = TUD.axes(g, AR, { x: [-180, 180], y: [0, 7], xticks: [-180, -90, 0, 90, 180], yticks: [0, 1, 2, 3, 4, 5, 6], xlabel: 'predicted yaw (deg)', ylabel: 'loss' });
    const gl = disp.g, cs = CURVES(), xs = [];
    for (let i = 0; i <= 720; i++) xs.push(-180 + i * 0.5);
    cs.forEach((cv) => TUD.plotLine(g, ax, xs, xs.map((d) => cv.f(d * D2R, gl)), { color: cv.c, dash: cv.dash }));
    const xg = ax.X(gl / D2R), xp = ax.X(disp.p / D2R);
    g.strokeStyle = C.good; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(xg, AR.y + 16); g.lineTo(xg, AR.y + AR.h); g.stroke(); g.setLineDash([]);
    g.strokeStyle = C.accent; g.lineWidth = 2; g.beginPath(); g.moveTo(xp, AR.y + 16); g.lineTo(xp, AR.y + AR.h); g.stroke();
    const right = xp >= xg;
    TUD.label(g, 'θ', xg + (right ? -4 : 4), AR.y + 8, { serif: true, size: 14, color: C.good, align: right ? 'right' : 'left' });
    TUD.label(g, 'θ̂', xp + (right ? 4 : -4), AR.y + 8, { serif: true, size: 14, color: C.accent, align: right ? 'left' : 'right' });
    cs.forEach((cv) => { g.fillStyle = cv.c; g.beginPath(); g.arc(xp, ax.Y(Math.min(7, cv.f(disp.p, gl))), 4.5, 0, 7); g.fill(); });
    TUD.handle(g, xp, AR.y + AR.h, { active: drag === 'plot' });
    TUD.legend(g, AR.x - 40, 16, cs.map((cv) => ({ label: cv.name, color: cv.c, kind: cv.dash ? 'dash' : 'line' })));

    /* direction bins of the classifier */
    const gb = M.dirBin(gl);
    [[-180, -135, 0], [-135, 45, 1], [45, 180, 0]].forEach(([a, b, k]) => {
      g.fillStyle = TUD.a(C.ink2, k === 0 ? 0.3 : 0.1); g.fillRect(ax.X(a), SY0, ax.X(b) - ax.X(a), SY1 - SY0);
      TUD.label(g, 'bin ' + k, (ax.X(a) + ax.X(b)) / 2, (SY0 + SY1) / 2, { color: C.ink, align: 'center', weight: k === gb ? 700 : 400 });
    });
    g.strokeStyle = C.accent; g.lineWidth = 2; g.beginPath(); g.moveTo(xp, SY0 - 3); g.lineTo(xp, SY1 + 3); g.stroke();
    TUD.label(g, 'direction', AR.x - 8, (SY0 + SY1) / 2, { align: 'right' });
  }, { caption: 'bird’s-eye view and loss versus predicted yaw', label: 'Bird’s-eye view of the box with its label and predicted heading under augmentation, and the loss of three yaw encodings as a function of the prediction' });

  /* drag the handle on the box (angle around its center) or anywhere in the loss plot */
  TUD.drag(view, {
    hit: (x, y) => {
      if (ax && x >= AR.x - 12 && x <= AR.x + AR.w + 12 && y >= AR.y - 12 && y <= SY1 + 6) return 'plot';
      const [hx, hy] = tip(dispXY(CAR.x, CAR.y), disp.p, CAR.l / 2 + 1.2);
      return Math.hypot(x - hx, y - hy) < 16 ? 'bev' : null;
    },
    down: (id, x, y) => { drag = id; move(id, x, y); },
    move: (id, x, y) => move(id, x, y),
    up: () => { drag = null; view.redraw(); },
  });
  function move(id, x, y) {
    if (id === 'plot') pr = Math.round(TUD.clamp(ax.inv(x, y)[0], -180, 180));
    else { const [wx, wy] = T.inv(x, y), c = center(); pr = Math.round(Math.atan2(wy - c[1], wx - c[0]) / D2R); if (pr === -180) pr = 180; }
    sP.set(pr, true); update();
  }

  /* ---------- readouts ---------- */
  const roRaw = P.readout('L1 on <i>&theta;</i>');
  const roSC = P.readout('L1 on (sin, cos)');
  const roSD = P.readout('|sin &Delta;<i>&theta;</i>|, &Delta;<i>&theta;</i> = ' + TH + ' &minus; <i>&theta;</i>');
  const roBin = P.readout('direction bin <i>&theta;</i>, ' + TH);
  const roDec = P.readout('(sin ' + TH + ', cos ' + TH + ')');   // the decoded angle atan2(sin, cos) is the slider value
  const roLab = P.readout('training label');
  const f3 = (v) => TUD.fmt(v, 3), sgn = (v, d) => (v < 0 ? '&minus;' : '') + TUD.fmt(Math.abs(v), d || 0);
  const RULE = { none: '<i>&theta;</i>', y: '&minus;<i>&theta;</i>', x: '&pi; &minus; <i>&theta;</i>' };
  function updateDom() {
    const g = label(), p = pr * D2R;
    roRaw(f3(M.raw(p, g))); roSC(f3(M.sincos(p, g))); roSD(f3(M.sindiff(p, g)));
    const bg = M.dirBin(g), bp = M.dirBin(p);
    roBin(bg + ', ' + bp + (bg === bp ? '' : ' <span style="color:var(--neg)">(differ)</span>'));
    const s = Math.sin(p), c = Math.cos(p);
    roDec('(' + sgn(s, 2) + ', ' + sgn(c, 2) + ')');
    const deg0 = (a) => sgn(Math.round(a / D2R)) + '&deg;';
    if (!upd && (flip !== 'none' || rot !== 0)) roLab(deg0(g) + ' <span style="color:var(--neg)">(should be ' + deg0(truth()) + ')</span>');
    else if (flip === 'none' && rot === 0) roLab('<i>&theta;</i> <span style="color:var(--ink2);font-weight:400">(no augmentation)</span>');   // without augmentation the label is the slider value
    else roLab(deg0(g) + ' = <span class="math">' + RULE[flip] + (rot !== 0 ? ' ' + (rot > 0 ? '+' : '&minus;') + ' ' + Math.abs(rot) + '&deg;' : '') + '</span>');
  }

  const run = TUD.loop((dt) => {
    const k = TUD.reduceMotion ? 1 : 1 - Math.exp(-10 * dt);
    let moving = false;
    const ease = (a, b) => { const d = M.wrap(b - a); if (Math.abs(d) > 1e-3) { moving = true; return a + d * k; } return b; };
    const lin = (a, b) => { const d = b - a; if (Math.abs(d) > 1e-3) { moving = true; return a + d * k; } return b; };
    disp.g = ease(disp.g, label()); disp.p = ease(disp.p, pr * D2R);
    disp.a = lin(disp.a, rot * D2R); disp.sx = lin(disp.sx, flip === 'x' ? -1 : 1); disp.sy = lin(disp.sy, flip === 'y' ? -1 : 1);
    view.redraw();
    return moving;
  });
  function update() { updateDom(); run.start(); }
  TUD.onTheme.push(updateDom);

  function show(o) {
    flip = o.flip || 'none'; sF.set(flip, true); rot = o.rot || 0; sR.set(rot, true);
    upd = o.upd !== false; tU.set(upd, true);
    gt = o.gt; sG.set(gt, true); pr = o.pr; sP.set(pr, true);
    (o.flash || []).forEach((c) => c.flash()); update();
  }

  P.questions([
    { q: 'A car has ground-truth yaw 170&deg; and the network predicts &minus;170&deg;. Compute the L1 loss on the raw angle and the L1 loss on (sin&nbsp;<i>&theta;</i>, cos&nbsp;<i>&theta;</i>). Which of the two reflects the actual orientation error?',
      a: 'Raw angle: |&minus;170&deg; &minus; 170&deg;| = 340&deg; = 5.93 rad. (sin, cos): |sin(&minus;170&deg;) &minus; sin 170&deg;| + |cos(&minus;170&deg;) &minus; cos 170&deg;| = 2 &times; 0.174 + 0 = 0.347. The actual error is 20&deg; = 0.349 rad, so only the (sin, cos) loss reflects it; the raw angle jumps at &plusmn;180&deg; and gives two similar boxes almost the largest possible loss.',
      show: () => show({ gt: 170, pr: -170, flash: [sG, sP] }) },
    { q: 'SECOND regresses the yaw with a loss on sin(<span class="math">&theta;&#770;</span> &minus; <i>&theta;</i>) and adds a direction classifier. CenterPoint regresses (sin&nbsp;<i>&theta;</i>, cos&nbsp;<i>&theta;</i>) without one. Explain why SECOND needs the classifier and CenterPoint does not.',
      a: 'sin(<span class="math">&theta;&#770;</span> &minus; <i>&theta;</i>) has period &pi;: a prediction reversed by 180&deg; has zero regression loss, so the loss cannot tell the front of a car from its back, and a classifier decides the direction. Both sin&nbsp;<i>&theta;</i> and cos&nbsp;<i>&theta;</i> change sign when <i>&theta;</i> changes by &pi;, so the (sin, cos) loss penalizes a reversed box (2.73 for 30&deg; against &minus;150&deg;).',
      show: () => show({ gt: 30, pr: -150, flash: [sP] }) },
    { q: 'A team adds global rotation augmentation to their lidar detector: each training frame is rotated about the vertical axis by a random angle between &minus;45&deg; and 45&deg;. They rotate the points and the box centers, but leave the yaw labels unchanged. What does this do to training, and how should the labels be updated?',
      a: 'The boxes no longer match the points: each label is off by the sampled angle, up to 45&deg;. The network gets orientation targets that contradict the observed shape, so its headings become less accurate, and the IoU and AP drop with them. The yaw must be rotated with the scene: <i>&theta;</i> + <i>a</i> for a yaw measured counter-clockwise from <i>x</i>, or <i>&theta;</i> &minus; <i>a</i> for View-of-Delft, whose yaw is a rotation about &minus;<i>z</i> (Practicum 4).',
      show: () => show({ gt: 60, pr: 90, rot: 30, upd: false, flash: [sR, tU] }) },
    { q: 'In a PointPainting-style fusion detector, each lidar point is projected into the camera image to fetch the semantic scores at its pixel. A student applies random rotation and mirror augmentation to the point clouds only. Why are the painted scores now wrong, and how can the augmentation be kept consistent between the sensors?',
      a: 'The projection still uses the original lidar-to-camera extrinsics, so augmented points land on the wrong pixels and take the scores of other objects or the background. Consistent options: paint the points before augmenting them, so the scores travel with the points; or store the augmentation and apply its inverse to the points (equivalently, update the extrinsics) before projecting. Transforming the image alone does not work for a rotation about the vertical axis, because the rotated view contains content the camera never saw.' },
    { q: 'True or false: KITTI 3D AP at an IoU threshold of 0.7 penalizes a car box that is perfect except that its heading is reversed by 180&deg;. Justify in one sentence.',
      a: 'False. A box rotated by 180&deg; about its center covers the same volume, so its IoU with the ground truth is 1 and it counts as a true positive; KITTI therefore also reports the average orientation similarity (AOS), which weights each true positive by (1 + cos&nbsp;&Delta;<i>&theta;</i>)/2, here 0.',
      show: () => show({ gt: 30, pr: -150 }) },
    { deeper: true, q: 'Practicum 4 subtracts the rotation angle from the View-of-Delft yaw instead of adding it. Why? And what decides whether a mirror maps the yaw to &minus;<i>&theta;</i> or to &pi; &minus; <i>&theta;</i>? Give the label of a car with <i>&theta;</i> = 30&deg; (counter-clockwise from <i>x</i>) after <i>y</i> &#8614; &minus;<i>y</i> followed by a 20&deg; rotation.',
      a: 'The View-of-Delft yaw is a rotation about the &minus;<i>z</i> axis, positive clockwise seen from above, so a counter-clockwise scene rotation by <i>a</i> decreases it to yaw &minus; <i>a</i>. Flipping the coordinate perpendicular to the zero direction of the angle gives &minus;<i>&theta;</i> (<i>y</i> &#8614; &minus;<i>y</i> with <i>&theta;</i> from <i>x</i>); flipping the coordinate along the zero direction gives &pi; &minus; <i>&theta;</i> (<i>x</i> &#8614; &minus;<i>x</i>, or a left-right image flip for KITTI&rsquo;s rotation_y, which is measured from the camera <i>x</i> axis). Example: &minus;30&deg; + 20&deg; = &minus;10&deg;. Check such rules by drawing the augmented boxes on the augmented points.',
      show: () => show({ gt: 30, pr: -10, flip: 'y', rot: 20, flash: [sF, sR] }) },
    { deeper: true, q: 'The rotation head outputs (sin, cos) = (0.42, &minus;0.30). Which yaw does the network predict, and why does it not matter that the pair does not have unit norm?',
      a: 'atan2(0.42, &minus;0.30) = 180&deg; &minus; arctan(0.42/0.30) = 180&deg; &minus; 54.5&deg; = 125.5&deg;. atan2 uses only the direction of the vector (cos, sin), not its length (here 0.52), so no normalization is needed at inference; the L1 loss pulls the pair toward the unit circle during training.',
      show: () => show({ gt: 125, pr: 125 }) },
  ]);

  update();
})();
