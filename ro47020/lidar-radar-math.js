/* Lidar and radar point density on a car: ray casting of a lidar beam pattern and a range-azimuth radar cell model.
   No DOM (also runs in node for testing). Frame: sensor at the origin, x along the line of sight, y left, z up, ground at z = 0. */
(function (root) {
  const M = {}, D2R = Math.PI / 180;
  M.HS = 1.73;                               // lidar height above the ground (m)
  M.CAR = { l: 4.5, w: 1.8, h: 1.5 };

  /* footprint of the car (center cx on the x axis, heading psi relative to the line of sight) */
  function nearest(cx, psi) {                // distance from the origin to the closest point of the footprint
    const c = Math.cos(psi), s = Math.sin(psi), px = -cx, py = 0;
    const lx = c * px + s * py, ly = -s * px + c * py;
    const qx = Math.max(-M.CAR.l / 2, Math.min(M.CAR.l / 2, lx)), qy = Math.max(-M.CAR.w / 2, Math.min(M.CAR.w / 2, ly));
    return Math.hypot(lx - qx, ly - qy);
  }
  /* place the car straight ahead so that its closest point is at range r */
  M.place = function (r, psi) {
    let cx = r + M.CAR.l / 2;
    for (let k = 0; k < 40; k++) cx += r - nearest(cx, psi);
    return { x: cx, y: 0, yaw: psi, l: M.CAR.l, w: M.CAR.w, h: M.CAR.h };
  };

  /* 2-D ray at azimuth a from the origin against the footprint: [d_in, d_out] (horizontal distances) or null */
  function ray2d(car, a) {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw), dx = Math.cos(a), dy = Math.sin(a);
    const ox = -car.x * c - car.y * s, oy = car.x * s - car.y * c, ux = c * dx + s * dy, uy = -s * dx + c * dy;
    let t0 = 0, t1 = Infinity;
    for (const [o, u, h] of [[ox, ux, car.l / 2], [oy, uy, car.w / 2]]) {
      if (Math.abs(u) < 1e-12) { if (Math.abs(o) > h) return null; continue; }
      let a1 = (-h - o) / u, a2 = (h - o) / u; if (a1 > a2) { const t = a1; a1 = a2; a2 = t; }
      t0 = Math.max(t0, a1); t1 = Math.min(t1, a2); if (t0 > t1) return null;
    }
    return t0 > 0 ? [t0, t1] : null;
  }
  M.ray2d = ray2d;

  /* angular extent of the footprint seen from the origin (rad) */
  M.extent = function (car) {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw); let lo = Infinity, hi = -Infinity;
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      const x = car.x + u * car.l / 2 * c - v * car.w / 2 * s, y = car.y + u * car.l / 2 * s + v * car.w / 2 * c, a = Math.atan2(y, x);
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    return [lo, hi];
  };

  M.beams = (o) => { const out = []; for (let k = 0; k < o.nb; k++) out.push((2 - k * o.fov / (o.nb - 1)) * D2R); return out; };

  /* lidar: rays at azimuths (k + 0.5) * daz, o = {daz (deg), nb, fov (deg)}; returns hits and counts */
  M.lidar = function (car, o, keep) {
    const daz = o.daz * D2R, [lo, hi] = M.extent(car), els = M.beams(o), hits = [], perBeam = new Array(o.nb).fill(0);
    let total = 0;
    for (let k = Math.ceil(lo / daz - 0.5); (k + 0.5) * daz <= hi; k++) {
      const a = (k + 0.5) * daz, iv = ray2d(car, a); if (!iv) continue;
      for (let b = 0; b < els.length; b++) {
        const t = Math.tan(els[b]), zin = M.HS + iv[0] * t, zout = M.HS + iv[1] * t;
        let d = null;
        if (zin < 0) continue;                                  // ground before the car
        if (zin <= car.h) d = iv[0];                            // side or rear face
        else if (zout <= car.h) d = (car.h - M.HS) / t;          // roof
        if (d == null) continue;
        total++; perBeam[b]++;
        if (keep) hits.push({ a, e: els[b], x: d * Math.cos(a), y: d * Math.sin(a), z: M.HS + d * t, b });
      }
    }
    return { total, perBeam: Math.max(0, ...perBeam), beamsHit: perBeam.filter((v) => v > 0).length, hits };
  };

  /* radar: the visible surface is sampled finely and grouped into azimuth cells of width daz (centered on 0 deg); each occupied
     cell gives one detection, at the surface sample closest to the mean of the cell, with radial velocity v_r = v . p / |p|.
     Range cells of DR metres only set where the detection is drawn. */
  M.DR = 0.4;
  M.radar = function (car, o) {
    const [lo, hi] = M.extent(car), step = 0.01 * D2R, daz = o.daz * D2R, cells = new Map();
    const vx = (o.v || 0) * Math.cos(car.yaw), vy = (o.v || 0) * Math.sin(car.yaw);
    for (let a = lo + step / 2; a < hi; a += step) {
      const iv = ray2d(car, a); if (!iv) continue;
      const d = iv[0], j = Math.round(a / daz), c = cells.get(j) || { j, pts: [] };
      c.pts.push([d * Math.cos(a), d * Math.sin(a)]); cells.set(j, c);
    }
    return [...cells.values()].map((c) => {
      const mx = c.pts.reduce((s, p) => s + p[0], 0) / c.pts.length, my = c.pts.reduce((s, p) => s + p[1], 0) / c.pts.length;
      let best = c.pts[0], bd = Infinity; c.pts.forEach((p) => { const dd = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (dd < bd) { bd = dd; best = p; } });
      const [x, y] = best, r = Math.hypot(x, y);
      return { x, y, j: c.j, i: Math.floor(r / M.DR), vr: (vx * x + vy * y) / r };
    });
  };
  M.vrCenter = (car, v) => v * Math.cos(car.yaw);              // car straight ahead: line of sight along x

  /* Ego motion: the ego vehicle drives along x at speed ve. The radar measures the radial component of the relative velocity,
     v_r = (v_obj - v_ego) . p / |p|; the compensated value v_r,comp = v_r + ve x / |p| is the radial velocity over the ground. */
  M.measured = (vrc, x, y, ve) => vrc - ve * x / Math.hypot(x, y);

  /* Radar clutter in the world (fixed, seeded): reflections from a curb at y = -4 m and from other static structure
     (v_r,comp about 0), and false detections from noise (random v_r,comp). */
  M.CLUTTER = (function () {
    let s = 20240611; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), out = [];
    for (let x = 3; x < 112; x += 2.2 + 1.6 * rnd()) out.push({ x, y: -4 + 0.25 * (rnd() - 0.5), vrc: 0.15 * (rnd() - 0.5), kind: 'static' });
    for (let x = 3; x < 112; x += 3 + 4 * rnd()) out.push({ x, y: 9 * (rnd() - 0.5), vrc: 0.15 * (rnd() - 0.5), kind: 'static' });
    for (let x = 4; x < 112; x += 6 + 6 * rnd()) out.push({ x, y: 9 * (rnd() - 0.5), vrc: 6 * (rnd() - 0.5), kind: 'false' });
    return out;
  })();
  /* clutter that the radar can see with the car in place: not inside the car, not in its shadow */
  M.clutter = function (car) {
    const [lo, hi] = M.extent(car), c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    return M.CLUTTER.filter((p) => {
      const dx = p.x - car.x, dy = p.y - car.y, u = c * dx + s * dy, v = -s * dx + c * dy;
      if (Math.abs(u) < car.l / 2 + 0.4 && Math.abs(v) < car.w / 2 + 0.4) return false;
      const a = Math.atan2(p.y, p.x), iv = a > lo && a < hi ? ray2d(car, a) : null;
      return !(iv && Math.hypot(p.x, p.y) > iv[0]);
    });
  };
  /* multipath ghost: the strongest car detection seen again at a larger range (a second bounce), with the same Doppler */
  M.ghost = function (dets) {
    if (!dets.length) return null;
    const d = dets.reduce((a, b) => (Math.abs(b.y) < Math.abs(a.y) ? b : a)), r = Math.hypot(d.x, d.y), k = (r + 7) / r;
    return { x: d.x * k, y: d.y * k, vrc: d.vr, kind: 'ghost' };
  };

  /* counts versus range for the plot */
  M.sweep = function (psi, lid, rad, rs) {
    return rs.map((r) => { const car = M.place(r, psi), L = M.lidar(car, lid); return { r, total: L.total, perBeam: L.perBeam, radar: M.radar(car, Object.assign({ v: 0 }, rad)).length }; });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.LRMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
