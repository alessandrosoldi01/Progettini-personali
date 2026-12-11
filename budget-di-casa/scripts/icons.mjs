/* Genera le icone PNG e le schermate di avvio iOS da assets/icon.svg (riproducibile).
   Uso: npm run icons  (serve Playwright con Chromium). I file finiscono in public/icons/ e vanno committati. */
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './pw.mjs';
import { STARTUP_DEVICES, startupFile } from './devices.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'icons');
const BG = '#0B0D1A';

const svg = await fs.readFile(path.join(root, 'assets', 'icon.svg'), 'utf8');
const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
await fs.mkdir(outDir, { recursive: true });

const { chromium } = loadPlaywright();
const browser = await chromium.launch();

async function icon(file, size, opts) {
  const o = opts || {};
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const radius = o.round ? Math.round(size * 0.225) : 0;
  await page.setContent('<!DOCTYPE html><html><body style="margin:0;background:transparent">' +
    '<div style="width:' + size + 'px;height:' + size + 'px;border-radius:' + radius + 'px;overflow:hidden">' +
    '<img src="' + dataUrl + '" width="' + size + '" height="' + size + '" style="display:block"></div></body></html>');
  await page.waitForFunction(() => document.images[0] && document.images[0].complete);
  await page.screenshot({ path: path.join(outDir, file), omitBackground: !!o.round, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
}

/** PNG a tinta unita (palette a 1 bit, compressione massima): pochi byte anche a 1320×2868. */
function solidPng(w, h, hex) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 1; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 1 bit, palette
  const rgb = Buffer.from(hex.replace('#', ''), 'hex');
  const raw = Buffer.alloc((1 + Math.ceil(w / 8)) * h); // filtro 0 + pixel tutti a indice 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr), chunk('PLTE', rgb), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

/**
 * Schermata di avvio iOS: solo lo sfondo scuro dell'app (niente lampo bianco all'apertura);
 * subito dopo compare la schermata di caricamento di index.html con icona e nome.
 */
async function startup(d) {
  await fs.writeFile(path.join(outDir, startupFile(d)), solidPng(d.w * d.dpr, d.h * d.dpr, BG));
}

try {
  await icon('apple-touch-icon.png', 180);           // iOS: quadrata e opaca (gli angoli li arrotonda iOS)
  await icon('icon-192.png', 192, { round: true });   // "any"
  await icon('icon-512.png', 512, { round: true });
  await icon('icon-maskable-192.png', 192);           // "maskable": a tutto campo, disegno nella zona sicura
  await icon('icon-maskable-512.png', 512);
  await icon('favicon-32.png', 32, { round: true });
  for (const d of STARTUP_DEVICES) await startup(d);
  console.log('Icone generate in ' + path.relative(process.cwd(), outDir));
} finally {
  await browser.close();
}
