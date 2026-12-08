#!/usr/bin/env node
/* Create a concept page from the templates and register it in <course>/course.js.
   Usage: node tools/new-concept.js <course> <concept-id> --title "Linear regression" [--unit 1] [--tags "least squares, residuals"] [--no-math]
   Creates <course>/<id>.html, <id>.js, <id>-math.js and <id>-math.test.js (math module and test unless --no-math). */
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT, loadCatalog, isId, pascal, jsString, parseArgs, fill } = require('./lib');

const { pos, opt } = parseArgs(process.argv.slice(2));
const [course, id] = pos;
const fail = (m) => { console.error('error: ' + m); process.exit(1); };
if (!course || !id) fail('usage: node tools/new-concept.js <course> <concept-id> --title "Title" [--unit N] [--tags "a, b"]');
if (!isId(id)) fail('concept id must be lowercase letters, digits and hyphens, e.g. linear-regression');
const title = opt.title && opt.title !== true ? opt.title : '';
if (!title) fail('--title is required');

const { catalog } = loadCatalog();
const c = catalog.courses.find((x) => x.id === course);
if (!c) fail('unknown course "' + course + '" (create it with tools/new-course.js)');
if (c.later) fail('course "' + course + '" is still a placeholder: run node tools/new-course.js ' + course + ' to activate it');
if (c.concepts.some((x) => x.id === id)) fail('concept "' + id + '" already exists in ' + course);
const unit = opt.unit && opt.unit !== true ? parseInt(opt.unit, 10) : null;
if (unit != null && !(c.units || {})[unit]) console.warn('warning: unit ' + unit + ' is not defined in ' + course + '/course.js (units: ' + Object.keys(c.units || {}).join(', ') + ')');

const math = opt['no-math'] !== true;
const vars = { COURSE: course, ID: id, TITLE: title, MATH: pascal(id) + 'Math', MATHFILE: id + '-math.js', MATHSCRIPT: math ? '<script src="' + id + '-math.js"></script>\n' : '' };
const tpl = (f) => fs.readFileSync(path.join(ROOT, 'templates', f), 'utf8');
const out = (f, s) => {
  const p = path.join(ROOT, course, f);
  if (fs.existsSync(p)) fail(course + '/' + f + ' already exists');
  fs.writeFileSync(p, s); console.log('created ' + course + '/' + f);
};
out(id + '.html', fill(tpl('concept.html'), vars));
out(id + '.js', fill(tpl(math ? 'concept.js' : 'concept-nomath.js'), vars));
if (math) { out(id + '-math.js', fill(tpl('concept-math.js'), vars)); out(id + '-math.test.js', fill(tpl('concept-math.test.js'), vars)); }

/* append to the concepts list of course.js (the array ends with the line "  ],") */
const cf = path.join(ROOT, course, 'course.js');
let src = fs.readFileSync(cf, 'utf8');
const entry = '    { id: ' + jsString(id) + (unit != null ? ', unit: ' + unit : '') + ', title: ' + jsString(title) + ', tags: ' + jsString(opt.tags && opt.tags !== true ? opt.tags : '') + ' },\n';
const end = src.lastIndexOf('\n  ],');
if (end < 0) fail(course + '/course.js: could not find the end of the concepts list; add the entry by hand');
src = src.slice(0, end + 1) + entry + src.slice(end + 1);
fs.writeFileSync(cf, src);
console.log('registered ' + id + ' in ' + course + '/course.js');
console.log('\nNext: write the figure in ' + course + '/' + id + '.js, then');
console.log('  node tools/serve.js          (open http://127.0.0.1:8765/' + course + '/' + id + '.html)');
console.log('  node tools/validate.js ' + course + '  and  node tools/check.js ' + course + '/' + id + ' --shots shots');
