/* Greedy non-maximum suppression, one decision at a time, on BEV boxes. Maths in nms-math.js. */
(function () {
  const C = TUD.col, M = NmsMath;
  const P = TUD.page({
    course: 'ro47020', id: 'nms',
    goal: 'Run greedy non-maximum suppression and predict how the IoU threshold trades duplicate detections against missed neighboring objects.',
  });

  let sc = M.scenes.crowd, t = 0.5, smin = 0.3, k = 0, hov = -1, playing = false, acc = 0, method = 'iou', r2 = sc.r2;
  let ord = [], rank = {}, dec = [], cand = null, info = {};
  const BR = { x: 0, y: 32, w: 640, h: 428 }, LX = 668;
  const f2 = (v) => TUD.fmt(v, 2);

  /* ---------- state ---------- */
  function recompute() {
    const fin = !cand || k >= cand.length;
    ord = M.order(sc.dets); rank = {}; ord.forEach((i, r) => { rank[i] = r + 1; });
    dec = method === 'iou' ? M.nms(sc.dets, t, smin) : M.circleNms(sc.dets, r2, smin); cand = dec.filter((d) => !d.below);
    k = fin ? cand.length : Math.min(k, cand.length);
    info = {};
    dec.forEach((d) => { info[d.i] = { d, s: d.below ? 'below' : 'pending' }; });
    const keptIdx = [];
    cand.slice(0, k).forEach((d) => { info[d.i].s = d.kept ? 'kept' : 'supp'; if (d.kept) keptIdx.push(d.i); });
    const ev = M.evaluate(sc, keptIdx);
    keptIdx.forEach((i) => { info[i].ev = ev.st[i]; });
    return { keptIdx, ev };
  }
  const current = () => (k > 0 ? cand[k - 1].i : -1);

  /* ---------- controls ---------- */
  const sScene = P.seg({ name: 'scene', tip: 'Pedestrians close together, or cars parked side by side.', value: 'crowd',
    options: [{ v: 'crowd', label: 'crowd' }, { v: 'parking', label: 'parking row' }],
    onPick: (v) => { sc = M.scenes[v]; r2 = sc.r2; sR.set(r2, true); cand = null; hov = -1; update(); } });
  const sM = P.seg({ name: 'suppression', tip: 'Box IoU, or the center distance used by circle NMS in CenterPoint and the final assignment.', value: method,
    options: [{ v: 'iou', label: 'box IoU' }, { v: 'circle', label: 'center distance' }],
    onPick: (v) => { method = v; syncM(); cand = null; update(); } });
  P.sep();
  const sT = P.slider({ sym: '<i>t</i>', name: 'IoU threshold', tip: 'A candidate is suppressed if its IoU with a kept box exceeds <i>t</i>.', min: 0.05, max: 0.95, step: 0.05, value: t,
    fmt: f2, onInput: (v) => { t = v; update(); } });
  const sR = P.slider({ sym: '<i>d</i><sup>2</sup>', name: 'circle NMS', tip: '<code>test_cfg.min_radius</code>: suppressed if the squared center distance to a kept center is at most this value. Final assignment: 4 (car), 0.3 (pedestrian).', min: 0.05, max: 6, step: 0.05, value: r2,
    fmt: (v) => f2(v) + ' m&sup2; (' + f2(Math.sqrt(v)) + ' m)', onInput: (v) => { r2 = v; update(); } });
  function syncM() { [[sT, method === 'iou'], [sR, method === 'circle']].forEach(([c, on]) => { c.input.disabled = !on; c.el.style.opacity = on ? 1 : 0.45; }); }
  const sS = P.slider({ sym: '<i>s</i>', name: 'score threshold', tip: 'Candidates with a lower score are discarded before NMS.', min: 0, max: 0.9, step: 0.05, value: smin,
    fmt: f2, onInput: (v) => { smin = v; update(); } });
  P.sep();
  const player = TUD.player(P, {
    step() { player.setPlaying(false); if (k >= cand.length) k = 0; k = Math.min(cand.length, k + 1); update(); },
    play(on) { playing = on; if (on) { if (k >= cand.length) k = 0; acc = 0.6; if (TUD.reduceMotion) { k = cand.length; } } update(); },
    /* Reset: default scene and thresholds with all decisions made; Step or Play then starts again from the first candidate */
    reset() { setAll({ scene: 'crowd', m: 'iou', t: 0.5, s: 0.3 }); },
  });

  /* ---------- figure ---------- */
  const STYLE = () => ({
    below: { color: C.ink2, width: 1, dash: [2, 3], alpha: 0.45 },
    supp: { color: C.neg, width: 1.2, dash: [5, 4], alpha: 0.75 },
    pending: { color: C.ink2, width: 1.5, alpha: 1 },
    kept: { color: C.accent, width: 2.2, alpha: 1 },
  });
  function screenBox(T, b) {
    const [x0, y0] = T.P(b.x + b.l / 2, b.y + b.w / 2), [x1, y1] = T.P(b.x - b.l / 2, b.y - b.w / 2);
    return { L: Math.min(x0, x1), R: Math.max(x0, x1), Tp: Math.min(y0, y1), Bt: Math.max(y0, y1) };
  }
  function tagPos(T, d) {
    const b = screenBox(T, d), tg = d.tag, ins = tg[0] === 'i', v = tg[ins ? 1 : 0], h = tg[ins ? 2 : 1];
    let x, y, align;
    if (h === 'c') { x = (b.L + b.R) / 2; align = 'center'; } else if (ins) { x = h === 'l' ? b.L + 5 : b.R - 5; align = h === 'l' ? 'left' : 'right'; } else { x = h === 'l' ? b.L - 5 : b.R + 5; align = h === 'l' ? 'right' : 'left'; }
    if (v === 'm') y = (b.Tp + b.Bt) / 2;
    else if (h === 'c' && !ins) y = v === 't' ? b.Tp - 9 : b.Bt + 9;
    else y = v === 't' ? b.Tp + 9 : b.Bt - 9;
    return [x, y, align];
  }
  const view = P.canvas(1000, 460, (g) => {
    const T = TUD.bev(g, BR, { x: sc.view.x, y: sc.view.y, grid: sc.grid, ego: false }), S = STYLE(), cur = current();
    g.save(); g.beginPath(); g.rect(BR.x, BR.y, BR.w, BR.h); g.clip();
    sc.gts.forEach((b) => TUD.box(g, T, b, { color: C.good, fill: 0.16, width: 1, dash: [4, 3], heading: false }));
    if (method === 'circle') {
      g.strokeStyle = TUD.a(C.accent, 0.85); g.lineWidth = 1.2; g.setLineDash([3, 3]);
      sc.dets.forEach((d, i) => { if (info[i].s !== 'kept') return; const [x, y] = T.P(d.x, d.y); g.beginPath(); g.arc(x, y, Math.sqrt(r2) * T.s, 0, 7); g.stroke(); g.fillStyle = C.accent; g.fillRect(x - 1.5, y - 1.5, 3, 3); });
      g.setLineDash([]);
    }
    ['below', 'supp', 'pending', 'kept'].forEach((L) => sc.dets.forEach((d, i) => {
      if (info[i].s !== L || i === cur || i === hov) return;
      const st = S[L]; g.globalAlpha = st.alpha; TUD.box(g, T, d, { color: st.color, width: st.width, dash: st.dash, heading: false }); g.globalAlpha = 1;
    }));
    [cur, hov].forEach((i) => {
      if (i < 0) return;
      g.shadowColor = C.hi; g.shadowBlur = C.glow; TUD.box(g, T, sc.dets[i], { color: C.hi, width: 2.5, heading: false }); g.shadowBlur = 0;
    });
    const focus = hov >= 0 ? hov : cur;
    if (focus >= 0 && info[focus].s !== 'pending' && info[focus].s !== 'below' && info[focus].d.by >= 0) {
      const a = sc.dets[focus], b = sc.dets[info[focus].d.by], [x0, y0] = T.P(a.x, a.y), [x1, y1] = T.P(b.x, b.y);
      g.strokeStyle = C.hi; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
      [[x0, y0], [x1, y1]].forEach(([x, y]) => { g.fillStyle = C.hi; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); });
    }
    sc.dets.forEach((d, i) => {
      const L = info[i].s, [x, y, align] = tagPos(T, d), on = i === cur || i === hov;
      g.globalAlpha = on ? 1 : S[L].alpha;
      TUD.label(g, String(rank[i]), x, y, { color: on ? C.hi : S[L].color, align, mono: true, weight: 600 });
      g.globalAlpha = 1;
    });
    g.restore();
    TUD.legend(g, 12, 16, [{ label: 'ground truth', color: C.good, kind: 'box' }, { label: 'pending', color: C.ink2 }, { label: 'kept', color: C.accent },
      { label: 'suppressed', color: C.neg, kind: 'dash' }, { label: 'current', color: C.hi }]);

    /* ranked list */
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(652.5, 8); g.lineTo(652.5, 452); g.stroke();
    /* rank and decision only: the score and the IoU of a row are in the readout on hover */
    TUD.label(g, 'rank', LX + 24, 16, { align: 'right' }); TUD.label(g, 'decision', LX + 40, 16);
    const RH = Math.min(27, (446 - 40) / ord.length);
    ord.forEach((i, r) => {
      const y = 44 + r * RH + RH / 2, inf = info[i], on = i === cur || i === hov;
      if (on) { g.fillStyle = TUD.a(C.hi, 0.16); g.fillRect(LX - 6, y - RH / 2 + 1, 1000 - LX, RH - 2); }
      let txt, col = C.ink2, al = 1;
      if (inf.s === 'below') { txt = 'below score threshold'; al = 0.55; }
      else if (inf.s === 'pending') { txt = 'pending'; al = 0.8; }
      else if (inf.s === 'supp') { txt = 'suppressed by ' + rank[inf.d.by]; col = C.neg; }
      else { txt = inf.ev === 'tp' ? 'kept, true positive' : inf.ev === 'dup' ? 'kept, duplicate' : 'kept, false positive'; col = inf.ev === 'tp' ? C.good : C.neg; }
      g.globalAlpha = al;
      TUD.label(g, String(r + 1), LX + 24, y, { align: 'right', mono: true, weight: 600, color: on ? C.hi : C.ink });
      TUD.label(g, txt, LX + 40, y, { color: col, weight: inf.s === 'kept' ? 600 : 400 });
      g.globalAlpha = 1;
      if (inf.s !== 'below' && r + 1 < ord.length && info[ord[r + 1]].s === 'below') {
        g.strokeStyle = C.ink2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(LX - 6, y + RH / 2); g.lineTo(1000, y + RH / 2); g.stroke(); g.setLineDash([]);
      }
    });
  }, { caption: 'candidate boxes in a bird’s-eye view and the candidates sorted by score', label: 'Candidate boxes, ground truth and the ranked list of NMS decisions' });

  /* hover: a box in the scene or a row of the list */
  TUD.drag(view, {
    hit: () => null,
    hover(x, y) {
      let h = -1;
      if (x != null) {
        if (x > LX - 8) { const RH = Math.min(27, (446 - 40) / ord.length), r = Math.floor((y - 44) / RH); if (r >= 0 && r < ord.length) h = ord[r]; }
        else if (x < BR.x + BR.w && y > BR.y) {
          const T = TUD.bev(null, BR, { x: sc.view.x, y: sc.view.y }); let best = 1e9;
          sc.dets.forEach((d, i) => { const b = screenBox(T, d), c = T.P(d.x, d.y), dd = Math.hypot(c[0] - x, c[1] - y); if (x >= b.L && x <= b.R && y >= b.Tp && y <= b.Bt && dd < best) { best = dd; h = i; } });
        }
      }
      view.cv.style.cursor = h >= 0 ? 'pointer' : 'default';
      if (h !== hov) { hov = h; updateDom(); view.redraw(); }
    },
  });

  /* ---------- readouts ---------- */
  /* one readout for the result of NMS: kept boxes split into true positives, duplicates and false positives, and missed objects */
  const roRes = P.readout('result');
  const roDec = P.readout('decision');
  let lastEval = null;
  function updateDom() {
    const { keptIdx, ev } = lastEval, c = { tp: 0, dup: 0, fp: 0 };
    keptIdx.forEach((i) => c[ev.st[i]]++);
    const pl = (v, one, many) => v + ' ' + (v === 1 ? one : many);
    const parts = [pl(c.tp, 'true positive', 'true positives')];
    if (c.dup) parts.push(pl(c.dup, 'duplicate', 'duplicates'));
    if (c.fp) parts.push(pl(c.fp, 'false positive', 'false positives'));
    roRes(keptIdx.length + ' kept (' + parts.join(', ') + '), ' + ev.missed + ' missed');
    const i = hov >= 0 ? hov : current();
    if (i < 0) { roDec('&ndash;'); return; }
    const inf = info[i], head = rank[i] + ' (score ' + f2(sc.dets[i].score) + '): ';
    if (inf.s === 'below') roDec(head + 'below <i>s</i>');
    else if (inf.s === 'pending') roDec(head + 'pending');
    else if (method === 'circle') {
      if (inf.s === 'supp') roDec(head + 'center ' + f2(inf.d.dist) + ' m from ' + rank[inf.d.by] + ', ' + f2(inf.d.dist * inf.d.dist) + ' m&sup2; &le; ' + f2(r2) + ', suppressed');
      else roDec(head + (inf.d.by < 0 ? 'no kept center yet' : 'nearest kept center ' + rank[inf.d.by] + ' at ' + f2(inf.d.dist) + ' m') + ', kept');
    }
    else if (inf.s === 'supp') roDec(head + 'IoU ' + f2(inf.d.iou) + ' with ' + rank[inf.d.by] + ' &gt; ' + f2(t) + ', suppressed');
    else roDec(head + (inf.d.by < 0 ? 'no overlap with a kept box' : 'max IoU ' + f2(inf.d.iou) + ' with ' + rank[inf.d.by] + ' &le; ' + f2(t)) + ', kept');
  }
  function update() { lastEval = recompute(); updateDom(); view.redraw(); if (playing) run.start(); }
  const run = TUD.loop((dt) => {
    if (!playing) return false;
    acc += dt * 2.5;
    while (acc >= 1 && playing) { acc -= 1; k++; if (k >= cand.length) { k = cand.length; player.setPlaying(false); } lastEval = recompute(); updateDom(); }
    view.redraw();
    return playing;
  });
  TUD.onTheme.push(updateDom);

  function setAll(o) {
    player.setPlaying(false);
    sc = M.scenes[o.scene]; sScene.set(o.scene, true); cand = null; hov = -1;
    method = o.m || 'iou'; sM.set(method, true); syncM();
    if (o.t != null) { t = o.t; sT.set(t, true); }
    r2 = o.r2 != null ? o.r2 : sc.r2; sR.set(r2, true); smin = o.s; sS.set(smin, true);
    lastEval = recompute(); if (o.k != null) k = o.k; update();
    (o.flash || []).forEach((c) => c.flash());
  }

  P.questions([
    { q: 'Four detections of one class have scores A 0.9, B 0.8, C 0.7 and D 0.6. The pairwise IoUs are A&ndash;B 0.6, A&ndash;C 0.1, A&ndash;D 0.3, B&ndash;C 0.7, B&ndash;D 0.2 and C&ndash;D 0.55. Which detections remain after greedy NMS with an IoU threshold of 0.5?',
      a: 'A and C. A is kept (highest score). B is suppressed by A (0.6 &gt; 0.5). C is compared only with the kept box A (0.1), so it is kept; its overlap with B does not matter because B was already removed. D is suppressed by C (0.55 &gt; 0.5).' },
    { q: 'A camera-based pedestrian detector at a busy tram stop often reports a single box where two people stand close together, although both are clearly visible. Which NMS parameter would you change, in which direction, and what is the side effect?',
      a: 'Raise the NMS IoU threshold. In the image the boxes of two neighboring people overlap strongly, so the lower-scoring one exceeds the threshold and is suppressed. A higher threshold keeps both, but duplicate boxes on one person also survive more often, which adds false positives.',
      show: () => setAll({ scene: 'crowd', t: 0.15, s: 0.3, flash: [sT] }) },
    { q: 'True or false: in a bird&rsquo;s-eye view, NMS with an IoU threshold of 0.1 merges two cars that are parked side by side. Justify.',
      a: 'False. On the ground plane distinct objects do not overlap, so the boxes of two parked cars have IoU 0 and both are kept, even at a very low threshold. Image boxes overlap because of perspective and occlusion; BEV boxes do not. Lidar detectors can therefore use low BEV thresholds or a center-distance test.',
      show: () => setAll({ scene: 'parking', t: 0.1, s: 0.3, flash: [sT] }) },
    { q: 'The final-assignment configuration contains <code>min_radius</code> twice: <code>train_cfg.min_radius: 2</code> and <code>test_cfg.min_radius: [4, 0.3, 0.85]</code>. What does each one control, and in which unit?',
      a: '<code>train_cfg.min_radius</code> is the smallest radius of the Gaussian heatmap targets, in feature-map cells (2 cells = 0.64 m for lidar with 0.32 m cells). <code>test_cfg.min_radius</code> is the circle NMS threshold per class (car, pedestrian, cyclist): a detection is suppressed if its squared center distance to a higher-scoring kept detection is at most this value in m&sup2;, i.e. within 2 m, 0.55 m and 0.92 m.' },
    { q: 'In the figure, circle NMS with the final-assignment pedestrian setting keeps only one of the two pedestrians walking side by side. Why, and how could you change the setting?',
      a: 'Their best detections are 0.45 m apart: 0.45&sup2; = 0.20 m&sup2; &le; 0.3 m&sup2;, so the lower-scoring one is suppressed as a duplicate. Lowering the pedestrian threshold below 0.2 m&sup2; (radius below 0.45 m) keeps both, at the risk of keeping duplicates whose centers are further apart.',
      show: () => setAll({ scene: 'crowd', m: 'circle', s: 0.3, flash: [sM, sR] }) },
    { deeper: true, q: 'NMS receives <i>n</i> = 1000 candidates and none of them overlap. How many IoU values does the greedy algorithm compute, and what is its worst-case complexity?',
      a: 'Every candidate is compared with all previously kept boxes: 0 + 1 + &hellip; + 999 = <i>n</i>(<i>n</i> &minus; 1)/2 = 499,500 IoU values, so O(<i>n</i><sup>2</sup>), plus O(<i>n</i> log <i>n</i>) for sorting. Detectors therefore limit the candidates before NMS: the final assignment decodes the top 350 heatmap cells per class and keeps at most 83 detections per class after circle NMS.' },
    { deeper: true, q: 'In the crowd scene, the best boxes of the two neighboring pedestrians have IoU 0.19, and the duplicates on one pedestrian reach IoU 0.49 and 0.54 with the kept box. Which IoU thresholds give exactly one box per pedestrian, and what happens when these ranges overlap?',
      a: 'The threshold must lie above the IoU between neighbors and below the IoU of every duplicate with its kept box. With the values given, 0.19 &le; <i>t</i> &lt; 0.49 would work for these boxes; at 0.6 both duplicates survive, and at 0.15 one pedestrian is lost. If a duplicate overlaps its kept box less than two neighbors overlap each other, no single threshold is correct.',
      show: () => setAll({ scene: 'crowd', t: 0.6, s: 0.3, flash: [sT] }) },
  ]);

  syncM(); update();
})();
