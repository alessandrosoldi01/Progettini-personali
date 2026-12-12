import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCycle, normalizeStart } from '../../src/core/cycle.js';

test('mese di budget dal 27: il periodo 27 dic -> 26 gen si chiama Gennaio', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.label('2026-12-26'), { y: 2026, m: 12 });
  assert.deepEqual(cy.label('2026-12-27'), { y: 2027, m: 1 });
  assert.deepEqual(cy.label('2027-01-26'), { y: 2027, m: 1 });
  assert.deepEqual(cy.label('2027-01-27'), { y: 2027, m: 2 });
  assert.equal(cy.key('2026-12-31'), '2027-01');
  assert.deepEqual(cy.range(2027, 1), { from: '2026-12-27', to: '2027-01-26' });
  assert.equal(cy.text(2027, 1), 'dal 27 dic al 26 gen');
  assert.equal(cy.name(2027, 1), 'Gennaio 2027');
});

test('mese di budget a cavallo d’anno', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.range(2026, 12), { from: '2026-11-27', to: '2026-12-26' });
  assert.deepEqual(cy.label('2026-12-31'), { y: 2027, m: 1 });
  assert.deepEqual(cy.label('2027-01-01'), { y: 2027, m: 1 });
  // 1° gennaio: ancora "Gennaio" (iniziato il 27 dicembre dell'anno prima)
  assert.equal(cy.key('2027-01-01'), '2027-01');
});

test('mese di budget e febbraio (anni normali e bisestili)', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.range(2027, 2), { from: '2027-01-27', to: '2027-02-26' });
  assert.deepEqual(cy.range(2027, 3), { from: '2027-02-27', to: '2027-03-26' });
  assert.deepEqual(cy.label('2027-02-28'), { y: 2027, m: 3 });
  assert.deepEqual(cy.range(2028, 3), { from: '2028-02-27', to: '2028-03-26' });
  assert.deepEqual(cy.label('2028-02-29'), { y: 2028, m: 3 });
  const c28 = createCycle(28);
  assert.deepEqual(c28.range(2027, 3), { from: '2027-02-28', to: '2027-03-27' });
  assert.deepEqual(c28.label('2027-02-27'), { y: 2027, m: 2 });
  assert.deepEqual(c28.label('2028-02-29'), { y: 2028, m: 3 });
});

test('giorno di inizio 1 = mese di calendario; testo con apostrofo per 8 e 11', () => {
  const cy = createCycle(1);
  assert.deepEqual(cy.label('2026-12-31'), { y: 2026, m: 12 });
  assert.deepEqual(cy.range(2027, 2), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(cy.range(2028, 2), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(createCycle(12).text(2027, 1), 'dal 12 dic all’11 gen');
  assert.equal(createCycle(8).text(2027, 1), 'dall’8 dic al 7 gen');
  assert.equal(createCycle(9).text(2027, 1), 'dal 9 dic all’8 gen');
});

test('normalizeStart: valori non validi tornano a 27', () => {
  assert.equal(normalizeStart(27), 27);
  assert.equal(normalizeStart('5'), 5);
  assert.equal(normalizeStart(0), 27);
  assert.equal(normalizeStart(29), 27);
  assert.equal(normalizeStart('abc'), 27);
  assert.equal(normalizeStart(undefined), 27);
  assert.equal(createCycle().start, 27);
});

/* ---------------- Mesi con inizio personalizzato ---------------- */
import { cleanOverrides } from '../../src/core/cycle.js';
import { Dates } from '../../src/core/dates.js';

// controlla che i mesi da `from` per `n` mesi siano consecutivi: nessun buco, nessuna sovrapposizione,
// e che label() di ogni giorno dia proprio il mese che lo contiene
function assertContiguous(cy, from, n, msg) {
  let prev = null;
  for (let k = 0; k < n; k++) {
    const mm = Dates.addMonths(from.y, from.m, k);
    const r = cy.range(mm.y, mm.m);
    assert.ok(r.from <= r.to, (msg || '') + ' mese vuoto ' + mm.y + '-' + mm.m);
    assert.equal(r.from, cy.startOf(mm.y, mm.m));
    if (prev) assert.equal(r.from, Dates.addDays(prev.to, 1), (msg || '') + ' buco o sovrapposizione prima di ' + mm.y + '-' + mm.m);
    for (let d = r.from; d <= r.to; d = Dates.addDays(d, 1)) assert.deepEqual(cy.label(d), mm, (msg || '') + ' ' + d);
    prev = r;
  }
}

test('senza mesi personalizzati tutto resta come prima (anche con mappa vuota o non valida)', () => {
  for (const start of [1, 2, 8, 15, 27, 28]) {
    const base = createCycle(start);
    for (const ov of [undefined, null, {}, [], 'x', 42, { '2027-1': '2026-12-18' }, { '2027-01': 'ieri' }, { '2027-13': '2026-12-18' }, { '2027-01': '2026-02-30' }, { '2027-01': 20261218 }]) {
      const cy = createCycle(start, ov);
      assert.equal(cy.start, start);
      assert.deepEqual(cy.customMonths(), []);
      for (let k = -14; k <= 14; k++) {
        const mm = Dates.addMonths(2027, 1, k);
        assert.deepEqual(cy.range(mm.y, mm.m), base.range(mm.y, mm.m), start + ' ' + JSON.stringify(ov) + ' ' + mm.y + '-' + mm.m);
        assert.equal(cy.text(mm.y, mm.m), base.text(mm.y, mm.m));
        assert.equal(cy.isCustom(mm.y, mm.m), false);
      }
      for (let d = '2026-01-01'; d <= '2028-03-31'; d = Dates.addDays(d, 7)) assert.deepEqual(cy.label(d), base.label(d));
    }
  }
});

test('tredicesima: Gennaio parte il 18 dic, Dicembre si accorcia, Febbraio resta normale', () => {
  const cy = createCycle(27, { '2027-01': '2026-12-18' });
  assert.deepEqual(cy.range(2027, 1), { from: '2026-12-18', to: '2027-01-26' });
  assert.equal(cy.text(2027, 1), 'dal 18 dic al 26 gen');
  assert.deepEqual(cy.range(2026, 12), { from: '2026-11-27', to: '2026-12-17' });
  assert.equal(cy.text(2026, 12), 'dal 27 nov al 17 dic');
  assert.deepEqual(cy.range(2027, 2), { from: '2027-01-27', to: '2027-02-26' });
  assert.deepEqual(cy.range(2026, 11), { from: '2026-10-27', to: '2026-11-26' });
  // una spesa del 20 dicembre passa da Dicembre a Gennaio (la data resta la stessa)
  assert.deepEqual(createCycle(27).label('2026-12-20'), { y: 2026, m: 12 });
  assert.deepEqual(cy.label('2026-12-20'), { y: 2027, m: 1 });
  assert.equal(cy.key('2026-12-17'), '2026-12');
  assert.equal(cy.key('2026-12-18'), '2027-01');
  assert.equal(cy.key('2027-01-26'), '2027-01');
  assert.equal(cy.key('2027-01-27'), '2027-02');
  assert.equal(cy.isCustom(2027, 1), true);
  assert.equal(cy.isCustom(2026, 12), false, 'il mese prima si accorcia ma non è personalizzato');
  assert.equal(cy.startOf(2027, 1), '2026-12-18');
  assert.equal(cy.defaultStartOf(2027, 1), '2026-12-27');
  assert.equal(cy.savedOf(2027, 1), '2026-12-18');
  assert.equal(cy.savedOf(2027, 2), null);
  assert.deepEqual(cy.customMonths(), [{ y: 2027, m: 1, key: '2027-01', date: '2026-12-18', status: 'custom' }]);
  assertContiguous(cy, { y: 2026, m: 6 }, 14, 'tredicesima');
});

test('più mesi personalizzati, anche vicini, e a cavallo d’anno', () => {
  const cy = createCycle(27, { '2026-12': '2026-11-20', '2027-01': '2026-12-18', '2027-03': '2027-02-15' });
  assert.deepEqual(cy.range(2026, 11), { from: '2026-10-27', to: '2026-11-19' });
  assert.deepEqual(cy.range(2026, 12), { from: '2026-11-20', to: '2026-12-17' });
  assert.deepEqual(cy.range(2027, 1), { from: '2026-12-18', to: '2027-01-26' });
  assert.deepEqual(cy.range(2027, 2), { from: '2027-01-27', to: '2027-02-14' });
  assert.deepEqual(cy.range(2027, 3), { from: '2027-02-15', to: '2027-03-26' });
  assert.deepEqual(cy.customMonths().map(o => o.key), ['2027-03', '2027-01', '2026-12'], 'dal più recente');
  assertContiguous(cy, { y: 2026, m: 8 }, 12, 'più mesi');
  // un mese che parte DOPO il solito (Febbraio dal 3 feb): si allunga il mese prima (Gennaio)
  const late = createCycle(27, { '2027-02': '2027-02-03' });
  assert.deepEqual(late.range(2027, 1), { from: '2026-12-27', to: '2027-02-02' });
  assert.deepEqual(late.range(2027, 2), { from: '2027-02-03', to: '2027-02-26' });
  assert.deepEqual(late.label('2027-01-30'), { y: 2027, m: 1 });
  assertContiguous(late, { y: 2026, m: 10 }, 8, 'più tardi');
  // catena: Dicembre parte il 10 nov e Gennaio il 25 nov (Dicembre dura 15 giorni)
  const chain = createCycle(27, { '2026-12': '2026-11-10', '2027-01': '2026-11-25' });
  assert.deepEqual(chain.range(2026, 12), { from: '2026-11-10', to: '2026-11-24' });
  assert.deepEqual(chain.range(2027, 1), { from: '2026-11-25', to: '2027-01-26' });
  assert.deepEqual(chain.label('2026-12-20'), { y: 2027, m: 1 });
  assertContiguous(chain, { y: 2026, m: 9 }, 8, 'catena');
});

test('febbraio e anni bisestili con un mese personalizzato', () => {
  const cy = createCycle(27, { '2028-03': '2028-02-20' });
  assert.deepEqual(cy.range(2028, 2), { from: '2028-01-27', to: '2028-02-19' });
  assert.deepEqual(cy.range(2028, 3), { from: '2028-02-20', to: '2028-03-26' });
  assert.deepEqual(cy.label('2028-02-29'), { y: 2028, m: 3 });
  const feb = createCycle(27, { '2027-03': '2027-02-28' });
  assert.deepEqual(feb.range(2027, 2), { from: '2027-01-27', to: '2027-02-27' });
  assert.deepEqual(feb.range(2027, 3), { from: '2027-02-28', to: '2027-03-26' });
  assertContiguous(feb, { y: 2026, m: 12 }, 6, 'febbraio');
});

test('intervallo ammesso e controllo di una nuova data', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.allowed(2027, 1), { after: '2026-11-27', before: '2027-01-27', min: '2026-11-28', max: '2027-01-26' });
  let c = cy.check(2027, 1, '2026-12-18');
  assert.equal(c.ok, true);
  assert.equal(c.changed, true);
  assert.equal(c.value, '2026-12-18');
  assert.deepEqual(c.next.range(2026, 12), { from: '2026-11-27', to: '2026-12-17' }, 'anteprima del mese prima');
  assert.deepEqual(c.next.range(2027, 1), { from: '2026-12-18', to: '2027-01-26' });
  // estremi: il giorno dopo l'inizio del mese prima e il giorno prima dell'inizio del mese dopo
  assert.equal(cy.check(2027, 1, '2026-11-28').ok, true);
  assert.equal(cy.check(2027, 1, '2027-01-26').ok, true);
  assert.equal(cy.check(2027, 1, '2026-11-27').reason, 'range');
  assert.equal(cy.check(2027, 1, '2027-01-27').reason, 'range');
  assert.equal(cy.check(2027, 1, '2025-01-01').reason, 'range');
  assert.equal(cy.check(2027, 1, '2027-02-30').reason, 'invalid');
  assert.equal(cy.check(2027, 1, '').reason, 'invalid');
  // scegliere proprio il giorno normale = nessun mese personalizzato
  c = cy.check(2027, 1, '2026-12-27');
  assert.equal(c.ok, true);
  assert.equal(c.changed, false);
  assert.equal(c.value, null);
  // con un vicino personalizzato l'intervallo usa il suo inizio effettivo
  const t = createCycle(27, { '2027-01': '2026-12-18' });
  assert.deepEqual(t.allowed(2026, 12), { after: '2026-10-27', before: '2026-12-18', min: '2026-10-28', max: '2026-12-17' });
  assert.deepEqual(t.allowed(2027, 2), { after: '2026-12-18', before: '2027-02-27', min: '2026-12-19', max: '2027-02-26' });
  assert.equal(t.check(2026, 12, '2026-12-18').reason, 'range', 'Dicembre non può partire quando parte Gennaio');
  assert.equal(t.check(2026, 12, '2026-12-17').ok, true);
  assert.equal(t.check(2027, 1, '2026-12-18').changed, false, 'stessa data: niente da salvare');
});

test('ripristino della regola normale', () => {
  const cy = createCycle(27, { '2027-01': '2026-12-18' });
  const c = cy.check(2027, 1, null);
  assert.equal(c.ok, true);
  assert.equal(c.changed, true);
  assert.equal(c.value, null);
  assert.equal(c.target, '2026-12-27');
  assert.deepEqual(c.next.customMonths(), []);
  assert.deepEqual(c.next.range(2026, 12), { from: '2026-11-27', to: '2026-12-26' });
  assert.deepEqual(cy.withOverride(2027, 1, null).range(2027, 1), { from: '2026-12-27', to: '2027-01-26' });
  // ripristino bloccato: Dicembre parte il 30 dic, quindi Gennaio non può tornare al 27 dic
  const blocked = createCycle(27, { '2026-12': '2026-12-30', '2027-01': '2027-01-05' });
  assert.deepEqual(blocked.customMonths().map(o => o.status), ['custom', 'custom']);
  const b = blocked.check(2027, 1, null);
  assert.equal(b.ok, false);
  assert.equal(b.reason, 'range');
  assert.equal(b.after, '2026-12-30');
  // prima si ripristina Dicembre (sempre possibile qui), poi Gennaio
  assert.equal(blocked.check(2026, 12, null).ok, true);
  // una data uguale alla regola normale salvata per errore si può togliere
  const same = createCycle(27, { '2027-01': '2026-12-27' });
  assert.equal(same.isCustom(2027, 1), false);
  assert.equal(same.customMonths()[0].status, 'same');
  assert.equal(same.check(2027, 1, null).changed, true);
});

test('dati incoerenti (due telefoni quasi insieme): si ignora un mese in modo deterministico', () => {
  // da solo: Gennaio dopo l'inizio di Febbraio -> ignorato
  let cy = createCycle(27, { '2027-01': '2027-01-30' });
  assert.equal(cy.isIgnored(2027, 1), true);
  assert.equal(cy.isCustom(2027, 1), false);
  assert.deepEqual(cy.range(2027, 1), { from: '2026-12-27', to: '2027-01-26' });
  assert.deepEqual(cy.customMonths(), [{ y: 2027, m: 1, key: '2027-01', date: '2027-01-30', status: 'ignored' }]);
  // Alessandro: Gennaio dal 20 gen (valido con Febbraio normale); Giulia: Febbraio dal 10 gen (valido con Gennaio normale)
  cy = createCycle(27, { '2027-01': '2027-01-20', '2027-02': '2027-01-10' });
  assert.equal(cy.isIgnored(2027, 2), true, 'si ignora il mese più recente');
  assert.equal(cy.isCustom(2027, 1), true);
  assert.deepEqual(cy.range(2027, 1), { from: '2027-01-20', to: '2027-01-26' });
  assertContiguous(cy, { y: 2026, m: 11 }, 6, 'incoerenti 1');
  // se togliere il più recente non basta, si ignora l'altro
  cy = createCycle(27, { '2027-01': '2027-01-30', '2027-02': '2027-01-28' });
  assert.equal(cy.isIgnored(2027, 1), true);
  assert.equal(cy.isCustom(2027, 2), true);
  assert.deepEqual(cy.range(2027, 2), { from: '2027-01-28', to: '2027-02-26' });
  assertContiguous(cy, { y: 2026, m: 11 }, 6, 'incoerenti 2');
  // l'ordine delle chiavi non conta: stesso risultato su entrambi i telefoni
  const a = createCycle(27, { '2027-02': '2027-01-10', '2027-01': '2027-01-20' });
  assert.deepEqual(a.customMonths(), createCycle(27, { '2027-01': '2027-01-20', '2027-02': '2027-01-10' }).customMonths());
  // un mese ignorato si può sempre ripristinare; non si può salvare una data che ne riattiverebbe un altro
  const ig = createCycle(27, { '2027-01': '2027-01-20', '2027-02': '2027-01-10' });
  assert.equal(ig.check(2027, 2, null).ok, true);
  const conflict = ig.check(2027, 1, '2027-01-05');
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, 'conflict');
  assert.deepEqual(conflict.others, [{ y: 2027, m: 2 }]);
  // giorno di inizio cambiato dopo: con inizio il 5 "Gennaio dal 18 dic" sta ancora tra 5 dic e 5 gen
  assert.equal(createCycle(5, { '2027-01': '2026-12-18' }).isCustom(2027, 1), true);
  // con inizio il 1 invece "Febbraio dal 18 dic" cadrebbe prima dell'inizio di Gennaio (1 gen): ignorato
  assert.equal(createCycle(1, { '2027-02': '2026-12-18' }).isIgnored(2027, 2), true);
});

test('dati incoerenti casuali: il risultato è sempre una sequenza di mesi senza buchi', () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 300; run++) {
    const start = [1, 10, 27, 28][rnd(4)];
    const ov = {};
    const count = 1 + rnd(6);
    for (let k = 0; k < count; k++) {
      const mm = Dates.addMonths(2027, 1, rnd(8) - 4);
      ov[mm.y + '-' + String(mm.m).padStart(2, '0')] = Dates.addDays('2026-12-15', rnd(150) - 75);
    }
    const cy = createCycle(start, ov);
    assertContiguous(cy, { y: 2026, m: 6 }, 14, 'casuale ' + run + ' ' + start + ' ' + JSON.stringify(ov));
    // stesso risultato con le chiavi in un altro ordine
    const rev = {};
    for (const k of Object.keys(ov).reverse()) rev[k] = ov[k];
    assert.deepEqual(createCycle(start, rev).customMonths(), cy.customMonths());
    // nessun mese applicato fuori dall'ordine e le date ignorate non cambiano il periodo
    for (const o of cy.customMonths()) {
      if (o.status === 'ignored') assert.equal(cy.startOf(o.y, o.m), cy.defaultStartOf(o.y, o.m));
      else assert.equal(cy.startOf(o.y, o.m), o.date);
    }
  }
});

test('una data accettata da check cambia solo quel mese e lascia i mesi in ordine', () => {
  let seed = 11;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 400; run++) {
    const start = [1, 10, 27][rnd(3)];
    let cy = createCycle(start);
    for (let step = 0; step < 6; step++) {
      const mm = Dates.addMonths(2027, 1, rnd(6) - 3);
      const al = cy.allowed(mm.y, mm.m);
      const date = rnd(5) === 0 ? null : Dates.addDays(al.min, rnd(Dates.diffDays(al.min, al.max) + 9) - 4);
      const c = cy.check(mm.y, mm.m, date);
      const inside = date === null || (date >= al.min && date <= al.max);
      if (date !== null) assert.equal(c.ok, inside, 'dentro l’intervallo = accettata ' + date + ' ' + JSON.stringify(al));
      if (!c.ok) continue;
      assert.equal(c.next.startOf(mm.y, mm.m), c.target);
      for (let k = -8; k <= 8; k++) {
        const o = Dates.addMonths(mm.y, mm.m, k);
        if (k !== 0) assert.equal(c.next.startOf(o.y, o.m), cy.startOf(o.y, o.m), 'cambiato solo il mese scelto');
      }
      assert.deepEqual(c.next.customMonths().filter(o => o.status === 'ignored'), []);
      assertContiguous(c.next, Dates.addMonths(mm.y, mm.m, -3), 7, 'dopo check');
      cy = c.next;
    }
  }
});

test('giorno di inizio 1 e altri giorni con mesi personalizzati', () => {
  const c1 = createCycle(1, { '2027-01': '2026-12-18' });
  assert.deepEqual(c1.range(2026, 12), { from: '2026-12-01', to: '2026-12-17' });
  assert.deepEqual(c1.range(2027, 1), { from: '2026-12-18', to: '2027-01-31' });
  assert.deepEqual(c1.range(2027, 2), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(c1.label('2026-12-25'), { y: 2027, m: 1 });
  assert.deepEqual(c1.allowed(2027, 1), { after: '2026-12-01', before: '2027-02-01', min: '2026-12-02', max: '2027-01-31' });
  assertContiguous(c1, { y: 2026, m: 9 }, 8, 'inizio 1');
  const c10 = createCycle(10, { '2027-01': '2026-12-05' });
  assert.deepEqual(c10.range(2026, 12), { from: '2026-11-10', to: '2026-12-04' });
  assert.deepEqual(c10.range(2027, 1), { from: '2026-12-05', to: '2027-01-09' });
  assert.equal(c10.check(2027, 1, null).target, '2026-12-10');
  const c28 = createCycle(28, { '2027-03': '2027-02-26' });
  assert.deepEqual(c28.range(2027, 2), { from: '2027-01-28', to: '2027-02-25' });
  assert.deepEqual(c28.range(2027, 3), { from: '2027-02-26', to: '2027-03-27' });
});

test('cleanOverrides: solo chiavi e date valide, ordinate', () => {
  assert.deepEqual(cleanOverrides({ '2027-02': '2027-01-20', '2027-01': '2026-12-18', bad: '2026-12-18', '1899-12': '1899-11-20', '2027-03': null }),
    [{ i: 2027 * 12, key: '2027-01', date: '2026-12-18' }, { i: 2027 * 12 + 1, key: '2027-02', date: '2027-01-20' }]);
  assert.deepEqual(cleanOverrides(null), []);
  assert.deepEqual(cleanOverrides(['2026-12-18']), []);
});
