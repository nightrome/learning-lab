#!/usr/bin/env node
/* Create a course: <id>/course.js, <id>/index.html and an entry in js/catalog.js.
   Usage: node tools/new-course.js <id> --code RO47002 --name "Machine Learning for Robotics" --about "One or two sentences."
                                   [--unit Lecture] [--units "1=Linear models,2=Neural networks"]
   If <id>/course.js already exists as a placeholder (later: true), the course is activated instead. */
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT, loadCatalog, isId, jsString, parseArgs, fill } = require('./lib');

const { pos, opt } = parseArgs(process.argv.slice(2));
const id = pos[0];
const fail = (m) => { console.error('error: ' + m); process.exit(1); };
if (!id || !isId(id)) fail('give a course id of lowercase letters, digits and hyphens, e.g. ro47002');

const dir = path.join(ROOT, id), courseFile = path.join(dir, 'course.js'), indexFile = path.join(dir, 'index.html');
const { catalog } = loadCatalog();
const existing = catalog.courses.find((c) => c.id === id);

if (existing) {
  if (!existing.later) fail('course "' + id + '" already exists');
  /* activate a placeholder: drop `later: true`, create index.html */
  let src = fs.readFileSync(courseFile, 'utf8');
  src = src.replace(/^\s*later: true,\n/m, '');
  if (opt.about && opt.about !== true) src = src.replace(/^(\s*about: ).*$/m, '$1' + jsString(opt.about) + ',');
  fs.writeFileSync(courseFile, src);
  console.log('activated placeholder ' + id);
} else {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) fail(id + '/ exists and is not empty');
  if (!opt.code || opt.code === true || !opt.name || opt.name === true) fail('--code and --name are required');
  const about = opt.about && opt.about !== true ? opt.about : 'In preparation.';
  const units = (opt.units && opt.units !== true ? opt.units : '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = /^(\d+)\s*=\s*(.+)$/.exec(s); if (!m) fail('--units expects "1=Name,2=Name"'); return '    ' + m[1] + ': ' + jsString(m[2]) + ',';
  });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(courseFile, fill(fs.readFileSync(path.join(ROOT, 'templates/course.js'), 'utf8'), {
    ID: jsString(id), CODE: jsString(opt.code), NAME: jsString(opt.name), ABOUT: jsString(about),
    UNITNAME: jsString(opt.unit && opt.unit !== true ? opt.unit : 'Lecture'), UNITS: units.length ? '\n' + units.join('\n') + '\n  ' : '',
  }));
  console.log('created ' + id + '/course.js');
}

if (!fs.existsSync(indexFile)) {
  const code = (existing || { code: opt.code }).code;
  fs.writeFileSync(indexFile, fill(fs.readFileSync(path.join(ROOT, 'templates/course-index.html'), 'utf8'), { ID: id, CODE: code }));
  console.log('created ' + id + '/index.html');
}

/* register in js/catalog.js (order) */
const catFile = path.join(ROOT, 'js/catalog.js');
let cat = fs.readFileSync(catFile, 'utf8');
if (!catalog.order.includes(id)) {
  cat = cat.replace(/order:\s*\[([^\]]*)\]/, (m, inner) => 'order: [' + (inner.trim() ? inner.trim() + ', ' : '') + jsString(id) + ']');
  fs.writeFileSync(catFile, cat);
  console.log('added ' + id + ' to CATALOG.order in js/catalog.js');
}
console.log('\nNext: node tools/new-concept.js ' + id + ' <concept-id> --title "Title" --unit 1');
