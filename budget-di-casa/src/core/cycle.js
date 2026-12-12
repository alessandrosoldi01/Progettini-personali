/* Cycle: il "mese di budget" che parte il giorno N (default 27).
   Il periodo dal 27 dic al 26 gen si chiama "Gennaio" (il mese in cui finisce).
   Un singolo mese può avere un inizio personalizzato ("overrides": { "YYYY-MM": "YYYY-MM-DD" }, la chiave
   è il mese in cui il periodo finisce, come cy.key). Esempio: la tredicesima arriva il 18 dicembre, quindi
   "Gennaio 2027" parte il 18 dic (dal 18 dic al 26 gen); il mese prima si accorcia da solo (Dicembre dal
   27 nov al 17 dic) e da Febbraio vale di nuovo la regola normale. Nessun buco e nessuna sovrapposizione:
   ogni mese finisce il giorno prima dell'inizio del successivo.
   Le transazioni restano salvate con la data vera: cambia solo il mese a cui si assegnano.
   Funzioni pure: ogni ciclo è un oggetto creato con createCycle(startDay, overrides). */
import { DEFAULT_CYCLE_START, MESI } from './constants.js';
import { Dates, pad2 } from './dates.js';

const KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Giorno di inizio valido: intero 1..28 (29-31 non esistono in tutti i mesi). */
export function normalizeStart(n) {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v >= 1 && v <= 28 ? v : DEFAULT_CYCLE_START;
}

/* I mesi si indicizzano con un intero progressivo (anno * 12 + mese - 1): più semplice spostarsi avanti e indietro. */
const idxOf = (y, m) => y * 12 + (m - 1);
const ymOf = i => { const y = Math.floor(i / 12); return { y, m: i - y * 12 + 1 }; };
const keyOfIdx = i => { const p = ymOf(i); return p.y + '-' + pad2(p.m); };

/** Indice del mese per una chiave "YYYY-MM" valida (anni 1900..2999, come Dates.isValid), altrimenti null. */
export function monthIndexOfKey(k) {
  const r = typeof k === 'string' ? KEY_RE.exec(k) : null;
  if (!r) return null;
  const y = Number(r[1]);
  return y >= 1900 && y <= 2999 ? idxOf(y, Number(r[2])) : null;
}

/** Inizio "normale" del mese di indice i: il giorno `start` del mese prima (con start = 1, il 1° del mese stesso). */
function defaultStart(start, i) {
  const p = ymOf(start === 1 ? i : i - 1);
  return Dates.iso(p.y, p.m, start);
}

/**
 * Override ben formati (chiave "YYYY-MM" valida, data vera "YYYY-MM-DD"), ordinati per mese: [{ i, key, date }].
 * Tutto il resto (tipi sbagliati, mesi o date inesistenti) viene scartato: i dati letti non sono fidati.
 */
export function cleanOverrides(raw) {
  const out = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of Object.keys(raw)) {
    const i = monthIndexOfKey(key);
    const date = raw[key];
    if (i === null || typeof date !== 'string' || !Dates.isValid(date)) continue;
    out.push({ i, key, date });
  }
  return out.sort((a, b) => a.i - b.i);
}

/**
 * Applica gli override tenendo gli inizi dei mesi strettamente crescenti: start(m-1) < start(m) < start(m+1).
 * Se i dati sono incoerenti (due telefoni che cambiano quasi insieme due mesi vicini, oppure un giorno di
 * inizio cambiato dopo) si scorrono i confini dal mese più vecchio; al primo confine sbagliato si ignora UN
 * override: quello che, tolto, sistema il confine; se lo sistemano entrambi (o nessuno dei due) quello del
 * mese più recente. Si continua finché la sequenza è valida. Il risultato dipende solo dai dati (non
 * dall'ordine delle chiavi né dal telefono): entrambi vedono gli stessi mesi.
 */
function resolve(start, list) {
  const applied = new Map(list.map(o => [o.i, o.date]));
  const ignored = new Set();
  const E = i => (applied.has(i) ? applied.get(i) : defaultStart(start, i));
  // solo i confini vicini a un override possono essere sbagliati (gli inizi normali sono sempre crescenti)
  const lefts = Array.from(new Set(list.flatMap(o => [o.i - 1, o.i]))).sort((a, b) => a - b);
  let p = 0;
  while (p < lefts.length) {
    const a = lefts[p], b = a + 1;
    if (E(a) < E(b)) { p += 1; continue; }
    let drop;
    if (applied.has(a) && applied.has(b)) {
      const dropBFixes = E(a) < defaultStart(start, b);
      const dropAFixes = defaultStart(start, a) < E(b);
      drop = dropBFixes || !dropAFixes ? b : a;
    } else drop = applied.has(a) ? a : b;
    applied.delete(drop);
    ignored.add(drop);
    if (drop === a && p > 0) p -= 1; // è cambiato l'inizio di `a`: ricontrolla anche il confine (a-1, a)
  }
  return { applied, ignored };
}

export function createCycle(startDay, overrides) {
  const start = normalizeStart(startDay === undefined ? DEFAULT_CYCLE_START : startDay);
  const list = cleanOverrides(overrides);
  const saved = new Map(list.map(o => [o.i, o.date]));
  const { applied, ignored } = resolve(start, list);
  const dflt = i => defaultStart(start, i);
  const startI = i => (applied.has(i) ? applied.get(i) : dflt(i));
  /** Indice del mese effettivo che contiene la data: parte dal mese "normale" e si sposta finché la data sta nel periodo. */
  const labelI = iso => {
    const p = Dates.parts(iso);
    let i = start > 1 && p.d >= start ? idxOf(p.y, p.m) + 1 : idxOf(p.y, p.m);
    if (!applied.size || !Number.isFinite(i)) return i;
    // gli inizi sono strettamente crescenti: bastano pochi passi (il limite evita cicli con dati assurdi)
    for (let n = 0; n < 20000 && startI(i) > iso; n++) i -= 1;
    for (let n = 0; n < 20000 && startI(i + 1) <= iso; n++) i += 1;
    return i;
  };

  const cy = {
    start,
    /** Mese di budget {y, m} a cui appartiene una data. */
    label(iso) { return ymOf(labelI(iso)); },
    /** Chiave "YYYY-MM" del mese di budget di una data. */
    key(iso) { return keyOfIdx(labelI(iso)); },
    keyOf(y, m) { return y + '-' + pad2(m); },
    /** Intervallo di date (inclusivo) del mese di budget {y, m}: dal suo inizio al giorno prima dell'inizio del successivo. */
    range(y, m) {
      const i = idxOf(y, m);
      return { from: startI(i), to: Dates.addDays(startI(i + 1), -1) };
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
    cmp(a, b) { return (a.y * 12 + a.m) - (b.y * 12 + b.m); },

    /* ---------------- Mesi personalizzati ---------------- */
    /** Inizio effettivo del mese (personalizzato o normale). */
    startOf(y, m) { return startI(idxOf(y, m)); },
    /** Inizio secondo la regola normale (giorno di inizio condiviso). */
    defaultStartOf(y, m) { return dflt(idxOf(y, m)); },
    /** true se il mese parte davvero in un giorno diverso dalla regola normale. */
    isCustom(y, m) { const i = idxOf(y, m); return applied.has(i) && applied.get(i) !== dflt(i); },
    /** Data salvata per il mese (anche se ignorata perché incoerente), altrimenti null. */
    savedOf(y, m) { return saved.has(idxOf(y, m)) ? saved.get(idxOf(y, m)) : null; },
    /** true se c'è una data salvata ma non si può applicare (si sovrappone a un mese vicino). */
    isIgnored(y, m) { return ignored.has(idxOf(y, m)); },
    /** Mesi con una data salvata, dal più recente: status 'custom' | 'same' (uguale alla regola) | 'ignored'. */
    customMonths() {
      return list.slice().reverse().map(o => {
        const p = ymOf(o.i);
        const status = ignored.has(o.i) ? 'ignored' : o.date === dflt(o.i) ? 'same' : 'custom';
        return { y: p.y, m: p.m, key: o.key, date: o.date, status };
      });
    },
    /**
     * Intervallo ammesso per il nuovo inizio del mese: strettamente dopo l'inizio del mese prima (`after`) e
     * prima dell'inizio del mese dopo (`before`), entrambi effettivi; min/max sono il primo e l'ultimo giorno che si possono scegliere.
     */
    allowed(y, m) {
      const i = idxOf(y, m);
      const after = startI(i - 1), before = startI(i + 1);
      return { after, before, min: Dates.addDays(after, 1), max: Dates.addDays(before, -1) };
    },
    /**
     * Controlla un nuovo inizio per il mese {y, m}: `date` "YYYY-MM-DD", oppure null per tornare alla regola normale.
     * Restituisce { ok, changed, value, target, reason, others, after, before, min, max, next }:
     * - value: cosa salvare (null = cancellare l'override; succede anche scegliendo proprio il giorno normale);
     * - target: il nuovo inizio del mese;
     * - reason se !ok: 'invalid' (data non valida), 'range' (fuori dall'intervallo ammesso), 'conflict'
     *   (cambierebbe anche altri mesi, elencati in others: succede solo se ci sono già date incoerenti);
     * - next: il ciclo come sarebbe dopo la modifica (per l'anteprima).
     */
    check(y, m, date) {
      const i = idxOf(y, m);
      const out = Object.assign({ ok: false, changed: false, value: null, target: null, reason: null, others: [], next: null }, cy.allowed(y, m));
      const def = dflt(i);
      const target = date === null || date === undefined ? def : date;
      if (typeof target !== 'string' || !Dates.isValid(target)) return Object.assign(out, { reason: 'invalid' });
      const value = target === def ? null : target;
      const current = saved.has(i) ? saved.get(i) : null;
      out.value = value;
      out.target = target;
      if (value === current && !ignored.has(i)) return Object.assign(out, { ok: true, next: cy });
      // togliere una data già ignorata non cambia il periodo di questo mese: sempre consentito
      if (value === null && ignored.has(i)) return Object.assign(out, { ok: true, changed: true, next: cy.withOverride(y, m, null) });
      if (!(out.after < target && target < out.before)) return Object.assign(out, { reason: 'range' });
      const next = cy.withOverride(y, m, value);
      // deve cambiare SOLO l'inizio di questo mese: nessun altro mese con una data salvata può spostarsi
      const others = Array.from(saved.keys()).filter(j => j !== i && next.startOf(ymOf(j).y, ymOf(j).m) !== startI(j)).map(ymOf);
      if (next.startOf(y, m) !== target || others.length) return Object.assign(out, { reason: 'conflict', others });
      return Object.assign(out, { ok: true, changed: true, next });
    },
    /** Nuovo ciclo con la data del mese {y, m} cambiata (null = regola normale). */
    withOverride(y, m, date) {
      const o = {};
      for (const [j, d] of saved) o[keyOfIdx(j)] = d;
      const k = cy.keyOf(y, m);
      if (date === null || date === undefined) delete o[k]; else o[k] = date;
      return createCycle(start, o);
    }
  };
  return cy;
}
