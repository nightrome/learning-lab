/* Precision and recall at a score threshold, and average precision from the ranked detections. Maths in precision-recall-math.js. */
(function () {
  const C = TUD.col, M = PRMath;
  const P = TUD.page({
    course: 'ro47020', id: 'precision-recall',
    goal: 'Compute precision and recall at a score threshold, and average precision from the ranked detections.',
  });

  let variant = 'r11', s = 0.5, cls = 'car', region = 'all', G = M.G, dets = [], cv = null, at = null, hovBar = -1, drag = false;
  const par = {}; M.CLASSES.forEach((c) => { par[c] = Object.assign({}, M.DEFAULTS[c]); });
  const disp = {};   // displayed rank position and height per detection id (eased)
  const AL = { x: 48, y: 52, w: 512, h: 268 }, AR = { x: 640, y: 52, w: 330, h: 330 };

  /* ---------- controls ---------- */
  const sCls = P.seg({ name: 'class', tip: 'AP is computed per class; mAP is the mean over car, pedestrian and cyclist.', value: cls,
    options: M.CLASSES.map((c) => ({ v: c, label: c })),
    onPick: (v) => { cls = v; sD.set(par[cls].d, true); sM.set(par[cls].m, true); update(); } });
  const sReg = P.seg({ name: 'evaluated area', tip: 'Driving corridor: only objects and detections up to 4 m to either side and 25 m ahead count (View-of-Delft evaluation).', value: region,
    options: [{ v: 'all', label: 'entire area' }, { v: 'corridor', label: 'driving corridor' }],
    onPick: (v) => { region = v; update(); } });
  const sVar = P.seg({ name: 'AP variant', tip: 'Area under the envelope, or its mean at 11 or 40 recall positions. The View-of-Delft evaluation reports the 11-point AP, KITTI the 40-point AP.', value: variant,
    options: [{ v: 'all', label: 'all-point' }, { v: 'r11', label: '11-point' }, { v: 'r40', label: '40-point' }],
    onPick: (v) => { variant = v; update(); } });
  P.sep();
  const sS = P.slider({ sym: '<i>s</i>', name: 'score threshold', tip: 'Detections with a score of at least <i>s</i> count as positive. Drag the line in the figure.', min: 0, max: 1, step: 0.01, value: s,
    fmt: (v) => TUD.fmt(v, 2), onInput: (v) => { s = v; update(); } });
  const sD = P.slider({ sym: '<i>d</i>&prime;', name: 'score separation', tip: 'Distance between the mean score logits of true and false positives of this class, in standard deviations.', min: 0, max: 4, step: 0.1, value: par[cls].d,
    fmt: (v) => TUD.fmt(v, 1), onInput: (v) => { par[cls].d = v; update(); } });
  const sM = P.slider({ name: 'undetected objects', tip: 'Distant objects of this class that receive no detection at any score.', min: 0, max: 8, value: par[cls].m,
    onInput: (v) => { par[cls].m = v; update(); } });

  /* ---------- figure ---------- */
  function envelopePts() {   // step function of the interpolated precision, as points in (recall, precision)
    const pts = []; let prev = 0;
    for (let k = 0; k < cv.R.length; k++) if (cv.R[k] > prev + 1e-12) { pts.push([prev, cv.E[k]], [cv.R[k], cv.E[k]]); prev = cv.R[k]; }
    return pts;
  }
  const view = P.canvas(1000, 460, (g) => {
    TUD.legend(g, 12, 16, [{ label: 'true positive', color: C.good, kind: 'box' }, { label: 'false positive', color: C.neg, kind: 'box' },
      { label: 'precision', color: C.ink2, kind: 'dot' }, { label: 'interpolated precision', color: C.accent }, { label: 'threshold', color: C.hi }]);

    /* ranked detections */
    const n = dets.length, ax = TUD.axes(g, AL, { x: [0.5, 32.5], y: [0, 1], xticks: [1, 5, 10, 15, 20, 25, 30], yticks: [0, 0.25, 0.5, 0.75, 1], xlabel: 'rank', ylabel: 'score' });
    const bw = AL.w / 32 * 0.78;
    dets.forEach((d, k) => {
      const dp = disp[d.id], x = ax.X(dp.x), y = ax.Y(dp.h), on = d.score >= s;
      g.fillStyle = TUD.a(d.tp ? C.good : C.neg, on ? 0.85 : 0.3);
      g.fillRect(x - bw / 2, y, bw, ax.Y(0) - y);
      if (k === hovBar) { g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(x - bw / 2 - 1.5, y - 1.5, bw + 3, ax.Y(0) - y + 3); }
    });
    const ys = ax.Y(s);
    g.shadowColor = C.hi; g.shadowBlur = C.glow; g.strokeStyle = C.hi; g.lineWidth = 2;
    g.beginPath(); g.moveTo(AL.x, ys); g.lineTo(AL.x + AL.w, ys); g.stroke(); g.shadowBlur = 0;
    TUD.handle(g, AL.x + AL.w, ys, { active: drag });
    const kx = ax.X(at.k + 0.5);
    if (at.k > 0 && at.k < n) { g.strokeStyle = C.hi; g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(kx, AL.y); g.lineTo(kx, AL.y + AL.h); g.stroke(); g.setLineDash([]); }

    /* ground-truth objects, ordered by the score of their detection */
    TUD.label(g, region === 'corridor' ? 'ground-truth objects in the driving corridor' : 'ground-truth objects', AL.x, 372);
    const byGt = {}; dets.forEach((d) => { if (d.tp) byGt[d.gt] = d.score; });
    const order = Array.from({ length: G }, (_, i) => i).sort((a, b) => (byGt[b] == null ? -1 : byGt[b]) - (byGt[a] == null ? -1 : byGt[a]));
    order.forEach((i, j) => {
      const x = AL.x + 10 + j * (AL.w - 20) / (G - 1), y = 404, sc = byGt[i];
      g.lineWidth = 2;
      if (sc == null) { g.strokeStyle = C.neg; g.setLineDash([2, 2]); g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); g.setLineDash([]); }
      else if (sc >= s) { g.fillStyle = C.good; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
      else { g.strokeStyle = C.good; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); }
    });
    /* key of the three markers of the strip, one row below it */
    let lx = AL.x + 3; const ly = 434;
    [['detected above threshold', 'fill'], ['detected below threshold', 'ring'], ['never detected', 'miss']].forEach(([t, k]) => {
      g.lineWidth = 2; g.beginPath(); g.arc(lx + 6, ly, k === 'fill' ? 6 : 5, 0, 7);
      if (k === 'fill') { g.fillStyle = C.good; g.fill(); } else { g.strokeStyle = k === 'ring' ? C.good : C.neg; g.setLineDash(k === 'miss' ? [2, 2] : []); g.stroke(); g.setLineDash([]); }
      TUD.label(g, t, lx + 18, ly);
      g.font = TUD.font(12); lx += 18 + g.measureText(t).width + 18;
    });

    /* precision-recall curve */
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(600.5, 36); g.lineTo(600.5, 452); g.stroke();
    const pr = TUD.axes(g, AR, { x: [0, 1], y: [0, 1], xticks: [0, 0.2, 0.4, 0.6, 0.8, 1], yticks: [0, 0.2, 0.4, 0.6, 0.8, 1], xlabel: 'recall', ylabel: 'precision' });
    const env = envelopePts(), S = M.samples(variant);
    if (env.length) {
      g.beginPath(); g.moveTo(pr.X(0), pr.Y(0)); env.forEach(([r, p]) => g.lineTo(pr.X(r), pr.Y(p))); g.lineTo(pr.X(env[env.length - 1][0]), pr.Y(0)); g.closePath();
      g.fillStyle = TUD.a(C.accent, S ? 0.07 : 0.2); g.fill();
    }
    if (S) S.forEach((r) => {
      const p = M.pInterp(cv, r); g.strokeStyle = TUD.a(C.accent, 0.8); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(pr.X(r), pr.Y(0)); g.lineTo(pr.X(r), pr.Y(p)); g.stroke();
      g.fillStyle = C.accent; g.beginPath(); g.arc(pr.X(r), pr.Y(p), S.length > 20 ? 2.2 : 3.2, 0, 7); g.fill();
    });
    TUD.plotLine(g, pr, cv.R, cv.P, { color: C.ink2, width: 1, alpha: 0.7 });
    TUD.plotDots(g, pr, cv.R, cv.P, { color: C.ink2, r: 2.2 });
    if (env.length) TUD.plotLine(g, pr, env.map((e) => e[0]), env.map((e) => e[1]), { color: C.accent, width: 2.5 });
    if (at.k > 0) { g.shadowColor = C.hi; g.shadowBlur = C.glow; g.fillStyle = C.hi; g.beginPath(); g.arc(pr.X(at.r), pr.Y(at.p), 6, 0, 7); g.fill(); g.shadowBlur = 0; }
  }, { caption: 'ranked detections and the precision-recall curve', label: 'Detections ranked by score, ground-truth objects, and the precision-recall curve' });

  /* drag the threshold line, hover a bar */
  function barAt(x, y) {
    if (y < AL.y || y > AL.y + AL.h || x < AL.x || x > AL.x + AL.w) return -1;
    const r = Math.round(0.5 + (x - AL.x) / AL.w * 32); return r >= 1 && r <= dets.length ? r - 1 : -1;
  }
  TUD.drag(view, {
    hit: (x, y) => { const ys = AL.y + AL.h * (1 - s); return x >= AL.x - 4 && x <= AL.x + AL.w + 14 && Math.abs(y - ys) < 10 ? 'thr' : null; },
    down() { drag = true; view.redraw(); },
    move(id, x, y) { const v = TUD.clamp(1 - (y - AL.y) / AL.h, 0, 1); sS.set(Math.round(v * 100) / 100); },
    up() { drag = false; view.redraw(); },
    hover(x, y) { const h = x == null ? -1 : barAt(x, y); if (h !== hovBar) { hovBar = h; updateDom(); view.redraw(); } },
  });

  /* ---------- readouts ---------- */
  /* TP, FP and FN are the numerators and denominators of precision and recall: no separate readouts */
  const roP = P.readout('precision TP/(TP + FP)'), roR = P.readout('recall TP/(TP + FN)'), roAP = P.readout('AP'), roMAP = P.readout('mAP (3 classes)');
  const roBar = P.readout('detection');
  const f3 = (v) => TUD.fmt(v, 3);
  function updateDom() {
    roP(at.k ? at.tp + '/' + at.k + ' = ' + f3(at.p) : '&ndash;'); roR(at.tp + '/' + G + ' = ' + f3(at.r));
    roAP(f3(M.ap(cv, variant)));
    const aps = M.CLASSES.map((c) => M.classAp(c, par[c], region, variant));
    roMAP(f3(aps.reduce((a, b) => a + b, 0) / 3));
    if (hovBar >= 0) { const d = dets[hovBar], k = hovBar; roBar('Rank ' + (k + 1) + ', score ' + TUD.fmt(d.score, 2) + ', ' + (d.tp ? 'TP' : 'FP') + ', P = ' + f3(cv.P[k]) + ', R = ' + f3(cv.R[k])); }
    else roBar('&ndash;');
  }
  function update() {
    G = M.nGt(region); dets = M.region(M.detections(par[cls].d, par[cls].m, cls), region); cv = M.curve(dets, G); at = M.at(dets, s, G);
    dets.forEach((d, k) => { if (!disp[d.id]) disp[d.id] = { x: k + 1, h: d.score }; });
    updateDom(); run.start();
  }
  const run = TUD.loop((dt) => {
    const kk = TUD.reduceMotion ? 1 : 1 - Math.exp(-12 * dt); let moving = false;
    dets.forEach((d, k) => {
      const dp = disp[d.id], tx = k + 1, th = d.score;
      dp.x += (tx - dp.x) * kk; dp.h += (th - dp.h) * kk;
      if (Math.abs(tx - dp.x) > 0.01 || Math.abs(th - dp.h) > 0.001) moving = true; else { dp.x = tx; dp.h = th; }
    });
    view.redraw(); return moving;
  });
  TUD.onTheme.push(updateDom);

  function setAll(o) {
    if (o.c) { cls = o.c; sCls.set(cls, true); }
    if (o.r) { region = o.r; sReg.set(region, true); }
    if (o.v) { variant = o.v; sVar.set(variant, true); }
    if (o.s != null) { s = o.s; sS.set(s, true); }
    if (o.d != null) par[cls].d = o.d;
    if (o.m != null) par[cls].m = o.m;
    sD.set(par[cls].d, true); sM.set(par[cls].m, true);
    update(); (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'A detector returns 10 car detections for 8 ground-truth cars. Ranked by score they are TP, TP, FP, TP, TP, FP, TP, FP, FP, TP. Compute precision and recall at a threshold that keeps the top 5 detections. What is the highest recall the detector can reach?',
      a: 'Top 5: 4 TP and 1 FP, so precision = 4/5 = 0.80 and recall = 4/8 = 0.50. The list contains 6 true positives in total, so the highest recall is 6/8 = 0.75; two cars are never detected.' },
    { q: 'In the final assignment, a team lowers the detection score threshold in the model configuration from 0.1 to 0.05, and the validation mAP rises slightly. AP is said not to depend on a threshold. Explain the increase.',
      a: 'This threshold is applied before the evaluation: detections below it never reach the ranked list, so the precision-recall curve ends at the recall reached at 0.1. With 0.05 the list is extended at its low-score end; the existing points are unchanged and points at higher recall are added, so AP can only stay the same or increase. AP does not depend on the operating threshold chosen after evaluation.' },
    { q: 'In a validation set, 10 of 40 pedestrians are never detected at any score, for example because they have almost no radar points. What is the highest recall on the precision-recall curve, and an upper bound for the 11-point AP?',
      a: 'At most 30 of 40 pedestrians are found, so recall stops at 0.75. The 11-point AP averages the interpolated precision at recall 0, 0.1, &hellip;, 1.0; at 0.8, 0.9 and 1.0 it is 0. Hence AP &le; 8/11 = 0.73, however well the detected pedestrians are ranked.',
      show: () => setAll({ c: 'pedestrian', r: 'all', v: 'r11', m: 5, d: 4, flash: [sM] }) },
    { q: 'The final-assignment evaluation reports the AP per class (car, pedestrian, cyclist) and their mean, once for the entire annotated area and once for the driving corridor. What is the driving corridor, and why is the corridor mAP of a detector usually higher?',
      a: 'The driving corridor keeps only objects and detections within 4 m to the left and right of the camera and at most 25 m ahead; all others are ignored. Nearby objects receive many more lidar or radar points, and distant objects that are never detected no longer count, so precision and recall are higher. The leaderboard of the final assignment ranks by the driving-corridor mAP.',
      show: () => setAll({ c: 'car', r: 'corridor', flash: [sReg] }) },
    { q: 'In the figure, moving the score threshold moves the highlighted point along the precision-recall curve, but the AP does not change. Why?',
      a: 'AP summarizes the precision over all recall levels of the whole ranked list, i.e. over all thresholds at once. The threshold only selects one operating point, trading recall for precision. AP depends only on the order of the scores.',
      show: () => setAll({ s: 0.3, flash: [sS] }) },
    { deeper: true, q: 'A detector finds only one of 20 objects, with its highest-scoring detection; all other detections are false. Compute AP with 11 and with 40 recall positions. Why did KITTI switch to 40?',
      a: 'The envelope is 1 up to recall 0.05 and 0 beyond. R11 samples <i>r</i> = 0, 0.1, &hellip;, 1 and only <i>r</i> = 0 scores: AP<sub>R11</sub> = 1/11 = 0.091. R40 samples <i>r</i> = 1/40, &hellip;, 1 and scores at 0.025 and 0.05: AP<sub>R40</sub> = 2/40 = 0.05, equal to the area under the envelope. The point at <i>r</i> = 0 rewards a single correct detection with 9% AP; R40 drops it and samples more densely (Simonelli et al., 2019). The View-of-Delft evaluation still reports the 11-point AP.' },
    { deeper: true, q: 'Why is the precision replaced by the envelope <span class="math">p<sub>interp</sub>(r) = max<sub>r&prime; &ge; r</sub> p(r&prime;)</span> before AP is computed?',
      a: 'The raw precision drops at every false positive and recovers at the next true positive, so it zig-zags. The envelope makes the curve monotone; its value at recall <i>r</i> is the best precision of any threshold that reaches at least recall <i>r</i>. AP then becomes less sensitive to small reorderings of detections with similar scores (Everingham et al., 2010).',
      show: () => setAll({ c: 'pedestrian', r: 'all', v: 'all', d: 0.5, m: 2 }) },
  ]);

  update();
})();
