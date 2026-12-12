/* Dates: date "vere" come stringhe YYYY-MM-DD (fuso Europe/Rome). Funzioni pure. */
import { MESI, MESI_BREVI, GIORNI, TIME_ZONE } from './constants.js';

export const pad2 = n => String(n).padStart(2, '0');

let romeFmt = null;
function romeFormatter() {
  if (!romeFmt) {
    romeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
  }
  return romeFmt;
}

export const Dates = {
  iso(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); },

  /** Data di oggi nel fuso Europe/Rome, qualunque sia il fuso del telefono. */
  today(now) {
    const parts = romeFormatter().formatToParts(now || new Date());
    const get = t => Number((parts.find(p => p.type === t) || {}).value);
    return Dates.iso(get('year'), get('month'), get('day'));
  },

  parts(iso) { const a = String(iso).split('-').map(Number); return { y: a[0], m: a[1], d: a[2] }; },
  daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); },

  isValid(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
    const p = Dates.parts(iso);
    return p.y >= 1900 && p.y <= 2999 && p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= Dates.daysIn(p.y, p.m);
  },

  addDays(iso, n) {
    const p = Dates.parts(iso);
    const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
    return Dates.iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  },

  addMonths(y, m, k) { const t = y * 12 + (m - 1) + k; return { y: Math.floor(t / 12), m: (((t % 12) + 12) % 12) + 1 }; },
  monthKey(iso) { return String(iso).slice(0, 7); },

  diffDays(a, b) {
    const x = Dates.parts(a), y = Dates.parts(b);
    return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86400000);
  },

  weekday(iso) { const p = Dates.parts(iso); return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); },

  cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); },
  monthName(m) { return MESI[m - 1]; },
  monthLabel(y, m) { return Dates.cap(MESI[m - 1]) + ' ' + y; },
  short(iso) { const p = Dates.parts(iso); return p.d + ' ' + MESI_BREVI[p.m - 1]; },
  long(iso) { const p = Dates.parts(iso); return p.d + ' ' + MESI[p.m - 1] + ' ' + p.y; },
  ddmmyyyy(iso) { const p = Dates.parts(iso); return pad2(p.d) + '/' + pad2(p.m) + '/' + p.y; },

  /** "Oggi", "Ieri", "5 dic", "5 dic 2025". */
  rel(iso, today) {
    if (iso === today) return 'Oggi';
    if (iso === Dates.addDays(today, -1)) return 'Ieri';
    const p = Dates.parts(iso);
    return Dates.short(iso) + (p.y !== Dates.parts(today).y ? ' ' + p.y : '');
  },

  /** Intestazione dei gruppi per giorno: "Oggi", "Ieri", "Lunedì 7 dicembre". */
  dayLabel(iso, today) {
    if (iso === today) return 'Oggi';
    if (iso === Dates.addDays(today, -1)) return 'Ieri';
    const p = Dates.parts(iso);
    return Dates.cap(GIORNI[Dates.weekday(iso)]) + ' ' + p.d + ' ' + MESI[p.m - 1] + (p.y !== Dates.parts(today).y ? ' ' + p.y : '');
  },

  /** Articolo corretto prima di un numero di giorno: "all’8", "all’11", "al 5". */
  alDay(d) { return d === 8 || d === 11 ? 'all’' : 'al '; },
  dalDay(d) { return d === 8 || d === 11 ? 'dall’' : 'dal '; },
  ilDay(d) { return d === 8 || d === 11 ? 'l’' : 'il '; },
  delDay(d) { return d === 8 || d === 11 ? 'dell’' : 'del '; }
};
