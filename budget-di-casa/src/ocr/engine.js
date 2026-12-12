/* Lettore di testo (OCR) sul telefono: Tesseract.js con i file serviti dall'app stessa (ocr/<versione>/),
   caricato solo quando si importa uno screenshot. Nessun servizio esterno: le immagini restano in memoria,
   non vengono inviate né salvate. Il service worker tiene i file dell'OCR per l'uso offline. */
import { createWorker } from 'tesseract.js';
import { wordsFromTsv, linesFromWords } from '../core/ocr-parse.js';

/* global __OCR_BASE__ */
const BASE = typeof __OCR_BASE__ === 'string' ? __OCR_BASE__ : 'ocr/';
// stesso controllo di wasm-feature-detect: il motore con SIMD è circa 3 volte più veloce (iOS 16.4+)
const SIMD_PROBE = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
const MAX_PIXELS = 16000000; // limite delle canvas su iOS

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
 * Canvas da passare all'OCR. Gli screenshot (3x) si leggono meglio così come sono: ingrandirli o
 * binarizzarli peggiora i risultati (provato). Si ingrandiscono solo le immagini piccole.
 */
function toCanvas(src) {
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  if (!w0 || !h0) throw new OcrError('ocr/image');
  let scale = w0 < 700 ? Math.min(2, 1100 / w0) : 1;
  if (w0 * h0 * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (w0 * h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * scale));
  c.height = Math.max(1, Math.round(h0 * scale));
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/**
 * Avvia il lettore. onProgress({ status, progress }) riceve gli stati di Tesseract.js
 * ("loading tesseract core", "loading language traineddata", "recognizing text", ...).
 * Restituisce { read(file) -> righe [{ text, words, conf }], terminate() }.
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
  let worker = null;
  const ready = createWorker('ita', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base + core,
    langPath: base.replace(/\/$/, ''),
    workerBlobURL: false,   // worker dallo stesso indirizzo dell'app (CSP: worker-src 'self')
    cacheMethod: 'none',    // niente copia in IndexedDB: ci pensa il service worker
    gzip: true,
    logger: m => { if (o.onProgress) { try { o.onProgress(m); } catch (e) { /* solo interfaccia */ } } },
    errorHandler: e => { const f = onFail; if (f) f(new OcrError('ocr/failed', String(e))); }
  }, { debug_file: '/dev/null' }); // niente messaggi di servizio di Tesseract nella console
  try {
    worker = await Promise.race([ready, guard()]);
    await worker.setParameters({ tessedit_pageseg_mode: '4' }); // una colonna, righe di altezza diversa
  } catch (e) {
    ready.then(w => w.terminate()).catch(() => {});
    throw new OcrError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'ocr/offline' : 'ocr/init', String((e && e.message) || e));
  }
  return {
    async read(file) {
      let src;
      try { src = await decode(file); } catch (e) { throw new OcrError('ocr/image'); }
      let canvas = null;
      try {
        canvas = toCanvas(src);
        if (src.close) src.close();
        src = null;
        const r = await Promise.race([worker.recognize(canvas, {}, { text: false, tsv: true }), guard()]);
        return linesFromWords(wordsFromTsv(r.data.tsv));
      } finally {
        if (src && src.close) src.close();
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      }
    },
    terminate() { const w = worker; worker = null; return w ? w.terminate() : Promise.resolve(); }
  };
}
