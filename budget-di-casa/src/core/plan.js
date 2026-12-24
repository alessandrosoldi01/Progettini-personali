/* Funzioni in più: quanto si può spendere oggi, previsione di fine mese, calendario delle ricorrenti, frase di Insight,
   viaggi. Leggono i movimenti già salvati con gli stessi calcoli di Insight (calc.js): non ne cambiano nessuno. */
import { Calc } from './calc.js';
import { Dates } from './dates.js';
import { Money } from './money.js';

const isExp = t => t.type === 'expense';
const sum = l => l.reduce((a, t) => a + t.amountCents, 0);

export const Plan = {
  txs(s) { return s.history ? s.history.concat(s.transactions) : s.transactions; },

  /**
   * Quanto resta da spendere oggi, in due: (budget − già speso prima di oggi − ricorrenti ancora da pagare) diviso i giorni
   * che mancano, meno le spese di oggi. Le ricorrenti confermate oggi non contano come spesa di oggi: erano già previste.
   */
  today(s, today, cy) {
    const budget = s.budget.totalCents;
    if (!budget) return null;
    const l = cy.label(today), r = cy.range(l.y, l.m);
    const month = s.transactions.filter(t => isExp(t) && t.date >= r.from && t.date <= r.to);
    const spent = sum(month), upcoming = Calc.pendingRecurring(s, today, null, cy).reduce((a, x) => a + x.amountCents, 0);
    const spentToday = sum(month.filter(t => t.date === today && !t.recurringId));
    const days = Dates.diffDays(today, r.to) + 1;
    const free = budget - spent - upcoming;
    const quota = Math.max(0, Math.floor((free + spentToday) / days));
    const left = quota - spentToday;
    return {
      budget, spent, upcoming, spentToday, days, free, quota, left, to: r.to,
      tomorrow: days > 1 ? Math.max(0, Math.floor(free / (days - 1))) : null,
      state: free <= 0 ? 'over' : left < 0 ? 'done' : 'ok'
    };
  },

  /** Stima di fine mese: ritmo delle spese libere fin qui + ricorrenti pagate e in arrivo. null nei primi 4 giorni o senza spese. */
  forecast(s, today, cy) {
    const l = cy.label(today), r = cy.range(l.y, l.m);
    const month = s.transactions.filter(t => isExp(t) && t.date >= r.from && t.date <= today);
    const elapsed = Dates.diffDays(r.from, today) + 1, total = Dates.diffDays(r.from, r.to) + 1;
    if (elapsed < 5 || !month.length) return null;
    const free = sum(month.filter(t => !t.recurringId)), spent = sum(month);
    const upcoming = Calc.pendingRecurring(s, today, null, cy).reduce((a, x) => a + x.amountCents, 0);
    const cents = Math.round(free * total / elapsed) + (spent - free) + upcoming;
    const top = Calc.byCategory(s, month, r.from, today)[0];
    return { cents, elapsed, total, spent, top: top || null, budget: s.budget.totalCents || 0 };
  },

  /** Categoria più sopra il solito: stesso numero di giorni dei mesi prima (almeno 2 mesi noti), almeno 20 € e 20% in più. */
  unusual(s, sel, today, cy) {
    const txs = Plan.txs(s), r = cy.range(sel.y, sel.m), to = r.to < today ? r.to : today;
    const n = Dates.diffDays(r.from, to), past = [];
    for (let k = 1; k <= 3; k++) {
      const p = cy.shift(sel.y, sel.m, -k), pr = cy.range(p.y, p.m);
      if (!s.history && pr.from < s.windowStart) break;
      const end = r.to < today ? pr.to : Dates.addDays(pr.from, n);
      const by = Calc.byCategory(s, txs, pr.from, end > pr.to ? pr.to : end);
      if (by.length) past.push(by);
    }
    if (past.length < 2) return null;
    let best = null;
    for (const c of Calc.byCategory(s, txs, r.from, to)) {
      const avg = Math.round(past.reduce((a, by) => a + ((by.find(x => x.categoryId === c.categoryId) || {}).cents || 0), 0) / past.length);
      const extra = c.cents - avg;
      if (avg > 0 && extra >= 2000 && extra * 5 >= avg && (!best || extra > best.extra)) best = { name: c.name, icon: c.icon, extra, avg };
    }
    return best;
  },

  /** Frase in cima a Insight: { tone: 'ok'|'warn'|'over'|'info', title, text } o null se non c'è niente da dire. */
  /** Quanto degli incassi del mese (solo i movimenti "Ricarica", non giroconti e prelievi) è già stato speso. pct null = nessuna ricarica. */
  incomeShare(s, sel, cy) {
    const txs = Plan.txs(s), r = cy.range(sel.y, sel.m), spent = Calc.sumExpenses(txs, r.from, r.to), income = Calc.sumIncome(txs, r.from, r.to);
    let pct = income ? Math.round((spent / income) * 100) : null;
    if (pct === 100 && spent !== income) pct = spent < income ? 99 : 101; // 100% solo se è proprio tutto
    if (pct === 0 && spent) pct = 1;
    return { spent, income, pct, left: income - spent };
  },
  headline(s, sel, today, cy) {
    const cur = cy.label(today), c = cy.cmp(sel, cur);
    if (c > 0) return null;
    const txs = Plan.txs(s), r = cy.range(sel.y, sel.m), spent = Calc.sumExpenses(txs, r.from, r.to);
    if (!spent) return null;
    const about = v => Money.short(Math.round(v / 1000) * 1000);
    const u = Plan.unusual(s, sel, today, cy);
    const extra = u ? u.name + ' sopra il solito di ' + Money.short(u.extra) + '.' : null;
    const join = (...p) => p.filter(Boolean).join(' ');
    if (c < 0) {
      const m = Calc.monthCompare(txs, sel, today, cy);
      const known = (s.history || m.prev.from >= s.windowStart) && m.previous > 0;
      const t = !known ? 'Avete speso ' + Money.short(spent) : m.diff === 0 ? 'Come a ' + m.prevMonthName : Money.short(Math.abs(m.diff)) + (m.diff < 0 ? ' in meno di ' : ' in più di ') + m.prevMonthName;
      return { tone: known && m.diff < 0 ? 'ok' : 'info', title: t, text: extra || (known ? 'Totale del mese: ' + Money.format(spent) + '.' : 'Il confronto arriva con il prossimo mese.') };
    }
    const f = Plan.forecast(s, today, cy), b = s.budget.totalCents;
    if (b && spent >= b) return { tone: 'over', title: 'Budget superato', text: join('Siete oltre di ' + Money.format(spent - b) + '.', extra) };
    if (!f) return { tone: 'info', title: 'Il mese è appena iniziato', text: 'Tra qualche giorno trovate qui la previsione di fine mese.' };
    const top = f.top && !extra ? 'Pesa di più ' + f.top.name + ' (' + Money.short(f.top.cents) + ').' : null;
    const end = 'Di questo passo chiudete a circa ' + about(f.cents) + (b ? ' su ' + Money.short(b) : '') + '.';
    if (!b) return { tone: 'info', title: 'Circa ' + about(f.cents) + ' a fine mese', text: join('Stima dal ritmo di questi giorni.', extra || top) };
    if (f.cents > b) return { tone: 'warn', title: 'Conviene rallentare', text: join(end, extra || top) };
    return { tone: 'ok', title: f.cents <= b * 0.85 ? 'State andando bene' : 'Siete in linea', text: join(end, extra || top) };
  },

  /** Ricorrenti del mese di budget in corso con data e stato, più i totali del mese e di un anno. */
  calendar(s, today, cy) {
    const l = cy.label(today), key = cy.key(today), r = cy.range(l.y, l.m);
    const items = s.recurring.filter(x => x.active !== false && Calc.card(s, x.cardId) && !Calc.card(s, x.cardId).archived).map(x => {
      const h = x.handled && Object.prototype.hasOwnProperty.call(x.handled, key) ? x.handled[key].s : null;
      const date = Calc.recurringDueDate(x, today, cy);
      return { rec: x, date, state: h === 'confirmed' ? 'done' : h === 'skipped' ? 'skip' : date <= today ? 'due' : 'next' };
    }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.rec.description < b.rec.description ? -1 : 1));
    const month = items.reduce((a, x) => a + x.rec.amountCents, 0);
    return { items, from: r.from, to: r.to, month, year: month * 12, left: items.filter(x => x.state === 'due' || x.state === 'next').reduce((a, x) => a + x.rec.amountCents, 0) };
  },

  /* ---------------- Viaggi ed eventi ---------------- */
  /** La spesa fa parte del viaggio? Scelta a mano, o nelle date se "da sole" (le ricorrenti, come l'affitto, no). */
  inTrip(trip, t) {
    if (!isExp(t)) return false;
    const v = Object.prototype.hasOwnProperty.call(trip.tx, t.id) ? trip.tx[t.id] : null;
    if (v !== null) return v;
    return trip.auto && !t.recurringId && t.date >= trip.from && t.date <= trip.to;
  },
  trip(s, trip, today) {
    const list = Calc.sortTxs(Plan.txs(s).filter(t => Plan.inTrip(trip, t)));
    const total = sum(list), days = Dates.diffDays(trip.from, trip.to) + 1;
    const passed = today < trip.from ? 0 : today > trip.to ? days : Dates.diffDays(trip.from, today) + 1;
    return {
      list, total, days, passed, perDay: passed ? Math.round(total / passed) : null,
      cats: Calc.byCategory(s, list, '0000-01-01', '9999-12-31'),
      status: today < trip.from ? 'future' : today > trip.to ? 'past' : 'now',
      complete: !!s.history || trip.from >= s.windowStart
    };
  }
};
