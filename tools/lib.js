/* Shared helpers for the command line tools: locate the site root and read the catalog without a browser. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

/* Evaluate a catalog file the way the browser does: window.CATALOG = {...}, then each course.js pushes into CATALOG.courses. */
function loadCatalog() {
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (file) => vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, { filename: file });
  run('js/catalog.js');
  const missing = [];
  for (const id of ctx.CATALOG.order) {
    const f = id + '/course.js';
    if (fs.existsSync(path.join(ROOT, f))) run(f); else missing.push(id);
  }
  return { catalog: ctx.CATALOG, missing };
}

/* All pages of the site as site-relative paths: the home page, then per course the index and the concept pages. */
function listPages(catalog) {
  const pages = [{ path: 'index.html', kind: 'home' }];
  for (const c of catalog.courses) {
    if (c.later) continue;
    pages.push({ path: c.id + '/index.html', kind: 'course', course: c.id });
    for (const x of c.concepts) pages.push({ path: c.id + '/' + x.id + '.html', kind: 'concept', course: c.id, id: x.id });
  }
  return pages;
}

const isId = (s) => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(s);
const pascal = (id) => id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
const jsString = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

/* tiny argument parser: positional arguments plus --key value and --flag */
function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opt[k] = argv[++i]; else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
}

module.exports = { ROOT, loadCatalog, listPages, isId, pascal, jsString, parseArgs, fill };
