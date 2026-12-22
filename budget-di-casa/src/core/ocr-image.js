/* OcrImage: analisi dei pixel di uno screenshot prima e durante la lettura (OCR). Funzioni pure su immagini
   { data, width, height } (RGBA come ImageData) o su livelli di grigio: niente DOM, rete o Firebase.
   - Testo scuro su bianco con soglia locale (Sauvola): tiene anche il grigio a basso contrasto delle app a
     tema scuro (date e sottotitoli che l'OCR sullo screenshot originale perdeva).
   - Fasce: i bordi delle card e i separatori sono linee orizzontali lunghe; ogni fascia tra due linee è una
     card (o una riga), così data e importo si agganciano alla card giusta e si contano le card intere.
   - Riquadro dell'importo (in alto a destra nella card) da rileggere ingrandito, e colore del testo
     (verde = entrata, rosso = uscita). */

/** Livelli di grigio (0..255) di un'immagine RGBA, con i pesi che usa Tesseract (0,3 rosso, 0,5 verde, 0,2 blu). */
export function grayOf(img) {
  const d = img.data, n = img.width * img.height;
  const L = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) L[i] = (d[j] * 77 + d[j + 1] * 128 + d[j + 2] * 51) >> 8;
  return L;
}

/** Luminanza dello sfondo: la più frequente (gli screenshot sono quasi tutti sfondo). */
export function backgroundOf(L) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < L.length; i += 3) hist[L[i]]++;
  let best = 0;
  for (let v = 1; v < 256; v++) if (hist[v] > hist[best]) best = v;
  return best;
}

/** Tema scuro: testo chiaro su sfondo scuro. */
export const isDark = bg => bg < 110;

/**
 * Bianco e nero per l'OCR: testo nero su bianco (si inverte se il tema è scuro), soglia locale di Sauvola
 * su una finestra quadrata (somme per colonna che scorrono riga per riga: memoria proporzionale alla
 * larghezza, tempo lineare). win: lato della finestra (predefinito ~2,7% della larghezza: 31 px su uno
 * screenshot da 1170); k: sensibilità (0,2).
 */
export function binarize(L, w, h, opts) {
  const o = opts || {};
  const invert = o.invert !== undefined ? !!o.invert : isDark(backgroundOf(L));
  const win = Math.max(9, (o.win || Math.round(w * 0.0265)) | 1), r = win >> 1;
  const k = o.k || 0.2, R = 128;
  const colS = new Float64Array(w), colQ = new Float64Array(w);
  const val = i => (invert ? 255 - L[i] : L[i]);
  const addRow = (y, sgn) => { const off = y * w; for (let x = 0; x < w; x++) { const v = val(off + x); colS[x] += sgn * v; colQ[x] += sgn * v * v; } };
  for (let y = 0; y < Math.min(h, r); y++) addRow(y, 1);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    if (y + r < h) addRow(y + r, 1);
    if (y - r - 1 >= 0) addRow(y - r - 1, -1);
    const rows = Math.min(h, y + r + 1) - Math.max(0, y - r);
    let s = 0, q = 0;
    for (let x = 0; x < Math.min(w, r); x++) { s += colS[x]; q += colQ[x]; }
    const off = y * w;
    for (let x = 0; x < w; x++) {
      if (x + r < w) { s += colS[x + r]; q += colQ[x + r]; }
      if (x - r - 1 >= 0) { s -= colS[x - r - 1]; q -= colQ[x - r - 1]; }
      const a = rows * (Math.min(w, x + r + 1) - Math.max(0, x - r));
      const m = s / a;
      const sd = Math.sqrt(Math.max(0, q / a - m * m));
      out[off + x] = val(off + x) > m * (1 + k * (sd / R - 1)) ? 255 : 0;
    }
  }
  return out;
}

/** Ritaglio di un'immagine in grigio: { data, width, height }. */
export function crop(L, w, rect) {
  const cw = rect.right - rect.left + 1, ch = rect.bottom - rect.top + 1;
  const data = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) data.set(L.subarray((rect.top + y) * w + rect.left, (rect.top + y) * w + rect.left + cw), y * cw);
  return { data, width: cw, height: ch };
}

/** Soglia globale di Otsu (per un ritaglio con testo di un solo colore): testo nero su bianco. */
export function threshold(g, invert) {
  const d = g.data, n = d.length;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[d[i]]++;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumB = 0, wB = 0, best = -1, th = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; th = t; }
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (d[i] > th) !== !!invert ? 255 : 0;
  return { data: out, width: g.width, height: g.height };
}

/** Grigio invertito (testo chiaro su scuro -> scuro su chiaro), dimezzato se half (media 2x2). */
export function grayFor(g, invert, half) {
  const v = i => (invert ? 255 - g.data[i] : g.data[i]);
  if (!half) { const out = new Uint8Array(g.data.length); for (let i = 0; i < out.length; i++) out[i] = v(i); return { data: out, width: g.width, height: g.height }; }
  const w2 = Math.max(1, g.width >> 1), h2 = Math.max(1, g.height >> 1), out = new Uint8Array(w2 * h2);
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const i = 2 * y * g.width + 2 * x, j = Math.min(i + g.width, g.data.length - 1);
      out[y * w2 + x] = (v(i) + v(Math.min(i + 1, g.data.length - 1)) + v(j) + v(Math.min(j + 1, g.data.length - 1)) + 2) >> 2;
    }
  }
  return { data: out, width: w2, height: h2 };
}

/** Immagine in grigio -> file PGM (P5): Tesseract lo legge così com'è, senza passare da una canvas. */
export function toPGM(g) {
  const head = 'P5\n' + g.width + ' ' + g.height + '\n255\n';
  const out = new Uint8Array(head.length + g.data.length);
  for (let i = 0; i < head.length; i++) out[i] = head.charCodeAt(i);
  out.set(g.data, head.length);
  return out;
}

/**
 * Linee orizzontali lunghe (bordi delle card, separatori tra le righe) e fasce tra una linea e l'altra.
 * Una riga di pixel è "linea" se ha un tratto continuo diverso dallo sfondo lungo almeno il 60% della
 * larghezza; le righe vicine formano una linea (spessa al massimo ~1% della larghezza: oltre è un'area).
 * Fasce: { top, bottom, left, right, openTop, openBottom, ink } (aperta = senza linea da quel lato:
 * tocca il bordo dello screenshot e può essere tagliata); ink = frazione di pixel di testo.
 */
export function findBands(L, w, h, bg) {
  const b = bg === undefined ? backgroundOf(L) : bg;
  const T = 22, minRun = Math.round(w * 0.6), x0 = Math.round(w * 0.02), x1 = w - x0;
  const maxThick = Math.max(4, Math.round(w * 0.01));
  const rows = [];
  for (let y = 0; y < h; y++) {
    const off = y * w;
    let run = 0, best = 0, end = 0;
    for (let x = x0; x < x1; x++) {
      const dv = L[off + x] - b;
      if (dv > T || dv < -T) { run++; if (run > best) { best = run; end = x; } } else run = 0;
    }
    if (best >= minRun) rows.push({ y, left: end - best + 1, right: end });
  }
  const lines = [];
  for (const r of rows) {
    const last = lines[lines.length - 1];
    if (last && r.y - last.bottom <= 2) { last.bottom = r.y; last.left = Math.min(last.left, r.left); last.right = Math.max(last.right, r.right); }
    else lines.push({ top: r.y, bottom: r.y, left: r.left, right: r.right });
  }
  const thin = lines.filter(l => l.bottom - l.top + 1 <= maxThick);
  const bands = [];
  const cuts = [{ top: -1, bottom: -1, left: 0, right: w - 1, edge: true }].concat(thin, [{ top: h, bottom: h, left: 0, right: w - 1, edge: true }]);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], c = cuts[i + 1];
    const top = a.bottom + 1, bottom = c.top - 1;
    if (bottom - top < Math.max(6, w * 0.02)) continue;
    const left = !a.edge && !c.edge ? Math.max(a.left, c.left) : !a.edge ? a.left : !c.edge ? c.left : 0;
    const right = !a.edge && !c.edge ? Math.min(a.right, c.right) : !a.edge ? a.right : !c.edge ? c.right : w - 1;
    bands.push({ top, bottom, left, right, openTop: !!a.edge, openBottom: !!c.edge, ink: inkFraction(L, w, b, { left: left + 4, top: top + 4, right: right - 4, bottom: bottom - 4 }) });
  }
  return { bg: b, lines: thin, bands };
}

/** Frazione di pixel "di testo" (ben diversi dallo sfondo) in un rettangolo. */
export function inkFraction(L, w, bg, r) {
  if (r.right <= r.left || r.bottom <= r.top) return 0;
  let n = 0, ink = 0;
  for (let y = r.top; y <= r.bottom; y += 2) {
    const off = y * w;
    for (let x = r.left; x <= r.right; x += 2) { n++; const dv = L[off + x] - bg; if (dv > 60 || dv < -60) ink++; }
  }
  return n ? ink / n : 0;
}

/**
 * Riquadro dell'importo in una fascia: il primo gruppo di testo dall'alto nella metà destra (l'importo sta
 * sulla prima riga, allineato a destra), allargato a sinistra finché le lettere sono vicine (segno e cifre)
 * e fermandosi prima di `stopLeft` (fine della descrizione, se nota). Restituisce { left, top, right, bottom }.
 */
export function amountBox(L, w, h, bg, band, stopLeft) {
  const m = Math.max(4, Math.round(w * 0.006));
  const l0 = band.left + m, r0 = band.right - m, t0 = band.top + m, b0 = Math.min(h - 1, band.bottom - m);
  if (r0 - l0 < 20 || b0 - t0 < 8) return null;
  const mid = l0 + Math.round((r0 - l0) * 0.5);
  const isInk = v => v - bg > 60 || bg - v > 60;
  // righe con testo nella metà destra
  const rowInk = [];
  for (let y = t0; y <= b0; y++) {
    let c = 0;
    const off = y * w;
    for (let x = mid; x <= r0; x++) if (isInk(L[off + x])) c++;
    rowInk.push(c);
  }
  let top = -1, bottom = -1, gap = 0;
  for (let i = 0; i < rowInk.length; i++) {
    if (rowInk[i] > 0) { if (top < 0) top = i; bottom = i; gap = 0; }
    else if (top >= 0 && ++gap > Math.max(3, Math.round(w * 0.004))) {
      if (bottom - top >= w * 0.012) break;
      top = -1; bottom = -1; gap = 0; // puntino o rumore: si cerca più in basso
    }
  }
  if (top < 0 || bottom - top < w * 0.012) return null;
  top += t0; bottom += t0;
  const lh = bottom - top + 1;
  // colonne con testo in quelle righe, da destra verso sinistra
  const colInk = x => { for (let y = top; y <= bottom; y++) if (isInk(L[y * w + x])) return true; return false; };
  let right = -1;
  for (let x = r0; x >= mid; x--) if (colInk(x)) { right = x; break; }
  if (right < 0) return null;
  const maxGap = Math.max(6, Math.round(lh * 0.6));
  const limit = Math.max(l0, stopLeft === undefined || stopLeft === null ? l0 : stopLeft);
  let left = right, g = 0;
  for (let x = right - 1; x >= limit; x--) {
    if (colInk(x)) { left = x; g = 0; } else if (++g > maxGap) break;
  }
  const pad = Math.round(lh * 0.25);
  return { left: Math.max(band.left, left - pad), top: Math.max(band.top, top - pad), right: Math.min(band.right, right + pad), bottom: Math.min(band.bottom, bottom + pad) };
}

/**
 * Colore del testo in un rettangolo: media dei pixel di testo (i più lontani dallo sfondo).
 * Restituisce 'green' (entrate), 'red' (uscite), 'neutral' (bianco/grigio/nero) o null (niente testo).
 */
export function inkColor(img, bg, r) {
  const d = img.data, w = img.width;
  let n = 0, sr = 0, sg = 0, sb = 0;
  for (let y = r.top; y <= r.bottom; y++) {
    for (let x = r.left; x <= r.right; x++) {
      const j = (y * w + x) * 4;
      const v = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
      if (v - bg > 70 || bg - v > 70) { n++; sr += d[j]; sg += d[j + 1]; sb += d[j + 2]; }
    }
  }
  if (n < 12) return null;
  const R = sr / n, G = sg / n, B = sb / n;
  if (G > R + 40 && G > B + 10) return 'green';
  if (R > G + 50 && R > B + 40) return 'red';
  return 'neutral';
}

/** Grigio con lo sfondo portato a bianco: via ombre e carta scura, i bordi delle lettere restano morbidi (foto). */
export function flatten(L, w, h, cell = 24) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), top = new Uint8Array(gw * gh), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y / cell) | 0) * gw + ((x / cell) | 0); if (L[y * w + x] > top[i]) top[i] = L[y * w + x]; }
  const at = (i, j) => top[Math.max(0, Math.min(gh - 1, j)) * gw + Math.max(0, Math.min(gw - 1, i))];
  for (let y = 0; y < h; y++) {
    const fy = y / cell - 0.5, j = Math.floor(fy), b = fy - j;
    for (let x = 0; x < w; x++) {
      const fx = x / cell - 0.5, i = Math.floor(fx), a = fx - i;
      const m = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
      out[y * w + x] = Math.min(255, (255 * L[y * w + x]) / Math.max(1, m));
    }
  }
  return out;
}

/** Pendenza delle righe di testo (tangente, fino a ~6°) su un'immagine bianco/nero: quella che rende più nette le righe. */
export function skewOf(B, w, h) {
  const pts = [], sx = 4, x0 = Math.round(w * 0.12), x1 = Math.round(w * 0.88);
  for (let y = 1; y < h; y += 2) for (let x = x0; x < x1; x += sx) if (B[y * w + x] < 128) { pts.push(x - w / 2, y); }
  if (pts.length < 400) return 0;
  const score = t => {
    const bins = new Float64Array((h >> 1) + 2); let s = 0;
    for (let i = 0; i < pts.length; i += 2) { const y = Math.round((pts[i + 1] - pts[i] * t) / 2); if (y >= 0 && y < bins.length) bins[y] += 1; }
    for (let i = 1; i < bins.length; i++) { const d = bins[i] - bins[i - 1]; s += d * d; }
    return s;
  };
  let best = 0, bs = score(0) * 1.05; // a parità resta com'è
  for (let k = -20; k <= 20; k++) { const t = k * 0.005, v = score(t); if (v > bs) { bs = v; best = t; } }
  for (const d of [-0.0025, 0.0025]) { const v = score(best + d); if (best && v > bs) { bs = v; best += d; } }
  return best;
}
/** Sposta ogni colonna in verticale per annullare la pendenza (bianco dove non c'è immagine). */
export function shear(B, w, h, t) {
  const out = new Uint8Array(w * h).fill(255);
  for (let x = 0; x < w; x++) {
    const dy = Math.round((x - w / 2) * t);
    for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) out[y * w + x] = B[(y + dy) * w + x];
  }
  return out;
}
