import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith('--')) {
      const name = key.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[name] = val;
    }
  }
  return args;
}

function findLocalBrowser() {
  const candidates = [
    process.env.REMOTION_BROWSER_EXECUTABLE,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function main() {
  const args = parseArgs(process.argv);
  const compId = args.comp || 'ProductShowcase';
  const outPath = path.resolve(args.out || '../VIDEO-STUDIO/OUTPUT/Generated-Videos/render.mp4');
  const propsPath = args.props ? path.resolve(args.props) : null;
  const inputProps = propsPath && fs.existsSync(propsPath)
    ? JSON.parse(fs.readFileSync(propsPath, 'utf-8'))
    : {};

  if (args.width) inputProps.width = Number(args.width);
  if (args.height) inputProps.height = Number(args.height);
  if (args.fps) inputProps.fps = Number(args.fps);
  if (args.frames) inputProps.durationInFrames = Number(args.frames);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const entryPoint = path.join(__dirname, 'src', 'index.ts');
  const bundleLocation = await bundle({
    entryPoint,
    webpackOverride: (config) => config,
  });

  const browserExecutable = findLocalBrowser();
  const composition = await selectComposition({
    serveUrl: bundleLocation,
    id: compId,
    inputProps,
    ...(browserExecutable ? { browserExecutable } : {}),
  });

  const concurrency = Math.max(2, Math.min(6, os.cpus().length));
  await renderMedia({
    composition,
    serveUrl: bundleLocation,
    codec: args.codec || 'h264',
    outputLocation: outPath,
    inputProps,
    concurrency,
    crf: args.crf ? Number(args.crf) : 17,
    pixelFormat: 'yuv420p',
    ...(browserExecutable ? { browserExecutable } : {}),
    onProgress: ({ progress }) => {
      if (Math.round(progress * 100) % 20 === 0) {
        process.stdout.write(`\rRendering ${compId}: ${Math.round(progress * 100)}%`);
      }
    },
  });
  process.stdout.write(`\nRendered: ${outPath}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
