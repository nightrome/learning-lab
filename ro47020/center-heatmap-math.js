/* CenterPoint heatmap targets (Gaussian radius, Gaussian on the feature grid) and peak extraction, either by top-K selection and
   circle NMS (final assignment: max_pool_nms False, nms_type circle) or by a 3 x 3 max pool (CenterNet). No DOM (also runs in node). */
(function (root) {
  const M = {};
  M.PC = { x: [0, 51.2], y: [-25.6, 25.6] };   // point_cloud_range of the final assignment (x forward, y left)
  M.VOXEL = { lidar: 0.16, radar: 0.32 };      // pillar size of centerpoint.yaml and centerpoint_radar.yaml
  M.CIRCLE = { car: 4, pedestrian: 0.3, cyclist: 0.85 };   // test_cfg.min_radius: squared center distance (m^2)
  M.TOPK = 350;                                // bbox_coder.max_num: cells decoded per class

  /* gaussian_radius((height, width), min_overlap) as in CornerNet/CenterNet and CenterPoint (the three roots of the code, not re-derived) */
  M.radius = function (h, w, mo) {
    const b1 = h + w, c1 = w * h * (1 - mo) / (1 + mo), r1 = (b1 + Math.sqrt(b1 * b1 - 4 * c1)) / 2;
    const b2 = 2 * (h + w), c2 = (1 - mo) * w * h, r2 = (b2 + Math.sqrt(b2 * b2 - 16 * c2)) / 2;
    const a3 = 4 * mo, b3 = -2 * mo * (h + w), c3 = (mo - 1) * w * h, r3 = (b3 + Math.sqrt(b3 * b3 - 4 * a3 * c3)) / 2;
    return { r1, r2, r3, min: Math.min(r1, r2, r3) };
  };
  /* radius in feature cells for an object l x w (m): max(min_radius, int(gaussian_radius)); cell = voxel * out_size_factor */
  M.objRadius = function (l, w, cell, mo, minR) {
    const L = l / cell, W = w / cell, g = M.radius(L, W, mo);
    return { L, W, raw: g.min, r: Math.max(minR, Math.floor(g.min)), cell };
  };
  M.gauss = (dx, dy, r) => { const sg = (2 * r + 1) / 6; return Math.exp(-(dx * dx + dy * dy) / (2 * sg * sg)); };

  /* targets on a crop of the grid: o = {x0, y0, n (cells per side), cell, mo, minR}; objs = [{x, y, l, w, cls}]
     returns per class a Float32Array n*n indexed [i * n + j], i along x, j along y, plus each object's center cell and radius */
  M.targets = function (objs, classes, o) {
    const cell = o.cell, H = {}, info = [];
    classes.forEach((c) => { H[c] = new Float32Array(o.n * o.n); });
    objs.forEach((ob) => {
      const R = M.objRadius(ob.l, ob.w, cell, o.mo, o.minR), r = R.r;
      const ci = Math.floor((ob.x - M.PC.x[0]) / cell) - Math.round((o.x0 - M.PC.x[0]) / cell);
      const cj = Math.floor((ob.y - M.PC.y[0]) / cell) - Math.round((o.y0 - M.PC.y[0]) / cell);
      info.push({ ci, cj, r, R });
      const A = H[ob.cls];
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
        if (i < 0 || j < 0 || i >= o.n || j >= o.n) continue;
        const v = M.gauss(i - ci, j - cj, r), k = i * o.n + j; if (v > A[k]) A[k] = v;
      }
    });
    return { H, info };
  };

  /* smooth zero-mean, unit-variance noise field (3 x 3 box filter of white noise), reproducible per seed */
  M.noise = function (n, seed) {
    let s = seed >>> 0 || 1; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const w = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) { let u = 0; while (u === 0) u = rnd(); w[k] = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); }
    const out = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let a = 0, c = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const p = i + di, q = j + dj; if (p >= 0 && q >= 0 && p < n && q < n) { a += w[p * n + q]; c++; } }
      out[i * n + j] = a / Math.sqrt(c);
    }
    return out;
  };
  /* a plausible network output: peakier than the target (focal loss), confident background, noisy near objects */
  M.predict = (T, N, sigma) => T.map((t, k) => Math.max(0, Math.min(1, 0.9 * t * t * t + sigma * N[k] * (0.25 + t))));

  /* CenterNet: cells equal to the maximum of their 3 x 3 neighborhood (max pooling, stride 1, padding 1) and above thr */
  M.peaks = function (A, n, thr) {
    const out = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = A[i * n + j]; if (!(v > thr)) continue;
      let ok = true;
      for (let di = -1; di <= 1 && ok; di++) for (let dj = -1; dj <= 1; dj++) { const p = i + di, q = j + dj; if (p >= 0 && q >= 0 && p < n && q < n && A[p * n + q] > v) { ok = false; break; } }
      if (ok) out.push([i, j, v]);
    }
    return out;
  };
  /* final assignment: the K highest cells above thr, decoded at their cell centers (metres), then circle NMS:
     in score order, a cell is dropped if its squared distance to a kept center is <= r2 */
  M.circlePeaks = function (A, n, thr, cell, r2, K) {
    const cand = [];
    for (let k = 0; k < n * n; k++) if (A[k] > thr) cand.push(k);
    cand.sort((a, b) => A[b] - A[a]);
    const kept = [];
    cand.slice(0, K || M.TOPK).forEach((k) => {
      const i = Math.floor(k / n), j = k % n;
      if (kept.every((p) => ((p[0] - i) * cell) ** 2 + ((p[1] - j) * cell) ** 2 > r2)) kept.push([i, j, A[k]]);
    });
    return kept;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.HeatMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
