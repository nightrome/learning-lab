/* Orientation regression: yaw losses, direction bins, and label transforms under mirror and rotation augmentation.
   No DOM (also runs in node for testing). Yaw is measured counterclockwise from the x axis (forward). */
(function (root) {
  const M = {}, PI = Math.PI;

  M.wrap = (a) => a - 2 * PI * Math.ceil((a - PI) / (2 * PI));             // to (-pi, pi]
  M.raw = (p, g) => Math.abs(p - g);                                          // L1 on the angle itself
  M.sincos = (p, g) => Math.abs(Math.sin(p) - Math.sin(g)) + Math.abs(Math.cos(p) - Math.cos(g));
  M.sindiff = (p, g) => Math.abs(Math.sin(p - g));                            // SECOND: sin(pred - gt)

  // direction classifier with two bins as in OpenPCDet (dir_offset = pi/4): bin 0 = [45 deg, 225 deg)
  M.DIR_OFFSET = PI / 4;
  M.dirBin = (a) => { const r = a - M.DIR_OFFSET; return Math.floor((r - 2 * PI * Math.floor(r / (2 * PI))) / PI + 1e-12) % 2; };

  // label after mirroring the scene: y -> -y gives yaw -> -yaw, x -> -x gives yaw -> pi - yaw
  M.mirror = (a, mode) => (mode === 'y' ? M.wrap(-a) : mode === 'x' ? M.wrap(PI - a) : M.wrap(a));

  // global augmentation as in the final-assignment loader: mirror first, then rotate counterclockwise by r about the vertical axis
  M.augPoint = (x, y, mode, r) => {
    const mx = mode === 'x' ? -x : x, my = mode === 'y' ? -y : y, c = Math.cos(r), s = Math.sin(r);
    return [c * mx - s * my, s * mx + c * my];
  };
  M.augYaw = (a, mode, r) => M.wrap(M.mirror(a, mode) + r);

  // points on the sides of a box b = {x, y, l, w, yaw} that face a sensor at the origin (spacing step, seeded jitter)
  M.visiblePoints = (b, step, seed) => {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), W = (u, v) => [b.x + u * c - v * s, b.y + u * s + v * c];
    const K = [[b.l / 2, b.w / 2], [b.l / 2, -b.w / 2], [-b.l / 2, -b.w / 2], [-b.l / 2, b.w / 2]];
    let st = (seed >>> 0) || 1; const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    const out = [];
    for (let k = 0; k < 4; k++) {
      const p0 = K[k], p1 = K[(k + 1) % 4], mu = (p0[0] + p1[0]) / 2, mv = (p0[1] + p1[1]) / 2;
      const nu = Math.sign(mu), nv = Math.sign(mv), nx = nu * c - nv * s, ny = nu * s + nv * c, [mx, my] = W(mu, mv);
      if (-nx * mx - ny * my <= 0) continue;                                    // side faces away from the sensor
      const n = Math.max(2, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / step));
      for (let i = 0; i <= n; i++) {
        const t = i / n, j = (rnd() - 0.5) * 0.08;
        out.push(W(p0[0] + (p1[0] - p0[0]) * t + nu * j, p0[1] + (p1[1] - p0[1]) * t + nv * j));
      }
    }
    return out;
  };

  // KITTI AOS similarity of one true positive
  M.aos = (d) => (1 + Math.cos(d)) / 2;

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.YawMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
