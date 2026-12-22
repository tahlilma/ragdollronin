#!/usr/bin/env node
'use strict';
// Vercel build: the game is plain static files. Copy just those into dist/ (no server code).
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const item of ['index.html', 'css', 'js', 'img', 'sfx', 'fonts', 'music', 'vendor']) {
  fs.cpSync(path.join(__dirname, item), path.join(out, item), { recursive: true });
}
// link previews need the picture's full address, which only the host knows
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
if (host) {
  const page = path.join(out, 'index.html');
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('content="img/share.jpg"', `content="https://${host}/img/share.jpg"`));
}
console.log('Static game copied to dist/');
