#!/usr/bin/env node
/* Browser check of the rendered pages: JavaScript errors, structure (goal, canvas, number of questions) and optional screenshots.
   Starts its own static server and a headless Edge or Chrome. No dependencies.

   Usage: node tools/check.js [target ...] [--theme white|black|...] [--shots <folder>] [--jobs 3] [--width 1280] [--height 1400]
     target: nothing (all pages), a course id (ro47020), or a page (ro47020/iou)
   Environment: BROWSER=<path to msedge or chrome> if the browser is not found automatically.
   Exit code 0 when every page is clean, 1 otherwise. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { loadCatalog, listPages, parseArgs } = require('./lib');
const { start } = require('./serve');

const CANDIDATES = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
].filter(Boolean);
const findBrowser = () => CANDIDATES.find((p) => fs.existsSync(p));

function run(bin, args, timeout) {
  return new Promise((resolve) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    const t = setTimeout(() => p.kill(), timeout);
    p.on('close', () => { clearTimeout(t); resolve(out); });
    p.on('error', () => { clearTimeout(t); resolve(''); });
  });
}

async function checkPage(bin, base, page, o) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-check-'));
  const url = base + '/' + page.path + '?theme=' + o.theme;
  const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + profile,
    '--window-size=' + o.width + ',' + o.height, '--virtual-time-budget=5000'];
  try {
    let dom = '';
    for (let attempt = 0; attempt < 3 && !dom; attempt++) dom = await run(bin, [...common, '--dump-dom', url], 60000); // the browser occasionally dies on start
    const res = { page: page.path, errors: [], warnings: [], questions: null };
    if (!dom) { res.errors.push('no DOM (the headless browser printed nothing; see docs/tools.md, or use tools/check.html)'); return res; }
    const jserr = /<pre id="jserr">([^<]*)/.exec(dom);
    if (jserr) res.errors.push('JavaScript: ' + jserr[1].trim().split('\n')[0]);
    if (/Unknown course/.test(dom)) res.errors.push('unknown course');
    if (page.kind === 'concept') {
      if (!/<canvas/.test(dom)) res.errors.push('no canvas');
      if (!/class="goal"/.test(dom)) res.warnings.push('no goal sentence');
      const split = dom.indexOf('<details class="more"');
      const main = split < 0 ? dom : dom.slice(0, split), more = split < 0 ? '' : dom.slice(split);
      const n = (s) => (s.match(/<div class="q">/g) || []).length;
      res.questions = [n(main), n(more)];
      if (res.questions[0] < 4 || res.questions[0] > 5) res.warnings.push(res.questions[0] + ' main questions (4 or 5 expected)');
      if (res.questions[1] > 3) res.warnings.push(res.questions[1] + ' deeper questions (at most 3 expected)');
    }
    if (o.shots) {
      fs.mkdirSync(o.shots, { recursive: true });
      const f = path.resolve(o.shots, page.path.replace(/\.html$/, '').replace(/\//g, '_') + '_' + o.theme + '.png');
      await run(bin, [...common, '--screenshot=' + f, url], 60000);
      res.shot = f;
    }
    return res;
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
}

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const o = { theme: opt.theme || 'white', shots: opt.shots && opt.shots !== true ? opt.shots : null, width: opt.width || 1280, height: opt.height || 1400 };
  const jobs = parseInt(opt.jobs, 10) || 3;
  const bin = findBrowser();
  if (!bin) { console.error('No Edge or Chrome found. Set BROWSER=<path to the executable>.'); process.exit(2); }

  const { catalog } = loadCatalog();
  let pages = listPages(catalog);
  if (pos.length) pages = pages.filter((p) => pos.some((t) => t === p.course || t.replace(/\.html$/, '') === p.path.replace(/\.html$/, '') || (t.replace(/\.html$/, '') === p.course + '/index' && p.kind === 'course')));
  if (!pages.length) { console.error('No page matches: ' + pos.join(' ')); process.exit(2); }

  const server = await start(0);
  const base = 'http://127.0.0.1:' + server.address().port;
  console.log('Checking ' + pages.length + ' page(s), theme ' + o.theme + ', browser ' + path.basename(bin));
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, pages.length) }, async () => {
    while (next < pages.length) {
      const page = pages[next++];
      const r = await checkPage(bin, base, page, o);
      results.push(r);
      const q = r.questions ? '  questions ' + r.questions[0] + '+' + r.questions[1] : '';
      console.log((r.errors.length ? 'FAIL ' : r.warnings.length ? 'warn ' : 'ok   ') + r.page + q);
      r.errors.forEach((e) => console.log('       error: ' + e));
      r.warnings.forEach((w) => console.log('       warning: ' + w));
      if (r.shot) console.log('       screenshot: ' + r.shot);
    }
  }));
  server.close();
  const bad = results.filter((r) => r.errors.length).length, warn = results.filter((r) => !r.errors.length && r.warnings.length).length;
  console.log('\n' + results.length + ' pages: ' + (results.length - bad - warn) + ' ok, ' + warn + ' with warnings, ' + bad + ' failed');
  process.exit(bad ? 1 : 0);
}

main();
