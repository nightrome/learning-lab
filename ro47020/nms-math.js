/* Greedy non-maximum suppression on axis-aligned BEV boxes, and matching against the ground truth. No DOM (also runs in node). */
(function (root) {
  const M = {};
  const D = (x, y, l, w, s, tag) => ({ x, y, l, w, score: s, tag: tag || 'tl' });

  /* boxes in vehicle coordinates (x forward, y left), l along x, w along y; tag = where the rank label goes: optional i (inside), then t/m/b and l/r/c */
  M.scenes = {
    crowd: {
      view: { x: [4.0, 8.2], y: [-3.1, 3.1] }, grid: 1, match: 0.5, r2: 0.3,
      gts: [{ x: 6.0, y: 0.26, l: 0.8, w: 0.6 }, { x: 6.0, y: -0.22, l: 0.8, w: 0.6 }, { x: 7.4, y: 1.9, l: 0.8, w: 0.6 }, { x: 5.0, y: -1.9, l: 0.8, w: 0.6 }],
      dets: [
        D(6.02, 0.25, 0.84, 0.68, 0.93, 'tl'), D(5.84, 0.36, 0.88, 0.66, 0.78, 'bl'), D(6.12, 0.20, 0.80, 0.64, 0.52, 'ml'),
        D(5.98, -0.20, 0.82, 0.66, 0.88, 'tr'), D(6.06, -0.15, 0.86, 0.70, 0.61, 'mr'), D(5.95, -0.12, 0.84, 0.72, 0.44, 'br'),
        D(7.42, 1.88, 0.80, 0.62, 0.84, 'tl'), D(7.28, 1.98, 0.90, 0.68, 0.69, 'bl'), D(7.52, 1.84, 0.82, 0.62, 0.40, 'tr'),
        D(5.02, -1.88, 0.78, 0.60, 0.38, 'tl'), D(4.92, -1.95, 0.84, 0.64, 0.31, 'br'),
        D(4.50, 1.30, 0.70, 0.60, 0.24, 'tl'), D(7.75, -0.95, 0.70, 0.60, 0.17, 'tl'),
      ],
    },
    parking: {
      view: { x: [7.65, 16.35], y: [-6.5, 6.5] }, grid: 2, match: 0.7, r2: 4,
      gts: [5, 2.5, 0, -2.5, -5].map((y) => ({ x: 12, y, l: 4.5, w: 1.8 })),
      dets: [
        D(12.1, 4.95, 4.4, 1.85, 0.91, 'itl'), D(11.5, 5.2, 4.6, 1.9, 0.72, 'ibl'),
        D(11.9, 2.45, 4.6, 1.8, 0.95, 'itl'), D(12.5, 2.75, 4.2, 1.9, 0.80, 'itr'), D(12.0, 2.2, 4.5, 2.0, 0.55, 'ibl'),
        D(12.0, 0.05, 4.5, 1.85, 0.89, 'itl'), D(11.4, -0.2, 4.4, 1.8, 0.66, 'ibr'),
        D(12.15, -2.45, 4.4, 1.8, 0.86, 'itl'), D(12.0, -2.75, 4.6, 1.9, 0.75, 'ibr'), D(11.6, -2.3, 4.8, 2.0, 0.47, 'ibl'),
        D(11.9, -5.05, 4.5, 1.8, 0.42, 'itl'), D(12.2, -4.9, 4.3, 1.85, 0.33, 'ibr'),
        D(12.0, 1.25, 4.4, 2.2, 0.48, 'tc'),
      ],
    },
  };

  M.iou = function (a, b) {
    const ix = Math.max(0, Math.min(a.x + a.l / 2, b.x + b.l / 2) - Math.max(a.x - a.l / 2, b.x - b.l / 2));
    const iy = Math.max(0, Math.min(a.y + a.w / 2, b.y + b.w / 2) - Math.max(a.y - a.w / 2, b.y - b.w / 2));
    const I = ix * iy;
    return I / (a.l * a.w + b.l * b.w - I);
  };
  /* indices of the detections sorted by descending score (rank order) */
  M.order = (dets) => dets.map((_, i) => i).sort((a, b) => dets[b].score - dets[a].score);

  /* greedy NMS, one decision per candidate in score order: kept if its IoU with every kept box is <= t,
     otherwise suppressed by the first (highest-scoring) kept box with IoU > t. Returns the full decision list;
     for a kept box, by and iou give the kept box it overlaps most (-1 if none). */
  M.nms = function (dets, t, smin) {
    const ord = M.order(dets), kept = [], dec = [];
    ord.forEach((i) => {
      if (dets[i].score < smin) { dec.push({ i, below: true }); return; }
      let by = -1, v = 0, mj = -1, mv = 0;
      for (const j of kept) {
        const o = M.iou(dets[i], dets[j]);
        if (o > t) { by = j; v = o; break; }
        if (o > mv) { mv = o; mj = j; }
      }
      if (by < 0) { kept.push(i); dec.push({ i, kept: true, by: mj, iou: mv }); } else dec.push({ i, kept: false, by, iou: v });
    });
    return dec;
  };

  /* circle NMS as in CenterPoint (final assignment, test_cfg.min_radius): candidates in score order; a candidate is suppressed
     if its squared center distance to a kept center is <= r2 (m^2). Same decision format as nms, with dist (m) instead of iou. */
  M.circleNms = function (dets, r2, smin) {
    const ord = M.order(dets), kept = [], dec = [];
    ord.forEach((i) => {
      if (dets[i].score < smin) { dec.push({ i, below: true }); return; }
      let by = -1, v = 0, mj = -1, mv = Infinity;
      for (const j of kept) {
        const d2 = (dets[i].x - dets[j].x) ** 2 + (dets[i].y - dets[j].y) ** 2;
        if (d2 <= r2) { by = j; v = Math.sqrt(d2); break; }
        if (d2 < mv) { mv = d2; mj = j; }
      }
      if (by < 0) { kept.push(i); dec.push({ i, kept: true, by: mj, dist: Math.sqrt(mv) }); } else dec.push({ i, kept: false, by, dist: v });
    });
    return dec;
  };

  /* evaluate the kept boxes
 in score order: TP if the best unmatched ground truth has IoU >= match; duplicate if the
     ground truth it overlaps most (IoU >= 0.25) is already matched; false positive otherwise */
  M.evaluate = function (scene, keptIdx) {
    const used = scene.gts.map(() => false), st = {};
    keptIdx.forEach((i) => {
      const d = scene.dets[i], ov = scene.gts.map((g) => M.iou(d, g));
      let best = -1, bv = 0, top = 0;
      ov.forEach((v, k) => { if (!used[k] && v >= scene.match && v > bv) { bv = v; best = k; } if (v > ov[top]) top = k; });
      if (best >= 0) { used[best] = true; st[i] = 'tp'; } else st[i] = ov[top] >= 0.25 && used[top] ? 'dup' : 'fp';
    });
    return { st, missed: used.filter((u) => !u).length, used };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.NmsMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
