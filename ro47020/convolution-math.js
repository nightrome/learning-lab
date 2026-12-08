/* Convolution (cross-correlation, as in deep learning libraries) with stride, padding, dilation and padding modes,
   and the equivalent weight matrix of a 1-D convolution. No DOM. */
(function (root) {
  const M = {};
  /* index i of a padded axis of length n -> index in [0, n), or -1 for a zero */
  M.padIndex = function (i, n, mode) {
    if (i >= 0 && i < n) return i;
    if (mode === 'zeros') return -1;
    if (mode === 'replicate') return i < 0 ? 0 : n - 1;
    if (mode === 'circular') return ((i % n) + n) % n;
    /* reflect: mirror at the first and last sample without repeating them (PyTorch 'reflect') */
    let j = i; const per = 2 * (n - 1);
    j = ((j % per) + per) % per; return j < n ? j : per - j;
  };
  M.outSize = (n, k, s, p, d) => Math.floor((n + 2 * p - d * (k - 1) - 1) / s) + 1;
  /* tap (ky, kx) of output (oy, ox): position in the padded input, in input coordinates */
  M.tap = (oy, ox, ky, kx, s, p, d) => [oy * s - p + ky * d, ox * s - p + kx * d];
  M.value = function (img, n, r, c, mode) {
    const rr = M.padIndex(r, n, mode), cc = M.padIndex(c, n, mode);
    return rr < 0 || cc < 0 ? 0 : img[rr * n + cc];
  };
  M.conv2d = function (img, n, ker, k, s, p, d, mode) {
    const O = Math.max(0, M.outSize(n, k, s, p, d)), out = [];
    for (let oy = 0; oy < O; oy++) for (let ox = 0; ox < O; ox++) {
      let v = 0;
      for (let ky = 0; ky < k; ky++) for (let kx = 0; kx < k; kx++) { const [r, c] = M.tap(oy, ox, ky, kx, s, p, d); v += ker[ky * k + kx] * M.value(img, n, r, c, mode); }
      out.push(v);
    }
    return { O, out };
  };
  /* 1-D convolution of length n with a k-tap kernel as an O x n matrix: cell[o][i] = list of the kernel taps (0..k-1) that land on input i */
  M.matrix1d = function (n, k, s, p, d, mode) {
    const O = Math.max(0, M.outSize(n, k, s, p, d)), rows = [];
    for (let o = 0; o < O; o++) {
      const row = Array.from({ length: n }, () => []);
      for (let t = 0; t < k; t++) { const i = M.padIndex(o * s - p + t * d, n, mode); if (i >= 0) row[i].push(t); }
      rows.push(row);
    }
    return { O, rows };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.ConvMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
