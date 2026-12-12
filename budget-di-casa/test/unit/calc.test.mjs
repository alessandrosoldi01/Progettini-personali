import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Calc } from '../../src/core/calc.js';
import { createCycle } from '../../src/core/cycle.js';
import { Dates } from '../../src/core/dates.js';
import { baseState, E, I, T, UID_A, UID_G } from './fixtures.mjs';

const cy27 = createCycle(27);
const cy1 = createCycle(1);

test('saldo carta = iniziale + entrate + giroconti in entrata − spese − giroconti in uscita', () => {
  const card = { id: 'A', initialCents: 10000 }, other = { id: 'B', initialCents: 0 };
  const txs = [
    E('2026-12-05', 'A', 'casa', 3250),
    I('2026-12-06', 'A', 'stipendio', 5000),
    T('2026-12-07', 'B', 'A', 2000),
    T('2026-12-08', 'A', 'B', 1000)
  ];
  assert.equal(Calc.cardBalance(card, txs), 12750);
  assert.equal(Calc.cardBalance(other, txs), -1000);
  assert.equal(Calc.sumExpenses(txs, '2026-12-01', '2026-12-31'), 3250, 'il giroconto non è una spesa');
  assert.equal(Calc.sumIncome(txs, '2026-12-01', '2026-12-31'), 5000);
});

test('saldo con movimenti fuori finestra (preSums) e totale famiglia invariato dai giroconti', () => {
  const old = [E('2026-01-10', 'a-intesa', 'casa', 10000), T('2026-02-01', 'a-intesa', 'g-carta', 5000), I('2026-03-01', 'g-carta', 'stipendio', 700)];
  const pre = Calc.preSumsFrom(old);
  assert.deepEqual(pre, { 'a-intesa': -15000, 'g-carta': 5700 });
  const live = [E('2026-12-01', 'a-intesa', 'alimentari', 3250), T('2026-12-02', 'a-intesa', 'g-carta', 2500)];
  const st = baseState(live, { preSums: pre });
  const b = Calc.balances(st);
  assert.equal(b['a-intesa'], 50000 - 15000 - 3250 - 2500);
  assert.equal(b['g-carta'], 40000 + 5700 + 2500);
  // stessi movimenti tutti "in diretta" => stesso risultato
  const all = baseState(old.concat(live));
  assert.deepEqual(Calc.balances(all), b);
  // le carte archiviate non contano nei totali
  assert.equal(Calc.familyTotal(st), b['a-intesa'] + b['a-revolut'] + b['g-carta']);
  const before = Calc.familyTotal(baseState([]));
  const withTransfer = Calc.familyTotal(baseState([T('2026-12-02', 'a-intesa', 'g-carta', 9999)]));
  assert.equal(withTransfer, before);
  assert.equal(Calc.personTotal(st, 'ale'), b['a-intesa'] + b['a-revolut']);
});

test('stesso periodo (mese di calendario): dic 1-11 contro nov 1-11', () => {
  const sp = [
    E('2026-12-05', 'a-intesa', 'casa', 1000), E('2026-12-12', 'a-intesa', 'casa', 777),
    E('2026-11-11', 'a-intesa', 'casa', 500), E('2026-11-12', 'a-intesa', 'casa', 9999),
    T('2026-12-02', 'a-intesa', 'g-carta', 400)
  ];
  const c = Calc.samePeriod(sp, '2026-12-11', cy1);
  assert.equal(c.current, 1000);
  assert.equal(c.previous, 500);
  assert.equal(c.pct, 100);
  assert.equal(c.direction, 'up');
  assert.equal(c.prevMonthName, 'novembre');
  assert.equal(c.prev.to, '2026-11-11');
  const c2 = Calc.samePeriod([E('2026-02-28', 'a', 'casa', 100)], '2026-03-31', cy1);
  assert.equal(c2.prev.to, '2026-02-28', '31 marzo -> fine febbraio');
  assert.equal(c2.previous, 100);
  const c3 = Calc.samePeriod([E('2025-12-03', 'a', 'casa', 100)], '2026-01-05', cy1);
  assert.equal(c3.previous, 100);
  assert.equal(c3.prevMonthName, 'dicembre');
  assert.equal(c3.prevYear, 2025);
});

test('stesso periodo con mese di budget dal 27, a cavallo d’anno', () => {
  const txs = [
    E('2026-12-27', 'a', 'casa', 1000), E('2027-01-05', 'a', 'casa', 500), E('2027-01-06', 'a', 'casa', 99999),
    E('2026-11-27', 'a', 'casa', 300), E('2026-12-06', 'a', 'casa', 200), E('2026-12-07', 'a', 'casa', 88888),
    E('2026-12-26', 'a', 'casa', 4)
  ];
  const c = Calc.samePeriod(txs, '2027-01-05', cy27);
  assert.deepEqual(c.cur, { from: '2026-12-27', to: '2027-01-05' });
  assert.deepEqual(c.prev, { from: '2026-11-27', to: '2026-12-06' });
  assert.equal(c.current, 1500);
  assert.equal(c.previous, 500);
  assert.equal(c.monthName, 'gennaio');
  assert.equal(c.prevMonthName, 'dicembre');
  assert.equal(c.year, 2027);
  assert.equal(c.prevYear, 2026);
  assert.equal(c.pct, 200);
});

test('stesso periodo dal 27: il mese prima più corto (febbraio) viene troncato', () => {
  // "Aprile 2027" = 27 mar -> 26 apr (31 giorni); "Marzo 2027" = 27 feb -> 26 mar (28 giorni)
  const c = Calc.samePeriod([E('2027-03-26', 'a', 'casa', 700), E('2027-03-27', 'a', 'casa', 1)], '2027-04-26', cy27);
  assert.deepEqual(c.prev, { from: '2027-02-27', to: '2027-03-26' });
  assert.equal(c.previous, 700);
  assert.equal(c.current, 1);
  // primo giorno del mese di budget: confronto con il primo giorno del mese prima
  const d = Calc.samePeriod([E('2027-01-27', 'a', 'casa', 10), E('2026-12-27', 'a', 'casa', 20), E('2026-12-28', 'a', 'casa', 40)], '2027-01-27', cy27);
  assert.deepEqual(d.cur, { from: '2027-01-27', to: '2027-01-27' });
  assert.deepEqual(d.prev, { from: '2026-12-27', to: '2026-12-27' });
  assert.equal(d.current, 10);
  assert.equal(d.previous, 20);
  assert.equal(d.direction, 'down');
  assert.equal(d.pct, -50);
});

test('confronto per un mese passato: mese intero contro mese intero', () => {
  const txs = [E('2026-11-30', 'a', 'casa', 100), E('2026-12-26', 'a', 'casa', 50), E('2026-11-26', 'a', 'casa', 400)];
  const c = Calc.monthCompare(txs, { y: 2026, m: 12 }, '2027-01-10', cy27);
  assert.equal(c.partial, false);
  assert.deepEqual(c.cur, { from: '2026-11-27', to: '2026-12-26' });
  assert.equal(c.current, 150);
  assert.equal(c.previous, 400);
  const now = Calc.monthCompare(txs, { y: 2027, m: 1 }, '2027-01-10', cy27);
  assert.equal(now.partial, true);
});

test('budget: livelli ok / attenzione 80% / superato 100%', () => {
  assert.equal(Calc.budgetStatus(150000, 180000).level, 'warn');
  assert.equal(Calc.budgetStatus(180001, 180000).level, 'over');
  assert.equal(Calc.budgetStatus(180000, 180000).level, 'over');
  assert.equal(Calc.budgetStatus(143999, 180000).level, 'ok');
  assert.equal(Calc.budgetStatus(144000, 180000).level, 'warn');
  assert.equal(Calc.budgetStatus(10, 0), null);
  assert.equal(Calc.budgetStatus(100, 1000).remaining, 900);
});

test('spese per categoria, ultimi mesi (dal 27) e ripartizione per persona', () => {
  const st = baseState([
    E('2026-12-27', 'a-intesa', 'alimentari', 3000), E('2027-01-02', 'g-carta', 'alimentari', 1000),
    E('2027-01-03', 'g-carta', 'svago', 500), T('2027-01-03', 'a-intesa', 'g-carta', 5000),
    E('2026-12-26', 'a-intesa', 'casa', 70000), E('2026-07-01', 'a-intesa', 'casa', 1)
  ]);
  const r = cy27.range(2027, 1);
  const cats = Calc.byCategory(st, st.transactions, r.from, r.to);
  assert.deepEqual(cats.map(c => [c.categoryId, c.cents]), [['alimentari', 4000], ['svago', 500]]);
  const months = Calc.lastMonths(st.transactions, { y: 2027, m: 1 }, 6, cy27);
  assert.deepEqual(months.map(m => m.label), ['ago', 'set', 'ott', 'nov', 'dic', 'gen']);
  assert.equal(months[5].cents, 4500);
  assert.equal(months[4].cents, 70000);
  assert.equal(months[0].name, 'agosto 2026');
  assert.ok(months[5].current);
  const split = Calc.splitByPerson(st, st.transactions, r.from, r.to);
  assert.deepEqual(split.map(p => [p.personId, p.cents]), [['ale', 3000], ['giu', 1500]]);
  assert.equal(Math.round(split[0].pct), 67);
});

test('filtri: persona, carta, categoria, giroconti, ricerca e periodo relativo al mese scelto', () => {
  const st = baseState([
    E('2027-01-02', 'a-intesa', 'alimentari', 1000, 'Esselunga'),
    E('2027-01-03', 'g-carta', 'alimentari', 2000, 'Coop'),
    T('2027-01-04', 'a-intesa', 'g-carta', 500, 'Spese di casa'),
    E('2026-12-20', 'g-carta', 'svago', 300, 'Cinema'),
    E('2026-11-01', 'a-revolut', 'ristoranti', 900, 'Pizzéria')
  ]);
  const today = '2027-01-05';
  const f = over => Object.assign(Calc.defaultFilters(), over);
  const ids = list => list.map(t => t.note);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({}), today, cy27)), ['Spese di casa', 'Coop', 'Esselunga']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'prev' }), today, cy27)), ['Cinema']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'all', person: 'giu' }), today, cy27)), ['Spese di casa', 'Coop', 'Cinema']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'all', cardId: 'a-intesa' }), today, cy27)), ['Spese di casa', 'Esselunga']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'all', categoryId: '__transfer' }), today, cy27)), ['Spese di casa']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'all', categoryId: 'alimentari' }), today, cy27)), ['Coop', 'Esselunga']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'all', q: 'PIZZERIA' }), today, cy27)), ['Pizzéria'], 'ricerca senza accenti/maiuscole');
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'all', q: 'revolut' }), today, cy27)), ['Pizzéria'], 'ricerca per nome carta');
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: '30d' }), today, cy27)), ['Spese di casa', 'Coop', 'Esselunga', 'Cinema']);
  // mese selezionato in Insight: "Dicembre 2026" -> 27 nov .. 26 dic
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({}), today, cy27, { y: 2026, m: 12 })), ['Cinema']);
  assert.deepEqual(ids(Calc.filterTxs(st, st.transactions, f({ period: 'prev' }), today, cy27, { y: 2026, m: 12 })), ['Pizzéria']);
});

test('raggruppamento per giorno con Oggi/Ieri e ordinamento stabile', () => {
  const a = E('2027-01-05', 'a', 'casa', 1); const b = E('2027-01-05', 'a', 'casa', 2); const c = E('2027-01-04', 'a', 'casa', 3);
  const g = Calc.groupByDay([c, a, b], '2027-01-05');
  assert.deepEqual(g.map(x => x.label), ['Oggi', 'Ieri']);
  assert.deepEqual(g[0].items.map(t => t.amountCents), [2, 1], 'più recente prima');
});

test('ricorrenti: da confermare finché non gestite nel mese di budget', () => {
  const st = baseState([], {
    recurring: [
      { id: 'r1', description: 'Affitto', cardId: 'a-intesa', categoryId: 'casa', amountCents: 75000, day: 1, active: true, handled: { '2027-01': { s: 'confirmed', tx: 't9' } } },
      { id: 'r2', description: 'Internet', cardId: 'a-intesa', categoryId: 'bollette', amountCents: 2990, day: 5, active: true, handled: {} },
      { id: 'r3', description: 'Palestra', cardId: 'g-carta', categoryId: 'svago', amountCents: 4000, day: 10, active: true, handled: {} },
      { id: 'r4', description: 'Spenta', cardId: 'a-intesa', categoryId: 'svago', amountCents: 100, day: 2, active: false, handled: {} },
      { id: 'r5', description: 'Carta archiviata', cardId: 'g-old', categoryId: 'svago', amountCents: 100, day: 2, active: true, handled: {} }
    ]
  });
  assert.deepEqual(Calc.pendingRecurring(st, '2027-01-05', 'ale', cy27).map(r => r.id), ['r2']);
  assert.deepEqual(Calc.pendingRecurring(st, '2027-01-05', 'giu', cy27).map(r => r.id), ['r3']);
  // dal 27 gennaio parte "Febbraio": l'affitto torna da confermare
  assert.deepEqual(Calc.pendingRecurring(st, '2027-01-27', 'ale', cy27).map(r => r.id), ['r1', 'r2']);
  assert.equal(Calc.recurringKeyOfTx(st.recurring[0], 't9'), '2027-01');
  // date previste dentro il mese di budget (27 dic -> 26 gen)
  const rec = d => ({ day: d });
  assert.equal(Calc.recurringDueDate(rec(1), '2026-12-28', cy27), '2027-01-01');
  assert.equal(Calc.recurringDueDate(rec(28), '2026-12-28', cy27), '2026-12-28');
  assert.equal(Calc.recurringDueDate(rec(26), '2026-12-28', cy27), '2027-01-26');
  assert.equal(Calc.recurringDate(rec(26), '2026-12-28', cy27), '2026-12-28', 'mai nel futuro');
  assert.equal(Calc.recurringDueDate(rec(31), '2027-02-10', cy27), '2027-01-31');
  assert.equal(Calc.recurringDueDate(rec(30), '2027-03-10', cy27), '2027-02-28', 'febbraio: ultimo giorno');
});

test('finestra in diretta e soglia per lo storico', () => {
  assert.equal(Calc.windowStart('2026-12-11'), '2026-06-01');
  assert.equal(Calc.windowStart('2027-01-31'), '2026-07-01');
  assert.equal(Calc.ledgerThreshold('2026-12-11'), '2026-07-01');
  assert.ok(Calc.needsLedgerBump(['2026-06-30'], '2026-12-11'));
  assert.ok(Calc.needsLedgerBump(['2026-12-01', '2026-01-01'], '2026-12-11'));
  assert.ok(!Calc.needsLedgerBump(['2026-07-01', '2026-12-11'], '2026-12-11'));
  // la finestra copre sempre i 6 mesi di budget del grafico, anche con inizio il 27
  for (const start of [1, 15, 27, 28]) {
    const cy = createCycle(start);
    for (const today of ['2026-12-11', '2026-12-27', '2027-01-26', '2027-03-01', '2027-02-28']) {
      const l = cy.label(today);
      const o = Dates.addMonths(l.y, l.m, -5);
      assert.ok(Calc.windowStart(today) <= cy.range(o.y, o.m).from, start + ' ' + today);
    }
  }
});

test('validazione movimenti', () => {
  const st = baseState([]);
  const v = (d, o) => Calc.validateTx(st, d, '2026-12-11', Object.assign({ uid: UID_A }, o || {})).map(e => e.field);
  assert.deepEqual(v({ type: 'transfer', amountCents: 100, fromCardId: 'a-intesa', toCardId: 'a-intesa', date: '2026-12-11' }), ['card']);
  assert.deepEqual(v({ type: 'transfer', amountCents: 100, fromCardId: 'a-intesa', toCardId: 'g-carta', date: '2026-12-11' }), []);
  assert.deepEqual(v({ type: 'expense', amountCents: 0, cardId: 'a-intesa', categoryId: null, date: '2026-12-31' }), ['amount', 'date', 'category']);
  assert.deepEqual(v({ type: 'expense', amountCents: 100, cardId: 'g-carta', categoryId: 'casa', date: '2026-12-11' }), ['card'], 'solo sulle proprie carte');
  assert.deepEqual(v({ type: 'expense', amountCents: 100, cardId: 'a-intesa', categoryId: 'stipendio', date: '2026-12-11' }), ['category']);
  assert.deepEqual(v({ type: 'income', amountCents: 100, cardId: 'a-intesa', categoryId: 'stipendio', date: '2026-12-11', note: 'IBAN IT60X0542811101000000123456' }), ['note']);
  assert.deepEqual(v({ type: 'expense', amountCents: 100000000, cardId: 'a-intesa', categoryId: 'casa', date: '2026-12-11' }), ['amount']);
  assert.deepEqual(v({ type: 'expense', amountCents: 100, cardId: 'g-old', categoryId: 'casa', date: '2026-12-11' }, { uid: UID_G }), ['card'], 'carta archiviata');
  assert.deepEqual(v({ type: 'expense', amountCents: 100, cardId: 'g-old', categoryId: 'casa', date: '2026-12-11' }, { uid: UID_G, original: { cardId: 'g-old' } }), [], 'modifica su carta già archiviata');
});

test('dati sensibili: numeri di carta, IBAN, ultime 4 cifre', () => {
  assert.ok(Calc.looksSensitive('carta 4111 1111 1111 1111'));
  assert.ok(Calc.looksSensitive('4111-1111-1111-1111'));
  assert.ok(Calc.looksSensitive('IT60 X054 2811 1010 0000 0123 456'));
  assert.ok(!Calc.looksSensitive('Spesa del 12/12/2026 da 45,90'));
  assert.ok(!Calc.looksSensitive('Bolletta 2026'));
  assert.deepEqual(Calc.sanitizeLast4('4111 1111 1111 1234'), { value: '1234', trimmed: true });
  assert.deepEqual(Calc.sanitizeLast4('12a3'), { value: '123', trimmed: false });
});

test('permessi: si modificano solo le proprie carte e le proprie transazioni', () => {
  const st = baseState([]);
  assert.ok(Calc.canEditCard(Calc.card(st, 'a-intesa'), UID_A));
  assert.ok(!Calc.canEditCard(Calc.card(st, 'g-carta'), UID_A));
  assert.ok(Calc.canEditTx({ createdBy: UID_G }, UID_G));
  assert.ok(!Calc.canEditTx({ createdBy: UID_G }, UID_A));
  assert.ok(!Calc.canEditTx({ createdBy: '' }, ''));
  const t = T('2026-12-01', 'a-intesa', 'g-carta', 100, '', UID_A);
  assert.deepEqual(Calc.txPersons(st, t), ['ale', 'giu'], 'il giroconto compare nella cronologia di entrambi');
  assert.equal(Calc.txOwner(st, t), 'ale');
  assert.equal(Calc.txAuthor(st, E('2026-12-01', 'g-carta', 'casa', 1, '', UID_G)), 'giu');
});

/* ---------------- Mesi con inizio personalizzato ---------------- */
const cyT = createCycle(27, { '2027-01': '2026-12-18' }); // tredicesima: Gennaio dal 18 dic

test('mese personalizzato: totali, stesso periodo, ultimi mesi e filtri usano i confini effettivi', () => {
  const txs = [
    E('2026-12-10', 'a-intesa', 'casa', 1000),    // Dicembre (in entrambi i casi)
    E('2026-12-20', 'a-intesa', 'alimentari', 2000), // Dicembre di solito, Gennaio con la tredicesima
    E('2027-01-10', 'a-intesa', 'casa', 4000),    // Gennaio
    E('2027-01-27', 'a-intesa', 'casa', 8000)     // Febbraio
  ];
  const st = baseState(txs);
  const sum = (cy, y, m) => { const r = cy.range(y, m); return Calc.sumExpenses(txs, r.from, r.to); };
  assert.equal(sum(cy27, 2026, 12), 3000);
  assert.equal(sum(cy27, 2027, 1), 4000);
  assert.equal(sum(cyT, 2026, 12), 1000);
  assert.equal(sum(cyT, 2027, 1), 6000);
  assert.equal(sum(cyT, 2027, 2), 8000);
  // stesso periodo: il 20 dic siamo al 3° giorno di Gennaio, contro i primi 3 giorni di Dicembre (27-29 nov)
  const sp = Calc.samePeriod(txs, '2026-12-20', cyT);
  assert.equal(sp.month, 1);
  assert.deepEqual(sp.cur, { from: '2026-12-18', to: '2026-12-20' });
  assert.deepEqual(sp.prev, { from: '2026-11-27', to: '2026-11-29' });
  assert.equal(sp.current, 2000);
  // il mese prima (Dicembre accorciato a 21 giorni) viene troncato alla sua fine
  const late = Calc.samePeriod(txs, '2027-01-26', cyT);
  assert.deepEqual(late.prev, { from: '2026-11-27', to: '2026-12-17' });
  const mc = Calc.monthCompare(txs, { y: 2027, m: 1 }, '2027-02-10', cyT);
  assert.deepEqual([mc.current, mc.previous], [6000, 1000]);
  assert.deepEqual(Calc.lastMonths(txs, { y: 2027, m: 2 }, 3, cyT).map(m => m.cents), [1000, 6000, 8000]);
  const f = Object.assign(Calc.defaultFilters(), { period: 'month' });
  assert.deepEqual(Calc.filterTxs(st, txs, f, '2026-12-20', cyT).map(t => t.date), ['2027-01-10', '2026-12-20']);
  assert.deepEqual(Calc.filterTxs(st, txs, Object.assign({}, f, { period: 'prev' }), '2026-12-20', cyT).map(t => t.date), ['2026-12-10']);
  assert.deepEqual(Calc.periodRange('month', '2026-12-20', cyT), { from: '2026-12-18', to: '2027-01-26' });
});

test('mese personalizzato: ricorrenti per il mese giusto e data prevista sempre dentro il periodo', () => {
  const st = baseState([], {
    recurring: [{ id: 'r1', description: 'Affitto', cardId: 'a-intesa', categoryId: 'casa', amountCents: 75000, day: 20, active: true, handled: { '2026-12': { s: 'confirmed', tx: 't1' } } }]
  });
  // il 19 dicembre con la tredicesima siamo già in Gennaio: l'affitto di Gennaio è da confermare
  assert.deepEqual(Calc.pendingRecurring(st, '2026-12-19', 'ale', cy27).map(r => r.id), []);
  assert.deepEqual(Calc.pendingRecurring(st, '2026-12-19', 'ale', cyT).map(r => r.id), ['r1']);
  const rec = d => ({ day: d });
  assert.equal(Calc.recurringDueDate(rec(20), '2026-12-19', cyT), '2026-12-20', 'primo 20 nel periodo 18 dic - 26 gen');
  assert.equal(Calc.recurringDueDate(rec(5), '2026-12-19', cyT), '2027-01-05');
  // Dicembre accorciato (27 nov - 17 dic): il 20 non c'è, si usa l'ultimo giorno del mese
  assert.equal(Calc.recurringDueDate(rec(20), '2026-12-01', cyT), '2026-12-17');
  assert.equal(Calc.recurringDueDate(rec(28), '2026-12-01', cyT), '2026-11-28');
  // un mese lungo tre mesi di calendario: la prima occorrenza
  const long = createCycle(27, { '2027-01': '2026-11-28' });
  assert.equal(Calc.recurringDueDate(rec(15), '2026-12-01', long), '2026-12-15');
  for (const today of ['2026-11-30', '2026-12-17', '2027-01-26']) {
    for (let d = 1; d <= 31; d++) {
      const c = cyT.label(today), r = cyT.range(c.y, c.m), due = Calc.recurringDueDate(rec(d), today, cyT);
      assert.ok(due >= r.from && due <= r.to, today + ' giorno ' + d + ' -> ' + due);
    }
  }
});

test('finestra in diretta con i mesi personalizzati: copre sempre i 6 mesi di budget', () => {
  // senza ciclo o senza mesi personalizzati: identica a prima
  assert.equal(Calc.windowStart('2026-12-11', undefined, cy27), '2026-06-01');
  assert.equal(Calc.windowStart('2026-12-11', undefined, cyT), '2026-06-01');
  // Giugno dal 10 maggio e Luglio dal 20 maggio: la finestra va indietro al 1° maggio
  const far = createCycle(27, { '2026-06': '2026-05-10', '2026-07': '2026-05-20' });
  assert.equal(far.isCustom(2026, 7), true);
  assert.equal(Calc.windowStart('2026-12-11', undefined, far), '2026-05-01');
  // il mese personalizzato fuori dai 6 mesi non conta
  assert.equal(Calc.windowStart('2027-02-11', undefined, far), '2026-08-01');
  // la soglia per lo storico resta più avanti di ogni finestra (le modifiche ai movimenti vecchi avvisano l'altro telefono)
  assert.ok(Calc.ledgerThreshold('2026-12-11') > Calc.windowStart('2026-12-11', undefined, far));
  let seed = 3;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 200; run++) {
    const today = Dates.addDays('2026-12-11', rnd(90));
    const ov = {};
    for (let k = 0; k < 4; k++) {
      const mm = Dates.addMonths(2026, 12, -rnd(7));
      ov[mm.y + '-' + String(mm.m).padStart(2, '0')] = Dates.addDays(Dates.iso(mm.y, mm.m, 1), -rnd(80));
    }
    const cy = createCycle(27, ov);
    const l = cy.label(today), o = Dates.addMonths(l.y, l.m, -5);
    const ws = Calc.windowStart(today, undefined, cy);
    assert.ok(ws <= cy.range(o.y, o.m).from, JSON.stringify(ov) + ' ' + today);
    assert.ok(ws <= Calc.windowStart(today), 'mai dopo la finestra normale');
    assert.ok(Calc.ledgerThreshold(today) > ws);
  }
});
