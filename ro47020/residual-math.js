/* Forward and backward pass through a deep MLP of width 32, plain and residual: no DOM (also runs in node for testing).
   plain layer:    h_l = W_l phi(h_{l-1})
   residual layer: h_l = h_{l-1} + alpha W_l phi(h_{l-1})      (pre-activation form, He et al., 2016)
   weights W_l ~ N(0, g^2 / n); alpha = 0 is the same as initializing W_l with zeros.
   The loss is a fixed random linear function of h_L, so dL/dh_L is the same for both nets. */
(function (root) {
  const M = {};
  M.n = 32; M.B = 32;

  function lcg(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function gauss(rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  const normals = (seed, k) => { const r = lcg(seed), a = new Float64Array(k); for (let i = 0; i < k; i++) a[i] = gauss(r); return a; };

  const n = M.n, B = M.B;
  const Z = [];                                    // unit-variance weight matrices, one per layer, seeded per layer
  const zl = (l) => (Z[l] || (Z[l] = normals(1000 + 17 * l, n * n)));
  const X = normals(7, B * n);                     // input batch, std 1
  const Rv = normals(11, B * n).map((v) => v / Math.sqrt(n)); // dL/dh_L per sample, norm about 1

  M.acts = {
    tanh: { f: Math.tanh, d: (h) => { const t = Math.tanh(h); return 1 - t * t; } },
    relu: { f: (h) => (h > 0 ? h : 0), d: (h) => (h > 0 ? 1 : 0) },
  };

  /* o = {L, act, g, alpha, residual}: per layer l = 1..L the mean gradient norm ||dL/dh_l|| and the std of h_l */
  M.run = function (o) {
    const L = o.L, A = M.acts[o.act], s = o.g / Math.sqrt(n), al = o.residual ? o.alpha : 0, res = !!o.residual;
    const H = [Float64Array.from(X)], phi = new Float64Array(n);
    for (let l = 1; l <= L; l++) {
      const W = zl(l), hp = H[l - 1], h = new Float64Array(B * n);
      for (let b = 0; b < B; b++) {
        const off = b * n;
        for (let j = 0; j < n; j++) phi[j] = A.f(hp[off + j]);
        for (let i = 0; i < n; i++) {
          let acc = 0; const row = i * n; for (let j = 0; j < n; j++) acc += W[row + j] * phi[j];
          h[off + i] = res ? hp[off + i] + al * s * acc : s * acc;
        }
      }
      H.push(h);
    }
    const grad = new Array(L + 1).fill(0), std = new Array(L + 1).fill(0);
    let d = Float64Array.from(Rv);
    const tmp = new Float64Array(n);
    for (let l = L; l >= 1; l--) {
      let gs = 0; for (let b = 0; b < B; b++) { let q = 0; for (let i = 0; i < n; i++) q += d[b * n + i] * d[b * n + i]; gs += Math.sqrt(q); }
      grad[l] = gs / B;
      const W = zl(l), hp = H[l - 1], dn = new Float64Array(B * n);
      for (let b = 0; b < B; b++) {
        const off = b * n;
        tmp.fill(0);
        for (let i = 0; i < n; i++) { const di = d[off + i], row = i * n; for (let j = 0; j < n; j++) tmp[j] += W[row + j] * di; }
        for (let j = 0; j < n; j++) { const back = A.d(hp[off + j]) * s * tmp[j]; dn[off + j] = res ? d[off + j] + al * back : back; }
      }
      d = dn;
    }
    for (let l = 1; l <= L; l++) { const h = H[l]; let m = 0, v = 0; for (let k = 0; k < h.length; k++) m += h[k]; m /= h.length; for (let k = 0; k < h.length; k++) v += (h[k] - m) * (h[k] - m); std[l] = Math.sqrt(v / h.length); }
    return { grad: grad.slice(1), std: std.slice(1), ratio: grad[1] / grad[L] };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.ResMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
