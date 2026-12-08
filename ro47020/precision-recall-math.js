/* Precision, recall and average precision of a ranked list of detections, per class, for the entire area or the driving corridor.
   No DOM (also runs in node). */
(function (root) {
  const M = {};
  M.G = 20; M.NFP = 12;      // ground-truth objects and false positives per class
  M.NEAR = 8; M.NEAR_FP = 3; // objects 0..7 and false positives 0..2 lie in the driving corridor
  M.CLASSES = ['car', 'pedestrian', 'cyclist'];
  M.DEFAULTS = { car: { d: 1.6, m: 2 }, pedestrian: { d: 0.9, m: 4 }, cyclist: { d: 1.2, m: 3 } };
  const SEEDS = { car: [11, 29], pedestrian: [13, 31], cyclist: [17, 37] };

  /* fixed standard-normal draws (seeded linear congruential generator + Box-Muller), so the lists are reproducible */
  const rng = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  const normals = (seed, n) => { const r = rng(seed), out = []; while (out.length < n) { let u = 0; while (u === 0) u = r(); const v = r(); out.push(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)); } return out; };
  const Z = {}; M.CLASSES.forEach((c) => { Z[c] = { tp: normals(SEEDS[c][0], M.G), fp: normals(SEEDS[c][1], M.NFP) }; });
  const sig = (z) => 1 / (1 + Math.exp(-z));

  /* detections of class c for score separation d (in logit standard deviations) and a number of never-detected objects.
     True positive i belongs to ground-truth object i; nearby objects (i < NEAR) are easier (+0.5 logit);
     the never-detected objects are the most distant ones, G - missed .. G - 1 (missed <= G - NEAR). */
  M.detections = function (d, missed, c) {
    const z = Z[c || 'car'], out = [];
    for (let i = 0; i < M.G - missed; i++) out.push({ id: c + 't' + i, tp: true, gt: i, near: i < M.NEAR, score: sig(z.tp[i] + d / 2 + (i < M.NEAR ? 0.5 : 0)) });
    for (let j = 0; j < M.NFP; j++) out.push({ id: c + 'f' + j, tp: false, near: j < M.NEAR_FP, score: sig(z.fp[j] - d / 2) });
    return out.sort((a, b) => b.score - a.score);
  };
  /* driving corridor: only detections and objects inside count (the others are ignored, as in the View-of-Delft evaluation) */
  M.region = (dets, region) => (region === 'corridor' ? dets.filter((x) => x.near) : dets);
  M.nGt = (region) => (region === 'corridor' ? M.NEAR : M.G);

  /* cumulative precision and recall down the ranked list */
  M.curve = function (dets, G) {
    let tp = 0; const P = [], R = [];
    dets.forEach((d, k) => { if (d.tp) tp++; P.push(tp / (k + 1)); R.push(tp / G); });
    const E = P.slice(); for (let k = E.length - 2; k >= 0; k--) E[k] = Math.max(E[k], E[k + 1]);   // monotone envelope
    return { P, R, E };
  };
  /* interpolated precision at recall r: best precision among the points with recall >= r */
  M.pInterp = function (c, r) { let m = 0; for (let k = 0; k < c.R.length; k++) if (c.R[k] >= r - 1e-9) m = Math.max(m, c.P[k]); return m; };
  M.samples = (variant) => (variant === 'r11' ? Array.from({ length: 11 }, (_, i) => i / 10) : variant === 'r40' ? Array.from({ length: 40 }, (_, i) => (i + 1) / 40) : null);
  M.ap = function (c, variant) {
    const S = M.samples(variant);
    if (S) return S.reduce((a, r) => a + M.pInterp(c, r), 0) / S.length;
    let a = 0, prev = 0;  // all-point: area under the envelope
    for (let k = 0; k < c.R.length; k++) { if (c.R[k] > prev + 1e-12) { a += (c.R[k] - prev) * c.E[k]; prev = c.R[k]; } }
    return a;
  };
  /* AP of class c with parameters p = {d, m} in a region */
  M.classAp = function (c, p, region, variant) {
    const dets = M.region(M.detections(p.d, p.m, c), region);
    return M.ap(M.curve(dets, M.nGt(region)), variant);
  };
  /* counts at score threshold s (a detection is positive if score >= s) */
  M.at = function (dets, s, G) {
    let tp = 0, fp = 0; dets.forEach((d) => { if (d.score >= s) { if (d.tp) tp++; else fp++; } });
    return { tp, fp, fn: G - tp, k: tp + fp, p: tp + fp ? tp / (tp + fp) : null, r: tp / G };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.PRMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
