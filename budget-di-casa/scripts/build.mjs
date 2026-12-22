/* Build statica per GitHub Pages: ../docs/budget/ (percorsi tutti relativi, funziona sotto qualsiasi sottocartella).
   - JS e CSS in bundle con esbuild, nomi con hash (cache sicura); il codice usato solo da alcune funzioni
     (importazione da screenshot) sta in file a parte, caricati quando servono;
   - lettore di testo (OCR) copiato da node_modules in ocr/<impronta>/: worker, motore WebAssembly e dati
     della lingua italiana, serviti dall'app stessa (nessun CDN);
   - index.html e sw.js generati dai modelli in src/ (versione e liste dei file da tenere offline);
   - copia di public/ (manifest e icone, già generate da scripts/icons.mjs e committate).
   Uso: npm run build */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTUP_DEVICES, startupFile, startupMedia } from './devices.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.resolve(root, '..', 'docs');
const out = path.join(docs, 'budget');

async function listFiles(dir) {
  const res = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) res.push(...await listFiles(p)); else res.push(p);
  }
  return res.sort();
}

/** Versione riproducibile: versione del package + impronta di sorgenti, file pubblici e dipendenze. */
async function computeVersion(pkg) {
  const h = createHash('sha256');
  const files = [...await listFiles(path.join(root, 'src')), ...await listFiles(path.join(root, 'public')), path.join(root, 'package-lock.json')];
  for (const f of files) { h.update(path.relative(root, f)); h.update(await fs.readFile(f)); }
  return pkg.version + '-' + h.digest('hex').slice(0, 8);
}

/* File del lettore di testo (Tesseract.js): [origine in node_modules, nome servito]. Motore LSTM in due varianti
   (con SIMD, circa 3 volte più veloce, e senza per iOS più vecchi: sceglie src/ocr/engine.js), dati "best_int"
   dell'italiano (compressi: li decomprime il worker). */
const OCR_FILES = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['@tesseract.js-data/ita/4.0.0_best_int/ita.traineddata.gz', 'ita.traineddata.gz']
];
const OCR_LICENSES = [['tesseract.js/LICENSE.md', 'LICENSE-tesseract.js.md'], ['tesseract.js-core/LICENSE', 'LICENSE-tesseract.js-core.txt']];
const nodeModules = path.join(root, 'node_modules');

/** Impronta dei file dell'OCR: cambia solo se cambiano (cartella e cache del service worker restano valide tra le versioni dell'app). */
async function ocrVersion() {
  const h = createHash('sha256');
  for (const [src, name] of OCR_FILES) { h.update(name); h.update(await fs.readFile(path.join(nodeModules, src))); }
  return h.digest('hex').slice(0, 8);
}

const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const version = await computeVersion(pkg);
const ocrVer = await ocrVersion();
const ocrDir = 'ocr/' + ocrVer + '/';

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });

const result = await build({
  absWorkingDir: root,
  entryPoints: { app: 'src/main.js', style: 'src/styles/index.css' },
  bundle: true,
  format: 'esm',
  target: ['es2020', 'safari15', 'chrome100', 'firefox100'],
  minify: true,
  sourcemap: false,
  legalComments: 'eof',
  charset: 'utf8',
  entryNames: '[name].[hash]',
  chunkNames: 'chunk.[hash]',
  splitting: true,
  outdir: out,
  metafile: true,
  loader: { '.woff2': 'file', '.webp': 'file' },
  assetNames: '[name].[hash]',
  define: { __APP_VERSION__: JSON.stringify(version), __OCR_BASE__: JSON.stringify(ocrDir) },
  logLevel: 'warning'
});

const rel = p => path.relative(out, path.resolve(root, p)).split(path.sep).join('/');
const metaOut = result.metafile.outputs;
const outputs = Object.keys(metaOut).map(rel);
const js = outputs.find(f => /^app\.[A-Z0-9]+\.js$/i.test(f));
const css = outputs.find(f => /^style\.[A-Z0-9]+\.css$/i.test(f));
if (!js || !css) throw new Error('Bundle non trovato: ' + outputs.join(', '));
// JS dell'avvio: app + file importati staticamente (da tenere offline subito);
// il resto (import dinamici, es. importazione da screenshot) si mette in cache al primo uso
const startup = new Set();
const visit = f => {
  if (startup.has(f)) return;
  startup.add(f);
  const key = Object.keys(metaOut).find(k => rel(k) === f);
  for (const imp of (metaOut[key] && metaOut[key].imports) || []) if (imp.kind === 'import-statement' && !imp.external) visit(rel(imp.path));
};
visit(js);
const lazy = outputs.filter(f => (f.endsWith('.js') && !startup.has(f)) || /\.(woff2|webp)$/.test(f)).sort(); // caratteri e disegni delle carte: solo per chi li usa
const startupJs = Array.from(startup).filter(f => f !== js).sort();

// lettore di testo (OCR)
await fs.mkdir(path.join(out, ocrDir), { recursive: true });
for (const [src, name] of OCR_FILES.concat(OCR_LICENSES)) await fs.copyFile(path.join(nodeModules, src), path.join(out, ocrDir, name));
const ocrAssets = OCR_FILES.map(([, name]) => ocrDir + name);

// file pubblici (manifest, icone)
for (const f of await listFiles(path.join(root, 'public'))) {
  const rel = path.relative(path.join(root, 'public'), f);
  await fs.mkdir(path.dirname(path.join(out, rel)), { recursive: true });
  await fs.copyFile(f, path.join(out, rel));
}

// index.html
const exists = async p => { try { await fs.access(p); return true; } catch (e) { return false; } };
const startupLinks = [];
for (const d of STARTUP_DEVICES) {
  const file = 'icons/' + startupFile(d);
  if (await exists(path.join(out, file))) startupLinks.push('<link rel="apple-touch-startup-image" media="' + startupMedia(d) + '" href="' + file + '">');
}
let html = await fs.readFile(path.join(root, 'src', 'index.html'), 'utf8');
// i file JS dell'avvio importati da app.js si scaricano subito, in parallelo (niente attesa a cascata)
const preload = startupJs.map(f => '<link rel="modulepreload" href="' + f + '">').join('\n');
html = html.replace('__CSS__', css).replace('__JS__', js).replace('<!--STARTUP_IMAGES-->', startupLinks.join('\n')).replace('<!--MODULEPRELOAD-->', preload);
await fs.writeFile(path.join(out, 'index.html'), html);

// service worker: guscio dell'app da tenere offline (non le schermate di avvio né le icone grandi)
const shell = ['index.html', js, ...startupJs, css, 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
for (const f of shell.concat(lazy, ocrAssets)) if (!await exists(path.join(out, f))) throw new Error('Manca ' + f);
let sw = await fs.readFile(path.join(root, 'src', 'sw.js'), 'utf8');
sw = sw.replace("'__VERSION__'", JSON.stringify(version)).replace('__ASSETS__', JSON.stringify(shell))
  .replace('__LAZY__', JSON.stringify(lazy)).replace("'__OCR_VERSION__'", JSON.stringify(ocrVer)).replace('__OCR_ASSETS__', JSON.stringify(ocrAssets));
if (/__[A-Z_]+__/.test(sw)) throw new Error('Segnaposto non sostituito in sw.js');
await fs.writeFile(path.join(out, 'sw.js'), sw);

// GitHub Pages: niente Jekyll
await fs.writeFile(path.join(docs, '.nojekyll'), '');

const size = async f => (await fs.stat(path.join(out, f))).size;
const kb = async f => Math.round(await size(f) / 1024) + ' KB';
const list = async fs_ => (await Promise.all(fs_.map(async f => f + ' (' + await kb(f) + ')'))).join(', ');
console.log('Build ' + version + ' -> ' + path.relative(process.cwd(), out));
console.log('  avvio: ' + await list([js, ...startupJs, css]));
console.log('  su richiesta: ' + await list(lazy));
console.log('  OCR (' + ocrDir + '): ' + await list(ocrAssets));
