/* Gaussian splatting: six anisotropic 2-D Gaussians rendered by alpha compositing, covariance from scale and rotation,
   and the compositing order at a probe pixel. Maths in gaussian-splatting-math.js. */
(function () {
  const C = TUD.col, M = GSMath, D2R = Math.PI / 180, IW = M.W, IH = M.H;
  const P = TUD.page({
    course: 'ro47020', id: 'gaussian-splatting',
    goal: 'Construct the covariance of a Gaussian from its scale and rotation, compute the color of a pixel by depth-sorted alpha compositing, and count the parameters that each 3D Gaussian stores.',
  });
  document.head.append(TUD.el('style', { html: `
    .gs-tab { width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 10px; }
    .gs-tab th { font-weight: 600; color: var(--ink2); text-align: right; padding: 3px 8px; border-bottom: 1px solid var(--line); }
    .gs-tab th:nth-child(-n+2) { text-align: left; }
    .gs-tab td { font: 600 14px var(--mono); text-align: right; padding: 3px 8px; border-bottom: 1px solid var(--line); }
    .gs-tab td:nth-child(-n+2) { text-align: left; font-family: var(--sans); }
    .gs-tab i.chip { display: inline-block; width: 11px; height: 11px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; }
    .gs-tab tr.sel td { color: var(--hi); }
  ` }));

  const PROBE0 = [71, 59];   // default probe pixel, where #1 and #2 overlap
  let gs = M.initial(), sel = 0, sorted = true, probe = PROBE0.slice(), dragOff = null, dragging = false;
  /* scene colors of the six Gaussians: fixed (they are object colors, not meanings), and kept apart from accent, accent2,
     q, hi, good, neg and the ink2 grays of all four themes (CIEDE2000 at least 17 to each, at least 15 between them) */
  const pal = () => ['#A3C45A', '#3E4A6B', '#9E6B4A', '#C2B280', '#E0B0A0', '#5F6B2A'];
  const rgb = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  /* dark or light label text on a fill, whichever has the higher contrast (same two grays as TUD.grayText) */
  const textOn = (hex) => { const Y = rgb(hex).reduce((s, c, k) => { c /= 255; return s + [0.2126, 0.7152, 0.0722][k] * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); }, 0); return TUD.grayText(Y > 0.175 ? 1 : 0); };

  /* ---------- controls ---------- */
  const sSel = P.seg({ name: 'selected Gaussian', tip: 'Click a Gaussian in the image to select it; drag to move it.', value: 0,
    options: gs.map((g, i) => ({ v: i, label: String(i + 1) })), onPick: (v) => { sel = v; syncSliders(); update(); } });
  P.sep();
  const set = (k, f) => (v) => { gs[sel][k] = f ? f(v) : v; M.prepare(gs); update(); };
  const sSx = P.slider({ sym: '<i>s<sub>x</sub></i>', name: 'scale along the first axis', tip: 'Standard deviation in pixels.', min: 1, max: 40, step: 0.5, value: gs[0].sx, fmt: (v) => v.toFixed(1) + ' px', onInput: set('sx') });
  const sSy = P.slider({ sym: '<i>s<sub>y</sub></i>', name: 'scale along the second axis', tip: 'Standard deviation in pixels.', min: 1, max: 40, step: 0.5, value: gs[0].sy, fmt: (v) => v.toFixed(1) + ' px', onInput: set('sy') });
  const sTh = P.slider({ sym: '&theta;', name: 'rotation', tip: 'In image coordinates, with <i>y</i> pointing down.', min: -90, max: 90, step: 1, value: 25, fmt: (v) => v + '&deg;', onInput: set('th', (v) => v * D2R) });
  const sO = P.slider({ sym: '<i>o</i>', name: 'opacity', tip: 'Peak opacity at the center; 3DGS clamps &alpha; at 0.99.', min: 0.05, max: 1, step: 0.01, value: gs[0].o, fmt: (v) => v.toFixed(2), onInput: set('o') });
  const sZ = P.slider({ sym: '<i>z</i>', name: 'depth', tip: 'Distance from the camera; decides the compositing order.', min: 0.5, max: 10, step: 0.1, value: gs[0].z, fmt: (v) => v.toFixed(1), onInput: set('z') });
  P.sep();
  const tSort = P.toggle({ name: 'sort by depth', tip: 'When off, the Gaussians are composited in index order.', value: true, onChange: (v) => { sorted = v; update(); } });
  function syncSliders() { const g = gs[sel]; sSx.set(g.sx, true); sSy.set(g.sy, true); sTh.set(Math.round(g.th / D2R), true); sO.set(g.o, true); sZ.set(g.z, true); }

  /* ---------- figure ---------- */
  const RX = 12, RY = 34, S = 3.4, PX0 = 590;
  const off = document.createElement('canvas'); off.width = IW; off.height = IH;
  const octx = off.getContext('2d');
  let comp = { depth: null, index: null };
  const toScr = (x, y) => [RX + x * S, RY + y * S];

  function ellipse(g, G, k, sx0, sy0, sc, rot) {
    const c = Math.cos(rot), s = Math.sin(rot); g.beginPath();
    for (let t = 0; t <= 64; t++) { const a = t / 64 * 2 * Math.PI, u = k * sx0 * Math.cos(a), v = k * sy0 * Math.sin(a); const x = G[0] + (c * u - s * v) * sc, y = G[1] + (s * u + c * v) * sc; t ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath();
  }
  /* one segment per contributing Gaussian, width = weight; the selected one outlined in hi, the order in use framed in ink */
  function bar(g, x, y, w, h, c, active) {
    let cx = x, sx = null; const cols = pal();
    c.list.forEach((e) => {
      const ww = e.w * w; g.fillStyle = cols[e.i]; g.fillRect(cx, y, ww, h);
      if (ww > 22) TUD.label(g, '#' + (e.i + 1), cx + ww / 2, y + h / 2, { align: 'center', color: textOn(cols[e.i]), weight: 600 });
      if (e.i === sel) sx = [cx, ww];
      cx += ww;
    });
    g.fillStyle = TUD.a(C.ink2, 0.25); g.fillRect(cx, y, x + w - cx, h);
    if (x + w - cx > 26) TUD.label(g, 'bg', (cx + x + w) / 2, y + h / 2, { align: 'center' });
    g.strokeStyle = active ? C.ink : C.line; g.lineWidth = active ? 1.5 : 1; g.strokeRect(x - 1, y - 1, w + 2, h + 2);
    if (sx && sx[1] > 0.5) { g.strokeStyle = C.hi; g.lineWidth = 2; g.strokeRect(sx[0] + 1, y + 1, Math.max(1, sx[1] - 2), h - 2); }
  }
  function swatch(g, x, y, c) {
    const cols = pal().map(rgb), bg = rgb(C.bg), v = [0, 0, 0];
    c.list.forEach((e) => { for (let k = 0; k < 3; k++) v[k] += e.w * cols[e.i][k]; });
    for (let k = 0; k < 3; k++) v[k] = Math.round(TUD.clamp(v[k] + c.T * bg[k], 0, 255));
    g.fillStyle = 'rgb(' + v.join(',') + ')'; g.fillRect(x, y, 40, 30); g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, 39, 29);
  }

  const view = P.canvas(1000, 460, (g) => {
    TUD.legend(g, 16, 16, [{ label: 'selected Gaussian, 1σ and 2σ', color: C.hi, kind: 'line' }, { label: 'probe pixel', color: C.ink, kind: 'box' }]);

    /* rendered image */
    const img = M.render(gs, M.order(gs, sorted), pal().map(rgb), rgb(C.bg));
    octx.putImageData(new ImageData(img, IW, IH), 0, 0);
    g.imageSmoothingEnabled = false; g.drawImage(off, RX, RY, IW * S, IH * S); g.imageSmoothingEnabled = true;
    g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(RX - 0.5, RY - 0.5, IW * S + 1, IH * S + 1);
    g.save(); g.beginPath(); g.rect(RX, RY, IW * S, IH * S); g.clip();
    /* 1-sigma outline of every other Gaussian in its own color, so each footprint stays visible where they overlap */
    const cols = pal();
    gs.forEach((q, i) => { if (i === sel) return; g.strokeStyle = cols[i]; g.lineWidth = 1.5; ellipse(g, toScr(q.x, q.y), 1, q.sx, q.sy, S, q.th); g.stroke(); });
    const G = gs[sel], cS = toScr(G.x, G.y);
    g.strokeStyle = C.hi; g.lineWidth = 2; ellipse(g, cS, 1, G.sx, G.sy, S, G.th); g.stroke();
    g.lineWidth = 1.5; g.setLineDash([5, 4]); ellipse(g, cS, 2, G.sx, G.sy, S, G.th); g.stroke(); g.setLineDash([]);
    gs.forEach((q, i) => { const [x, y] = toScr(q.x, q.y); if (i === sel) return; g.fillStyle = TUD.a(C.bg, 0.75); g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); TUD.label(g, String(i + 1), x, y + 1, { align: 'center', color: C.ink, weight: 600 }); });
    TUD.handle(g, cS[0], cS[1], { active: dragging });
    const [qx, qy] = toScr(probe[0], probe[1]);
    g.strokeStyle = C.ink; g.lineWidth = 1.5; g.strokeRect(qx - 2, qy - 2, S + 4, S + 4);
    const pcx = qx + S / 2, pcy = qy + S / 2; g.beginPath();
    g.moveTo(qx - 10, pcy); g.lineTo(qx - 4, pcy); g.moveTo(qx + S + 4, pcy); g.lineTo(qx + S + 10, pcy);
    g.moveTo(pcx, qy - 10); g.lineTo(pcx, qy - 4); g.moveTo(pcx, qy + S + 4); g.lineTo(pcx, qy + S + 10); g.stroke();
    g.restore();

    /* covariance from scale and rotation, for the selected Gaussian */
    const m = Math.max(G.sx, G.sy), sc = 40 / m, ys = 100, panels = [[PX0 + 56, 'unit circle'], [PX0 + 196, 'scale S'], [PX0 + 336, 'rotate R']];
    panels.forEach(([x, lab], k) => {
      g.strokeStyle = TUD.a(C.ink2, 0.3); g.lineWidth = 1; g.beginPath(); g.moveTo(x - 50, ys); g.lineTo(x + 50, ys); g.moveTo(x, ys - 50); g.lineTo(x, ys + 50); g.stroke();
      g.strokeStyle = k === 2 ? C.hi : C.ink2; g.lineWidth = k === 2 ? 2 : 1.5;
      if (k === 0) { g.beginPath(); g.arc(x, ys, 25, 0, 7); } else ellipse(g, [x, ys], 1, G.sx, G.sy, sc, k === 2 ? G.th : 0);
      g.stroke();
      TUD.label(g, lab, x, ys + 64, { align: 'center' });
      if (k < 2) TUD.arrow(g, x + 54, ys, x + 84, ys, C.ink2, 1.2, 7);
    });

    /* compositing at the probe pixel in both orders */
    const BX = PX0, BW = 320;
    const ordLab = (t, on, y) => { TUD.label(g, t, BX, y, on ? { color: C.ink, weight: 600 } : {}); if (on) TUD.label(g, 'used in the image', BX + BW, y, { align: 'right', color: C.ink }); };
    ordLab('weights at the probe pixel, depth order', sorted, 222);
    bar(g, BX, 236, BW, 26, comp.depth, sorted); swatch(g, BX + BW + 14, 234, comp.depth);
    ordLab('weights at the probe pixel, index order', !sorted, 284);
    bar(g, BX, 298, BW, 26, comp.index, !sorted); swatch(g, BX + BW + 14, 296, comp.index);

    /* depths on a number line */
    const ax = TUD.axes(g, { x: BX, y: 372, w: BW + 40, h: 24 }, { x: [0, 10], y: [0, 1], xticks: [0, 2, 4, 6, 8, 10], yticks: [], grid: false, xlabel: 'depth z (camera at 0)' });
    gs.forEach((q, i) => { const x = ax.X(q.z); g.fillStyle = pal()[i]; g.beginPath(); g.arc(x, 384, i === sel ? 7 : 5.5, 0, 7); g.fill(); if (i === sel) { g.strokeStyle = C.hi; g.lineWidth = 2; g.beginPath(); g.arc(x, 384, 10, 0, 7); g.stroke(); } TUD.label(g, String(i + 1), x, 366, { align: 'center', color: C.ink, size: 11, weight: 600 }); });
  }, { caption: 'rendered image, covariance construction and compositing', label: 'Six 2-D Gaussians rendered by alpha compositing, the construction of the selected covariance, and the weights at the probe pixel' });

  /* table of the compositing at the probe pixel */
  const tab = TUD.el('table', { class: 'gs-tab' }); P.fig.parentNode.insertBefore(tab, P.ro);

  /* pointer: hover sets the probe pixel, click selects the Gaussian with the largest weight there, drag moves it */
  const pix = (x, y) => [Math.floor((x - RX) / S), Math.floor((y - RY) / S)];
  const inImg = (p) => p[0] >= 0 && p[0] < IW && p[1] >= 0 && p[1] < IH;
  TUD.drag(view, {
    hit: (x, y) => {
      const p = pix(x, y); if (!inImg(p)) return null;
      const [hx, hy] = toScr(gs[sel].x, gs[sel].y); if (Math.hypot(x - hx, y - hy) < 12) return sel;
      const c = M.composite(gs, M.order(gs, sorted), p[0] + 0.5, p[1] + 0.5); let best = null, bw = 0.05;
      c.list.forEach((e) => { if (e.w > bw) { bw = e.w; best = e.i; } });
      return best;
    },
    down: (id, x, y) => { if (id !== sel) { sel = id; sSel.set(id, true); syncSliders(); } dragging = true; const g = gs[sel]; dragOff = [g.x - (x - RX) / S, g.y - (y - RY) / S]; update(); },
    move: (id, x, y) => { const g = gs[sel]; g.x = TUD.clamp((x - RX) / S + dragOff[0], 0, IW); g.y = TUD.clamp((y - RY) / S + dragOff[1], 0, IH); M.prepare(gs); update(); },
    up: () => { dragging = false; update(); },
    hover: (x, y) => { if (x == null) return; const p = pix(x, y); if (inImg(p) && (p[0] !== probe[0] || p[1] !== probe[1])) { probe = p; update(); } },
  });

  /* ---------- readouts ---------- */
  const roS = P.readout('&Sigma; of the selected Gaussian');
  const roP = P.readout('probe pixel');
  // alpha, T and the weights of the probe pixel are in the table, the depths on the number line
  const f2 = (v) => TUD.fmt(v, 2), f3 = (v) => TUD.fmt(v, 3), sg = (v) => (v < 0 ? '&minus;' : '') + f2(Math.abs(v));
  function updateDom() {
    const G = gs[sel], c = sorted ? comp.depth : comp.index, cols = pal();
    roS('[' + f2(G.S[0]) + ' ' + sg(G.S[1]) + '; ' + sg(G.S[1]) + ' ' + f2(G.S[2]) + ']');
    roP('(' + probe[0] + ', ' + probe[1] + ')');
    tab.innerHTML = '<tr><th>Order</th><th>Gaussian</th><th>&alpha;<sub><i>i</i></sub></th><th><i>T<sub>i</sub></i></th><th><i>w<sub>i</sub></i> = &alpha;<sub><i>i</i></sub><i>T<sub>i</sub></i></th></tr>' +
      c.list.map((e, k) => '<tr' + (e.i === sel ? ' class="sel"' : '') + '><td>' + (k + 1) + '</td><td><i class="chip" style="background:' + cols[e.i] + '"></i>#' + (e.i + 1) + '</td><td>' + f3(e.a) + '</td><td>' + f3(e.T) + '</td><td>' + f3(e.w) + '</td></tr>').join('') +
      '<tr><td></td><td>Background</td><td></td><td>' + f3(c.T) + '</td><td>' + f3(c.T) + '</td></tr>';
  }
  function update() {
    const x = probe[0] + 0.5, y = probe[1] + 0.5;
    comp = { depth: M.composite(gs, M.order(gs, true), x, y), index: M.composite(gs, M.order(gs, false), x, y) };
    updateDom(); view.redraw();
  }
  TUD.onTheme.push(updateDom);

  function setup(o) {
    gs = M.initial(); (o.edit || []).forEach(([i, k, v]) => { gs[i][k] = v; }); M.prepare(gs);
    sel = o.sel || 0; sSel.set(sel, true); syncSliders(); sorted = o.sorted !== false; tSort.set(sorted, true); probe = o.probe || PROBE0.slice();
    (o.flash || []).forEach((c) => c.flash()); update();
  }

  P.questions([
    { q: 'In 3D Gaussian splatting each Gaussian stores a position, a scale per axis, a rotation as a quaternion, an opacity, and a view-dependent color as spherical harmonics up to degree 3 (16 coefficients per color channel). How many floats is that per Gaussian, and how much memory does a scene of 2 million Gaussians need in float32? Why is the color not a single RGB value?',
      a: '3 + 3 + 4 + 1 + 16 &middot; 3 = 59 floats; 2 &middot; 10<sup>6</sup> &middot; 59 &middot; 4 bytes = 472 MB. The spherical harmonics let the color depend on the viewing direction, which represents view-dependent effects such as reflections on car paint and windows; a single RGB value (degree 0, 3 floats) would look the same from every side.' },
    { q: 'Why does 3D Gaussian splatting represent each covariance matrix by a scale vector and a rotation, &Sigma; = <i>RSS</i><sup>T</sup><i>R</i><sup>T</sup>, instead of optimizing the six entries of &Sigma; directly?',
      a: 'A covariance must be symmetric and positive semi-definite. <span class="math">RSS<sup>T</sup>R<sup>T</sup></span> is so by construction for any scale and rotation, while unconstrained gradient steps on the entries of &Sigma; can produce a negative eigenvalue, which is not a valid Gaussian. Scale and rotation are also easy to interpret and to regularize (Kerbl et al., 2023).',
      show: () => setup({ sel: 0, edit: [[0, 'sx', 10], [0, 'sy', 5], [0, 'th', 30 * D2R]], flash: [sSx, sSy, sTh] }) },
    { q: 'In the figure, the color of the probe pixel changes when the overlapping Gaussians are composited in index order instead of depth order, but the background weight <i>T</i> stays the same. Why?',
      a: 'The color is <span class="math">&Sigma; &alpha;<sub>i</sub> T<sub>i</sub> c<sub>i</sub></span> with <span class="math">T<sub>i</sub> = &Pi;<sub>j&lt;i</sub>(1 &minus; &alpha;<sub>j</sub>)</span>, so the front Gaussian takes the largest share: with #2 (&alpha; = 0.8) in front of #1 (&alpha; = 0.85) the weights are 0.80 and 0.17, in the other order 0.85 and 0.12. The background weight is the product of all (1 &minus; &alpha;<sub><i>i</i></sub>), here 0.2 &middot; 0.15 = 0.03, and a product does not depend on the order. This is why 3DGS sorts the Gaussians by depth.',
      show: () => setup({ sel: 1, edit: [[1, 'x', 58.5], [1, 'y', 52.5]], probe: [58, 52], sorted: false, flash: [tSort] }) },
    { q: 'A team reconstructs a recorded drive with 3D Gaussian splatting to render new camera views for testing their detector. Parked cars look sharp, but moving cars and pedestrians appear as blurred, semi-transparent smears. Explain why, and how dynamic (4D) Gaussian splatting methods address this.',
      a: '3DGS assumes a static scene: each Gaussian has one fixed position, while a moving object is at a different place in every training image, so the optimization averages its appearance into many faint Gaussians. Dynamic methods make the Gaussians depend on time, either through a deformation of position, rotation and scale as a function of <i>t</i> (or Gaussians in space and time), or by modeling each moving object with its own set of Gaussians that moves with its tracked box, on top of a static background.' },
    { q: 'True or false: the centers of the Gaussians of a 3DGS reconstruction can be used directly as a lidar-like point cloud of object surfaces for a 3D detector. Justify in one or two sentences.',
      a: 'False. The Gaussians are optimized only to reproduce the images, not to lie on surfaces: large, semi-transparent and floating Gaussians are common, especially in regions seen by few cameras, and their density follows the image texture rather than the geometry. Depth or lidar supervision during the optimization improves the geometry, but the Gaussians still carry no semantic labels.' },
    { deeper: true, q: 'A Gaussian has scales <i>s<sub>x</sub></i> = 10 px, <i>s<sub>y</sub></i> = 5 px and rotation &theta; = 30&deg;. Compute &Sigma; = <i>RSS</i><sup>T</sup><i>R</i><sup>T</sup>.',
      a: '&Sigma;<sub>11</sub> = 100 cos<sup>2</sup>30&deg; + 25 sin<sup>2</sup>30&deg; = 81.25, &Sigma;<sub>22</sub> = 100 sin<sup>2</sup>30&deg; + 25 cos<sup>2</sup>30&deg; = 43.75, &Sigma;<sub>12</sub> = (100 &minus; 25) sin&nbsp;30&deg; cos&nbsp;30&deg; = 32.48. For any <i>x</i>, <span class="math">x<sup>T</sup>&Sigma;x = &#8214;S<sup>T</sup>R<sup>T</sup>x&#8214;<sup>2</sup> &ge; 0</span>.',
      show: () => setup({ sel: 0, edit: [[0, 'sx', 10], [0, 'sy', 5], [0, 'th', 30 * D2R]], flash: [sSx, sSy, sTh] }) },
    { deeper: true, q: 'A Gaussian has opacity 0.8, &Sigma; = diag(100, 25), and its center lies at offset <i>d</i> = (10, 5) px from a pixel. Compute the opacity &alpha; = <i>o</i> exp(&minus;&frac12; <i>d</i><sup>T</sup>&Sigma;<sup>&minus;1</sup><i>d</i>) at that pixel.',
      a: '<span class="math">d<sup>T</sup>&Sigma;<sup>&minus;1</sup>d</span> = 10<sup>2</sup>/100 + 5<sup>2</sup>/25 = 2, so &alpha; = 0.8 e<sup>&minus;1</sup> = 0.294; the pixel lies on the ellipse at Mahalanobis distance &radic;2.',
      show: () => setup({ sel: 0, edit: [[0, 'x', 60.5], [0, 'y', 50.5], [0, 'sx', 10], [0, 'sy', 5], [0, 'th', 0], [0, 'o', 0.8]], probe: [70, 55], flash: [sO] }) },
    { deeper: true, q: '3DGS projects each 3D covariance into the image with <span class="math">&Sigma;&prime; = J W &Sigma; W<sup>T</sup> J<sup>T</sup></span>. What are <i>W</i> and <i>J</i>, and why is rasterizing the projected Gaussians much faster than the ray marching of NeRF?',
      a: '<i>W</i> is the rotation of the world-to-camera transform and <i>J</i> the Jacobian of the perspective projection at the Gaussian center, a local affine approximation (EWA splatting, Zwicker et al., 2001). Each Gaussian is projected once per frame, sorted, and blended in screen-space tiles without any network evaluation, whereas NeRF queries an MLP at 64 + 192 = 256 points per ray; Kerbl et al. (2023) report real-time rendering at 1080p.' },
  ]);

  syncSliders(); update();
})();
