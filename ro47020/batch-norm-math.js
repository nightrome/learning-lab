/* Normalization layers: which elements share one mean and variance (BatchNorm, LayerNorm, InstanceNorm, GroupNorm),
   and BatchNorm of one feature with running statistics. No DOM (also runs in node for testing). */
(function (root) {
  const M = {};
  M.EPS = 1e-5;
  M.MOM = 0.9; // running <- MOM * running + (1 - MOM) * batch (PyTorch momentum 0.1)

  function lcg(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function gauss(rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  /* n standard normal values for a seed (the seed is hashed, so consecutive seeds give independent streams) */
  function hash(x) { let h = (x ^ 0x9e3779b9) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; }
  M.normals = function (seed, n) { const r = lcg(hash(seed)), z = []; for (let i = 0; i < n; i++) z.push(gauss(r)); return z; };

  /* ---------- groups in an N x C x S tensor (S = H * W positions); d = {N, C, S, G} ---------- */
  M.KINDS = { bn: 'BatchNorm', ln: 'LayerNorm', in: 'InstanceNorm', gn: 'GroupNorm' };
  /* index of the group (one mean and variance) that element (n, c, s) belongs to */
  M.groupId = function (kind, n, c, s, d) {
    if (kind === 'bn') return c;                                   // per channel, over N, H, W
    if (kind === 'ln') return n;                                   // per sample, over C, H, W
    if (kind === 'in') return n * d.C + c;                         // per sample and channel, over H, W
    return n * d.G + Math.floor(c / (d.C / d.G));                  // per sample and group of C/G channels, over those channels and H, W
  };
  M.groupCount = (kind, d) => (kind === 'bn' ? d.C : kind === 'ln' ? d.N : kind === 'in' ? d.N * d.C : d.N * d.G);
  M.groupSize = (kind, d) => (kind === 'bn' ? d.N * d.S : kind === 'ln' ? d.C * d.S : kind === 'in' ? d.S : (d.C / d.G) * d.S);
  /* normalize a tensor x[n][c][s] with the statistics of the chosen kind (no gamma, beta) */
  M.normalizeTensor = function (x, kind, d) {
    const K = M.groupCount(kind, d), sum = new Array(K).fill(0), sq = new Array(K).fill(0), cnt = new Array(K).fill(0);
    for (let n = 0; n < d.N; n++) for (let c = 0; c < d.C; c++) for (let s = 0; s < d.S; s++) { const k = M.groupId(kind, n, c, s, d), v = x[n][c][s]; sum[k] += v; sq[k] += v * v; cnt[k]++; }
    const mu = sum.map((v, k) => v / cnt[k]), va = sq.map((v, k) => v / cnt[k] - mu[k] * mu[k]);
    return x.map((xn, n) => xn.map((xc, c) => xc.map((v, s) => { const k = M.groupId(kind, n, c, s, d); return (v - mu[k]) / Math.sqrt(va[k] + M.EPS); })));
  };

  /* ---------- BatchNorm of one feature over a batch ---------- */
  /* batch mean and biased variance (used for normalization, Ioffe and Szegedy, 2015, Alg. 1) */
  M.stats = function (x) {
    const n = x.length; let m = 0, v = 0;
    x.forEach((a) => { m += a; }); m /= n;
    x.forEach((a) => { v += (a - m) * (a - m); }); v /= n;
    return { mean: m, var: v };
  };
  /* forward pass: train mode uses batch statistics, inference mode the running ones */
  M.forward = function (x, gamma, beta, train, run) {
    const st = M.stats(x), mu = train ? st.mean : run.mean, va = train ? st.var : run.var, den = Math.sqrt(va + M.EPS);
    const xh = x.map((a) => (a - mu) / den), y = xh.map((a) => gamma * a + beta);
    return { st, mu, va, xh, y };
  };
  /* running statistics: exponential moving average; the variance uses the unbiased batch estimate (as in PyTorch) */
  M.newRunning = () => ({ mean: 0, var: 1, n: 0 });
  M.update = function (run, x) {
    const st = M.stats(x), B = x.length;
    run.mean = M.MOM * run.mean + (1 - M.MOM) * st.mean;
    if (B > 1) run.var = M.MOM * run.var + (1 - M.MOM) * st.var * B / (B - 1);
    run.n++;
    return run;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.BNMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
