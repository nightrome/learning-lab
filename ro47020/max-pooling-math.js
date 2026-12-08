/* Pooling of a 1-D signal and its response to shifts: all the maths, no DOM (also runs in node for testing). */
(function (root) {
  const M = {};
  M.N = 32;   // visible samples
  M.PAD = 8;  // samples to the left of the visible range that enter when the signal shifts right

  const r2 = (v) => Math.round(v * 100) / 100;
  M.signals = {
    bumps() {
      const B = [[4, 0.8, 1.2], [11, 1.0, 1.6], [17, 0.6, 1.0], [23, 0.9, 2.2], [30, 0.5, 1.0], [35, 0.85, 1.4]];
      const a = [];
      for (let i = 0; i < M.N + M.PAD; i++) { let v = 0; B.forEach(([c, h, w]) => { v += h * Math.exp(-((i - c) * (i - c)) / (2 * w * w)); }); a.push(r2(Math.min(1, v))); }
      return a;
    },
    // random binary pattern, P(1) = 1/2 (16 ones among the 32 visible samples)
    binary() { return '1010010000110110111100100100000111010110'.split('').map(Number); },
  };

  /* visible input for a shift d >= 0 to the right: x[n] = S[n + PAD - d] */
  M.input = (S, d) => { const x = []; for (let n = 0; n < M.N; n++) x.push(S[n + M.PAD - d]); return x; };

  /* op: 'max' | 'avg' | 'sub' (take every s-th sample, i.e. window 1); returns outputs and the sample each output takes */
  M.win = (op, k) => (op === 'sub' ? 1 : k);
  M.len = (op, k, s) => Math.floor((M.N - M.win(op, k)) / s) + 1;
  M.pool = function (x, op, k, s) {
    const kk = M.win(op, k), L = M.len(op, k, s), y = [], arg = [];
    for (let j = 0; j < L; j++) {
      let best = -Infinity, bi = j * s, sum = 0;
      for (let t = 0; t < kk; t++) { const v = x[j * s + t]; sum += v; if (v > best) { best = v; bi = j * s + t; } }
      y.push(op === 'avg' ? sum / kk : best); arg.push(bi);
    }
    return { y, arg };
  };

  /* compare the output for shift d with the shift-0 output moved by m = floor(d/s) cells */
  M.compare = function (S, op, k, s, d) {
    const x0 = M.input(S, 0), xd = M.input(S, d), p0 = M.pool(x0, op, k, s), pd = M.pool(xd, op, k, s);
    const L = p0.y.length, m = Math.floor(d / s), same = [];
    let nSame = 0, maxChange = 0;
    for (let j = 0; j < L; j++) {
      if (j < m) { same.push(null); continue; }
      const c = Math.abs(pd.y[j] - p0.y[j - m]);
      const eq = c < 1e-9; same.push(eq); if (eq) nSame++; maxChange = Math.max(maxChange, c);
    }
    return { x0, xd, y0: p0.y, yd: pd.y, arg0: p0.arg, argd: pd.arg, L, m, same, nSame, total: L - m, maxChange };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.PoolMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
