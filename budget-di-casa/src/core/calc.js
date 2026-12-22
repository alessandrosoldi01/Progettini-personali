/* Calc: funzioni pure sui dati (nessun accesso a DOM, rete o Firebase).
   Lo "state" che ricevono è quello costruito da data/store.js:
   { uid, me, profiles, cards, categories, transactions, history, budget, recurring, cycleStart, preSums } */
import { PEOPLE, TX_LABEL, WITHDRAWAL_LABEL, CASH_CARD_ID, CASH_CARD, MAX_CENTS, LIVE_MONTHS, MESI, MESI_BREVI } from './constants.js';
import { Dates } from './dates.js';

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const Calc = {
  normalize(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); },
  person(id) { return PEOPLE.find(p => p.id === id) || null; },
  personName(id) { const p = Calc.person(id); return p ? p.name : ''; },
  otherPerson(id) { return PEOPLE.find(p => p.id !== id) || null; },
  personOfUid(state, uid) { return (state.profiles && hasOwn(state.profiles, uid) && state.profiles[uid]) || null; },

  card(state, id) { return state.cards.find(c => c.id === id) || null; },
  category(state, id) { return state.categories.find(c => c.id === id) || null; },
  cardName(state, id) { const c = Calc.card(state, id); return c ? c.name : 'Carta eliminata'; },
  categoryName(state, id) { const c = Calc.category(state, id); return c ? c.name : 'Senza categoria'; },

  /** Si possono modificare solo le proprie carte e le proprie transazioni (come nelle regole Firestore). */
  canEditCard(card, uid) { return !!card && !!uid && !card.shared && card.ownerUid === uid; },
  canEditTx(t, uid) { return !!t && !!uid && t.createdBy === uid; },

  /* ---------------- Contanti di casa (carta condivisa) e prelievi ---------------- */
  cashCard(state) { return state.cards.find(c => c.id === CASH_CARD_ID && c.shared) || null; },
  isCashCard(c) { return !!c && c.id === CASH_CARD_ID && !!c.shared; },
  /** Prelievo = giroconto verso la carta Contanti (riconosciuto dal destinatario, nessun campo in più). */
  isWithdrawal(t) { return !!t && t.type === 'transfer' && t.toCardId === CASH_CARD_ID && t.fromCardId !== CASH_CARD_ID; },
  txLabel(t) { return Calc.isWithdrawal(t) ? WITHDRAWAL_LABEL : TX_LABEL[t.type]; },
  cashBalance(state) {
    const c = Calc.cashCard(state);
    return c ? Calc.cardBalance(c, state.transactions, state.preSums) : 0;
  },
  /** La carta Contanti si vede (Home, selettori) solo finché ci sono contanti: saldo diverso da zero (anche negativo). */
  cashVisible(state) { return !!Calc.cashCard(state) && Calc.cashBalance(state) !== 0; },
  /** Stato con la carta Contanti "in arrivo" se non è ancora nello store (validazione del primo prelievo). */
  withCash(state) {
    if (Calc.cashCard(state)) return state;
    const stub = { id: CASH_CARD_ID, shared: true, ownerUid: '', ownerId: null, name: CASH_CARD.name, style: CASH_CARD.style, last4: '', initialCents: 0, archived: false, order: null, createdAt: 0 };
    return Object.assign({}, state, { cards: state.cards.concat([stub]) });
  },
  /**
   * Riquadro "Contanti" di Insight per l'intervallo [from, to]: prelevati, spesi in contanti (per persona,
   * secondo chi li ha registrati), rimessi in banca, saldo attuale. show = c'è stato un prelievo o il saldo è ≠ 0.
   */
  cashSummary(state, txs, from, to) {
    const byPerson = {};
    for (const p of PEOPLE) byPerson[p.id] = 0;
    let withdrawn = 0, spent = 0, deposited = 0, nWithdrawals = 0;
    for (const t of txs) {
      if (t.date < from || t.date > to) continue;
      if (Calc.isWithdrawal(t)) { withdrawn += t.amountCents; nWithdrawals += 1; }
      else if (t.type === 'transfer' && t.fromCardId === CASH_CARD_ID && t.toCardId !== CASH_CARD_ID) deposited += t.amountCents;
      else if (t.type === 'expense' && t.cardId === CASH_CARD_ID) {
        spent += t.amountCents;
        const a = Calc.txAuthor(state, t);
        if (a && hasOwn(byPerson, a)) byPerson[a] += t.amountCents;
      }
    }
    const balance = Calc.cashBalance(state);
    return {
      withdrawn, spent, deposited, nWithdrawals, balance,
      byPerson: PEOPLE.map(p => ({ personId: p.id, name: p.name, cents: byPerson[p.id] })),
      show: !!Calc.cashCard(state) && (nWithdrawals > 0 || balance !== 0)
    };
  },

  /** Variazione di saldo che una transazione produce su una carta. */
  txDelta(t, cardId) {
    if (t.type === 'expense') return t.cardId === cardId ? -t.amountCents : 0;
    if (t.type === 'income') return t.cardId === cardId ? t.amountCents : 0;
    if (t.type === 'transfer') {
      let d = 0;
      if (t.toCardId === cardId) d += t.amountCents;
      if (t.fromCardId === cardId) d -= t.amountCents;
      return d;
    }
    return 0;
  },

  /**
   * Saldo = iniziale + entrate + giroconti in entrata − spese − giroconti in uscita.
   * `txs` sono i movimenti caricati in diretta; `pre` (facoltativo) è la somma già calcolata
   * dei movimenti più vecchi della finestra in diretta, per carta.
   */
  cardBalance(card, txs, pre) {
    let b = Number(card.initialCents) || 0;
    if (pre && hasOwn(pre, card.id)) b += pre[card.id];
    for (const t of txs) b += Calc.txDelta(t, card.id);
    return b;
  },
  /** Somma per carta dei movimenti indicati (usata per i movimenti fuori dalla finestra in diretta). */
  preSumsFrom(txs) {
    const out = {};
    const add = (id, v) => { if (!id || !v) return; out[id] = (out[id] || 0) + v; };
    for (const t of txs) {
      if (t.type === 'expense') add(t.cardId, -t.amountCents);
      else if (t.type === 'income') add(t.cardId, t.amountCents);
      else if (t.type === 'transfer' && t.fromCardId !== t.toCardId) { add(t.toCardId, t.amountCents); add(t.fromCardId, -t.amountCents); }
    }
    return out;
  },
  balances(state) {
    const out = {};
    for (const c of state.cards) out[c.id] = Calc.cardBalance(c, state.transactions, state.preSums);
    return out;
  },
  /** Carte attive (della persona, se indicata). La carta Contanti non ha titolare e c'è solo se ha saldo ≠ 0. */
  activeCards(state, personId) {
    const cashOn = !personId && Calc.cashVisible(state);
    return state.cards.filter(c => !c.archived && (c.shared ? cashOn : (!personId || c.ownerId === personId)));
  },
  /** Carte dell'utente collegato (per uid, come nelle regole). La carta Contanti condivisa non è "sua". */
  myCards(state, includeArchived) {
    return state.cards.filter(c => c.ownerUid === state.uid && !c.shared && (includeArchived || !c.archived));
  },
  /** Carte della Home: le proprie e, finché ci sono contanti, la carta Contanti di casa (in fondo, o dopo le prime cashPos carte). */
  walletCards(state, cashPos) {
    const mine = Calc.myCards(state);
    if (!Calc.cashVisible(state)) return mine;
    const at = Number.isInteger(cashPos) && cashPos >= 0 ? Math.min(cashPos, mine.length) : mine.length;
    return [...mine.slice(0, at), Calc.cashCard(state), ...mine.slice(at)];
  },
  /** Carte su cui si possono registrare spese e ricariche: le proprie e i Contanti di casa (se visibili o già usati dal movimento). */
  canUseForEntry(state, card, uid, keepId) {
    if (!card) return false;
    if (card.shared) return Calc.isCashCard(card) && (Calc.cashVisible(state) || card.id === keepId);
    return card.ownerUid === uid;
  },
  personTotal(state, personId) {
    return Calc.activeCards(state, personId).reduce((s, c) => s + Calc.cardBalance(c, state.transactions, state.preSums), 0);
  },
  familyTotal(state) {
    return Calc.activeCards(state).reduce((s, c) => s + Calc.cardBalance(c, state.transactions, state.preSums), 0);
  },

  /** Persone coinvolte (per i filtri): titolare della carta o di una delle due carte del giroconto. */
  txPersons(state, t) {
    const ids = t.type === 'transfer' ? [t.fromCardId, t.toCardId] : [t.cardId];
    const out = [];
    for (const id of ids) { const c = Calc.card(state, id); if (c && c.ownerId && !out.includes(c.ownerId)) out.push(c.ownerId); }
    // spese in contanti (carta di casa, senza titolare): conta chi le ha registrate
    if (!out.length) { const a = Calc.txAuthor(state, t); if (a) out.push(a); }
    return out;
  },
  /** Titolare della carta (per i giroconti: della carta di origine). */
  txOwner(state, t) {
    const c = Calc.card(state, t.type === 'transfer' ? t.fromCardId : t.cardId);
    return c && c.ownerId ? c.ownerId : Calc.txAuthor(state, t);
  },
  /** Chi ha registrato il movimento (persona associata a createdBy). */
  txAuthor(state, t) { return Calc.personOfUid(state, t.createdBy) || t.authorId || null; },
  txTouchesCard(t, cardId) {
    return t.type === 'transfer' ? (t.fromCardId === cardId || t.toCardId === cardId) : t.cardId === cardId;
  },
  sortTxs(txs) {
    return txs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0) || (a.id < b.id ? 1 : -1)));
  },

  /** Somma delle sole SPESE nell'intervallo (i giroconti non contano). */
  sumExpenses(txs, from, to) {
    let s = 0;
    for (const t of txs) if (t.type === 'expense' && t.date >= from && t.date <= to) s += t.amountCents;
    return s;
  },
  sumIncome(txs, from, to) {
    let s = 0;
    for (const t of txs) if (t.type === 'income' && t.date >= from && t.date <= to) s += t.amountCents;
    return s;
  },

  /** Confronto sullo STESSO PERIODO: dall'inizio del mese di budget a oggi, contro lo stesso numero di giorni del mese prima. */
  samePeriod(txs, today, cy) {
    const cl = cy.label(today);
    const pm = Dates.addMonths(cl.y, cl.m, -1);
    const cr = cy.range(cl.y, cl.m), pr = cy.range(pm.y, pm.m);
    const elapsed = Math.max(0, Dates.diffDays(cr.from, today));
    let pTo = Dates.addDays(pr.from, elapsed);
    if (pTo > pr.to) pTo = pr.to;
    const cur = { from: cr.from, to: today }, prev = { from: pr.from, to: pTo };
    return Calc.compareRanges(txs, cur, prev, cl, pm, true);
  },
  /** Confronto per un mese di budget qualsiasi: se è quello in corso usa lo stesso periodo, altrimenti mese intero contro mese intero. */
  monthCompare(txs, sel, today, cy) {
    const cl = cy.label(today);
    if (sel.y === cl.y && sel.m === cl.m) return Calc.samePeriod(txs, today, cy);
    const pm = Dates.addMonths(sel.y, sel.m, -1);
    return Calc.compareRanges(txs, cy.range(sel.y, sel.m), cy.range(pm.y, pm.m), sel, pm, false);
  },
  compareRanges(txs, cur, prev, curLabel, prevLabel, partial) {
    const current = Calc.sumExpenses(txs, cur.from, cur.to);
    const previous = Calc.sumExpenses(txs, prev.from, prev.to);
    const diff = current - previous;
    const pct = previous > 0 ? Math.round((diff / previous) * 1000) / 10 : null;
    return {
      current, previous, diff, pct, partial,
      direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'same',
      month: curLabel.m, year: curLabel.y, prevMonth: prevLabel.m, prevYear: prevLabel.y,
      prevMonthName: MESI[prevLabel.m - 1], monthName: MESI[curLabel.m - 1], cur, prev
    };
  },

  budgetStatus(spent, budget) {
    if (!budget || budget <= 0) return null;
    const pct = (spent * 100) / budget;
    return { spent, budget, pct, remaining: budget - spent, level: pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok' };
  },
  byCategory(state, txs, from, to) {
    const map = new Map();
    for (const t of txs) {
      if (t.type !== 'expense' || t.date < from || t.date > to) continue;
      map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amountCents);
    }
    return Array.from(map, ([categoryId, cents]) => {
      const c = Calc.category(state, categoryId);
      return { categoryId, cents, name: c ? c.name : 'Senza categoria', icon: c ? c.icon : 'tag' };
    }).sort((a, b) => b.cents - a.cents || (a.name < b.name ? -1 : 1));
  },
  /** Spese per mese di budget: gli n mesi che terminano con `end` ({y, m}). */
  lastMonths(txs, end, n, cy) {
    const out = [];
    for (let k = n - 1; k >= 0; k--) {
      const mm = Dates.addMonths(end.y, end.m, -k);
      const r = cy.range(mm.y, mm.m);
      out.push({ y: mm.y, m: mm.m, label: MESI_BREVI[mm.m - 1], name: MESI[mm.m - 1] + ' ' + mm.y, cents: Calc.sumExpenses(txs, r.from, r.to), current: k === 0 });
    }
    return out;
  },
  splitByPerson(state, txs, from, to) {
    const tot = {};
    for (const p of PEOPLE) tot[p.id] = 0;
    for (const t of txs) {
      if (t.type !== 'expense' || t.date < from || t.date > to) continue;
      const o = Calc.txOwner(state, t);
      if (o && hasOwn(tot, o)) tot[o] += t.amountCents;
      // spesa condivisa: la quota è a carico dell'altra persona, chiunque l'abbia anticipata
      const c = t.splitCents ? Calc.card(state, t.cardId) : null, p = c && !c.shared && o ? Calc.otherPerson(o) : null;
      if (p) { tot[o] -= t.splitCents; tot[p.id] += t.splitCents; }
    }
    const sum = Object.values(tot).reduce((a, b) => a + b, 0);
    return PEOPLE.map(p => ({ personId: p.id, name: p.name, cents: tot[p.id], pct: sum ? (tot[p.id] * 100) / sum : 0 }));
  },

  /** Intervallo dei filtri. `sel` è il mese di budget selezionato in Insight (default: quello di oggi). */
  periodRange(period, today, cy, sel) {
    const t = sel || cy.label(today);
    if (period === 'month') return cy.range(t.y, t.m);
    if (period === 'prev') { const p = Dates.addMonths(t.y, t.m, -1); return cy.range(p.y, p.m); }
    if (period === '30d') return { from: Dates.addDays(today, -29), to: today };
    return null;
  },
  defaultFilters() { return { person: 'all', cardId: 'all', categoryId: 'all', period: 'month', q: '' }; },
  filterTxs(state, txs, f, today, cy, sel) {
    const range = Calc.periodRange(f.period, today, cy, sel);
    const q = Calc.normalize((f.q || '').trim());
    return Calc.sortTxs(txs.filter(t => {
      if (range && (t.date < range.from || t.date > range.to)) return false;
      if (f.person !== 'all' && !Calc.txPersons(state, t).includes(f.person)) return false;
      if (f.cardId !== 'all' && !Calc.txTouchesCard(t, f.cardId)) return false;
      if (f.categoryId !== 'all') {
        if (f.categoryId === '__transfer') { if (t.type !== 'transfer') return false; }
        else if (f.categoryId === '__withdrawal') { if (!Calc.isWithdrawal(t)) return false; }
        else if (t.type === 'transfer' || t.categoryId !== f.categoryId) return false;
      }
      if (q) {
        const parts = [t.note, Calc.txLabel(t)];
        if (t.type === 'transfer') parts.push(Calc.cardName(state, t.fromCardId), Calc.cardName(state, t.toCardId));
        else parts.push(Calc.categoryName(state, t.categoryId), Calc.cardName(state, t.cardId));
        if (!Calc.normalize(parts.join(' ')).includes(q)) return false;
      }
      return true;
    }));
  },
  groupByDay(txs, today) {
    const groups = [];
    for (const t of Calc.sortTxs(txs)) {
      const last = groups[groups.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else groups.push({ date: t.date, label: Dates.dayLabel(t.date, today), items: [t] });
    }
    return groups;
  },

  /* ---------------- Spese ricorrenti ---------------- */
  /** Modelli ricorrenti non ancora gestiti (confermati o saltati) nel mese di budget corrente. */
  pendingRecurring(state, today, personId, cy) {
    const mk = cy.key(today);
    return state.recurring.filter(r => {
      if (r.active === false || (r.handled && hasOwn(r.handled, mk))) return false;
      const c = Calc.card(state, r.cardId);
      if (!c || c.archived) return false;
      return !personId || c.ownerId === personId;
    }).sort((a, b) => a.day - b.day || (a.description < b.description ? -1 : 1));
  },
  /**
   * Giorno previsto della ricorrente nel mese di budget corrente: il primo giorno `day` (o l'ultimo del mese
   * di calendario, se più corto) che cade nel periodo. Un mese personalizzato può essere più corto o più
   * lungo del solito: se il giorno non capita mai nel periodo, si usa il suo ultimo giorno.
   */
  recurringDueDate(rec, today, cy) {
    const cl = cy.label(today), r = cy.range(cl.y, cl.m);
    const at = (y, m) => Dates.iso(y, m, Math.min(rec.day, Dates.daysIn(y, m)));
    const f = Dates.parts(r.from), e = Dates.parts(r.to);
    const n = (e.y * 12 + e.m) - (f.y * 12 + f.m);
    for (let k = 0; k <= n; k++) {
      const mm = Dates.addMonths(f.y, f.m, k);
      const d = at(mm.y, mm.m);
      if (d >= r.from && d <= r.to) return d;
    }
    return r.to;
  },
  /** Data con cui registrare la ricorrente confermata (mai nel futuro). */
  recurringDate(rec, today, cy) {
    const d = Calc.recurringDueDate(rec, today, cy);
    return d <= today ? d : today;
  },
  /** Mese di budget (chiave) per cui una transazione ha confermato una ricorrente. */
  recurringKeyOfTx(rec, txId) {
    if (!rec || !rec.handled) return null;
    for (const k of Object.keys(rec.handled)) if (rec.handled[k] && rec.handled[k].tx === txId) return k;
    return null;
  },

  /* ---------------- Finestra "in diretta" e movimenti vecchi ---------------- */
  /**
   * Primo giorno dei movimenti caricati in diretta: il 1° del mese di calendario di `LIVE_MONTHS` mesi fa.
   * Indipendente dal giorno di inizio del mese di budget, così copre sempre gli ultimi 6 mesi di budget.
   * Con il ciclo `cy` (mesi personalizzati) si va più indietro se serve: il 1° del mese di calendario in cui
   * parte il più vecchio dei 6 mesi di budget, così anche un mese che parte molto prima resta tutto caricato.
   */
  windowStart(today, months, cy) {
    const n = months || LIVE_MONTHS;
    const p = Dates.parts(today);
    const s = Dates.addMonths(p.y, p.m, -n);
    const base = Dates.iso(s.y, s.m, 1);
    if (!cy) return base;
    const cl = cy.label(today), o = Dates.addMonths(cl.y, cl.m, -(n - 1));
    const from = Dates.parts(cy.startOf(o.y, o.m));
    const own = Dates.iso(from.y, from.m, 1);
    return own < base ? own : base;
  },
  /**
   * Se una scrittura tocca un movimento più vecchio di questa data, gli altri telefoni devono
   * ricalcolare i totali dei movimenti fuori finestra (si incrementa settings/ledger).
   * Un mese di margine copre telefoni con la finestra spostata di un mese.
   */
  ledgerThreshold(today, months) {
    const p = Dates.parts(today);
    const s = Dates.addMonths(p.y, p.m, -((months || LIVE_MONTHS) - 1));
    return Dates.iso(s.y, s.m, 1);
  },
  needsLedgerBump(dates, today, months) {
    const th = Calc.ledgerThreshold(today, months);
    return dates.some(d => typeof d === 'string' && d < th);
  },

  /* ---------------- Validazione ---------------- */
  validateTx(state, draft, today, opts) {
    const o = opts || {};
    const errors = [];
    const a = draft.amountCents;
    if (!Number.isInteger(a) || a <= 0) errors.push({ field: 'amount', msg: 'Scrivi un importo maggiore di zero.' });
    else if (a > MAX_CENTS) errors.push({ field: 'amount', msg: 'Importo troppo alto: massimo 999.999,99 €.' });
    if (!Dates.isValid(draft.date)) errors.push({ field: 'date', msg: 'Data non valida.' });
    else if (draft.date > today) errors.push({ field: 'date', msg: 'La data non può essere nel futuro.' });
    const orig = o.original || null;
    const usable = (c, prevId) => c && (!c.archived || c.id === prevId);
    if (draft.type === 'transfer') {
      const f = Calc.card(state, draft.fromCardId), to = Calc.card(state, draft.toCardId);
      if (!usable(f, orig && orig.fromCardId) || !usable(to, orig && orig.toCardId)) errors.push({ field: 'card', msg: 'Scegli le due carte del giroconto.' });
      else if (f.id === to.id) errors.push({ field: 'card', msg: 'Scegli due carte diverse.' });
    } else if (draft.type === 'expense' || draft.type === 'income') {
      const c = Calc.card(state, draft.cardId);
      if (!usable(c, orig && orig.cardId)) errors.push({ field: 'card', msg: 'Scegli una carta.' });
      else if (o.uid && (c.shared ? !Calc.isCashCard(c) : c.ownerUid !== o.uid)) errors.push({ field: 'card', msg: 'Puoi registrare spese e ricariche solo sulle tue carte o sui Contanti di casa.' });
      const cat = Calc.category(state, draft.categoryId);
      if (!cat) errors.push({ field: 'category', msg: 'Scegli una categoria.' });
      else if (cat.kind !== draft.type) errors.push({ field: 'category', msg: 'Categoria non adatta.' });
    } else errors.push({ field: 'type', msg: 'Tipo di movimento non valido.' });
    if (draft.note && draft.note.length > 80) errors.push({ field: 'note', msg: 'Nota troppo lunga (max 80 caratteri).' });
    else if (Calc.looksSensitive(draft.note)) errors.push({ field: 'note', msg: 'Non scrivere numeri di carta o IBAN nella nota.' });
    return errors;
  },
  /** true se il testo sembra contenere un numero di carta completo o un IBAN (da non salvare mai). */
  looksSensitive(text) {
    const s = String(text || '');
    const runs = s.match(/\d[\d .-]{10,}\d/g) || []; // es. 4111 1111 1111 1111
    if (runs.some(r => r.replace(/\D/g, '').length >= 12)) return true;
    const compact = s.replace(/[\s.-]/g, '');
    return /[A-Z]{2}\d{2}[A-Z0-9]{11,30}/i.test(compact) && (compact.match(/\d/g) || []).length >= 10; // IBAN
  },
  /** Solo le ultime 4 cifre: mai numeri completi. */
  sanitizeLast4(input) {
    const digits = String(input || '').replace(/\D/g, '');
    return { value: digits.slice(-4), trimmed: digits.length > 4 };
  }
};
