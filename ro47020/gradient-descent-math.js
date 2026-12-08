/* Gradient descent, heavy-ball momentum and Adam, with optional mini-batch noise, on a rotated quadratic and on a scaled Rosenbrock valley. No DOM. */
(function (root) {
  const M = {};
  const ROT = 30 * Math.PI / 180, cr = Math.cos(ROT), sr = Math.sin(ROT);
  M.ROT = ROT;
  const RB = 5, RS = (52 + Math.sqrt(52 * 52 - 80)) / 2;   // Rosenbrock b and the scale that makes lambda_max = 1 at the minimum

  /* problem p = {mode: 'quad' | 'rosen', kappa}; lambda_max = 1, lambda_min = 1 / kappa for the quadratic */
  M.lambdas = (p) => (p.mode === 'quad' ? [1, 1 / p.kappa] : M.hessEig(1, 0));
  M.toUV = (x, y) => [x * cr + y * sr, -x * sr + y * cr];
  M.loss = function (p, x, y) {
    if (p.mode === 'quad') { const [u, v] = M.toUV(x, y); return 0.5 * (u * u + v * v / p.kappa); }
    const a = 1 - x, c = y + 1 - x * x; return (a * a + RB * c * c) / RS;
  };
  M.grad = function (p, x, y) {
    if (p.mode === 'quad') { const [u, v] = M.toUV(x, y), gu = u, gv = v / p.kappa; return [gu * cr - gv * sr, gu * sr + gv * cr]; }
    const c = y + 1 - x * x; return [(-2 * (1 - x) - 4 * RB * x * c) / RS, 2 * RB * c / RS];
  };
  /* eigenvalues of the Rosenbrock Hessian at (x, y), scaled */
  M.hessEig = function (x, y) {
    const c = y + 1 - x * x, a = (2 - 4 * RB * c + 8 * RB * x * x) / RS, b = -4 * RB * x / RS, d = 2 * RB / RS;
    const t = (a + d) / 2, s = Math.sqrt(((a - d) / 2) ** 2 + b * b); return [t + s, t - s];
  };
  M.minimum = (p) => (p.mode === 'quad' ? [0, 0] : [1, 0]);

  /* optimizers on the loss, with optional mini-batch noise. o = {opt: 'gd' | 'momentum' | 'adam', eta, mu, B (batch size, Infinity = full batch), seed}
     momentum (heavy ball): v <- mu v - eta g, theta <- theta + v.  Adam: beta1 = 0.9, beta2 = 0.999, eps = 1e-8, bias-corrected.
     mini-batch gradient = full gradient + isotropic Gaussian noise with standard deviation NOISE / sqrt(B). */
  M.NOISE = 1;
  M.run = function (p, x0, y0, o, maxIter, tol) {
    const N = maxIter || 500, T = tol || 1e-4, opt = o.opt || 'gd', eta = o.eta, mu = opt === 'momentum' ? o.mu || 0 : 0;
    const sd = isFinite(o.B) ? M.NOISE / Math.sqrt(o.B) : 0, rnd = M.rng(o.seed || 1);
    let x = x0, y = y0, vx = 0, vy = 0, mx = 0, my = 0, sx = 0, sy = 0;
    const path = [[x, y]], L = [M.loss(p, x, y)];
    let hit = L[0] < T ? 0 : -1, diverged = false;
    for (let k = 1; k <= N; k++) {
      const g = M.grad(p, x, y);
      if (sd) { g[0] += sd * M.randn(rnd); g[1] += sd * M.randn(rnd); }
      if (opt === 'adam') {
        const b1 = 0.9, b2 = 0.999;
        mx = b1 * mx + (1 - b1) * g[0]; my = b1 * my + (1 - b1) * g[1];
        sx = b2 * sx + (1 - b2) * g[0] * g[0]; sy = b2 * sy + (1 - b2) * g[1] * g[1];
        const c1 = 1 - Math.pow(b1, k), c2 = 1 - Math.pow(b2, k);
        x -= eta * (mx / c1) / (Math.sqrt(sx / c2) + 1e-8); y -= eta * (my / c1) / (Math.sqrt(sy / c2) + 1e-8);
      } else {
        vx = mu * vx - eta * g[0]; vy = mu * vy - eta * g[1];
        x += vx; y += vy;
      }
      const l = M.loss(p, x, y);
      path.push([x, y]); L.push(l);
      if (hit < 0 && l < T) hit = k;
      if (!isFinite(l) || l > 1e6) { diverged = true; break; }
      if (!sd && l < 1e-6) break;        // the loss plot ends at 1e-6: stop there so the curve and the current iterate end on its bottom axis
    }
    return { path, L, hit, diverged };
  };
  M.rng = function (seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  M.randn = function (rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  /* contraction factor per iteration on a quadratic with eigenvalues lams: spectral radius of [[1 + mu - eta l, -mu], [1, 0]] */
  M.rho = function (lams, eta, mu) {
    let r = 0;
    lams.forEach((l) => {
      const b = 1 + mu - eta * l, disc = b * b - 4 * mu;
      const m = disc >= 0 ? Math.max(Math.abs((b + Math.sqrt(disc)) / 2), Math.abs((b - Math.sqrt(disc)) / 2)) : Math.sqrt(mu);
      r = Math.max(r, m);
    });
    return r;
  };
  M.limit = (lmax, mu) => 2 * (1 + mu) / lmax;

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.GDMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
