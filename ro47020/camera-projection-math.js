/* Projecting lidar into the image: synthetic street scene, ray-cast lidar scan and pinhole projection with calibration errors.
   No DOM (also runs in node for testing). Frame: x forward, y left, z up, ground at z = 0. */
(function (root) {
  const M = {};
  M.IMG = { w: 1242, h: 375, cu: 621, cv: 188 };
  M.LIDAR_Z = 1.73;

  // boxes: center x, y, bottom z0, length l (along yaw), width w, height h, yaw; cls marks objects that get a 2-D box
  M.objects = [
    { x: 10, y: -3.4, l: 4.4, w: 1.8, h: 1.5, yaw: 0, cls: 'car', v: 0 },
    { x: 21, y: 2.2, l: 4.6, w: 1.85, h: 1.55, yaw: Math.PI, cls: 'car', v: 10 },
    { x: 33, y: -3.2, l: 4.4, w: 1.8, h: 1.45, yaw: 0.05, cls: 'car', v: 0 },
    { x: 55, y: 1.8, l: 4.5, w: 1.8, h: 1.5, yaw: Math.PI, cls: 'car', v: 14 },
    { x: 16, y: -8.6, l: 4.3, w: 1.8, h: 1.5, yaw: 0, cls: 'car', v: 0 },
    { x: 25, y: -8.7, l: 4.5, w: 1.8, h: 1.6, yaw: 0, cls: 'car', v: 0 },
    { x: 13, y: 8.8, l: 4.4, w: 1.8, h: 1.5, yaw: Math.PI, cls: 'car', v: 0 },
    { x: 40, y: -6.0, l: 0.5, w: 0.5, h: 1.75, yaw: Math.PI / 2, cls: 'pedestrian', v: 1.4 },
    { x: 15, y: 0.5, l: 1.8, w: 0.6, h: 1.7, yaw: Math.PI / 2, cls: 'cyclist', v: 6 },
    { x: -9, y: -3.4, l: 4.4, w: 1.8, h: 1.5, yaw: 0, cls: 'car', v: 0 },
  ];
  // v: speed (m/s) along the yaw direction; the ego vehicle is at rest
  // static structure: building fronts and poles (no 2-D boxes)
  M.static = [
    { x: 30, y: 12.5, l: 120, w: 1, h: 8, yaw: 0 }, { x: 30, y: -12.5, l: 120, w: 1, h: 8, yaw: 0 },
    { x: 12, y: 7.4, l: 0.25, w: 0.25, h: 4, yaw: 0 }, { x: 30, y: 7.4, l: 0.25, w: 0.25, h: 4, yaw: 0 },
    { x: 48, y: 7.4, l: 0.25, w: 0.25, h: 4, yaw: 0 }, { x: 20, y: -7.0, l: 0.25, w: 0.25, h: 4, yaw: 0 },
    { x: 42, y: -7.0, l: 0.25, w: 0.25, h: 4, yaw: 0 },
  ];

  /* ray (origin o, unit direction d) against a yawed box: entry distance or Infinity (slab test in the box frame) */
  function hitBox(o, d, b) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    const px = o[0] - b.x, py = o[1] - b.y;
    const lo = [c * px + s * py, -s * px + c * py, o[2] - (b.z0 || 0)], ld = [c * d[0] + s * d[1], -s * d[0] + c * d[1], d[2]];
    const half = [b.l / 2, b.w / 2], ext = [[-half[0], half[0]], [-half[1], half[1]], [0, b.h]];
    let t0 = 0, t1 = Infinity;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(ld[k]) < 1e-12) { if (lo[k] < ext[k][0] || lo[k] > ext[k][1]) return Infinity; continue; }
      let a = (ext[k][0] - lo[k]) / ld[k], bb = (ext[k][1] - lo[k]) / ld[k];
      if (a > bb) { const t = a; a = bb; bb = t; }
      if (a > t0) t0 = a; if (bb < t1) t1 = bb; if (t0 > t1) return Infinity;
    }
    return t0 > 0 ? t0 : Infinity;
  }
  M.hitBox = hitBox;

  /* HDL-64E-like scan: 64 beams from +2 deg to -24.8 deg, azimuth step az (deg), max range 80 m */
  M.scan = function (az) {
    const pts = [], o = [0, 0, M.LIDAR_Z], all = M.objects.map((b, i) => ({ b, id: i })).concat(M.static.map((b) => ({ b, id: -1 })));
    const nb = 64, step = az || 0.3;
    for (let k = 0; k < nb; k++) {
      const el = (2 - k * 26.8 / (nb - 1)) * Math.PI / 180, ce = Math.cos(el), se = Math.sin(el);
      for (let a = -180; a < 180; a += step) {
        const ar = a * Math.PI / 180, d = [ce * Math.cos(ar), ce * Math.sin(ar), se];
        let t = d[2] < 0 ? -o[2] / d[2] : Infinity, id = -2;
        for (const it of all) { const tt = hitBox(o, d, it.b); if (tt < t) { t = tt; id = it.id; } }
        if (t > 80 || t < 0.5) continue;
        pts.push({ x: o[0] + t * d[0], y: o[1] + t * d[1], z: Math.max(0, o[2] + t * d[2]), id });
      }
    }
    return pts;
  };

  /* camera at (0, 0, h) looking along x: X = -y (right), Y = h - z (down), Z = x (forward).
     Calibration error: yaw error dpsi (rad) rotates the points about the vertical axis, lateral error dt (m) shifts X. */
  M.toCam = function (p, cal) {
    const c = Math.cos(cal.dpsi || 0), s = Math.sin(cal.dpsi || 0);
    const x = c * p.x - s * p.y, y = s * p.x + c * p.y;
    return [-y + (cal.dt || 0), cal.h - p.z, x];
  };
  M.project = function (Pc, f) { return [M.IMG.cu + f * Pc[0] / Pc[2], M.IMG.cv + f * Pc[1] / Pc[2]]; };
  M.inImage = (uv) => uv[0] >= 0 && uv[0] < M.IMG.w && uv[1] >= 0 && uv[1] < M.IMG.h;

  /* ground-truth 2-D box of an object with the true calibration, at the camera time (lidar time + tau): min/max over the 8 projected corners, clipped to the image */
  M.box2d = function (b0, f, h, tau) {
    const dv = (b0.v || 0) * (tau || 0), b = Object.assign({}, b0, { x: b0.x + dv * Math.cos(b0.yaw), y: b0.y + dv * Math.sin(b0.yaw) });
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const a of [-1, 1]) for (const e of [-1, 1]) for (const z of [0, b.h]) {
      const x = b.x + a * b.l / 2 * c - e * b.w / 2 * s, y = b.y + a * b.l / 2 * s + e * b.w / 2 * c;
      const Pc = M.toCam({ x, y, z }, { h, dpsi: 0, dt: 0 });
      if (Pc[2] <= 0.5) return null;
      const [u, v] = M.project(Pc, f); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    u0 = Math.max(0, u0); v0 = Math.max(0, v0); u1 = Math.min(M.IMG.w, u1); v1 = Math.min(M.IMG.h, v1);
    return u1 > u0 && v1 > v0 ? [u0, v0, u1, v1] : null;
  };

  /* pixel shift caused by each error. Yaw: depends on the viewing angle, not on the depth; uoff = u - cu of the point
     (0 at the principal point, about +-621 px at the image edges). Lateral: f dt / Z for every pixel. Time offset tau:
     an object crossing the line of sight at VREF m/s moves VREF tau between the lidar and the camera capture. */
  M.VREF = 10;
  M.shiftYawAt = (f, dpsi, uoff) => Math.abs(f * Math.tan(Math.atan(uoff / f) - dpsi) - uoff);
  M.shiftYawEdge = (f, dpsi) => Math.max(M.shiftYawAt(f, dpsi, -M.IMG.cu), M.shiftYawAt(f, dpsi, M.IMG.w - M.IMG.cu));
  M.shift = (kind, f, dpsi, dt, Z, tau) => (kind === 'yaw' ? f * Math.tan(Math.abs(dpsi)) : kind === 'lateral' ? f * Math.abs(dt) / Z
    : kind === 'time' ? f * M.VREF * (tau || 0) / Z : 0);
  M.metric = (kind, dpsi, dt, Z, tau) => (kind === 'yaw' ? Z * Math.tan(Math.abs(dpsi)) : kind === 'lateral' ? Math.abs(dt) : kind === 'time' ? M.VREF * (tau || 0) : 0);

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.CamMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
