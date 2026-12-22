/* Scontrino fotografato -> importo, data e negozio proposti. Funzioni pure sulle righe lette dal lettore di testo. */
import { Dates } from './dates.js';

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Importi con due decimali di una riga: "1.234,56", "12,30", "12.30", anche con uno spazio di troppo ("12, 30"). */
export function amountsOf(text) {
  const out = [], s = String(text).replace(/(\d)\s*([.,])\s*(?=\d{2}(?!\d))/g, '$1$2');
  const re = /(?:^|[^\d.,])(\d{1,3}(?:[.\s]\d{3})+|\d{1,6})[.,](\d{2})(?![\d%]|[.,/-]\d|\s*%)/g;
  let m;
  while ((m = re.exec(s))) { const v = Number(m[1].replace(/\D/g, '')) * 100 + Number(m[2]); if (v > 0 && v <= 99999999) out.push(v); re.lastIndex -= 1; }
  return out;
}
const TOTAL = /\bt[o0]ta[l1i]e\b|\btota[l1i]\b|\bt[o0]t\b/;
const NOT_TOTAL = /sub|parzial|\biva\b|sconto|punti|pezzi|articoli|risparm|imponibil|resto/;
const PAID = /importo pagato|pagamento|pagato|bancomat|carta di|elettronic|importo|eur[o0]?\b/;
const NOT_SHOP = /documento|commercial|scontrin|fiscal|ricevuta|vendita|prestazion|p\.?\s*iva|partita|tel\b|telefono|www|http|^via |^viale |^piazza |^corso |^p\.zza|cap\b|descrizione|prezzo|\beur\b|euro|cassa|operator|benvenut|grazie|copia|cliente|data|\bora\b/;

export function parseReceipt(lines, today) {
  const rows = lines.map(l => String(l || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const N = rows.map(norm);
  const last = a => a[a.length - 1];
  let total = null;
  // 1) riga "TOTALE" (l'importo può stare nella riga dopo); 2) riga del pagamento; 3) importo più alto
  const cand = [];
  N.forEach((r, i) => {
    if (!TOTAL.test(r) || NOT_TOTAL.test(r)) return;
    const a = amountsOf(rows[i]);
    if (a.length) cand.push(last(a));
    else if (rows[i + 1] && !/[a-z]{4,}/.test(N[i + 1])) { const b = amountsOf(rows[i + 1]); if (b.length) cand.push(last(b)); }
  });
  const paid = N.map((r, i) => (PAID.test(r) && !NOT_TOTAL.test(r) && !TOTAL.test(r) ? last(amountsOf(rows[i])) : null)).filter(Boolean);
  const pay = last(paid) || null;
  if (cand.length) total = Math.max(...cand);
  else {
    const all = rows.flatMap((r, i) => (/resto|contant|\biva\b|sconto/.test(N[i]) ? [] : amountsOf(r)));
    total = pay || (all.length ? Math.max(...all) : null);
  }
  // "sicuro" solo se c'è la riga TOTALE e il pagamento, quando si legge, dice la stessa cifra
  const sure = cand.length > 0 && (!pay || pay === total);
  // data: la più recente non futura, al massimo di due anni fa
  let date = null;
  const min = Dates.addDays(today, -730);
  for (const r of rows) {
    const re = /(?:^|\D)(\d{1,2})\s?[\/.\-]\s?(\d{1,2})\s?[\/.\-]\s?(20\d{2}|\d{2})(?!\d)/g; let m;
    while ((m = re.exec(r))) {
      const d = Dates.iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
      if (Dates.isValid(d) && d <= today && d >= min && (!date || d > date)) date = d;
    }
  }
  // negozio: la prima riga di testo in alto che non è un'intestazione
  let shop = '';
  for (let i = 0; i < Math.min(rows.length, 8) && !shop; i++) {
    const letters = (N[i].match(/[a-z]/g) || []).length;
    if (letters < 3 || letters < rows[i].replace(/\s/g, '').length * 0.6 || NOT_SHOP.test(N[i]) || amountsOf(rows[i]).length) continue;
    shop = rows[i].replace(/[^\p{L}\p{N}&'’. -]/gu, '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s.'’-])\p{L}/gu, c => c.toUpperCase()).slice(0, 40);
  }
  return { total, sure, date, shop };
}

/** Due letture dello stesso scontrino: l'importo è "sicuro" solo se coincide, o se una sola delle due lo trova con certezza. */
export function mergeReceipts(a, b) {
  const best = a.sure || !b.sure ? a : b;
  const clash = a.total && b.total && a.total !== b.total;
  return {
    total: best.total || a.total || b.total,
    sure: best.sure && !(clash && a.sure === b.sure),
    date: !a.date || (b.date && b.date > a.date) ? b.date : a.date, // uno scontrino si registra quasi sempre subito
    shop: a.shop || b.shop
  };
}
