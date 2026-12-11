/* Cycle: il "mese di budget" che parte il giorno N (default 27).
   Il periodo dal 27 dic al 26 gen si chiama "Gennaio" (il mese in cui finisce).
   Le transazioni restano salvate con la data vera: cambia solo il mese a cui si assegnano.
   Funzioni pure: ogni ciclo è un oggetto creato con createCycle(startDay). */
import { DEFAULT_CYCLE_START, MESI } from './constants.js';
import { Dates, pad2 } from './dates.js';

/** Giorno di inizio valido: intero 1..28 (29-31 non esistono in tutti i mesi). */
export function normalizeStart(n) {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v >= 1 && v <= 28 ? v : DEFAULT_CYCLE_START;
}

export function createCycle(startDay) {
  const start = normalizeStart(startDay === undefined ? DEFAULT_CYCLE_START : startDay);
  const cy = {
    start,
    /** Mese di budget {y, m} a cui appartiene una data. */
    label(iso) {
      const p = Dates.parts(iso);
      return start > 1 && p.d >= start ? Dates.addMonths(p.y, p.m, 1) : { y: p.y, m: p.m };
    },
    /** Chiave "YYYY-MM" del mese di budget di una data. */
    key(iso) { const l = cy.label(iso); return l.y + '-' + pad2(l.m); },
    keyOf(y, m) { return y + '-' + pad2(m); },
    /** Intervallo di date (inclusivo) del mese di budget {y, m}. */
    range(y, m) {
      if (start === 1) return { from: Dates.iso(y, m, 1), to: Dates.iso(y, m, Dates.daysIn(y, m)) };
      const p = Dates.addMonths(y, m, -1);
      return { from: Dates.iso(p.y, p.m, start), to: Dates.iso(y, m, start - 1) };
    },
    /** "dal 27 dic al 26 gen" */
    text(y, m) {
      const r = cy.range(y, m);
      const f = Dates.parts(r.from), t = Dates.parts(r.to);
      return Dates.dalDay(f.d) + Dates.short(r.from) + ' ' + Dates.alDay(t.d) + Dates.short(r.to);
    },
    /** "Gennaio 2027" */
    name(y, m) { return Dates.monthLabel(y, m); },
    monthName(m) { return MESI[m - 1]; },
    /** Sposta il mese di budget di k mesi. */
    shift(y, m, k) { return Dates.addMonths(y, m, k); },
    /** Confronto tra mesi di budget: <0, 0, >0. */
    cmp(a, b) { return (a.y * 12 + a.m) - (b.y * 12 + b.m); }
  };
  return cy;
}
