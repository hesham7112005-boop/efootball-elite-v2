// Conservative in-place minifier: inline <script> via terser, <style> whitespace/comments only.
// Structure, order and every tag stay exactly as they are.
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

const inFile = process.argv[2];
const outFile = process.argv[3] || inFile;
let html = fs.readFileSync(inFile, 'utf8');
const before = Buffer.byteLength(html);

function minCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

(async () => {
  let scriptSaved = 0, cssSaved = 0, scripts = 0, styles = 0, skipped = 0;

  // scripts: replace from the end so offsets stay valid
  const sre = /<script([^>]*)>([\s\S]*?)<\/script>/g;
  const sblocks = [];
  let m;
  while ((m = sre.exec(html))) sblocks.push({ start: m.index, end: sre.lastIndex, attrs: m[1], body: m[2] });
  for (let i = sblocks.length - 1; i >= 0; i--) {
    const b = sblocks[i];
    if (/\bsrc\s*=/.test(b.attrs)) continue;
    if (/\btype\s*=/.test(b.attrs) && !/type\s*=\s*["']?(text\/javascript|application\/javascript|module)/i.test(b.attrs)) { skipped++; continue; }
    if (!b.body.trim()) continue;
    try {
      const out = await minify(b.body, { compress: true, mangle: true, format: { comments: false }, module: false });
      if (out.code && out.code.length < b.body.length) {
        html = html.slice(0, b.start) + '<script' + b.attrs + '>' + out.code + '</script>' + html.slice(b.end);
        scriptSaved += b.body.length - out.code.length;
        scripts++;
      }
    } catch (e) {
      skipped++;
      console.error('skip script at', b.start, e.message.slice(0, 120));
    }
  }

  // styles
  const cre = /<style([^>]*)>([\s\S]*?)<\/style>/g;
  const cblocks = [];
  while ((m = cre.exec(html))) cblocks.push({ start: m.index, end: cre.lastIndex, attrs: m[1], body: m[2] });
  for (let i = cblocks.length - 1; i >= 0; i--) {
    const b = cblocks[i];
    const out = minCss(b.body);
    if (out.length < b.body.length) {
      html = html.slice(0, b.start) + '<style' + b.attrs + '>' + out + '</style>' + html.slice(b.end);
      cssSaved += b.body.length - out.length;
      styles++;
    }
  }

  fs.writeFileSync(outFile, html);
  console.log(JSON.stringify({ before, after: Buffer.byteLength(html), scripts, styles, skipped,
    scriptSaved, cssSaved, saved: before - Buffer.byteLength(html) }));
})();
