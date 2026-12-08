/* PointPillars input stage: a simulated 64-beam lidar scan (2-D ray casting with beam elevations) or a sparse radar scan,
   and the pillar grouping with a cap of N points per pillar and P pillars per scan. No DOM (also runs in node). */
(function (root) {
  const M = {};
  M.H = 1.73;   // lidar height (m)

  /* presets: final assignment (centerpoint.yaml, centerpoint_radar.yaml) and KITTI PointPillars (Lang et al., 2019).
     P is the inference value of max_voxels (training value in Ptrain); D = raw features + 3 cluster offsets + 2 pillar-center offsets */
  M.PRESETS = {
    lidar: { range: { x: [0, 51.2], y: [-25.6, 25.6] }, size: 0.16, N: 10, P: 40000, Ptrain: 16000, raw: 4, D: 9, fov: 90, sensor: 'lidar' },
    radar: { range: { x: [0, 51.2], y: [-25.6, 25.6] }, size: 0.32, N: 5, P: 20000, Ptrain: 8000, raw: 7, D: 12, fov: 90, sensor: 'radar' },
    kitti: { range: { x: [0, 69.12], y: [-39.68, 39.68] }, size: 0.16, N: 100, P: 12000, Ptrain: 12000, raw: 4, D: 9, fov: 45, sensor: 'lidar' },
  };

  /* scene: axis-aligned boxes [x, y, l (along x), w (along y), height, kind] */
  const car = (x, y) => [x, y, 4.2, 1.8, 1.5, 'car'];
  M.scene = [
    car(8.2, 3.1), car(12.5, -4.3), car(21, 4.6), car(27, 1.6), car(33.5, -4.4), car(47, 4.5), car(56, -4.2),
    [6.2, -2.4, 0.6, 0.6, 1.75, 'ped'],                                   // pedestrian
    [16, -6.6, 1.8, 0.6, 1.7, 'cyc'],                                     // cyclist
    [40, 11.3, 58, 0.6, 6, 'wall'], [26, -12.2, 28, 0.6, 5, 'wall'], [57.5, -12.2, 23, 0.6, 7, 'wall'],   // building walls
    [15, 8.6, 0.3, 0.3, 4, 'pole'], [30, 8.6, 0.3, 0.3, 4, 'pole'], [45, 8.6, 0.3, 0.3, 4, 'pole'], [60, 8.6, 0.3, 0.3, 4, 'pole'], [19, -9.6, 0.3, 0.3, 4, 'pole'], [37, -9.6, 0.3, 0.3, 4, 'pole'],
    [23, 10.2, 1.2, 1.0, 0.7, 'bush'], [36, -11.0, 1.5, 1.0, 0.8, 'bush'], [51, 10.1, 1.0, 1.0, 0.6, 'bush'], [11, -8.8, 0.9, 0.9, 0.6, 'bush'],
  ];
  const inRange = (R, x, y) => x >= R.x[0] && x < R.x[1] && y >= R.y[0] && y < R.y[1];
  const makeRnd = (s0) => { let s = s0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  /* slab test of a 2-D ray from the origin against every box: sorted [t0, t1, height, kind] */
  function hitsOf(dx, dy, maxR) {
    const hits = [];
    M.scene.forEach(([cx, cy, l, w, h, kind]) => {
      let t0 = 0, t1 = maxR;
      for (const [d, lo, hi] of [[dx, cx - l / 2, cx + l / 2], [dy, cy - w / 2, cy + w / 2]]) {
        if (Math.abs(d) < 1e-12) { if (lo > 0 || hi < 0) { t0 = 1; t1 = 0; } continue; }
        let ta = lo / d, tb = hi / d; if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (t0 < t1) hits.push([t0, t1, h, kind]);
    });
    return hits.sort((p, q) => p[0] - q[0]);
  }
  function finish(xs, ys, rnd) {
    const n = xs.length, order = new Uint32Array(n);   // a fixed random permutation: the point order seen by the voxelizer
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    return { x: Float32Array.from(xs), y: Float32Array.from(ys), n, order };
  }

  /* lidar: 64 beams from +2 to -24.8 degrees, 0.18 degree azimuth steps within +-fov degrees */
  M.lidarScan = function (R, fov) {
    const xs = [], ys = [], rnd = makeRnd(12345);
    const nb = 64, e0 = 2, e1 = -24.8, maxR = 80;
    const tanE = Array.from({ length: nb }, (_, b) => Math.tan((e0 + (e1 - e0) * b / (nb - 1)) * Math.PI / 180));
    for (let a = -fov; a <= fov + 1e-9; a += 0.18) {
      const az = a * Math.PI / 180, dx = Math.cos(az), dy = Math.sin(az), hits = hitsOf(dx, dy, maxR);
      for (let b = 0; b < nb; b++) {
        const te = tanE[b], dg = te < 0 ? M.H / -te : Infinity;
        let d = -1;
        for (const [t0, t1, h] of hits) {
          if (t0 >= dg) break;
          const z = M.H + t0 * te;
          if (z >= 0 && z <= h) { d = t0; break; }
          if (te < 0 && M.H > h) { const dh = (M.H - h) / -te; if (dh >= t0 && dh <= t1) { d = dh; break; } }
        }
        if (d < 0 && dg < maxR) d = dg;
        if (d < 0) continue;
        d += (rnd() - 0.5) * 0.04;
        const x = d * dx, y = d * dy;
        if (inRange(R, x, y)) { xs.push(x); ys.push(y); }
      }
    }
    return finish(xs, ys, rnd);
  };

  /* radar: one ray per 0.5 degree within +-70 degrees; the first surface hit returns a detection with a probability that depends on
     the surface and the range, with range and azimuth noise; plus uniformly scattered clutter. No ground returns. */
  M.radarScan = function (R) {
    const xs = [], ys = [], rnd = makeRnd(4242), P0 = { car: 0.9, ped: 0.6, cyc: 0.7, wall: 0.45, pole: 0.8, bush: 0.5 };
    const add = (d, az) => { const x = d * Math.cos(az), y = d * Math.sin(az); if (inRange(R, x, y)) { xs.push(x); ys.push(y); } };
    for (let a = -70; a <= 70 + 1e-9; a += 0.5) {
      const az0 = a * Math.PI / 180, hits = hitsOf(Math.cos(az0), Math.sin(az0), 80);
      if (!hits.length) continue;
      const [t0, , , kind] = hits[0];
      if (rnd() < P0[kind] * Math.exp(-t0 / 60)) add(t0 + 0.1 * (rnd() + rnd() - 1), az0 + (rnd() - 0.5) * 0.6 * Math.PI / 180);
      if (kind === 'car' && rnd() < 0.5) add(t0 + 0.3 + 0.6 * rnd(), az0 + (rnd() - 0.5) * Math.PI / 180);   // a second return from the same car
    }
    for (let k = 0; k < 160; k++) { const r = 2 + 55 * Math.sqrt(rnd()), az = (rnd() * 140 - 70) * Math.PI / 180; add(r, az); }   // clutter
    return finish(xs, ys, rnd);
  };
  const cache = {};
  M.scanFor = (key) => cache[key] || (cache[key] = M.PRESETS[key].sensor === 'radar' ? M.radarScan(M.PRESETS[key].range) : M.lidarScan(M.PRESETS[key].range, M.PRESETS[key].fov));

  M.gridSize = (s, R) => [Math.ceil((R.x[1] - R.x[0]) / s - 1e-9), Math.ceil((R.y[1] - R.y[0]) / s - 1e-9)];
  M.cellOf = (x, y, s, ny, R) => Math.floor((x - R.x[0]) / s) * ny + Math.floor((y - R.y[0]) / s);

  /* hard voxelization: points in scan order; a new pillar gets a slot while fewer than P are in use, each pillar keeps its first N points.
     state per point: 0 kept, 1 dropped (pillar full), 2 dropped (no pillar slot) */
  M.pillarize = function (sc, s, N, P, R) {
    const [nx, ny] = M.gridSize(s, R), cells = nx * ny;
    const cell = new Int32Array(sc.n), count = new Uint32Array(cells), slot = new Int32Array(cells).fill(-1), state = new Uint8Array(sc.n);
    let used = 0, dropN = 0, dropP = 0;
    for (let k = 0; k < sc.n; k++) {
      const i = sc.order[k], c = M.cellOf(sc.x[i], sc.y[i], s, ny, R); cell[i] = c; count[c]++;
      if (slot[c] < 0) { if (used < P) slot[c] = used++; else { state[i] = 2; dropP++; continue; } }
      if (count[c] > N) { state[i] = 1; dropN++; }
    }
    let nonEmpty = 0, single = 0; for (let c = 0; c < cells; c++) { if (count[c]) nonEmpty++; if (count[c] === 1) single++; }
    return { nx, ny, cells, cell, count, slot, state, used, nonEmpty, single, dropN, dropP };
  };
  /* histogram of points per non-empty pillar in bins (2^(k-1), 2^k], k = 0..10 (k = 10 collects everything above 512) */
  M.hist = function (r) {
    const h = new Array(11).fill(0);
    for (let c = 0; c < r.cells; c++) { const v = r.count[c]; if (v) h[Math.min(10, Math.ceil(Math.log2(v) - 1e-9))]++; }
    return h;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.PillarMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
