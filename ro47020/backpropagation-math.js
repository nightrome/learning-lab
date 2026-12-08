/* One linear layer with an activation and a loss, as in the lecture: z = W x + b, a = f(z), L = 1/2 sum (a - y)^2 or sum |a - y|.
   x, b, y have 2 entries, W is 2 x 2. Forward, backward (per scalar node), central finite differences. No DOM. */
(function (root) {
  const M = {};
  const sig = (z) => 1 / (1 + Math.exp(-z));
  M.ACT = {
    relu: { f: (z) => Math.max(0, z), df: (z) => (z > 0 ? 1 : 0) },     // PyTorch uses 0 as the derivative at z = 0
    sigmoid: { f: sig, df: (z) => sig(z) * (1 - sig(z)) },
  };
  M.LOSS = {
    l2: { f: (e) => 0.5 * e * e, df: (e) => e },
    l1: { f: (e) => Math.abs(e), df: (e) => Math.sign(e) },             // sign(0) = 0, as torch.sign
  };
  M.clone = (p) => ({ x: p.x.slice(), W: p.W.map((r) => r.slice()), b: p.b.slice(), y: p.y.slice() });

  /* p = {x: [2], W: [[2], [2]], b: [2], y: [2]}; act: 'relu' | 'sigmoid'; loss: 'l2' | 'l1' */
  M.forward = function (p, act, loss) {
    const A = M.ACT[act], Lf = M.LOSS[loss];
    const z = [0, 1].map((i) => p.W[i][0] * p.x[0] + p.W[i][1] * p.x[1] + p.b[i]);
    const a = z.map(A.f);
    const L = Lf.f(a[0] - p.y[0]) + Lf.f(a[1] - p.y[1]);
    return { z, a, L };
  };
  M.loss = (p, act, loss) => M.forward(p, act, loss).L;

  /* reverse mode: local derivatives per edge, dL/dnode per node, parameter gradients, and the two fan-out terms at each x_j */
  M.backward = function (p, act, loss) {
    const f = M.forward(p, act, loss), A = M.ACT[act], Lf = M.LOSS[loss];
    const loc = { aL: [0, 1].map((i) => Lf.df(f.a[i] - p.y[i])), za: f.z.map(A.df) };
    const ga = loc.aL.slice();                                   // dL/da_i
    const gz = [0, 1].map((i) => ga[i] * loc.za[i]);              // dL/dz_i
    const gW = [0, 1].map((i) => [0, 1].map((j) => gz[i] * p.x[j]));   // dL/dW_ij = dL/dz_i x_j
    const gb = gz.slice();                                       // dL/db_i = dL/dz_i
    const xTerms = [0, 1].map((j) => [0, 1].map((i) => p.W[i][j] * gz[i]));   // contribution of z_i to dL/dx_j
    const gx = xTerms.map((t) => t[0] + t[1]);                   // fan-out: contributions add (W^T dL/dz)
    return { f, loc, g: { L: 1, a: ga, z: gz, W: gW, b: gb, x: gx, xTerms } };
  };

  /* central finite difference of L with respect to W[i][j] (key 'W') or b[i] (key 'b') */
  M.fd = function (p, act, loss, key, i, j, h) {
    const e = h || 1e-4, a = M.clone(p), b = M.clone(p);
    if (key === 'W') { a.W[i][j] += e; b.W[i][j] -= e; } else { a.b[i] += e; b.b[i] -= e; }
    return (M.loss(a, act, loss) - M.loss(b, act, loss)) / (2 * e);
  };
  /* one-sided difference, for comparison */
  M.fd1 = function (p, act, loss, i, j, h) {
    const a = M.clone(p); a.W[i][j] += h;
    return (M.loss(a, act, loss) - M.loss(p, act, loss)) / h;
  };
  M.relDiff = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.BackpropMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
