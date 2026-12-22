/* Lettore di testo (OCR) sul telefono: Tesseract.js con i file serviti dall'app stessa (ocr/<versione>/),
   caricato solo quando si importa uno screenshot. Nessun servizio esterno: le immagini restano in memoria,
   non vengono inviate né salvate. Il service worker tiene i file dell'OCR per l'uso offline.
   Per ogni screenshot (stesso motore e stessa lingua, più passate piccole):
   1. pixel -> grigio, fasce (card o righe divise da linee) e bianco e nero con una soglia locale che tiene
      anche il grigio a basso contrasto dei temi scuri (core/ocr-image.js);
   2. lettura della pagina intera;
   3. per ogni card, l'importo riletto da solo (solo cifre, virgola, segni ed €) in due modi e il colore
      del testo; una terza lettura solo se le prime due non sono d'accordo;
   4. le card intere rimaste senza movimento, data o nome si rileggono da sole.
   Il risultato ({ lines, bands, width, height }) va a parsePage (core/ocr-parse.js). */
import { createWorker } from 'tesseract.js';
import { wordsFromTsv, linesFromWords, parsePage, parseAmount, bandFacts, bandOf } from '../core/ocr-parse.js';
import { grayOf, backgroundOf, isDark, binarize, skewOf, shear, flatten, findBands, amountBox, inkColor, crop, threshold, grayFor, toPGM } from '../core/ocr-image.js';
import { Dates } from '../core/dates.js';

/* global __OCR_BASE__ */
const BASE = typeof __OCR_BASE__ === 'string' ? __OCR_BASE__ : 'ocr/';
// stesso controllo di wasm-feature-detect: il motore con SIMD è circa 3 volte più veloce (iOS 16.4+)
const SIMD_PROBE = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
const MAX_PIXELS = 16000000; // limite delle canvas su iOS
const PAGE = { tessedit_pageseg_mode: '4', tessedit_char_whitelist: '' }; // una colonna, righe di altezza diversa
const AMOUNT = { tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.-+€' }; // una riga, solo l'importo
const RECEIPT = { tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' }; // scontrino: un blocco di righe
const BAND = { tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' }; // un blocco di testo

export function simdSupported() {
  try { return typeof WebAssembly === 'object' && WebAssembly.validate(new Uint8Array(SIMD_PROBE)); } catch (e) { return false; }
}

export class OcrError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

/** Immagine scelta -> immagine decodificata (orientamento compreso). */
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch (e) { /* formato non gestito qui: si prova con <img> */ }
  }
  const url = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = url; // data: (consentito dalla CSP), mai un indirizzo esterno
  await img.decode();
  return img;
}

/**
 * Pixel dello screenshot. Gli screenshot (3x) si leggono alla loro grandezza: ingrandirli peggiora i
 * risultati (provato); si ingrandiscono solo le immagini piccole.
 */
function pixelsOf(src, maxW) {
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  if (!w0 || !h0) throw new OcrError('ocr/image');
  let scale = w0 < 700 ? Math.min(2, 1100 / w0) : 1;
  if (maxW && w0 * scale > maxW) scale = maxW / w0;
  if (w0 * h0 * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (w0 * h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * scale));
  c.height = Math.max(1, Math.round(h0 * scale));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  try { return g.getImageData(0, 0, c.width, c.height); } finally { c.width = 0; c.height = 0; }
}

/**
 * Avvia il lettore. onProgress({ status, progress }) riceve gli stati di Tesseract.js
 * ("loading tesseract core", "loading language traineddata", "recognizing text", ...).
 * Restituisce { read(file, { today }) -> pagina letta, terminate() }.
 */
export async function createOcrEngine(opts) {
  const o = opts || {};
  const base = new URL(BASE, document.baseURI).href;
  const core = simdSupported() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
  // gli errori del worker arrivano qui (senza, Tesseract.js li lancerebbe senza nessuno ad ascoltarli)
  let onFail = null;
  const guard = () => {
    const p = new Promise((resolve, reject) => { onFail = reject; });
    p.catch(() => { /* gestito da chi aspetta */ });
    return p;
  };
  // avanzamento: solo la lettura della pagina intera (le letture piccole sono rapide)
  let quiet = false;
  let worker = null;
  const ready = createWorker('ita', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base + core,
    langPath: base.replace(/\/$/, ''),
    workerBlobURL: false,   // worker dallo stesso indirizzo dell'app (CSP: worker-src 'self')
    cacheMethod: 'none',    // niente copia in IndexedDB: ci pensa il service worker
    gzip: true,
    logger: m => { if (o.onProgress && !(quiet && m.status === 'recognizing text')) { try { o.onProgress(m); } catch (e) { /* solo interfaccia */ } } },
    errorHandler: e => { const f = onFail; if (f) f(new OcrError('ocr/failed', String(e))); }
  }, { debug_file: '/dev/null' }); // niente messaggi di servizio di Tesseract nella console
  try {
    worker = await Promise.race([ready, guard()]);
  } catch (e) {
    ready.then(w => w.terminate()).catch(() => {});
    throw new OcrError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'ocr/offline' : 'ocr/init', String((e && e.message) || e));
  }
  let params = null;
  /** Una lettura: immagine PGM (grigio), parametri di Tesseract, uscite richieste. */
  async function rec(pgm, p, output) {
    if (params !== p) { await Promise.race([worker.setParameters(p), guard()]); params = p; }
    const r = await Promise.race([worker.recognize(pgm, {}, output), guard()]);
    return r.data;
  }
  /** Parole di una lettura, con le coordinate riportate sullo screenshot intero. */
  const wordsAt = (tsv, dx, dy) => wordsFromTsv(tsv).map(w => Object.assign(w, { left: w.left + dx, top: w.top + dy }));

  return {
    async read(file, ropts) {
      const today = (ropts && ropts.today) || Dates.today();
      let src;
      try { src = await decode(file); } catch (e) { throw new OcrError('ocr/image'); }
      let img;
      try { img = pixelsOf(src); } finally { if (src && src.close) src.close(); }
      const w = img.width, h = img.height;
      const L = grayOf(img);
      const bg = backgroundOf(L);
      const dark = isDark(bg);
      const { bands } = findBands(L, w, h, bg);
      // 1) pagina intera, testo nero su bianco: tema scuro in bianco e nero con la soglia locale (tiene il grigio
      //    a basso contrasto); tema chiaro in grigio così com'è (la soglia lì non aiuta e a volte peggiora)
      const bin = dark ? binarize(L, w, h, { invert: true }) : L;
      quiet = false;
      const d = await rec(toPGM({ data: bin, width: w, height: h }), PAGE, { text: false, tsv: true });
      const page = { width: w, height: h, lines: linesFromWords(wordsFromTsv(d.tsv)), bands };
      quiet = true;
      // 2) importo di ogni card, riletto da solo
      for (let i = 0; i < bands.length; i++) {
        const b = bands[i];
        if (b.ink < 0.01) continue;
        const f = bandFacts(page, i, today);
        if ((b.openTop || b.openBottom) && f.cents === null && !f.dated) continue; // pezzo di card: si salta
        const box = amountBox(L, w, h, bg, b, f.stop);
        if (!box) continue;
        b.color = inkColor(img, bg, box);
        // due letture diverse (bianco e nero intero e dimezzato); una terza (grigio dimezzato) se non sono d'accordo
        const g = crop(L, w, box);
        const half = grayFor(g, dark, true);
        b.reads = [];
        const read = async img => { const a = await rec(toPGM(img), AMOUNT, { text: true, tsv: false }); b.reads.push({ text: a.text.trim(), conf: a.confidence }); return parseAmount(a.text.replace(/\s+/g, ' ')); };
        const x = await read(threshold(g, dark));
        const y = await read(threshold(half, false));
        if (!x || !y || x.cents !== y.cents) await read(half);
      }
      // 3) card senza movimento, data o nome: si rileggono da sole (la nuova lettura vale se è più completa)
      const first = parsePage(page, { today });
      for (const i of first.recheck) {
        const b = bands[i];
        const r = { left: Math.max(0, b.left), top: Math.max(0, b.top), right: Math.min(w - 1, b.right), bottom: Math.min(h - 1, b.bottom) };
        const g = crop(bin, w, r);
        const e = await rec(toPGM(g), BAND, { text: false, tsv: true });
        const fresh = linesFromWords(wordsAt(e.tsv, r.left, r.top));
        const old = page.lines.filter(l => bandOf(bands, l) === i);
        const score = ls => { const p = parsePage({ lines: ls, bands: [b], width: w }, { today }); const x = p.rows[0]; return x ? 2 + (x.dateFrom !== 'guess' ? 1 : 0) + (x.desc ? 1 : 0) : 0; };
        if (score(fresh) > score(old)) page.lines = page.lines.filter(l => !old.includes(l)).concat(fresh).sort((x, y) => x.top - y.top);
      }
      quiet = false;
      return page;
    },
    /** Foto di uno scontrino: solo le righe di testo. La foto resta in memoria e non viene salvata né inviata. */
    async readReceipt(file) {
      let src;
      try { src = await decode(file); } catch (e) { throw new OcrError('ocr/image'); }
      let img;
      try { img = pixelsOf(src, 1500); } finally { if (src && src.close) src.close(); }
      const L = grayOf(img), w = img.width, h = img.height;
      quiet = false;
      // sfondo portato a bianco (ombre, carta ingiallita) e righe raddrizzate se la foto è storta
      const bin = binarize(L, w, h, { invert: false, win: Math.round(w * 0.045), k: 0.3 }), skew = skewOf(bin, w, h);
      // due letture, grigio e bianco/nero: sbagliano in punti diversi, così core/receipt.js può confrontarle
      const out = [];
      for (const img2 of [flatten(L, w, h), bin]) {
        const d = await rec(toPGM({ data: skew ? shear(img2, w, h, skew) : img2, width: w, height: h }), RECEIPT, { text: false, tsv: true });
        out.push(linesFromWords(wordsFromTsv(d.tsv)).map(l => l.text));
      }
      return out;
    },
    terminate() { const wk = worker; worker = null; return wk ? wk.terminate() : Promise.resolve(); }
  };
}
