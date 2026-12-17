import * as esbuild from 'esbuild-wasm'
import fs from 'node:fs'
import path from 'node:path'

const outDir = path.resolve('dist')
const assetsDir = path.join(outDir, 'assets')
fs.mkdirSync(assetsDir, { recursive: true })

await esbuild.build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  jsx: 'automatic',
  loader: { '.js': 'jsx', '.jsx': 'jsx', '.css': 'css' },
  outfile: path.join(assetsDir, 'bundle.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
})

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>BharatQuant AI — Indian Market Trading Assistant (NSE/BSE)</title>
    <link rel="stylesheet" href="/assets/bundle.css" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/assets/bundle.js"></script>
  </body>
</html>
`
fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf-8')
console.log('Built frontend/dist successfully via esbuild-wasm.')
process.exit(0)
