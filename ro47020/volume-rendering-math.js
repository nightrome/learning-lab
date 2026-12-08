/* Volume rendering along one ray: densities of a 1-D scene, sampling (uniform, stratified, hierarchical) and alpha compositing.
   No DOM (also runs in node for testing). Colors are kept as weights per object, so the numbers do not depend on the theme. */
(function (root) {
  const M = {};
  M.TN = 0; M.TF = 4;                          // near and far bound of the ray (m)
  M.BLOB_SD = 0.15; M.WALL = { th: 0.4, s: 20 };

  /* scene: {slab: {p, th, s}, blob: {p, s}, wall: {p}}; density of each object at t */
  M.sigmaK = function (sc, t) {
    const a = t >= sc.slab.p && t < sc.slab.p + sc.slab.th ? sc.slab.s : 0;
    const b = sc.blob.s * Math.exp(-0.5 * Math.pow((t - sc.blob.p) / M.BLOB_SD, 2));
    const c = t >= sc.wall.p && t < sc.wall.p + M.WALL.th ? M.WALL.s : 0;
    return [a, b < 1e-6 ? 0 : b, c];
  };
  M.sigma = (sc, t) => M.sigmaK(sc, t).reduce((x, y) => x + y, 0);

  /* N samples in [TN, TF]: bin midpoints, or one uniform random sample per bin (stratified) */
  M.samples = function (N, strat, rnd) {
    const d = (M.TF - M.TN) / N, ts = [];
    for (let i = 0; i < N; i++) ts.push(M.TN + (i + (strat ? rnd() : 0.5)) * d);
    return ts;
  };

  /* alpha compositing with delta_i = t_{i+1} - t_i and delta_N = TF - t_N */
  M.render = function (sc, ts) {
    const n = ts.length, out = { t: ts, sigma: [], delta: [], alpha: [], T: [], w: [], wk: [0, 0, 0], acc: 0, depth: 0 };
    let T = 1;
    for (let i = 0; i < n; i++) {
      const sk = M.sigmaK(sc, ts[i]), s = sk[0] + sk[1] + sk[2], d = (i < n - 1 ? ts[i + 1] : M.TF) - ts[i];
      const a = 1 - Math.exp(-s * d), w = T * a;
      out.sigma.push(s); out.delta.push(d); out.alpha.push(a); out.T.push(T); out.w.push(w);
      if (s > 0) for (let k = 0; k < 3; k++) out.wk[k] += w * sk[k] / s;
      out.acc += w; out.depth += w * ts[i];
      T *= 1 - a;
    }
    out.Tend = T;
    return out;
  };

  /* hierarchical sampling: N fine samples from the piecewise-constant pdf of the coarse weights (bins [t_i, t_{i+1})),
     rendered together with the coarse samples, as in NeRF */
  M.fine = function (coarse, N, strat, rnd) {
    const ts = coarse.t, n = ts.length, edges = ts.concat([M.TF]), w = coarse.w.map((v) => v + 1e-5);
    const tot = w.reduce((a, b) => a + b, 0), cdf = [0];
    for (let i = 0; i < n; i++) cdf.push(cdf[i] + w[i] / tot);
    const out = [];
    for (let k = 0; k < N; k++) {
      const u = (k + (strat ? rnd() : 0.5)) / N;
      let i = 0; while (i < n - 1 && cdf[i + 1] < u) i++;
      const f = (u - cdf[i]) / Math.max(1e-12, cdf[i + 1] - cdf[i]);
      out.push(edges[i] + f * (edges[i + 1] - edges[i]));
    }
    return out;
  };

  M.reference = function (sc) { const ts = []; for (let i = 0; i < 4000; i++) ts.push(M.TN + (i + 0.5) * (M.TF - M.TN) / 4000); return M.render(sc, ts); };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.VolMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
