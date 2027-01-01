import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const assetsDir = path.join(distDir, 'assets');

const files = fs.readdirSync(assetsDir);
const cssFile = files.find((f) => f.endsWith('.css'));
const jsFile = files.find((f) => f.endsWith('.js'));

if (!cssFile || !jsFile) {
  throw new Error(`Missing built CSS or JS asset in ${assetsDir}`);
}

const css = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
const rawJs = fs.readFileSync(path.join(assetsDir, jsFile), 'utf8');
// Prevent literal </script> in bundled strings from closing the inline script tag
const safeJs = rawJs.replace(/<\/script/gi, '<\\/script');

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>MuleCourt — FZ-2 MuleTrace India | Fair-Trial Money Tracing</title>
    <style>
${css}
    </style>
  </head>
  <body class="bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
    <div id="root"></div>
    <script>
${safeJs}
    </script>
  </body>
</html>
`;

const outPath = path.join(rootDir, 'MuleCourt.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Generated standalone browser file: ${outPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
