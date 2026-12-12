import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/data/store.js';
import { Calc } from '../../src/core/calc.js';

/* Store con un repository finto: controlla che la finestra in diretta segua i mesi personalizzati
   e che i saldi (movimenti in finestra + totali fuori finestra) restino esatti a ogni spostamento. */

const flush = () => new Promise(r => setTimeout(r, 0));
const memoryStorage = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// un movimento ogni 9 giorni da marzo a dicembre 2026, spese e ricariche sulla stessa carta
const ALL = [];
for (let i = 0, d = new Date(Date.UTC(2026, 2, 1)); d < new Date(Date.UTC(2026, 11, 12)); i++, d = new Date(d.getTime() + 9 * 86400000)) {
  const date = d.toISOString().slice(0, 10);
  ALL.push({ id: 't' + i, data: { type: i % 4 === 0 ? 'income' : 'expense', amountCents: 1000 + i * 37, date, cardId: 'c1', categoryId: i % 4 === 0 ? 'stipendio' : 'casa', note: '', createdBy: 'u1', createdAt: i } });
}
const expected = ALL.reduce((s, d) => s + (d.data.type === 'income' ? d.data.amountCents : -d.data.amountCents), 0);
const settingsDocs = overrides => [{ id: 'budget-cycle', data: overrides ? { startDay: 27, overrides } : { startDay: 27 } }, { id: 'ledger', data: { version: 1 } }];

function fakeRepo() {
  const r = { ws: null, moves: [], fetches: [], handlers: null };
  r.subscribe = (handlers, ws) => {
    r.handlers = handlers; r.ws = ws;
    return { setWindowStart(s) { r.ws = s; r.moves.push(s); }, unsubscribe() {} };
  };
  r.fetchTxBefore = async boundary => { r.fetches.push(boundary); return { docs: ALL.filter(d => d.data.date < boundary), fromCache: false }; };
  r.deliverTx = () => r.handlers.onData('transactions', ALL.filter(d => d.data.date >= r.ws), { fromCache: false, hasPendingWrites: false });
  r.deliverSettings = overrides => r.handlers.onData('settings', settingsDocs(overrides), { fromCache: false, hasPendingWrites: false });
  return r;
}
const balance = st => Calc.cardBalance({ id: 'c1', initialCents: 0 }, st.transactions, st.preSums);

test('store: la finestra segue i mesi personalizzati e i saldi restano esatti', async () => {
  let today = '2026-12-11';
  const repo = fakeRepo();
  const store = createStore({ repo, storage: memoryStorage(), today: () => today, onlineFn: () => true });
  store.start('u1');
  assert.equal(repo.ws, '2026-06-01', 'senza impostazioni: finestra normale');
  repo.deliverSettings(null);
  repo.deliverTx();
  await flush();
  assert.deepEqual(repo.fetches, ['2026-06-01']);
  let st = store.state;
  assert.equal(st.windowStart, '2026-06-01');
  assert.equal(st.preStatus, 'ok');
  assert.equal(balance(st), expected);
  const cy0 = store.cycle();
  assert.equal(store.cycle(), cy0, 'ciclo ricreato solo quando cambiano le impostazioni');

  // Giugno dal 10 maggio e Luglio dal 20 maggio: Luglio è tra gli ultimi 6 mesi, la finestra va al 1° maggio
  repo.deliverSettings({ '2026-06': '2026-05-10', '2026-07': '2026-05-20' });
  assert.notEqual(store.cycle(), cy0);
  assert.equal(store.cycle().startOf(2026, 7), '2026-05-20');
  assert.equal(repo.ws, '2026-05-01', 'nuovo listener dal 1° maggio');
  st = store.state;
  assert.equal(st.windowStart, '2026-06-01', 'finché non arrivano i movimenti nuovi, la finestra coperta resta quella vecchia');
  assert.equal(st.preStatus, 'loading', 'totali fuori finestra da rileggere');
  await flush();
  assert.deepEqual(repo.fetches, ['2026-06-01', '2026-05-01']);
  assert.equal(store.state.preStatus, 'loading', 'aspetta ancora i movimenti della nuova finestra');
  repo.deliverTx();
  st = store.state;
  assert.equal(st.windowStart, '2026-05-01');
  assert.equal(st.preStatus, 'ok');
  assert.equal(balance(st), expected);
  assert.ok(st.transactions.some(t => t.date >= '2026-05-20' && t.date < '2026-06-01'), 'i movimenti di Luglio ci sono tutti');

  // si tolgono i mesi personalizzati: la finestra torna avanti senza nuove letture, saldo invariato
  repo.deliverSettings(null);
  assert.equal(repo.ws, '2026-06-01');
  st = store.state;
  assert.equal(st.windowStart, '2026-06-01');
  assert.equal(st.preStatus, 'ok');
  assert.equal(balance(st), expected, 'totali aggiornati in locale');
  await flush();
  assert.deepEqual(repo.fetches, ['2026-06-01', '2026-05-01'], 'nessuna lettura extra andando avanti');
  repo.deliverTx();
  assert.equal(balance(store.state), expected);

  // un mese personalizzato recente (tredicesima) non sposta la finestra
  repo.deliverSettings({ '2027-01': '2026-12-18' });
  assert.equal(repo.ws, '2026-06-01');
  assert.deepEqual(repo.moves, ['2026-05-01', '2026-06-01']);
  assert.deepEqual(store.state.cycleOverrides, { '2027-01': '2026-12-18' });

  // cambio di mese con un mese personalizzato: la finestra avanza come sempre
  today = '2027-01-15';
  store.checkWindow();
  assert.equal(repo.ws, '2026-07-01');
  assert.equal(balance(store.state), expected);
  store.stop();
});
