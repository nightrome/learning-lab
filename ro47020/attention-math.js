/* One transformer layer: tensor shapes, parameter counts and the attention pattern of one head. No DOM (also runs in node for testing).
   Conventions as in PyTorch nn.TransformerEncoderLayer / nn.TransformerDecoderLayer (post-LayerNorm, ReLU feed-forward):
   every projection is nn.Linear(d, d) (bias optional), the feed-forward network is Linear(d, d_ff), ReLU, Linear(d_ff, d),
   each LayerNorm has 2d parameters (gamma, beta). Modes: 'enc' (self-attention, no mask), 'dec' (self-attention with causal mask,
   decoder-only), 'cross' (decoder layer of an encoder-decoder transformer: masked self-attention, cross-attention, feed-forward). */
(function (root) {
  const M = {};

  /* o = {d, h, r, bias, mode}: d = d_model, h = heads, r = d_ff / d_model */
  M.shape = function (o) {
    return { dk: o.d / o.h, divisible: o.d % o.h === 0, dff: Math.round(o.d * o.r) };
  };
  M.params = function (o) {
    const d = o.d, dff = Math.round(o.d * o.r), b = o.bias ? 1 : 0;
    const lin = (i, out) => i * out + b * out;
    const proj = lin(d, d), attn = 4 * proj, W1 = lin(d, dff), W2 = lin(dff, d);
    const nAttn = o.mode === 'cross' ? 2 : 1, nLN = o.mode === 'cross' ? 3 : 2, ln = 2 * d;
    const ffn = W1 + W2, norm = nLN * ln;
    return { proj, attn, attnAll: nAttn * attn, nAttn, W1, W2, ffn, ln, nLN, norm, total: nAttn * attn + ffn + norm };
  };
  /* entries of the attention matrices of the drawn attention sublayer: queries n, keys m (m = n for self-attention) */
  M.entries = function (o) {
    const m = o.mode === 'cross' ? o.m : o.n, per = o.n * m;
    const allowed = o.mode === 'dec' ? o.n * (o.n + 1) / 2 : per;
    return { m, perHead: per, total: o.h * per, allowed: o.h * allowed };
  };

  /* attention weights of one head with random queries and keys (entries N(0, 1), as for unit-variance inputs and
     weights N(0, 1/d)): a[i][j] = weight of key i for query j, softmax over the keys of each query (column) */
  function lcg(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function gauss(rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  M.pattern = function (n, m, dk, causal, seed) {
    const r = lcg(seed || 7), D = Math.min(dk, 64);
    const Q = [], K = [];
    for (let j = 0; j < n; j++) { const q = []; for (let t = 0; t < D; t++) q.push(gauss(r)); Q.push(q); }
    for (let i = 0; i < m; i++) { const k = []; for (let t = 0; t < D; t++) k.push(gauss(r)); K.push(k); }
    const a = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const s = [];
      for (let i = 0; i < m; i++) {
        if (causal && i > j) { s.push(-Infinity); continue; }
        let dot = 0; for (let t = 0; t < D; t++) dot += Q[j][t] * K[i][t];
        s.push(dot / Math.sqrt(D));
      }
      const mx = Math.max.apply(null, s), ex = s.map((x) => (x === -Infinity ? 0 : Math.exp(x - mx))), z = ex.reduce((p, q) => p + q, 0);
      for (let i = 0; i < m; i++) a[i][j] = ex[i] / z;
    }
    return a;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.AttnMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
