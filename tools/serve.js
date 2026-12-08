#!/usr/bin/env node
/* Static file server for local work, no dependencies.
   Usage: node tools/serve.js [port]      (default 8765, bound to 127.0.0.1 only)
   Also used by tools/check.js (start(0) picks a free port). */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./lib');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};

function start(port) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(ROOT, p));
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { start };

if (require.main === module) {
  const port = parseInt(process.argv[2], 10) || 8765;
  start(port).then(() => console.log('Serving ' + ROOT + '\nhttp://127.0.0.1:' + port + '/'),
    (e) => { console.error(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is in use (is the server already running?)' : e.message); process.exit(1); });
}
