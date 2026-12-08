#!/usr/bin/env node
/* Static validation without a browser: catalog consistency, files, syntax, size budget and text rules.
   Usage: node tools/validate.js [course ...] [--strict]
   Errors make the exit code 1. Warnings do too with --strict (use that in CI once a course is clean). */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, loadCatalog, isId, pascal, parseArgs } = require('./lib');

const BUDGET = 100 * 1024;       // bytes per concept: html + js + math module
const BUDGET_WARN = 80 * 1024;
const { pos, opt } = parseArgs(process.argv.slice(2));
const errors = [], warnings = [];
const err = (m) => errors.push(m), warn = (m) => warnings.push(m);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(ROOT, f));

/* ---------- text rules (see docs/style-guide.md). Applied to string literals of concept files, warnings only ---------- */
const RULES = [
  [/—/, 'em dash'],
  [/[A-Za-z0-9)]!(?=[\s'"`<.,]|$)/, 'exclamation mark'],
  [/\b(colour|behaviour|centre|neighbour|grey|favour|normalis|visualis|optimis|generalis|initialis|organis|recognis|minimis|maximis|regularis|metre)/i, 'British spelling (use American)'],
  [/\b(let's|dive into|unlock|powerful|magic|magical|insight|simply|just|amazing|awesome|delve|journey|beautiful)\b/i, 'informal or promotional wording'],
  [/\bTODO\b|\bFIXME\b|\bXXX\b/, 'unfinished text (TODO)'],
];
function stringLiterals(src) {
  const s = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  return s.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) || [];
}
function lintText(file, src) {
  const seen = new Set();
  for (const lit of stringLiterals(src)) {
    if (lit.length < 12 || !/\s/.test(lit)) continue; // identifiers, colors, selectors
    for (const [re, what] of RULES) {
      const m = re.exec(lit);
      if (m && !seen.has(what + m[0])) { seen.add(what + m[0]); warn(file + ': ' + what + ': ' + lit.slice(Math.max(0, m.index - 25), m.index + 40).replace(/\s+/g, ' ')); }
    }
  }
  if (/\bTODO\b/.test(src) && !seen.size) warn(file + ': contains TODO');
}

function checkSyntax(file) {
  try { new vm.Script(read(file), { filename: file }); } catch (e) { err(file + ': syntax error: ' + e.message); }
}

/* ---------- site level ---------- */
const { catalog, missing } = loadCatalog();
missing.forEach((id) => err('js/catalog.js lists "' + id + '" in order but ' + id + '/course.js does not exist'));
catalog.courses.forEach((c) => { if (!catalog.order.includes(c.id)) warn(c.id + ': registered but not listed in CATALOG.order'); });
['js/tud.js', 'js/pages.js', 'js/catalog.js', 'css/tud.css', 'index.html'].forEach((f) => { if (!exists(f)) err('missing ' + f); });
['js/tud.js', 'js/pages.js', 'js/catalog.js'].forEach((f) => exists(f) && checkSyntax(f));

/* ---------- courses ---------- */
const only = pos.length ? pos : null;
for (const c of catalog.courses) {
  if (only && !only.includes(c.id)) continue;
  const where = c.id + '/';
  if (!isId(c.id)) err(c.id + ': course id must be lowercase letters, digits and hyphens');
  if (!c.code || !c.name || !c.about) err(c.id + ': code, name and about are required');
  if (!exists(c.id + '/course.js')) { err(c.id + ': missing course.js'); continue; }
  checkSyntax(c.id + '/course.js');
  if (c.later) { if (c.concepts.length) warn(c.id + ': marked later but has concepts'); continue; }
  if (!exists(c.id + '/index.html')) err(c.id + ': missing index.html');
  else {
    const html = read(c.id + '/index.html');
    if (!new RegExp('data-course="' + c.id + '"').test(html)) err(c.id + '/index.html: needs <body data-course="' + c.id + '">');
  }
  const ids = new Set();
  for (const x of c.concepts) {
    const tag = where + x.id;
    if (!isId(x.id)) err(tag + ': concept id must be lowercase letters, digits and hyphens');
    if (ids.has(x.id)) err(tag + ': duplicate concept id'); ids.add(x.id);
    if (!x.title) err(tag + ': title missing');
    if (x.unit != null && !(c.units || {})[x.unit]) warn(tag + ': unit ' + x.unit + ' is not defined in units');
    if (x.title && x.title.length > 60) warn(tag + ': title longer than 60 characters');
    const files = ['.html', '.js'].map((e) => where + x.id + e);
    const math = where + x.id + '-math.js';
    if (exists(math)) files.push(math);
    let size = 0, ok = true;
    for (const f of files) { if (!exists(f)) { err(f + ': missing'); ok = false; } else size += fs.statSync(path.join(ROOT, f)).size; }
    if (!ok) continue;
    if (size > BUDGET) err(tag + ': ' + Math.round(size / 1024) + ' kB exceeds the budget of ' + BUDGET / 1024 + ' kB');
    else if (size > BUDGET_WARN) warn(tag + ': ' + Math.round(size / 1024) + ' kB, close to the budget of ' + BUDGET / 1024 + ' kB');
    const html = read(where + x.id + '.html');
    ['../css/tud.css', '../js/tud.js', '../js/catalog.js', 'course.js', x.id + '.js'].forEach((s) => { if (!html.includes(s)) err(where + x.id + '.html: does not load ' + s); });
    if (exists(math) && !html.includes(x.id + '-math.js')) err(where + x.id + '.html: does not load ' + x.id + '-math.js');
    if (exists(math) && html.indexOf(x.id + '-math.js') > html.indexOf(x.id + '.js"')) err(where + x.id + '.html: the math module must load before ' + x.id + '.js');
    files.filter((f) => f.endsWith('.js')).forEach(checkSyntax);
    const js = read(where + x.id + '.js');
    if (!new RegExp("id:\\s*'" + x.id + "'").test(js)) warn(where + x.id + '.js: TUD.page is not called with id \'' + x.id + '\'');
    if (!new RegExp("course:\\s*'" + c.id + "'").test(js)) warn(where + x.id + '.js: TUD.page is not called with course \'' + c.id + '\'');
    if (!/goal:/.test(js)) warn(where + x.id + '.js: no goal sentence');
    if (!/P\.questions\(/.test(js)) warn(where + x.id + '.js: no questions');
    if (/localStorage|XMLHttpRequest|fetch\(|https?:\/\/(?!www\.w3\.org)/.test(js)) warn(where + x.id + '.js: network or storage access (pages must be self-contained)');
    lintText(where + x.id + '.js', js);
    if (exists(math)) {
      const m = read(math);
      if (!/module\.exports/.test(m)) warn(math + ': no module.exports, so it cannot be tested in node');
      if (/\b(document|window\.document|canvas|getContext)\b/.test(m.replace(/typeof window/g, ''))) warn(math + ': touches the DOM (keep maths free of it)');
    }
  }
  /* orphans: pages in the folder that the catalog does not know */
  for (const f of fs.readdirSync(path.join(ROOT, c.id))) {
    const m = /^(.+)\.html$/.exec(f);
    if (m && m[1] !== 'index' && !ids.has(m[1])) warn(where + f + ': not listed in course.js');
  }
}

/* ---------- report ---------- */
errors.forEach((e) => console.log('error:   ' + e));
warnings.forEach((w) => console.log('warning: ' + w));
const total = catalog.courses.filter((c) => !only || only.includes(c.id)).reduce((n, c) => n + c.concepts.length, 0);
console.log('\n' + total + ' concepts checked: ' + errors.length + ' errors, ' + warnings.length + ' warnings');
process.exit(errors.length || (opt.strict && warnings.length) ? 1 : 0);
