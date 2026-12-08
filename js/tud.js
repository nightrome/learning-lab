/* Shared toolkit for all concept pages: themes, page skeleton, controls, canvas, questions. No dependencies. */
(function () {
  const TUD = (window.TUD = {});
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/js\/tud\.js.*$/, '');
  TUD.BASE = BASE;

  /* ---------- errors become visible (and detectable by a headless check) ---------- */
  window.addEventListener('error', (e) => {
    let p = document.getElementById('jserr');
    if (!p) { p = document.createElement('pre'); p.id = 'jserr'; (document.body || document.documentElement).append(p); }
    p.textContent += (e.message || 'error') + ' (' + (e.filename || '').split('/').pop() + ':' + e.lineno + ')\n';
  });

  /* ---------- themes ---------- */
  TUD.THEMES = { white: 'White', whitebar: 'White, black bar', black: 'Black', glow: 'Black, glow' };
  const DEFAULT_THEME = 'white';
  function initialTheme() {
    const u = new URLSearchParams(location.search).get('theme');
    if (u && TUD.THEMES[u]) return u; // other themes only for testing, via ?theme=
    return DEFAULT_THEME;
  }
  document.documentElement.dataset.theme = initialTheme();
  TUD.col = {};
  const TOKENS = ['bg', 'surface', 'surface2', 'line', 'ink', 'ink2', 'canvas', 'accent', 'accent2', 'hi', 'neg', 'q', 'good'];
  function readTokens() {
    const cs = getComputedStyle(document.documentElement);
    TOKENS.forEach((k) => { TUD.col[k] = cs.getPropertyValue('--' + k).trim(); });
    TUD.col.glow = parseFloat(cs.getPropertyValue('--glow')) || 0;
    TUD.col.light = /^(white|whitebar)$/.test(document.documentElement.dataset.theme || 'white');
  }
  readTokens();
  const canvases = [];
  TUD.setTheme = function (t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('ivll-theme', t); } catch (e) { /* ignore */ }
    readTokens();
    document.querySelectorAll('.themes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === t));
    canvases.forEach((c) => c.redraw());
    if (TUD.onThemeChrome) TUD.onThemeChrome();
    (TUD.onTheme || []).forEach((f) => f());
  };
  TUD.onTheme = [];

  /* ---------- colour helpers (canvas code reads TUD.col at draw time, so a theme switch just redraws) ---------- */
  TUD.a = function (hex, al) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + al + ')';
  };
  TUD.gray = (v) => { const g = Math.round(20 + Math.max(0, Math.min(1, v)) * 220); return 'rgb(' + g + ',' + g + ',' + g + ')'; };
  TUD.grayText = (v) => (v > 0.5 ? '#111' : '#eee');
  TUD.div = (v, s) => TUD.a(v >= 0 ? TUD.col.accent : TUD.col.neg, 0.08 + 0.92 * Math.min(1, Math.abs(v) / (s || 1)));
  TUD.lerp = (a, b, t) => a + (b - a) * t;
  TUD.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  TUD.fmt = (v, d) => { const s = (Math.round(v * Math.pow(10, d || 0)) / Math.pow(10, d || 0)).toFixed(d || 0); return s === '-0' || /^-0\.0*$/.test(s) ? s.slice(1) : s; };
  TUD.rand = function (seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  TUD.randn = function (rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  TUD.el = function (tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === 'class') e.className = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    kids.forEach((c) => c != null && e.append(c));
    return e;
  };

  /* ---------- page chrome ---------- */
  function bar(crumbHtml, prev, next) {
    const site = (window.CATALOG && CATALOG.site) || '';
    const b = TUD.el('header', { class: 'bar' });
    b.innerHTML = '<div class="wrap"><a class="logo" href="' + BASE + 'index.html" aria-label="' + site + ', home"><img alt="TU Delft" hidden><span class="mark">TU Delft</span></a>' +
      '<a class="site" href="' + BASE + 'index.html">' + site + '</a>' + (crumbHtml ? '<span class="crumb">' + crumbHtml + '</span>' : '') +
      (prev !== undefined ? '<nav class="nav" aria-label="Concepts"><a href="' + (prev || '#') + '" aria-label="Previous concept"' + (prev ? '' : ' aria-disabled="true"') + '>&larr;</a>' +
        '<a href="' + (next || '#') + '" aria-label="Next concept"' + (next ? '' : ' aria-disabled="true"') + '>&rarr;</a></nav>' : '') + '</div>';
    const img = b.querySelector('img'), mark = b.querySelector('.mark');
    img.onload = () => { img.hidden = false; mark.hidden = true; b.classList.add('has-logo'); };
    img.classList.add('tud-logo'); img.src = logoSrc();
    return b;
  }
  /* official TU Delft logo: white on dark bars, cyan on the white bar of the paper theme */
  function logoSrc() { const v = getComputedStyle(document.documentElement).getPropertyValue('--logo').trim() || 'cyan'; return BASE + 'assets/tudelft-logo-' + v + '.svg'; }
  TUD.onThemeChrome = () => document.querySelectorAll('img.tud-logo').forEach((im) => { im.src = logoSrc(); });
  function footer(extra) {
    const f = TUD.el('footer', { class: 'wrap' });
    if (extra) f.append(TUD.el('span', { html: extra }));
    return f;
  }
  TUD.course = (id) => (window.CATALOG ? CATALOG.courses.find((c) => c.id === id) : null);
  TUD.chrome = function (crumb) { document.body.prepend(bar(crumb)); document.body.append(footer()); };

  /* ---------- concept page skeleton ---------- */
  TUD.page = function (o) {
    readTokens();
    const course = TUD.course(o.course) || { code: '', name: '', concepts: [], units: {} };
    const list = course.concepts, i = list.findIndex((c) => c.id === o.id), me = list[i] || { title: o.id };
    const unit = me.unit != null ? (course.unitName || 'Lecture') + ' ' + me.unit + ((course.units || {})[me.unit] ? ' &middot; ' + course.units[me.unit] : '') : '';
    document.title = me.title + ' | ' + course.code + ' | ' + ((window.CATALOG && CATALOG.site) || '');
    const prev = i > 0 ? list[i - 1].id + '.html' : null, next = i >= 0 && i < list.length - 1 ? list[i + 1].id + '.html' : null;
    document.body.prepend(bar('<a href="index.html">' + course.code + ' ' + course.name + '</a>', prev, next));
    const main = TUD.el('main', { class: 'wrap' });
    main.innerHTML = '<div class="head"><div class="lec">' + course.code + (unit ? ' &middot; ' + unit : '') + '</div>' +
      '<h1>' + me.title + '</h1>' + (o.goal ? '<p class="goal">' + o.goal + '</p>' : '') + '</div>' +
      '<div class="stage"><div class="fig"><div class="figc' + (o.twoCol ? ' two' : '') + '"></div><div class="ro"></div></div><aside class="ctl" aria-label="Controls"></aside></div>' +
      '<section class="qs" aria-label="Questions"><h2>Questions</h2><div class="qgrid"></div></section>';
    document.body.append(main, footer());
    const P = {
      fig: main.querySelector('.figc'), ctl: main.querySelector('.ctl'), ro: main.querySelector('.ro'), qgrid: main.querySelector('.qgrid'),
    };

    P.canvas = function (W, H, draw, opt) {
      const holder = TUD.el('div');
      if (opt && opt.caption) holder.append(TUD.el('div', { class: 'cap' }, opt.caption));
      const cv = TUD.el('canvas', { 'aria-label': (opt && opt.label) || me.title });
      holder.append(cv); (opt && opt.parent || P.fig).append(holder);
      return TUD.canvas(cv, W, H, draw);
    };
    function ctlBox(o2) {
      const box = TUD.el('div', { class: 'c' });
      const id = 'c' + Math.random().toString(36).slice(2, 8);
      const lbl = TUD.el(o2.forInput ? 'label' : 'span', { class: o2.forInput ? '' : 'lbl', for: o2.forInput ? id : null });
      if (o2.sym) lbl.append(TUD.el('span', { class: 'sym', html: o2.sym }));
      lbl.append(TUD.el('span', { html: TUD.cap(o2.name) }));
      if (o2.tip) { lbl.append(TUD.el('span', { class: 'tip', tabindex: '0', role: 'note', 'aria-label': o2.tip.replace(/<[^>]+>/g, '') }, 'i')); box.append(TUD.el('div', { class: 'tipbox', html: o2.tip })); }
      return { box, lbl, id };
    }
    /* slider: {sym, name, tip, min, max, step, value, fmt, onInput} */
    P.slider = function (o2) {
      const { box, lbl, id } = ctlBox(Object.assign({ forInput: true }, o2));
      const out = TUD.el('output', { for: id });
      const inp = TUD.el('input', { type: 'range', id, min: o2.min, max: o2.max, step: o2.step || 1, value: o2.value });
      box.prepend(TUD.el('div', { class: 'row' }, lbl, out), inp);
      const fmt = o2.fmt || ((v) => String(v));
      const upd = () => { out.innerHTML = fmt(+inp.value); };
      inp.addEventListener('input', () => { upd(); o2.onInput && o2.onInput(+inp.value); });
      upd(); (o2.parent || P.ctl).append(box);
      return { el: box, input: inp, get: () => +inp.value,
        set(v, silent) { inp.value = v; upd(); if (!silent && o2.onInput) o2.onInput(+inp.value); },
        setRange(min, max) { inp.min = min; inp.max = max; upd(); },
        refresh: upd, flash: () => flash(box) };
    };
    /* segmented choice: {name, tip, options: [value | {v, label}], value, onPick} */
    P.seg = function (o2) {
      const { box, lbl } = ctlBox(o2);
      const seg = TUD.el('div', { class: 'seg', role: 'group' });
      const opts = o2.options.map((x) => (typeof x === 'object' ? x : { v: x, label: String(x) }));
      let val = o2.value;
      const btns = opts.map((x) => { const b = TUD.el('button', { 'aria-pressed': x.v === val, html: TUD.cap(x.label) }); b.onclick = () => api.set(x.v); seg.append(b); return b; });
      box.prepend(TUD.el('div', { class: 'row' }, lbl), seg); (o2.parent || P.ctl).append(box);
      const api = { el: box, get: () => val,
        set(v, silent) { val = v; btns.forEach((b, k) => b.setAttribute('aria-pressed', opts[k].v === v)); if (!silent && o2.onPick) o2.onPick(v); },
        flash: () => flash(box) };
      return api;
    };
    /* checkbox: {name, tip, value, onChange} */
    P.toggle = function (o2) {
      const box = TUD.el('div', { class: 'c' });
      const inp = TUD.el('input', { type: 'checkbox' }); inp.checked = !!o2.value;
      const lab = TUD.el('label', { class: 'chk' }, inp, TUD.el('span', { html: TUD.cap(o2.name) }));
      if (o2.tip) { lab.append(TUD.el('span', { class: 'tip', tabindex: '0', role: 'note', 'aria-label': o2.tip.replace(/<[^>]+>/g, '') }, 'i')); box.append(TUD.el('div', { class: 'tipbox', html: o2.tip })); }
      box.prepend(lab); (o2.parent || P.ctl).append(box);
      inp.onchange = () => o2.onChange && o2.onChange(inp.checked);
      return { el: box, get: () => inp.checked, set(v, silent) { inp.checked = !!v; if (!silent && o2.onChange) o2.onChange(inp.checked); }, flash: () => flash(box) };
    };
    /* buttons in one row: [{label, primary, onClick}] -> array of <button> */
    P.buttons = function (arr, parent) {
      const row = TUD.el('div', { class: 'btns c' });
      const bs = arr.map((x) => { const b = TUD.el('button', { class: x.primary ? 'primary' : null, html: TUD.cap(x.label) }); b.onclick = x.onClick; row.append(b); return b; });
      (parent || P.ctl).append(row); return bs;
    };
    P.sep = () => P.ctl.append(TUD.el('hr'));
    /* live number under the figure: returns setter(html) */
    P.readout = function (label, cls) {
      const s = TUD.el('span', { class: cls || null }); const b = TUD.el('b');
      s.append(TUD.el('span', { html: TUD.cap(label) }), b); P.ro.append(s);
      return (v) => { b.innerHTML = v; };
    };
    /* questions: [{q, a, show, deeper}]. show(): optional, puts the figure into a state that illustrates the answer.
       deeper: true moves the question into a collapsed "Going further" block below the main questions. */
    P.questions = function (arr) {
      let more = null, n = 0, m = 0;
      arr.forEach((x) => {
        const card = TUD.el('div', { class: 'q' });
        const num = x.deeper ? '+' + (++m) : String(++n);
        card.append(TUD.el('p', { class: 'qt' }, TUD.el('span', { class: 'qn' }, num), TUD.el('span', { html: x.q })));
        const row = TUD.el('div', { class: 'qa' }), ans = TUD.el('div', { class: 'a', html: x.a, hidden: '' });
        const r = TUD.el('button', { 'aria-expanded': 'false' }, 'Answer');
        r.onclick = () => { ans.hidden = !ans.hidden; r.setAttribute('aria-expanded', !ans.hidden); r.textContent = ans.hidden ? 'Answer' : 'Hide'; };
        row.append(r);
        const fn = x.show || x.setup;
        if (fn) {
          const s = TUD.el('button', { title: 'Show this in the figure' }, 'Show');
          s.onclick = () => { fn(); const f = main.querySelector('.stage'); if (f.getBoundingClientRect().top < 0) f.scrollIntoView({ behavior: TUD.reduceMotion ? 'auto' : 'smooth' }); };
          row.append(s);
        }
        card.append(row, ans);
        if (x.deeper) {
          if (!more) {
            more = TUD.el('details', { class: 'more' }, TUD.el('summary', {}, 'Going further'), TUD.el('div', { class: 'qgrid' }));
            P.qgrid.parentNode.append(more);
          }
          more.lastChild.append(card);
        } else P.qgrid.append(card);
      });
    };
    return P;
  };
  function flash(box) { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); }

  /* ---------- HiDPI canvas with a fixed logical size W x H; draw(ctx, W, H) ---------- */
  TUD.canvas = function (cv, W, H, draw) {
    const ctx = cv.getContext('2d');
    const api = {
      cv, ctx, W, H,
      redraw() {
        const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || W, px = Math.round(w * dpr);
        if (cv.width !== px) { cv.width = px; cv.height = Math.round(px * H / W); }
        ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.setLineDash([]);
        draw(ctx, W, H);
      },
      pos(ev) { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) * W / r.width, (ev.clientY - r.top) * H / r.height]; },
    };
    cv.style.aspectRatio = W + ' / ' + H;
    new ResizeObserver(() => api.redraw()).observe(cv);
    canvases.push(api);
    return api;
  };
  /* text helper for canvases */
  TUD.font = (px, weight, family) => (weight || 400) + ' ' + px + 'px ' + (family === 'mono' ? 'ui-monospace, Consolas, monospace' : family === 'serif' ? '"Cambria Math", Cambria, serif' : '"Segoe UI", system-ui, sans-serif');
  TUD.arrow = function (g, x0, y0, x1, y1, col, w, head) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = head || 9;
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w || 2;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - Math.cos(a) * h * 0.6, y1 - Math.sin(a) * h * 0.6); g.stroke();
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - h * Math.cos(a - 0.4), y1 - h * Math.sin(a - 0.4)); g.lineTo(x1 - h * Math.cos(a + 0.4), y1 - h * Math.sin(a + 0.4)); g.closePath(); g.fill();
  };

  /* =====================================================================================================
     Shared figure elements. Use these instead of drawing your own axes, legends, grids, boxes or handles,
     so that every page looks and reads the same.
     Colour meaning on every page: accent = main data / model output, q = second series / comparison,
     hi = current or selected item, good = ground truth / correct, neg = negative value / error / removed,
     ink2 = reference lines and secondary labels, line = grids and frames.
     ===================================================================================================== */
  TUD.SIZE = { wide: [1000, 460], square: [420, 420], strip: [1000, 240] };

  /* text: TUD.label(g, text, x, y, {color, size, weight, align, base, mono}) */
  TUD.label = function (g, text, x, y, o) {
    o = o || {};
    g.font = TUD.font(o.size || 12, o.weight || 400, o.mono ? 'mono' : o.serif ? 'serif' : null);
    g.fillStyle = o.color || TUD.col.ink2; g.textAlign = o.align || 'left'; g.textBaseline = o.base || 'middle';
    g.fillText(TUD.cap(text), x, y);
  };
  /* Site rule: every label starts with a capital letter. Only an English word at the very start is capitalized
     (at least two lowercase letters, not followed by '(', '_', '.', '/' or a letter or digit), so math stays as written:
     "x₁", "a₁ − y₁", "sgn(a − y)", "zero_grad", "km/h" and the function and unit names below are left alone. */
  const NOCAP = new Set(['sin', 'cos', 'tan', 'tanh', 'exp', 'log', 'ln', 'sgn', 'max', 'min', 'argmax', 'argmin', 'softmax', 'det', 'dx', 'dy', 'dz', 'dt',
    'mm', 'cm', 'km', 'px', 'ms', 'rad', 'deg']);
  TUD.cap = function (s) {
    if (typeof s !== 'string') return s;
    const m = /^([a-z]{2,})(?![a-zA-Z0-9(_./])/.exec(s);
    return m && !NOCAP.has(m[1]) ? s[0].toUpperCase() + s.slice(1) : s;
  };

  /* axes in a rectangle r = {x, y, w, h}: o = {x: [min, max], y: [min, max], xlabel, ylabel, xticks, yticks, xlog, ylog, fx, fy, grid}
     returns {X(v), Y(v), inv(px, py), r}. Ticks: a number (count) or an array of values. */
  TUD.axes = function (g, r, o) {
    const C = TUD.col, lx = !!o.xlog, ly = !!o.ylog;
    const tx = (v) => (lx ? Math.log10(v) : v), ty = (v) => (ly ? Math.log10(v) : v);
    const x0 = tx(o.x[0]), x1 = tx(o.x[1]), y0 = ty(o.y[0]), y1 = ty(o.y[1]);
    const X = (v) => r.x + (tx(v) - x0) / (x1 - x0) * r.w, Y = (v) => r.y + r.h - (ty(v) - y0) / (y1 - y0) * r.h;
    const inv = (px, py) => {
      const a = x0 + (px - r.x) / r.w * (x1 - x0), b = y0 + (r.y + r.h - py) / r.h * (y1 - y0);
      return [lx ? Math.pow(10, a) : a, ly ? Math.pow(10, b) : b];
    };
    const ticks = (t, lo, hi, log) => {
      if (Array.isArray(t)) return t;
      if (log) { const out = []; for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.floor(Math.log10(hi) + 1e-9); e++) out.push(Math.pow(10, e)); return out; }
      const n = t || 5, raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
      const out = []; for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + st * 1e-6; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v); return out;
    };
    g.lineWidth = 1;
    const xt = ticks(o.xticks, o.x[0], o.x[1], lx), yt = ticks(o.yticks, o.y[0], o.y[1], ly);
    const dec = (t) => { const d = t.map((v) => { for (let k = 0; k < 4; k++) if (Math.abs(v * Math.pow(10, k) - Math.round(v * Math.pow(10, k))) < 1e-6) return k; return 4; }); return Math.max(0, ...d); };
    const dx = dec(xt), dy = dec(yt);
    const fx = o.fx || ((v) => (lx && v >= 1e4 ? '1e' + Math.round(Math.log10(v)) : TUD.fmt(v, dx)));
    const fy = o.fy || ((v) => (ly && v >= 1e4 ? '1e' + Math.round(Math.log10(v)) : TUD.fmt(v, dy)));
    if (o.grid !== false) {
      g.strokeStyle = TUD.a(C.ink2, 0.12);
      yt.forEach((v) => { const y = Math.round(Y(v)) + 0.5; g.beginPath(); g.moveTo(r.x, y); g.lineTo(r.x + r.w, y); g.stroke(); });
    }
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(r.x + 0.5, r.y); g.lineTo(r.x + 0.5, r.y + r.h + 0.5); g.lineTo(r.x + r.w, r.y + r.h + 0.5); g.stroke();
    xt.forEach((v) => { const x = Math.round(X(v)) + 0.5; g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, r.y + r.h); g.lineTo(x, r.y + r.h + 4); g.stroke();
      TUD.label(g, fx(v), x, r.y + r.h + 13, { align: 'center', size: 11, mono: true }); });
    yt.forEach((v) => { const y = Math.round(Y(v)) + 0.5; g.strokeStyle = C.line; g.beginPath(); g.moveTo(r.x - 4, y); g.lineTo(r.x, y); g.stroke();
      TUD.label(g, fy(v), r.x - 7, y, { align: 'right', size: 11, mono: true }); });
    if (o.xlabel) TUD.label(g, o.xlabel, r.x + r.w, r.y + r.h + 30, { align: 'right' });
    if (o.ylabel) TUD.label(g, o.ylabel, r.x, r.y - 12, { align: 'left' });
    return { X, Y, inv, r };
  };
  /* series on axes */
  TUD.plotLine = function (g, ax, xs, ys, o) {
    o = o || {}; g.save(); g.beginPath(); g.rect(ax.r.x, ax.r.y - 2, ax.r.w + 2, ax.r.h + 4); g.clip();
    g.strokeStyle = o.color || TUD.col.accent; g.lineWidth = o.width || 2; g.globalAlpha = o.alpha == null ? 1 : o.alpha; g.setLineDash(o.dash || []);
    g.lineJoin = 'round'; g.beginPath(); let on = false;
    for (let i = 0; i < xs.length; i++) { const y = ys[i]; if (y == null || !isFinite(y)) { on = false; continue; } const px = ax.X(xs[i]), py = ax.Y(y); if (on) g.lineTo(px, py); else { g.moveTo(px, py); on = true; } }
    g.stroke(); g.restore();
  };
  TUD.plotDots = function (g, ax, xs, ys, o) {
    o = o || {}; g.fillStyle = o.color || TUD.col.accent;
    for (let i = 0; i < xs.length; i++) { g.beginPath(); g.arc(ax.X(xs[i]), ax.Y(ys[i]), o.r || 4, 0, 7); g.fill(); }
  };
  TUD.plotBars = function (g, ax, xs, ys, o) {
    o = o || {}; const base = ax.Y(o.base || (ax.r && 0)), bw = o.width || 1;
    xs.forEach((x, i) => { const c = typeof o.color === 'function' ? o.color(i) : o.color || TUD.col.accent; g.fillStyle = c;
      const xa = ax.X(x - bw / 2), xb = ax.X(x + bw / 2), y = ax.Y(ys[i]); g.fillRect(Math.min(xa, xb) + 1, Math.min(y, base), Math.abs(xb - xa) - 2, Math.abs(base - y)); });
  };
  /* reference line (threshold, limit) on axes: dashed ink2 with a short label */
  TUD.refLine = function (g, ax, v, o) {
    o = o || {}; const C = TUD.col; g.strokeStyle = o.color || C.ink2; g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath();
    if (o.vertical) { const x = ax.X(v); g.moveTo(x, ax.r.y); g.lineTo(x, ax.r.y + ax.r.h); } else { const y = ax.Y(v); g.moveTo(ax.r.x, y); g.lineTo(ax.r.x + ax.r.w, y); }
    g.stroke(); g.setLineDash([]);
    if (o.label) { if (o.vertical) TUD.label(g, o.label, ax.X(v) + 4, ax.r.y + 8, { color: o.color || C.ink2, size: 11 }); else TUD.label(g, o.label, ax.r.x + ax.r.w - 2, ax.Y(v) - 8, { color: o.color || C.ink2, size: 11, align: 'right' }); }
  };
  /* legend row: items [{label, color, kind: 'line' | 'dash' | 'dot' | 'ring' | 'box'}] starting at (x, y) */
  TUD.legend = function (g, x, y, items) {
    g.font = TUD.font(12);
    items.forEach((it) => {
      g.strokeStyle = g.fillStyle = it.color; g.lineWidth = 2;
      if (it.kind === 'dot') { g.beginPath(); g.arc(x + 6, y, 4, 0, 7); g.fill(); }
      else if (it.kind === 'ring') { g.beginPath(); g.arc(x + 6, y, 4.5, 0, 7); g.stroke(); }
      else if (it.kind === 'box') { g.globalAlpha = 0.35; g.fillRect(x, y - 5, 12, 10); g.globalAlpha = 1; g.strokeRect(x + 0.5, y - 4.5, 11, 9); }
      else { g.setLineDash(it.kind === 'dash' ? [4, 3] : []); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14, y); g.stroke(); g.setLineDash([]); }
      TUD.label(g, it.label, x + 19, y, { color: TUD.col.ink2 });
      x += 19 + g.measureText(TUD.cap(it.label)).width + 16;
    });
  };
  /* grid of cells: TUD.cells(g, x0, y0, cols, rows, size, fill(c, r) -> colour or null, {gap, text(c, r), textColor(c, r), stroke}) */
  TUD.cells = function (g, x0, y0, cols, rows, size, fill, o) {
    o = o || {}; const gap = o.gap == null ? 1 : o.gap, C = TUD.col;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = x0 + c * size, y = y0 + r * size, col = fill(c, r);
      g.fillStyle = C.surface2; g.fillRect(x + gap, y + gap, size - 2 * gap, size - 2 * gap);
      if (col) { g.fillStyle = col; g.fillRect(x + gap, y + gap, size - 2 * gap, size - 2 * gap); }
      if (o.text) { const t = o.text(c, r); if (t != null && t !== '') TUD.label(g, t, x + size / 2, y + size / 2, { align: 'center', size: Math.min(12, size * 0.38), mono: true, color: o.textColor ? o.textColor(c, r) : C.ink }); }
    }
  };
  /* sequential colour for a value in [0, 1] (heatmaps, probabilities): one hue, transparent to accent */
  TUD.seq = (v, hex) => TUD.a(hex || TUD.col.accent, Math.max(0, Math.min(1, v)));

  /* draggable handle: TUD.handle(g, x, y, {active, color}) */
  TUD.handle = function (g, x, y, o) {
    o = o || {}; const C = TUD.col, col = o.color || C.hi;
    g.fillStyle = col; g.beginPath(); g.arc(x, y, o.active ? 7 : 5.5, 0, 7); g.fill();
    g.strokeStyle = TUD.a(col, 0.45); g.lineWidth = 2; g.beginPath(); g.arc(x, y, o.active ? 12 : 9.5, 0, 7); g.stroke();
  };
  /* pointer interaction on a TUD.canvas view: {hit(x, y) -> id or null, move(id, x, y), down(id, x, y), up(id), hover(x, y, id)} */
  TUD.drag = function (view, h) {
    let cur = null;
    view.cv.addEventListener('pointerdown', (e) => {
      const [x, y] = view.pos(e); cur = h.hit ? h.hit(x, y) : null;
      if (cur != null) { view.cv.setPointerCapture(e.pointerId); if (h.down) h.down(cur, x, y); e.preventDefault(); }
    });
    view.cv.addEventListener('pointermove', (e) => {
      const [x, y] = view.pos(e);
      if (cur != null) { if (h.move) h.move(cur, x, y); }
      else { const id = h.hit ? h.hit(x, y) : null; view.cv.style.cursor = id != null ? 'grab' : 'default'; if (h.hover) h.hover(x, y, id); }
    });
    const end = () => { if (cur != null && h.up) h.up(cur); cur = null; };
    view.cv.addEventListener('pointerup', end); view.cv.addEventListener('pointercancel', end);
    view.cv.addEventListener('pointerleave', () => { if (cur == null && h.hover) h.hover(null, null, null); });
  };

  /* bird's-eye view in metres. Vehicle convention: x forward (up on screen), y left (left on screen), yaw counter-clockwise from x.
     TUD.bev(g, r, {x: [xmin, xmax], y: [ymin, ymax], grid: 10, ego: true}) -> {P(x, y) -> [sx, sy], inv(sx, sy) -> [x, y], s (px per m), r} */
  TUD.bev = function (g, r, o) {
    const C = TUD.col, s = Math.min(r.h / (o.x[1] - o.x[0]), r.w / (o.y[1] - o.y[0]));
    const cx = r.x + r.w / 2 + (o.y[1] + o.y[0]) / 2 * s, by = r.y + r.h + o.x[0] * s;
    const P = (x, y) => [cx - y * s, by - x * s], inv = (sx, sy) => [(by - sy) / s, (cx - sx) / s];
    const T = { P, inv, s, r };
    if (g) {
      g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
      const step = o.grid || 10; g.strokeStyle = TUD.a(C.ink2, 0.14); g.lineWidth = 1;
      for (let x = Math.ceil(o.x[0] / step) * step; x <= o.x[1]; x += step) { const [, y] = P(x, 0); g.beginPath(); g.moveTo(r.x, Math.round(y) + 0.5); g.lineTo(r.x + r.w, Math.round(y) + 0.5); g.stroke(); }
      for (let y = Math.ceil(o.y[0] / step) * step; y <= o.y[1]; y += step) { const [x] = P(0, y); g.beginPath(); g.moveTo(Math.round(x) + 0.5, r.y); g.lineTo(Math.round(x) + 0.5, r.y + r.h); g.stroke(); }
      g.restore();
      if (o.ego !== false) { const [ex, ey] = P(0, 0); g.fillStyle = C.ink; g.beginPath(); g.moveTo(ex, ey - 9); g.lineTo(ex - 6, ey + 6); g.lineTo(ex + 6, ey + 6); g.closePath(); g.fill(); }
      if (o.scale !== false) { const L = step, [ax, ay] = [r.x + 10, r.y + r.h - 12]; g.strokeStyle = C.ink2; g.lineWidth = 1.5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + L * s, ay); g.stroke(); TUD.label(g, L + ' m', ax + L * s + 6, ay, { size: 11 }); }
    }
    return T;
  };
  /* rotated box in a BEV frame: b = {x, y, l, w, yaw}; o = {color, fill (alpha), width, dash, heading} */
  TUD.box = function (g, T, b, o) {
    o = o || {}; const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0), col = o.color || TUD.col.accent;
    const pts = [[b.l / 2, b.w / 2], [b.l / 2, -b.w / 2], [-b.l / 2, -b.w / 2], [-b.l / 2, b.w / 2]].map(([u, v]) => T.P(b.x + u * c - v * s, b.y + u * s + v * c));
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    if (o.fill) { g.fillStyle = TUD.a(col, o.fill); g.fill(); }
    g.strokeStyle = col; g.lineWidth = o.width || 2; g.setLineDash(o.dash || []); g.stroke(); g.setLineDash([]);
    if (o.heading !== false) { const [x0, y0] = T.P(b.x, b.y), [x1, y1] = T.P(b.x + c * b.l / 2, b.y + s * b.l / 2); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    return pts;
  };

  /* standard animation controls: Step / Play / Reset. o = {step(), play(running), reset()} -> {setPlaying(bool)} */
  TUD.player = function (P, o) {
    let playing = false;
    const bs = P.buttons([
      { label: 'Step', onClick: () => o.step && o.step() },
      { label: 'Play', primary: true, onClick: () => api.setPlaying(!playing) },
      { label: 'Reset', onClick: () => { api.setPlaying(false); o.reset && o.reset(); } },
    ].filter((b) => (b.label === 'Step' ? !!o.step : b.label === 'Play' ? !!o.play : true)));
    const pb = bs.find((b) => b.textContent === 'Play');
    const api = { setPlaying(v) { playing = v; if (pb) pb.textContent = v ? 'Pause' : 'Play'; if (o.play) o.play(v); }, get playing() { return playing; } };
    return api;
  };

  /* requestAnimationFrame loop that runs while fn(dt) returns true */
  TUD.reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  TUD.loop = function (fn) {
    let on = false, last = 0;
    function tick(t) { const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; if (fn(dt)) requestAnimationFrame(tick); else on = false; }
    return { start() { if (!on) { on = true; last = performance.now(); requestAnimationFrame(tick); } } };
  };
})();
