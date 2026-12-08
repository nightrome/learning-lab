/* Home page and course page. Both are built from the catalog (js/catalog.js and <course>/course.js), so adding a course
   or a concept never requires editing HTML. Needs tud.js and catalog.js to be loaded first. */
(function () {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  /* load <id>/course.js for every course in CATALOG.order, then call done() */
  function loadCourses(done) {
    const ids = CATALOG.order.filter((id) => !CATALOG.courses.some((c) => c.id === id));
    let left = ids.length;
    if (!left) return done();
    ids.forEach((id) => {
      const s = document.createElement('script');
      s.src = TUD.BASE + id + '/course.js';
      s.onload = s.onerror = () => { if (--left === 0) done(); };
      document.head.append(s);
    });
  }

  /* index.html: list of courses */
  TUD.homePage = function () {
    loadCourses(() => {
      document.title = CATALOG.site;
      const m = document.getElementById('main');
      m.append(TUD.el('div', { class: 'hero' }, TUD.el('h1', {}, CATALOG.site), TUD.el('p', {}, CATALOG.about)));
      CATALOG.order.map((id) => CATALOG.courses.find((c) => c.id === id)).filter(Boolean).forEach((c) => {
        const a = TUD.el('a', { class: 'course' + (c.later ? ' off' : ''), href: c.later ? null : c.id + '/index.html' });
        a.innerHTML = '<div class="code">' + esc(c.code) + '</div><h2>' + esc(c.name) + '</h2><p>' + c.about + (c.concepts.length ? ' ' + c.concepts.length + ' concepts.' : '') + '</p>';
        m.append(a);
      });
      TUD.chrome('');
    });
  };

  /* <course>/index.html: concepts grouped by unit. The course id comes from <body data-course="..."> */
  TUD.coursePage = function () {
    const c = TUD.course(document.body.dataset.course);
    const m = document.getElementById('main');
    if (!c) { m.textContent = 'Unknown course: ' + document.body.dataset.course; return; }
    document.title = c.code + ' ' + c.name + ' | ' + CATALOG.site;
    m.append(TUD.el('div', { class: 'hero' }, TUD.el('div', { class: 'lec', style: 'font:600 12px var(--sans);letter-spacing:.1em;color:var(--accent)' }, c.code),
      TUD.el('h1', {}, c.name), TUD.el('p', {}, c.about)));
    const short = (c.unitName || 'Lecture').charAt(0).toUpperCase();
    const keys = Object.keys(c.units || {});
    /* concepts without a known unit go into one group at the end */
    const groups = keys.map((k) => ({ label: short + k, name: c.units[k], items: c.concepts.filter((x) => String(x.unit) === k) }));
    const rest = c.concepts.filter((x) => !keys.includes(String(x.unit)));
    if (rest.length) groups.push({ label: '', name: keys.length ? 'Other' : '', items: rest });
    groups.forEach((g) => {
      if (!g.items.length) return;
      if (g.name || g.label) m.append(TUD.el('div', { class: 'lecture' }, TUD.el('span', { class: 'lec' }, g.label), TUD.el('h2', {}, g.name)));
      const grid = TUD.el('div', { class: 'grid' });
      g.items.forEach((x) => { const a = TUD.el('a', { class: 'tile', href: x.id + '.html' }); a.innerHTML = '<h3>' + x.title + '</h3><p>' + (x.tags || '') + '</p>'; grid.append(a); });
      m.append(grid);
    });
    TUD.chrome(c.code + ' ' + c.name);
  };
})();
