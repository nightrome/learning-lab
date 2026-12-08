/* Intersection over union of two BEV boxes, axis-aligned or rotated, by convex polygon clipping. No DOM (also runs in node). */
(function (root) {
  const M = {};

  /* box {x, y, l, w, yaw}: l along the heading, yaw measured from the x axis; corners counter-clockwise */
  M.corners = function (b) {
    const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0), hl = b.l / 2, hw = b.w / 2;
    return [[hl, hw], [-hl, hw], [-hl, -hw], [hl, -hw]].map(([u, v]) => [b.x + c * u - s * v, b.y + s * u + c * v]);
  };
  M.area = function (p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) { const P = p[i], Q = p[(i + 1) % p.length]; a += P[0] * Q[1] - Q[0] * P[1]; }
    return Math.abs(a) / 2;
  };
  /* Sutherland-Hodgman: clip a polygon by a convex counter-clockwise polygon */
  M.clip = function (subj, cp) {
    let out = subj;
    for (let i = 0; i < cp.length && out.length; i++) {
      const A = cp[i], B = cp[(i + 1) % cp.length];
      const side = (P) => (B[0] - A[0]) * (P[1] - A[1]) - (B[1] - A[1]) * (P[0] - A[0]);
      const inp = out; out = [];
      for (let j = 0; j < inp.length; j++) {
        const P = inp[j], Q = inp[(j + 1) % inp.length], sp = side(P), sq = side(Q), pin = sp >= -1e-12, qin = sq >= -1e-12;
        const cut = () => { const t = sp / (sp - sq); return [P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]; };
        if (qin) { if (!pin) out.push(cut()); out.push(Q); } else if (pin) out.push(cut());
      }
    }
    return out;
  };
  M.iou = function (a, b) {
    const pa = M.corners(a), pb = M.corners(b), poly = M.clip(pa, pb);
    const inter = poly.length >= 3 ? M.area(poly) : 0, union = a.l * a.w + b.l * b.w - inter;
    return { inter, union, iou: union > 0 ? inter / union : 0, poly, pa, pb };
  };
  /* generalized IoU with the smallest axis-aligned enclosing box (exact for axis-aligned boxes) */
  M.giou = function (a, b) {
    const r = M.iou(a, b), all = r.pa.concat(r.pb);
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const C = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    return r.iou - (C - r.union) / C;
  };
  /* IoU when the prediction is moved to gt.x + dx (its y, size and yaw unchanged) */
  M.atDx = (gt, pred, dx) => M.iou(gt, Object.assign({}, pred, { x: gt.x + dx })).iou;
  /* interval of dx with IoU >= t (IoU is quasi-concave in a translation), or null */
  M.interval = function (gt, pred, t) {
    const R = (gt.l + gt.w + pred.l + pred.w), n = 400;
    let best = -1, bx = 0;
    for (let i = 0; i <= n; i++) { const dx = -R + 2 * R * i / n, v = M.atDx(gt, pred, dx); if (v > best) { best = v; bx = dx; } }
    if (best < t) return null;
    const edge = (lo, hi) => { // f(lo) >= t > f(hi) or reverse; bisection
      const flo = M.atDx(gt, pred, lo) >= t;
      for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if ((M.atDx(gt, pred, m) >= t) === flo) lo = m; else hi = m; }
      return (lo + hi) / 2;
    };
    return [edge(bx, -R), edge(bx, R)];
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.IoUMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
