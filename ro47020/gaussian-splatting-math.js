/* Gaussian splatting in 2-D: covariance from scale and rotation, per-pixel alpha and front-to-back compositing.
   No DOM (also runs in node for testing). Image coordinates in pixels, x right, y down; pixel centers at (i + 0.5, j + 0.5). */
(function (root) {
  const M = {};
  M.W = 160; M.H = 120;

  /* Sigma = R S S^T R^T with S = diag(sx, sy), R = rotation by th (rad); returned as [a, b, c] for [[a, b], [b, c]] */
  M.cov = function (sx, sy, th) {
    const c = Math.cos(th), s = Math.sin(th), a2 = sx * sx, b2 = sy * sy;
    return [c * c * a2 + s * s * b2, c * s * (a2 - b2), s * s * a2 + c * c * b2];
  };
  M.inv = function (S) { const det = S[0] * S[2] - S[1] * S[1]; return [S[2] / det, -S[1] / det, S[0] / det]; };

  /* opacity of Gaussian g at point (x, y): o exp(-1/2 d^T Sigma^-1 d), clamped to 0.99, ignored below 1/255 as in 3DGS */
  M.alpha = function (g, x, y) {
    const Si = g.Si || M.inv(M.cov(g.sx, g.sy, g.th)), dx = x - g.x, dy = y - g.y;
    const q = Si[0] * dx * dx + 2 * Si[1] * dx * dy + Si[2] * dy * dy, a = Math.min(0.99, g.o * Math.exp(-0.5 * q));
    return a < 1 / 255 ? 0 : a;
  };
  M.prepare = function (gs) { gs.forEach((g) => { g.S = M.cov(g.sx, g.sy, g.th); g.Si = M.inv(g.S); }); return gs; };
  M.order = (gs, sorted) => gs.map((g, i) => i).sort((i, j) => (sorted ? gs[i].z - gs[j].z || i - j : i - j));

  /* compositing at one pixel: list of contributing Gaussians in order with alpha, T before, weight; plus T after the last */
  M.composite = function (gs, ord, x, y) {
    let T = 1; const list = [];
    for (const i of ord) { const a = M.alpha(gs[i], x, y); if (a <= 0) continue; list.push({ i, a, T, w: a * T }); T *= 1 - a; }
    return { list, T };
  };

  /* full image: cols = [[r, g, b], ...] per Gaussian, bg = [r, g, b]; returns RGBA bytes */
  M.render = function (gs, ord, cols, bg) {
    const px = new Uint8ClampedArray(M.W * M.H * 4);
    for (let j = 0; j < M.H; j++) for (let i = 0; i < M.W; i++) {
      let T = 1, r = 0, gg = 0, b = 0;
      for (const k of ord) { const a = M.alpha(gs[k], i + 0.5, j + 0.5); if (a <= 0) continue; const w = a * T; r += w * cols[k][0]; gg += w * cols[k][1]; b += w * cols[k][2]; T *= 1 - a; if (T < 1e-4) break; }
      const o = (j * M.W + i) * 4; px[o] = r + T * bg[0]; px[o + 1] = gg + T * bg[1]; px[o + 2] = b + T * bg[2]; px[o + 3] = 255;
    }
    return px;
  };

  /* default scene: compact Gaussians, so each ellipse and its depth are visible; #1 and #2 overlap at the default probe,
     #3 and #5 and #4 and #6 overlap slightly. #1 stays at (58.5, 52.5): a question of the page puts #2 on that center. */
  M.initial = () => M.prepare([
    { x: 58.5, y: 52.5, sx: 13, sy: 5, th: 25 * Math.PI / 180, o: 0.85, z: 4.0 },
    { x: 77.5, y: 61.5, sx: 9, sy: 5, th: -40 * Math.PI / 180, o: 0.8, z: 2.0 },
    { x: 66.5, y: 92.5, sx: 15, sy: 4, th: 0, o: 0.7, z: 6.0 },
    { x: 118.5, y: 38.5, sx: 5, sy: 12, th: 15 * Math.PI / 180, o: 0.9, z: 5.0 },
    { x: 38.5, y: 86.5, sx: 8, sy: 8, th: 0, o: 0.6, z: 3.5 },
    { x: 126.5, y: 72.5, sx: 12, sy: 5, th: 60 * Math.PI / 180, o: 0.75, z: 1.5 },
  ]);

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.GSMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
