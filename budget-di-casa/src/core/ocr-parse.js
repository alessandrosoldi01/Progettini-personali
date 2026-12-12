/* OcrParse: dal testo letto in uno screenshot (OCR) ai movimenti. Funzioni pure: niente DOM, rete o Firebase.
   Pensato per gli elenchi movimenti delle app bancarie, ma tollerante:
   - "MPS": descrizione e importo sulla stessa riga, data (gg/mm/aaaa) sulla riga sotto;
   - "Buddybank": card con la data gg.mm.aaaa sotto il nome; card "in attesa" con sottotitolo grigio e
     "10 Dic - 19:12" sotto l'importo; elenchi con intestazioni dei giorni ("11 Dicembre", senza anno);
     importo con i centesimi piccoli (sempre due decimali), sotto il tipo di pagamento;
   - altri elenchi: ogni riga con un importo in fondo diventa un movimento e la data si cerca vicino.
   Con le fasce dello screenshot (card o righe divise da linee, vedi core/ocr-image.js) ogni card è un
   movimento: data e sottotitolo si agganciano alla card giusta per posizione, l'importo si confronta con
   quello riletto ingrandito, il colore dice se è un'entrata e le card intere non lette si contano.
   Errori tipici dell'OCR gestiti: virgola dei decimali persa o letta come spazio/"o"/".,", meno letto come
   "_" o "—" (o perso), 0 letto come "o"/"O"/"%", 1 letto come "l"/"I", € letto come "e", icone lette
   come lettere sparse, "Da contabilizzare" letto male.
   Le righe "Da contabilizzare" (e simili) si ignorano: il movimento si importa normalmente. */
import { MESI, MESI_BREVI, MAX_CENTS } from './constants.js';
import { Dates } from './dates.js';

const NEG = '-−–—_~‐‑‒﹣－';
const SEPS = ',.\'`´';
const DIGITLIKE = { o: '0', O: '0', l: '1', I: '1', '|': '1' };
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isDigit = c => c >= '0' && c <= '9';
const isDigitLike = c => !!c && (isDigit(c) || hasOwn(DIGITLIKE, c));
const toDigit = c => (isDigit(c) ? c : DIGITLIKE[c]);
const AMOUNT_CHARS = /[0-9oOlI|.,'`´ +\-−–—_~‐‑‒﹣－]/;

/** Minuscolo, senza accenti (per i confronti). */
export function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

/** Spazi normalizzati, niente caratteri di controllo. */
function tidy(s) { return String(s || '').replace(/[\u0000-\u001F\u007F  ]/g, ' ').replace(/\s+/g, ' ').trim(); }

/* ---------------- Testo riconosciuto -> righe ---------------- */

/** TSV di Tesseract -> parole con posizione e confidenza (solo il livello "parola"). */
export function wordsFromTsv(tsv) {
  const out = [];
  for (const line of String(tsv || '').split('\n')) {
    const c = line.split('\t');
    if (c.length < 12 || c[0] !== '5') continue;
    const text = c.slice(11).join('\t').trim();
    if (!text) continue;
    out.push({ text, conf: Number(c[10]), left: Number(c[6]), top: Number(c[7]), width: Number(c[8]), height: Number(c[9]) });
  }
  return out;
}

/**
 * Raggruppa le parole in righe "visive": una parola entra in una riga se si sovrappone in verticale
 * per almeno metà della propria altezza (o di quella della riga). Così l'importo allineato a destra
 * finisce sulla riga della sua descrizione anche se l'OCR li aveva separati.
 */
export function linesFromWords(words) {
  const ws = (words || []).filter(w => w && String(w.text || '').trim() && w.width > 0 && w.height > 0)
    .map(w => ({ text: String(w.text).trim(), conf: Number.isFinite(w.conf) ? w.conf : 100, left: w.left, top: w.top, width: w.width, height: w.height, cy: w.top + w.height / 2 }))
    .sort((a, b) => a.cy - b.cy || a.left - b.left);
  const lines = [];
  for (const w of ws) {
    let best = null;
    let bestFrac = 0;
    for (let k = lines.length - 1; k >= 0 && k >= lines.length - 4; k--) {
      const L = lines[k];
      const top = L.sumTop / L.items.length, bottom = L.sumBottom / L.items.length;
      const ov = Math.min(bottom, w.top + w.height) - Math.max(top, w.top);
      const frac = ov / Math.max(1, Math.min(bottom - top, w.height));
      if (frac > bestFrac) { bestFrac = frac; best = L; }
    }
    if (best && bestFrac >= 0.5) { best.items.push(w); best.sumTop += w.top; best.sumBottom += w.top + w.height; }
    else lines.push({ items: [w], sumTop: w.top, sumBottom: w.top + w.height });
  }
  // frammenti senza lettere (centesimi piccoli e "€" allineati in basso a cifre grandi) rimasti da soli:
  // vanno sulla riga vicina con cui si sovrappongono di più (mai le date, che stanno su una riga loro)
  const span = L => [Math.min(...L.items.map(w => w.top)), Math.max(...L.items.map(w => w.top + w.height))];
  const textOf = L => L.items.slice().sort((a, b) => a.left - b.left).map(w => w.text).join(' ');
  const fragment = L => L.items.length <= 3 && !/\p{L}/u.test(textOf(L).replace(/[oOlI€]/g, '')) && /\d/.test(textOf(L)) && !findNumericDate(textOf(L));
  for (let k = 0; k < lines.length; k++) {
    const L = lines[k];
    if (!fragment(L)) continue;
    const [t, b] = span(L);
    let target = null;
    let bestOv = 0;
    for (const N of [lines[k - 1], lines[k + 1]]) {
      if (!N) continue;
      const [nt, nb] = span(N);
      const ov = Math.min(b, nb) - Math.max(t, nt);
      if (ov > bestOv) { bestOv = ov; target = N; }
    }
    if (!target) continue;
    for (const w of L.items) { target.items.push(w); target.sumTop += w.top; target.sumBottom += w.top + w.height; }
    lines.splice(k, 1);
    k -= 1;
  }
  return lines.map(L => {
    const items = L.items.slice().sort((a, b) => a.left - b.left);
    let text = '';
    const words = [];
    for (const w of items) {
      if (text) text += ' ';
      words.push({ text: w.text, conf: w.conf, start: text.length, end: text.length + w.text.length, left: w.left, top: w.top, width: w.width, height: w.height });
      text += w.text;
    }
    return { text, words, conf: Math.min(...items.map(w => w.conf)), top: L.sumTop / L.items.length,
      bottom: Math.max(...items.map(w => w.top + w.height)), left: Math.min(...items.map(w => w.left)), right: Math.max(...items.map(w => w.left + w.width)) };
  });
}

/* ---------------- Importi ---------------- */

/** Parte numerica di un importo (senza segno): "20 39", "7o99", "1.234,56", "500,00". */
function parseNumber(body, loose) {
  const b = String(body || '').trim();
  const n = b.length;
  if (n < 2) return null;
  const flags = { letters: false, oddSep: false, noSep: false, spaceSep: false, oneDec: false };
  const c1 = b[n - 2], c2 = b[n - 1];
  let intRaw;
  let cents;
  if (isDigitLike(c1) && isDigitLike(c2) && (isDigit(c1) || isDigit(c2))) {
    cents = toDigit(c1) + toDigit(c2);
    if (!isDigit(c1) || !isDigit(c2)) flags.letters = true;
    const sep = b[n - 3];
    if (sep === undefined) { intRaw = ''; flags.noSep = true; }
    else if (SEPS.includes(sep)) intRaw = b.slice(0, SEPS.includes(b[n - 4] || '') ? n - 4 : n - 3); // "50.,00": un separatore solo
    // "-O. 50": separatore seguito da uno spazio
    else if (sep === ' ') { intRaw = b.slice(0, n - 3).replace(/[.,'`´]\s*$/, ''); flags.spaceSep = true; }
    else if (isDigitLike(sep)) {
      // virgola letta come lettere tra le cifre: "0O23" (0,23), "1lo98" (1,98); una "l" o "I" da sola resta un 1
      const run = /[oOlI|]+$/.exec(b.slice(0, n - 2));
      const before = run ? b.slice(0, n - 2 - run[0].length) : '';
      if (run && isDigit(before[before.length - 1] || '') && /^[0-9]+$/.test(before) && (/[oO]/.test(run[0]) || run[0].length >= 2)) { intRaw = before; flags.oddSep = true; }
      else { intRaw = b.slice(0, n - 2); flags.noSep = true; }
    }
    else return null;
  } else if (SEPS.includes(c1) && isDigit(c2)) {
    cents = c2 + '0'; intRaw = b.slice(0, n - 2); flags.oneDec = true;
  } else return null;
  if (!loose && (flags.noSep || flags.spaceSep || flags.oddSep || flags.oneDec)) return null;
  let int = intRaw.trim();
  if (/^[0-9oOlI|]{1,3}(?:[.' ][0-9oOlI|]{3})+$/.test(int)) int = int.replace(/[.' ]/g, '');
  if (int === '') int = '0';
  if (!/^[0-9oOlI|]+$/.test(int) || !isDigit(int[0]) && int.length > 1 && !isDigit(int[int.length - 1])) return null;
  if (Array.from(int).some(c => !isDigit(c))) flags.letters = true;
  int = Array.from(int, toDigit).join('').replace(/^0+(?=\d)/, '');
  if (int.length > 6) return null;
  const value = Number(int) * 100 + Number(cents);
  if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_CENTS) return null;
  return { cents: value, flags };
}

/**
 * Importo in fondo a una riga (con segno). Restituisce { cents, sign, explicitSign, start, currency, flags }
 * oppure null. `start` è la posizione nel testo dove inizia l'importo (segno compreso): quello che c'è
 * prima è la descrizione. Esempi letti davvero dall'OCR: "-500,00 €", "-20 39€", "Larin..._5 00 €", "-7o99€".
 */
export function parseAmount(text) {
  let s = tidy(text);
  const trimEnd = () => { s = s.replace(/[\s>›»|·•*)\]]+$/u, ''); };
  trimEnd();
  let currency = false;
  for (let k = 0; k < 3; k++) {
    const m = /\s*(?:€|eur|euro|=|£)\s*$/i.exec(s);
    if (m && m.index > 0) { s = s.slice(0, m.index); currency = true; trimEnd(); continue; }
    if (/[0-9][EeC]$/.test(s)) { s = s.slice(0, -1); currency = true; continue; }
    // "€" letto come lettera staccata ("-100.00 e"): solo dopo un importo con i decimali o col segno
    if (/[0-9][.,][0-9]{2}\s+[EeCc]$/.test(s) || /[-−–—_~+][0-9oO]+[ .,']?[0-9]{2}\s+[EeCc]$/.test(s)) { s = s.replace(/\s+[EeCc]$/, ''); currency = true; continue; }
    break;
  }
  // centesimi piccoli: lo 0 finale letto come "%" ("-42,9% €"); senza valuta resta una percentuale
  if (currency) s = s.replace(/([0-9])%$/, '$10');
  let i = s.length;
  while (i > 0 && AMOUNT_CHARS.test(s[i - 1])) i--;
  const region = s.slice(i);
  if (!/\d/.test(region)) return null;
  const parts = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(region))) parts.push({ t: m[0], at: i + m.index });
  if (!parts.length) return null;
  const tail = from => s.slice(from).trim();
  // 1) con il segno: l'ultimo segno seguito (subito o dopo uno spazio) da una cifra
  for (let p = parts.length - 1; p >= 0; p--) {
    const t = parts[p].t;
    for (let j = t.length - 1; j >= 0; j--) {
      const c = t[j];
      if (!NEG.includes(c) && c !== '+') continue;
      const rest = tail(parts[p].at + j + 1);
      if (!(isDigit(rest[0]) || (isDigitLike(rest[0]) && /^[.,]?\s?[0-9]/.test(rest.slice(1))))) continue;
      const num = parseNumber(rest, true);
      if (num) {
        // un trattino dentro una parola ("AZ-1234") non è un segno: serve uno spazio o "..." prima
        const prev = parts[p].at + j > 0 ? s[parts[p].at + j - 1] : ' ';
        if (/[\p{L}\d]/u.test(prev) && !NEG.slice(1).includes(c)) break;
        return { cents: num.cents, sign: c === '+' ? 1 : -1, explicitSign: true, start: parts[p].at + j, currency, flags: num.flags };
      }
      break;
    }
  }
  // 2) senza segno: l'ultima parte ("12,50"), oppure le ultime due se i centesimi sono staccati ("15 00 €")
  const last = parts[parts.length - 1];
  const prev = parts[parts.length - 2];
  const firstDigit = p => p.t.search(/[0-9]/);
  const cand = [];
  if (prev && /^[0-9oOlI]{2}$/.test(last.t) && /[0-9]$/.test(prev.t)) {
    const k = Math.max(0, firstDigit(prev));
    cand.push({ at: prev.at + k, body: prev.t.slice(k) + ' ' + last.t });
  }
  const k = firstDigit(last);
  if (k >= 0) {
    const lead = last.t.slice(0, k);
    if (!lead || /^[.…]+$/.test(lead) || /^[0-9oOlI|]+$/.test(lead)) cand.push({ at: last.at + (/^[.…]+$/.test(lead) ? k : 0), body: /^[.…]+$/.test(lead) ? last.t.slice(k) : last.t });
  }
  for (const c of cand) {
    const num = parseNumber(c.body, currency);
    // meno letto come un punto staccato dalla descrizione (".5 10 €", ".42 07€"): uscita
    const dot = currency && c.at > 0 && s[c.at - 1] === '.' && (c.at < 2 || /\s/.test(s[c.at - 2]));
    if (num && dot) return { cents: num.cents, sign: -1, explicitSign: true, start: c.at - 1, currency, flags: Object.assign(num.flags, { dotSign: true }) };
    if (num) return { cents: num.cents, sign: 0, explicitSign: false, start: c.at, currency, flags: num.flags };
  }
  return null;
}

/* ---------------- Date ---------------- */

const mapDigits = s => Array.from(String(s), c => (isDigit(c) ? c : (DIGITLIKE[c] || (c === 'i' ? '1' : c)))).join('');

/**
 * Data numerica nel testo (gg/mm/aaaa, gg.mm.aaaa, gg-mm-aa), tollerando O/o al posto di 0 e l/I al posto di 1.
 * style: 'slash' (gg/mm/aaaa, MPS), 'dot' (gg.mm.aaaa, Buddybank) o 'dash'.
 */
export function findNumericDate(text) {
  const s = String(text || '');
  const re = /(^|[^0-9oOlI])([0-3oOlI]?[0-9oOlI])\s?([/.-])\s?([01oOlI]?[0-9oOlI])\s?[/.-]\s?((?:[12][0-9oOlI])?[0-9oOlI]{2})(?![0-9])/g;
  let m;
  while ((m = re.exec(s))) {
    const d = Number(mapDigits(m[2])), mo = Number(mapDigits(m[4]));
    let y = Number(mapDigits(m[5]));
    if (m[5].length === 2) y += 2000;
    const iso = Dates.iso(y, mo, d);
    if (y >= 1990 && y <= 2100 && Dates.isValid(iso)) {
      const index = m.index + m[1].length;
      return { iso, index, length: m[0].length - m[1].length, explicitYear: true, style: m[3] === '/' ? 'slash' : m[3] === '.' ? 'dot' : 'dash' };
    }
  }
  return null;
}

function lev(a, b) {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** Nome del mese (anche abbreviato o con un paio di errori di lettura) -> 1..12, altrimenti 0. */
export function monthOf(word) {
  const w = norm(word).replace(/[^a-z0-9]/g, '').replace(/rn/g, 'm').replace(/0/g, 'o').replace(/1/g, 'i');
  if (w.length < 3) return 0;
  for (let i = 0; i < 12; i++) if (w === MESI[i] || w === MESI_BREVI[i]) return i + 1;
  for (let i = 0; i < 12; i++) if (w.length < MESI[i].length && MESI[i].startsWith(w)) return i + 1;
  if (w.length >= 5) for (let i = 0; i < 12; i++) if (lev(w, MESI[i]) <= 2) return i + 1;
  return 0;
}

/** La data più recente, non nel futuro, con quel giorno e mese (gestisce il cambio d'anno e il 29 febbraio). */
export function deduceYear(d, m, today) {
  const t = Dates.parts(today);
  for (let y = t.y; y >= t.y - 8; y--) {
    const iso = Dates.iso(y, m, d);
    if (Dates.isValid(iso) && iso <= today) return iso;
  }
  return null;
}

/**
 * Giorno e mese (anno e orario facoltativi) in fondo a una riga: "10 Dic - 19:12", "Pagamento Pos 3 gen",
 * "09 Dic - 04:38". Restituisce { iso, index, explicitYear, time } (index: dove inizia la data) o null.
 * Senza anno: la data più recente non nel futuro.
 */
export function findDayMonth(text, today) {
  const s = tidy(text);
  const re = /(^|[\s(·•|,;:-])([0-3oOlI]?[0-9oOlI])\s*([A-Za-zÀ-ÿ]{3,10})\.?(?:\s+((?:19|20)[0-9oO]{2}))?(\s*[-–—,·•]?\s*(?:ore\s*)?[0-2oOlI]?[0-9oOlI]\s?[:.,;]\s?[0-5oO][0-9oOlI])?\s*$/;
  const m = re.exec(s);
  if (!m) return null;
  const d = Number(mapDigits(m[2])), mo = monthOf(m[3]);
  if (!mo || !(d >= 1 && d <= 31)) return null;
  const index = m.index + m[1].length;
  if (m[4]) {
    const iso = Dates.iso(Number(mapDigits(m[4])), mo, d);
    return Dates.isValid(iso) ? { iso, index, explicitYear: true, time: !!m[5] } : null;
  }
  const iso = deduceYear(d, mo, today);
  return iso ? { iso, index, explicitYear: false, time: !!m[5] } : null;
}

/** Intestazione di un giorno: "11 Dicembre", "Giovedì 11 dic", "11 dicembre 2026", "Oggi", "Ieri". */
export function parseDayHeader(text, today) {
  const t = norm(text).replace(/[^a-z0-9|\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (t === 'oggi') return { date: today, explicitYear: true };
  if (t === 'ieri') return { date: Dates.addDays(today, -1), explicitYear: true };
  const m = /^(?:(?:lun|mar|mer|gio|ven|sab|dom)[a-z]*\s+)?([0-9oil|]{1,2})\s+([a-z]{3,12})(?:\s+([0-9oil]{4}))?$/.exec(t);
  if (!m) return null;
  const d = Number(mapDigits(m[1]));
  const mo = monthOf(m[2]);
  if (!mo || !(d >= 1 && d <= 31)) return null;
  if (m[3]) {
    const iso = Dates.iso(Number(mapDigits(m[3])), mo, d);
    return Dates.isValid(iso) ? { date: iso, explicitYear: true } : null;
  }
  const iso = deduceYear(d, mo, today);
  return iso ? { date: iso, explicitYear: false } : null;
}

/* ---------------- Classificazione delle righe ---------------- */

const PENDING_RE = /\b(?:da\s+contabilizzar\w*|non\s+(?:ancora\s+)?contabilizzat\w*|in\s+attesa\b|in\s+lavorazione|in\s+elaborazione|in\s+corso\s+di\s+\w+|prenotat[oaie]\b|autorizzat[oaie]\b|pending)/i;
const PENDING_RE_G = new RegExp(PENDING_RE.source, 'gi');

/** Riga "Da contabilizzare" (anche letta male: "DA CONTABITIZZARE;", "DATONTABIZZARE"). */
export function isPending(text) {
  if (PENDING_RE.test(text)) return true;
  const t = norm(text).replace(/[^a-z]/g, '');
  if (t.length < 10 || t.length > 26) return false;
  const W = 'contabilizzare';
  for (let len = 11; len <= 17; len++) {
    for (let i = 0; i + len <= t.length; i++) if (lev(t.slice(i, i + len), W) <= 3) return true;
  }
  return false;
}
// righe con importo che non sono movimenti (saldi e totali dell'intestazione)
const SKIP_RE = /\b(?:saldo|disponibil\w*|contabile|totale|plafond|massimale|residuo|speso\s+questo\s+mese)\b/;
const METHOD_RE = /^(?:apple\s*pay|google\s*pay|samsung\s*pay|garmin\s*pay|paypal|pagam\w*|bonifico|prelievo|addebito|accredito|ricarica|giroconto|commission[ei]|storno|rimborso|canone|sdd|pos|contactless|e-?\s?commerce)\b/;
/** Riga del tipo di pagamento ("Apple Pay - Pagamento Nfc"), anche con "rn" letto al posto di "m". */
const isMethodText = text => METHOD_RE.test(norm(stripNoise(text)).replace(/rn/g, 'm'));
const KEEP_START = new Set(['da', 'di', 'il', 'la', 'lo', 'le', 'del', 'al', 'dal', 'per', 'con', 'in', 'su', 'ai', 'un', 'tu', 'io', 'mi', 'ok', 'no', 're', 'mc', 'de', 'st']);

/** Toglie all'inizio i "rumori" delle icone letti come testo: "o", "oo", "@î", "=", "cio", "Pa"... */
export function stripNoise(text) {
  const toks = tidy(text).split(' ');
  let k = 0;
  while (k < 2 && toks.length - k > 1) {
    const t = toks[k], next = toks[k + 1];
    const symbol = !/[\p{L}\p{N}]/u.test(t);
    const shortLower = t.length <= 3 && /^[\p{Ll}\p{N}\p{P}\p{S}]+$/u.test(t) && !KEEP_START.has(t);
    const mixed = t.length <= 3 && /[^\p{L}\p{N}]/u.test(t);
    // icona colorata letta come due lettere ("Pa Edicola"): non le preposizioni ("Da Gino") né le sigle ("BP")
    const pair = k === 0 && /^\p{Lu}\p{Ll}$/u.test(t) && !KEEP_START.has(t.toLowerCase()) && /^\p{Lu}\p{Ll}{2}/u.test(next);
    if (!(symbol || pair || ((shortLower || mixed) && /^[\p{Lu}\p{N}]/u.test(next)))) break;
    k += 1;
  }
  return toks.slice(k).join(' ');
}

/** Descrizione pulita: niente rumore delle icone né "Da contabilizzare", "..." -> "…". */
export function cleanDesc(text) {
  let t = stripNoise(String(text || '').replace(PENDING_RE_G, ' '));
  t = t.replace(/\.{2,}|…/g, '…').replace(/\s*…/g, '…');
  t = t.replace(/[\s_\-–—~=|:;,]+$/u, '').replace(/\s+[^\p{L}\p{N}…]{1,2}$/u, '');
  t = t.replace(/^[^\p{L}\p{N}]+/u, '');
  return tidy(t).slice(0, 80);
}

/** Etichetta breve del tipo di pagamento ("Apple Pay - Pagamento Nfc" -> "Apple Pay"). */
export function methodLabel(text) {
  const t = cleanDesc(text), n = norm(t);
  if (/apple\s*pay/.test(n)) return 'Apple Pay';
  if (/google\s*pay/.test(n)) return 'Google Pay';
  if (/samsung\s*pay/.test(n)) return 'Samsung Pay';
  if (/paypal/.test(n)) return 'PayPal';
  if (/e-?\s?commerce|online|internet/.test(n)) return 'Online';
  if (/nfc|contactless|\bcless\b/.test(n)) return 'Contactless';
  if (/\bpos\b/.test(n)) return 'POS';
  if (/prelievo|\batm\b|bancomat/.test(n)) return 'Prelievo';
  if (/bonifico/.test(n)) return 'Bonifico';
  if (/addebito|\bsdd\b/.test(n)) return 'Addebito diretto';
  if (/ricarica/.test(n)) return 'Ricarica';
  if (/commission/.test(n)) return 'Commissione';
  if (/rimborso|storno/.test(n)) return 'Rimborso';
  return t.slice(0, 30);
}

/**
 * Parole all'inizio della riga staccate dal resto da un grande spazio e quasi senza lettere o cifre:
 * l'icona della card letta come testo ("PI", "o", "«="). Restituisce quante sono (al massimo 2).
 */
function iconWords(words) {
  if (!Array.isArray(words) || words.length < 2) return 0;
  const hs = words.map(w => w.height).filter(Number.isFinite).sort((a, b) => a - b);
  const h = hs.length ? hs[hs.length >> 1] : 0;
  let k = 0;
  while (k < 2 && words.length - k > 1) {
    const w = words[k], n = words[k + 1];
    if (!h || ![w.left, w.width, n.left].every(Number.isFinite)) break;
    const short = String(w.text).replace(/[^\p{L}\p{N}]/gu, '').length <= 2;
    if (!short || n.left - (w.left + w.width) <= h * 0.9) break;
    k += 1;
  }
  return k;
}

/** Che tipo di riga è: tx (movimento), header (giorno), date, method, pending, skip, text, empty. */
export function classifyLine(line, today) {
  // icona letta come testo all'inizio della riga: via (con le posizioni delle parole riallineate)
  const k = line && typeof line === 'object' ? iconWords(line.words) : 0;
  if (k && Number.isFinite(line.words[k].start)) {
    const off = line.words[k].start;
    line = Object.assign({}, line, { text: String(line.text).slice(off), words: line.words.slice(k).map(w => Object.assign({}, w, { start: w.start - off, end: w.end - off })) });
  }
  const text = tidy(typeof line === 'string' ? line : line && line.text);
  if (!text) return { kind: 'empty' };
  const amount = parseAmount(text);
  const head = amount ? text.slice(0, amount.start) : text;
  const hdr = parseDayHeader(head, today);
  if (hdr) return { kind: 'header', date: hdr.date, explicitYear: hdr.explicitYear };
  const nd = findNumericDate(head);
  if (!amount) {
    if (nd) return { kind: 'date', date: nd.iso, style: nd.style };
    // "Pagamento Cless Con Device 10 Dic - 19:12" o "DA CONTABILIZZARE 10 Dic - 19:12": data (e tipo di
    // pagamento) sotto l'importo (senza orario solo dopo un tipo di pagamento: "Bar 2 Mar" resta un nome)
    const dm = findDayMonth(text, today);
    const before = dm ? tidy(text.slice(0, dm.index)) : '';
    const isMethod = !!before && isMethodText(before);
    if (dm && (dm.time || isMethod)) {
      return { kind: 'date', date: dm.iso, style: 'daymonth', method: isMethod ? methodLabel(before) : null, methodText: isMethod ? cleanDesc(before) : null };
    }
    if (isPending(text)) return { kind: 'pending' };
    if (isMethodText(text)) return { kind: 'method', method: methodLabel(text), text };
    return { kind: 'text', text };
  }
  let desc = head;
  if (nd) desc = head.slice(0, nd.index) + ' ' + head.slice(nd.index + nd.length);
  if (SKIP_RE.test(norm(desc))) return { kind: 'skip' };
  // confidenza delle parole dell'importo (se l'OCR l'ha data)
  let conf = null;
  if (line && Array.isArray(line.words)) {
    for (const w of line.words) if (w.end > amount.start && Number.isFinite(w.conf)) conf = conf === null ? w.conf : Math.min(conf, w.conf);
  }
  let d = cleanDesc(desc);
  if (d.length <= 2 && !/^\p{Lu}{2}$/u.test(d)) d = ''; // "e", "o", "@": rumore dell'icona, non un nome
  return { kind: 'tx', desc: d, amount, date: nd ? nd.iso : null, conf };
}

/* ---------------- Formato e movimenti ---------------- */

const MPS_WORDS = /\b(?:disposizione|pagam|mastercard|maestro|bonifico|addebito|sdd|prelievo|commissioni)\b/;
const BUDDY_METHOD = /apple\s*pay|google\s*pay|pagamento\s+(?:e-?\s?commerce|nfc|pos|contactless|cless)/;
const PAY_HINT = /\b(?:pagament\w*|pagam|prelievo|addebito|commission\w*|uscita|disposizione|acquisto|canone)\b/;
const IN_HINT = /\b(?:entrata|accredito|accreditat\w*|ricevut\w*|rimborso|storno|stipendio|a\s+vostro\s+favore|a\s+tuo\s+favore)\b/;

/**
 * "mps" (date gg/mm/aaaa sotto i movimenti), "buddy" (date gg.mm.aaaa o "10 Dic - 19:12" nelle card,
 * intestazioni dei giorni), "generic" o null (nessun movimento).
 */
export function detectFormat(cls) {
  let mps = 0, buddy = 0, tx = 0;
  for (const c of cls) {
    if (c.kind === 'tx') { tx += 1; if (MPS_WORDS.test(norm(c.desc))) mps += 1; }
    else if (c.kind === 'date') { if (c.style === 'dot' || c.style === 'daymonth') buddy += 2; else mps += 2; }
    else if (c.kind === 'header') buddy += 2;
    else if (c.kind === 'method' && BUDDY_METHOD.test(norm(c.text))) buddy += 1;
  }
  if (!tx) return null;
  return mps > buddy ? 'mps' : buddy > mps ? 'buddy' : 'generic';
}

/** Fascia (card) che contiene il centro di una riga letta, altrimenti null. */
export function bandOf(bands, line) {
  if (!bands || !bands.length || !line || typeof line !== 'object' || !Number.isFinite(line.top)) return null;
  const cy = (line.top + (Number.isFinite(line.bottom) ? line.bottom : line.top)) / 2;
  for (let i = 0; i < bands.length; i++) if (cy >= bands[i].top && cy <= bands[i].bottom) return i;
  return null;
}

/** Prima passata: righe classificate -> movimenti (con la fascia di provenienza, se nota). */
function scanLines(lines, today) {
  const src = lines || [];
  const cls = src.map((l, i) => {
    const c = classifyLine(l, today);
    const o = l && typeof l === 'object' ? l : {};
    c.band = Number.isInteger(o.band) ? o.band : null;
    c.y = Number.isFinite(o.top) ? o.top : i;
    // estensione verticale delle parole (per riconoscere le righe tagliate dal bordo della card o dello screenshot)
    const ws = Array.isArray(o.words) ? o.words.filter(w => Number.isFinite(w.top) && Number.isFinite(w.height)) : [];
    c.ys = ws.length ? ws.map(w => [w.top, w.top + w.height]) : [[c.y, Number.isFinite(o.bottom) ? o.bottom : c.y]];
    c.raw = typeof l === 'string' ? l : String(o.text || '');
    return c;
  });
  const format = detectFormat(cls);
  const seq = cls.filter(c => c.kind === 'tx' || c.kind === 'date');
  const headers = cls.some(c => c.kind === 'header');
  // date prima dei movimenti (come intestazioni) o dopo (MPS: la data sta sotto la descrizione)?
  const datesFirst = !headers && seq.length > 1 && seq[0].kind === 'date' && seq[seq.length - 1].kind === 'tx' && !cls.some(c => c.band !== null);
  const rows = [];
  let header = null;
  let last = null;
  let prevText = null;
  let prevHeaderDate = null;
  let pending = 0;
  let band;
  let bandDate = null;
  // riga del tipo di pagamento: si assegna al movimento sopra, salvo che la riga dopo sia un importo
  // senza descrizione (allora era la descrizione, spezzata dall'OCR)
  let held = null;
  const flushHeld = () => { if (held && last && !last.method) { last.method = held.method; last.methodText = cleanDesc(held.text); } held = null; };
  for (const c of cls) {
    if (c.kind === 'empty') continue;
    // card nuova: data, tipo di pagamento e descrizione non passano da una card all'altra
    if (c.band !== band) { flushHeld(); last = null; prevText = null; bandDate = null; band = c.band; }
    if (c.kind === 'pending') { pending += 1; continue; }
    if (c.kind === 'skip') { prevText = null; continue; }
    if (held && !(c.kind === 'tx' && !c.desc)) flushHeld();
    if (c.kind === 'method') { held = c; prevText = null; continue; }
    if (c.kind === 'header' || (datesFirst && c.kind === 'date')) {
      let date = c.date;
      let check = false;
      if (c.kind === 'header' && !c.explicitYear) {
        // elenco dal più recente: un giorno "dopo" quello sopra è dell'anno prima (es. 2 gen, 31 dic)
        let guard = 0;
        while (prevHeaderDate && date > prevHeaderDate && guard < 3) { const p = Dates.parts(date); date = deduceYear(p.d, p.m, Dates.iso(p.y - 1, 12, 31)) || date; guard += 1; }
        if (Dates.diffDays(date, today) > 180) check = true;
      }
      header = { date, check };
      prevHeaderDate = date;
      last = null; prevText = null;
    } else if (c.kind === 'date') {
      // la data della riga vale più di quella dell'intestazione del giorno
      if (last && (!last.date || last.dateFrom === 'header')) { last.date = c.date; last.dateFrom = 'line'; last.dateCheck = false; last.span.push(c.ys); }
      else if (!last && c.band !== null) bandDate = c; // data sopra il nome, nella stessa card
      if (last && c.method && !last.method) { last.method = c.method; last.methodText = c.methodText; }
      prevText = null;
    } else if (c.kind === 'tx') {
      let desc = c.desc;
      let viaMethod = null;
      if (!desc && held) { desc = cleanDesc(held.text); held = null; }
      else if (!desc && prevText) desc = cleanDesc(prevText);
      // elenchi a giorni (Buddybank): importo centrato tra nome e tipo di pagamento, letto sulla riga del tipo
      else if (headers && prevText && METHOD_RE.test(norm(desc))) { viaMethod = desc; desc = cleanDesc(prevText); }
      const a = c.amount;
      const hint = norm(desc);
      let sign = a.sign;
      let signCheck = false;
      if (!sign) {
        if (IN_HINT.test(hint)) sign = 1;
        else { sign = -1; signCheck = !PAY_HINT.test(hint); }
      }
      const f = a.flags;
      const lowConf = c.conf !== null && c.conf < 50;
      // Buddybank: sempre due decimali, quindi "-796 €" è -7,96 anche senza virgola (non è un dubbio)
      const buddyNoSep = format === 'buddy' && a.currency && !f.letters;
      const amountOdd = f.letters || f.oddSep || (f.noSep && !buddyNoSep) || f.oneDec || (f.spaceSep && format !== 'buddy') || lowConf;
      const own = c.date || (bandDate ? bandDate.date : null);
      const row = {
        idx: rows.length, desc, method: viaMethod ? methodLabel(viaMethod) : bandDate && bandDate.method ? bandDate.method : null,
        methodText: viaMethod || (bandDate && bandDate.methodText) || undefined,
        cents: a.cents, sign, signed: sign * a.cents, explicitSign: a.explicitSign,
        date: own || (header ? header.date : null), dateFrom: c.date ? 'inline' : own ? 'line' : header ? 'header' : null,
        dateCheck: !!(header && header.check && !own), amountCheck: amountOdd, signCheck, reasons: [],
        band: c.band, y: c.y, flags: f, conf: c.conf,
        // righe da cui vengono importo e data (dall'alto in basso): se una tocca il bordo, la card è tagliata
        span: [c.ys].concat(bandDate ? [bandDate.ys] : [])
      };
      rows.push(row);
      last = row; prevText = null;
    } else if (c.kind === 'text') {
      prevText = c.text;
    }
  }
  flushHeld();
  return { format, rows, pending, cls };
}

/** Ultimi ritocchi: segno dal tipo di pagamento, date mancanti o nel futuro, motivi da controllare. */
function finish(rows, today) {
  rows.forEach((r, i) => { r.idx = i; });
  // metodo di pagamento: un'entrata o un pagamento confermano il segno quando mancava
  for (const r of rows) {
    if (!r.methodText || r.explicitSign) continue;
    const m = norm(r.methodText);
    if (IN_HINT.test(m) || /\bricarica\b/.test(m)) { r.sign = 1; r.signCheck = false; }
    else if (PAY_HINT.test(m) || /apple|google|samsung|nfc|contactless|\bcless\b|\bpos\b|e-?\s?commerce/.test(m)) { r.sign = -1; r.signCheck = false; }
  }
  // date mancanti (riga tagliata, "Da contabilizzare" al posto della data): la più vicina, da controllare
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.date) continue;
    let near = null;
    for (let k = i - 1; k >= 0 && !near; k--) if (rows[k].date && rows[k].dateFrom !== 'guess') near = rows[k].date;
    for (let k = i + 1; k < rows.length && !near; k++) if (rows[k].date && rows[k].dateFrom !== 'guess') near = rows[k].date;
    r.date = near || today;
    r.dateFrom = 'guess';
    r.dateCheck = true;
  }
  for (const r of rows) {
    // date nel futuro (anno letto male): stesso giorno dell'anno giusto, da controllare
    if (r.date > today) {
      const p = Dates.parts(r.date);
      r.date = deduceYear(p.d, p.m, today) || today;
      r.dateCheck = true;
    }
    r.signed = r.sign * r.cents;
    r.reasons = [];
    if (r.amountCheck) r.reasons.push('amount');
    if (r.signCheck) r.reasons.push('sign');
    if (r.dateCheck) r.reasons.push('date');
    delete r.flags; delete r.conf; delete r.y; delete r.span;
  }
  return rows;
}

/**
 * Righe dell'OCR -> movimenti nell'ordine dello screenshot.
 * lines: [{ text, words? }] (o stringhe); opts: { today }.
 * Restituisce { format, rows, pending } dove ogni riga è
 * { idx, date, desc, method, cents, sign (-1|1), signed, amountCheck, dateCheck, signCheck, reasons[] }.
 */
export function parseLines(lines, opts) {
  const today = opts.today;
  const { format, rows, pending } = scanLines((lines || []).map(l => (l && typeof l === 'object' ? Object.assign({}, l, { band: null }) : l)), today);
  if (!format) return { format: null, rows: [], pending: 0 };
  return { format, rows: finish(rows, today), pending };
}

/* ---------------- Card: importo riletto, colore, card tagliate o non lette ---------------- */

/** Letture dell'importo ingrandito (testi dell'OCR) -> importi. */
function readsOf(band) {
  const out = [];
  for (const r of (band && band.reads) || []) {
    const a = parseAmount(String((r && r.text) || '').replace(/\s+/g, ' '));
    if (a) out.push({ cents: a.cents, sign: a.explicitSign ? a.sign : 0, flags: a.flags, conf: r.conf, zoom: true });
  }
  return out;
}

/** Bontà di una lettura: 2 se pulita (separatore e due decimali), 1 se dubbia. */
function readQuality(r) {
  const f = r.flags || {};
  if (f.letters || f.oddSep || f.noSep || f.oneDec) return 1;
  return Number.isFinite(r.conf) && r.conf >= 0 && r.conf < 50 && !r.zoom ? 1 : 2;
}

/**
 * Sceglie l'importo tra più letture (pagina intera e riquadro ingrandito): vince il valore con più voti
 * (una lettura pulita vale doppio; quella della pagina intera, coi caratteri piccoli, vale la metà se c'è
 * il riquadro ingrandito). Sicuro se almeno due letture sono d'accordo e nessun altro valore ha tanti voti,
 * o se c'è una sola lettura pulita senza alternative.
 */
export function pickAmount(reads) {
  const groups = [];
  const zoom = (reads || []).some(r => r.zoom);
  for (const r of reads || []) {
    let g = groups.find(x => x.cents === r.cents);
    if (!g) { g = { cents: r.cents, votes: 0, n: 0, clean: 0, sign: 0 }; groups.push(g); }
    const q = readQuality(r);
    g.votes += zoom && !r.zoom ? q / 2 : q; g.n += 1;
    if (q === 2) g.clean += 1;
    if (r.sign && (!g.sign || r.zoom)) g.sign = r.sign;
  }
  if (!groups.length) return null;
  groups.sort((a, b) => b.votes - a.votes || b.clean - a.clean);
  const best = groups[0], second = groups[1];
  const sure = (best.n >= 2 && (!second || best.votes > second.votes)) || (!second && best.clean > 0);
  const sign = best.sign || ((reads.find(r => r.sign && r.zoom) || reads.find(r => r.sign)) || {}).sign || 0;
  return { cents: best.cents, sign, sure };
}

/** Segno dal colore dell'importo (verde = entrata, rosso = uscita) e da quello letto. */
function applySign(row, readSign, color, anyGreen) {
  if (color === 'green') { row.sign = 1; row.signCheck = readSign < 0; row.explicitSign = true; }
  else if (color === 'red') { row.sign = -1; row.signCheck = readSign > 0; row.explicitSign = true; }
  else if (readSign) {
    row.sign = readSign; row.explicitSign = true;
    // elenco con le entrate in verde: un "+" in bianco è strano
    row.signCheck = readSign > 0 && color === 'neutral' && anyGreen;
  } else if (color === 'neutral' && anyGreen) { row.sign = -1; row.signCheck = false; row.explicitSign = true; }
}

const cardLike = (b, width) => b.ink >= 0.02 && b.bottom - b.top >= (width || 1000) * 0.08;

/**
 * Cosa ha letto la prima passata in una fascia: importo (centesimi) della prima riga con un importo,
 * fine a destra della descrizione (dove fermarsi cercando il riquadro dell'importo) e se c'è una data.
 */
export function bandFacts(page, i, today) {
  const b = page.bands[i];
  const lines = (page.lines || []).filter(l => bandOf(page.bands, l) === i);
  let stop = null, cents = null, sign = 0;
  for (const l of lines) {
    const a = parseAmount(l.text);
    const words = (l.words || []).filter(w => Number.isFinite(w.left) && (a ? w.end <= a.start : true) && /\p{L}{2}/u.test(w.text) &&
      w.left + w.width < b.left + (b.right - b.left) * 0.8);
    if (stop === null && words.length) stop = Math.max(...words.map(w => w.left + w.width)) + 2;
    if (a && cents === null) { cents = a.cents; sign = a.explicitSign ? a.sign : 0; }
    if (stop !== null && cents !== null) break;
  }
  const dated = lines.some(l => classifyLine(l, today || Dates.today()).kind === 'date');
  return { stop, cents, sign, dated, lines: lines.length };
}

/**
 * Pagina letta -> movimenti, card per card. page: { lines, bands?, width? } dove ogni fascia può avere
 * reads (testi dell'importo riletto ingrandito) e color ('green' | 'red' | 'neutral').
 * Restituisce { format, rows, pending, cut, cutTop, cutBottom, cards, unread, recheck }: cut = card
 * tagliate lasciate fuori (cutTop sopra le righe lette, cutBottom sotto), cards = card intere trovate,
 * unread = card intere in cui non ho trovato un movimento (da controllare sullo screenshot),
 * recheck = fasce da rileggere da sole (senza movimento, senza data o senza nome).
 */
export function parsePage(page, opts) {
  const today = opts.today;
  const bands = (page && page.bands) || [];
  const lines = ((page && page.lines) || []).map(l => (l && typeof l === 'object' ? Object.assign({}, l, { band: bandOf(bands, l) }) : l));
  const scan = scanLines(lines, today);
  const none = { cut: 0, cutTop: 0, cutBottom: 0, cards: 0, unread: 0, recheck: [] };
  if (!bands.length) return Object.assign(scan.format ? { format: scan.format, rows: finish(scan.rows, today), pending: scan.pending } : { format: null, rows: [], pending: 0 }, none);
  const width = (page && page.width) || 0;
  const byBand = new Map();
  for (const r of scan.rows) if (r.band !== null) { if (!byBand.has(r.band)) byBand.set(r.band, []); byBand.get(r.band).push(r); }
  const clsByBand = new Map();
  for (const c of scan.cls) if (c.band !== null) { if (!clsByBand.has(c.band)) clsByBand.set(c.band, []); clsByBand.get(c.band).push(c); }
  const anyGreen = bands.some(b => b.color === 'green');
  const datedPage = scan.rows.some(r => r.dateFrom === 'inline' || r.dateFrom === 'line');
  // altezza tipica di una card intera (fasce chiuse con un movimento)
  const heights = bands.filter((b, i) => byBand.has(i) && !b.openTop && !b.openBottom).map(b => b.bottom - b.top).sort((a, b) => a - b);
  const typical = heights.length ? heights[heights.length >> 1] : 0;
  const tol = Math.max(2, Math.round((width || 1000) * 0.002));
  const drop = new Set();
  const extra = [];
  const recheck = [];
  const cutYs = []; // card tagliate lasciate fuori (posizione)
  let unread = 0;
  bands.forEach((b, i) => {
    const rows = byBand.get(i) || [];
    const cls = clsByBand.get(i) || [];
    const reads = readsOf(b);
    if (rows.length === 1) {
      const r = rows[0];
      const pick = pickAmount([{ cents: r.cents, sign: r.explicitSign ? r.sign : 0, flags: r.flags, conf: r.conf }].concat(reads));
      if (reads.length) { r.cents = pick.cents; r.amountCheck = !pick.sure; }
      applySign(r, pick.sign, b.color, anyGreen);
    } else if (!rows.length && reads.length && cardLike(b, width) && !cls.some(c => c.kind === 'header' || c.kind === 'skip')) {
      // card in cui la prima lettura non ha trovato l'importo: nome, data e tipo dalla card, importo riletto
      const pick = pickAmount(reads);
      const text = cls.find(c => (c.kind === 'text' || c.kind === 'method') && /\p{L}{2}/u.test(c.text));
      const dc = cls.find(c => c.kind === 'date');
      const row = {
        idx: 0, desc: text ? cleanDesc(text.text) : '', method: dc && dc.method ? dc.method : null, methodText: dc && dc.methodText ? dc.methodText : undefined,
        cents: pick.cents, sign: -1, signed: -pick.cents, explicitSign: false,
        date: dc ? dc.date : null, dateFrom: dc ? 'line' : null, dateCheck: false, amountCheck: !pick.sure || !text, signCheck: false, reasons: [],
        band: i, y: text ? text.y : b.top, span: [text, dc].filter(Boolean).map(c => c.ys)
      };
      applySign(row, pick.sign, b.color, anyGreen);
      if (!row.explicitSign) row.signCheck = true;
      rows.push(row);
      extra.push(row);
    }
    // card tagliata dal bordo dello screenshot (o dell'intestazione dell'app): importo o data toccano il bordo
    // della fascia, o in un elenco con le date manca la sua. Si lascia fuori: intera, sta nello screenshot accanto.
    // (riga tagliata: almeno un terzo delle sue parole tocca il bordo; un'icona tagliata da sola non basta)
    const touches = r => (r.span || []).some(ys => { const k = ys.filter(([t, e]) => t <= b.top + tol || e >= b.bottom - tol).length; return k > 0 && k * 3 >= ys.length; });
    for (const r of rows) {
      if (touches(r) || ((b.openTop || b.openBottom) && datedPage && !r.date)) { drop.add(r); cutYs.push(r.y); }
    }
    const closed = !b.openTop && !b.openBottom;
    const short = typical && b.bottom - b.top < typical * 0.85;
    // pezzo di card senza movimento: solo la data (il nome è sotto l'intestazione o fuori dallo schermo), o
    // righe tagliate dal bordo dello screenshot
    const atEdge = c => /[\p{L}\p{N}]{2}/u.test(c.raw) &&
      c.ys.filter(([t, e]) => (b.openTop && t <= b.top + tol) || (b.openBottom && e >= b.bottom - tol)).length * 3 >= c.ys.length;
    const partial = !rows.length && cls.length && !cls.some(c => c.kind === 'tx' || c.kind === 'header') &&
      ((cls.some(c => c.kind === 'date') && (short || !closed)) || cls.some(atEdge));
    if (partial) cutYs.push(b.top);
    else if (!rows.length && closed && cardLike(b, width) && !short &&
      !cls.some(c => c.kind === 'header') && (cls.some(c => c.kind === 'text' && /\p{L}{3}/u.test(c.text)) || b.ink >= 0.05)) { unread += 1; recheck.push(i); }
    // card con un movimento senza data sua (in un elenco con le date) o senza nome: da rileggere da sola
    else if (rows.length === 1 && cardLike(b, width) && !drop.has(rows[0]) && ((datedPage && !rows[0].date) || !rows[0].desc)) recheck.push(i);
  });
  const all = scan.rows.filter(r => !drop.has(r)).concat(extra.filter(r => !drop.has(r))).sort((a, b) => a.y - b.y);
  // card tagliate sopra o sotto quelle lette (servono per capire se un altro screenshot le mostra intere)
  const firstY = all.length ? all[0].y : Infinity;
  const cutTop = cutYs.filter(y => y < firstY).length;
  const info = { cut: cutYs.length, cutTop, cutBottom: cutYs.length - cutTop, cards: all.filter(r => r.band !== null).length + unread, unread, recheck };
  if (!all.length) return Object.assign({ format: null, rows: [], pending: scan.pending }, info);
  return Object.assign({ format: scan.format || 'generic', rows: finish(all, today), pending: scan.pending }, info);
}

/* ---------------- Più screenshot ---------------- */

/** Somiglianza tra due descrizioni (0..1): coppie di lettere in comune, robusta agli errori dell'OCR. */
export function descSim(a, b) {
  const x = norm(a).replace(/[^a-z0-9]/g, ''), y = norm(b).replace(/[^a-z0-9]/g, '');
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const grams = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const A = grams(x), B = grams(y);
  let inter = 0;
  for (const [g, n] of A) inter += Math.min(n, B.get(g) || 0);
  return (2 * inter) / (x.length + y.length - 2);
}

function sameRow(a, b) {
  if (a.signed !== b.signed) return false;
  if (a.dateFrom !== 'guess' && b.dateFrom !== 'guess' && a.date !== b.date) return false;
  if (!a.desc || !b.desc) return true; // nome non letto in uno dei due: bastano importo e data
  return descSim(a.desc, b.desc) >= 0.6;
}

const newest = rows => rows.reduce((m, r) => (r.date > m ? r.date : m), '');
const oldest = rows => rows.reduce((m, r) => (!m || r.date < m ? r.date : m), '');
/** b sta sopra a nell'elenco (più recente)? Per due screenshot senza righe in comune. */
const above = (b, a) => newest(b) > newest(a) || (newest(b) === newest(a) && oldest(b) > oldest(a));

/**
 * Parte comune di due elenchi (ognuno dal più recente): allineamento che rispetta l'ordine, +2 per ogni
 * coppia uguale, -1 per ogni riga saltata dentro la parte comune (una riga letta in uno screenshot e non
 * nell'altro). Si provano i quattro modi in cui due screenshot dello stesso elenco si sovrappongono:
 * la fine di a con l'inizio di b, la fine di b con l'inizio di a, b dentro a, a dentro b.
 * Restituisce la sequenza unita: [{ a, b }] con a/b indici (una sola delle due se la riga è di uno solo).
 */
function overlapMerge(a, b) {
  const n = a.length, m = b.length;
  const NEG = -1e9;
  let best = null;
  // [inizio di a libero, fine di a libera, inizio di b libero, fine di b libera]
  for (const [fa0, fa1, fb0, fb1] of [[1, 0, 0, 1], [0, 1, 1, 0], [1, 1, 0, 0], [0, 0, 1, 1]]) {
    const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    const T = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 1 coppia, 2 salta a, 3 salta b
    for (let i = 1; i <= n; i++) { D[i][0] = fa0 ? 0 : -i; T[i][0] = 2; }
    for (let j = 1; j <= m; j++) { D[0][j] = fb0 ? 0 : -j; T[0][j] = 3; }
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        let v = sameRow(a[i - 1], b[j - 1]) ? D[i - 1][j - 1] + 2 : NEG, t = 1;
        if (D[i - 1][j] - 1 > v) { v = D[i - 1][j] - 1; t = 2; }
        if (D[i][j - 1] - 1 > v) { v = D[i][j - 1] - 1; t = 3; }
        D[i][j] = v; T[i][j] = t;
      }
    }
    // fine: con la coda di a libera si può finire a qualsiasi riga di a (b finito), e viceversa
    let ei = n, ej = m, sc = D[n][m];
    if (fa1) for (let i = 0; i <= n; i++) if (D[i][m] > sc) { sc = D[i][m]; ei = i; ej = m; }
    if (fb1) for (let j = 0; j <= m; j++) if (D[n][j] > sc) { sc = D[n][j]; ei = n; ej = j; }
    if (!best || sc > best.sc) best = { sc, ei, ej, T, fa0, fb0 };
  }
  const { ei, ej, T } = best;
  const path = [];
  let i = ei, j = ej, pairs = 0;
  while (i > 0 || j > 0) {
    const t = i === 0 ? 3 : j === 0 ? 2 : T[i][j];
    if (t === 1) { path.push({ a: i - 1, b: j - 1 }); i--; j--; pairs++; }
    else if (t === 2) { path.push({ a: i - 1 }); i--; }
    else { path.push({ b: j - 1 }); j--; }
  }
  path.reverse();
  // righe dopo la parte comune (code libere): prima quelle di a, poi quelle di b
  for (let k = ei; k < n; k++) path.push({ a: k });
  for (let k = ej; k < m; k++) path.push({ b: k });
  return pairs ? path : null;
}

/**
 * Unisce i movimenti di più screenshot dello stesso elenco. Scorrendo l'elenco, due screenshot si
 * sovrappongono: le ultime card di uno sono le prime dell'altro, nello stesso ordine. Quelle righe
 * contano una volta; due pagamenti uguali fuori dalla parte comune (o nello stesso screenshot) restano due.
 * Le righe restano nell'ordine dello screenshot (anche quando l'app non le ordina per data); due screenshot
 * senza righe in comune si mettono uno sopra l'altro secondo le date. Gli screenshot si uniscono dal più
 * recente, in qualsiasi ordine siano stati scelti. Una lista può essere anche il risultato di un'unione
 * precedente (screenshot aggiunti dopo): le righe già lette restano gli stessi oggetti.
 */
export function mergeRows(lists) {
  const ls = (lists || []).filter(l => l && l.length);
  if (ls.length <= 1) return ls.length ? ls[0].slice() : [];
  // la prima lista resta la base (es. il risultato di un'unione precedente), le altre dal più recente
  const [base, ...rest] = ls;
  rest.sort((x, y) => (above(x, y) ? -1 : above(y, x) ? 1 : 0));
  let out = base.slice();
  for (const rows of rest) {
    const path = overlapMerge(out, rows);
    if (!path) { out = above(rows, out) ? rows.concat(out) : out.concat(rows); continue; }
    const next = [];
    for (const p of path) {
      if (p.a !== undefined && p.b !== undefined) {
        // la stessa riga in due screenshot: si tiene quella già letta, con quello che l'altra ha di sicuro
        const o = out[p.a], r = rows[p.b];
        // segni per chi unisce: la riga compare in più screenshot (e quale la sostituisce)
        o.shared = true;
        if (r !== o) r.twin = o;
        if (o.dateFrom === 'guess' && r.dateFrom !== 'guess') {
          Object.assign(o, { date: r.date, dateFrom: r.dateFrom, dateCheck: r.dateCheck, reasons: o.reasons.filter(x => x !== 'date').concat(r.dateCheck ? ['date'] : []) });
        }
        if (o.amountCheck && !r.amountCheck) { o.amountCheck = false; o.reasons = o.reasons.filter(x => x !== 'amount'); }
        if (!o.desc && r.desc) o.desc = r.desc;
        next.push(o);
      } else next.push(p.a !== undefined ? out[p.a] : rows[p.b]);
    }
    out = next;
  }
  return out;
}
