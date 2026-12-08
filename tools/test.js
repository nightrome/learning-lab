#!/usr/bin/env node
/* Run the unit tests of the maths modules: every <course>/*.test.js, with node's built-in test runner.
   Usage: node tools/test.js [course ...] */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT, loadCatalog, parseArgs } = require('./lib');

const { pos } = parseArgs(process.argv.slice(2));
const { catalog } = loadCatalog();
const files = [];
for (const c of catalog.courses) {
  if (pos.length && !pos.includes(c.id)) continue;
  const dir = path.join(ROOT, c.id);
  if (!fs.existsSync(dir)) continue;
  fs.readdirSync(dir).filter((f) => f.endsWith('.test.js')).forEach((f) => files.push(path.join(dir, f)));
}
if (!files.length) { console.log('No test files (*.test.js) found.'); process.exit(0); }
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
