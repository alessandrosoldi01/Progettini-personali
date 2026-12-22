/* "Il nostro mese" (solo grafica Nuova): dai movimenti già salvati ricava le schermate del riepilogo.
   Legge soltanto, con gli stessi calcoli di Insight. Se un dato manca, la sua schermata non c'è.
   Nessun confronto tra le due persone. */
import { Calc } from './calc.js';
import { Dates } from './dates.js';
import { Money } from './money.js';
import { Plan } from './plan.js';

/** Battute solo per le categorie predefinite che hanno ancora il loro nome (mai su Salute). */
const QUIPS = {
  alimentari: ['Alimentari', 'Il frigo ringrazia.'],
  casa: ['Casa', 'Casa dolce casa.'],
  bollette: ['Bollette', 'Luci accese, casa viva.'],
  auto: ['Auto/carburante', 'Quanta strada insieme.'],
  svago: ['Svago', 'Il tempo libero è una cosa seria.'],
  ristoranti: ['Ristoranti', 'A tavola si sta bene.'],
  abbigliamento: ['Abbigliamento', 'L’armadio ha delle novità.'],
  regali: ['Regali', 'Qualcuno ha sorriso.']
};

export const StoryData = {
  txs(s) { return s.history ? s.history.concat(s.transactions) : s.transactions; },
  /** Ultimo mese di budget finito. */
  lastClosed(today, cy) { const c = cy.label(today); return cy.shift(c.y, c.m, -1); },
  /** true se il mese è finito, è tutto caricato e ha almeno una spesa. */
  available(s, sel, today, cy) {
    const r = cy.range(sel.y, sel.m);
    if (r.to >= today || (!s.history && r.from < s.windowStart)) return false;
    return StoryData.txs(s).some(t => t.type === 'expense' && t.date >= r.from && t.date <= r.to);
  },
  /** Schermate del mese, nell'ordine; [] se non c'è niente da raccontare. */
  slides(s, sel, today, cy) {
    if (!StoryData.available(s, sel, today, cy)) return [];
    const txs = StoryData.txs(s), r = cy.range(sel.y, sel.m), month = Dates.cap(cy.monthName(sel.m));
    const total = Calc.sumExpenses(txs, r.from, r.to);
    const count = txs.filter(t => t.type === 'expense' && t.date >= r.from && t.date <= r.to).length;
    const out = [{ kind: 'cover', month, year: sel.y, period: cy.text(sel.y, sel.m) },
      { kind: 'total', month, cents: total, count, perDay: Math.round(total / (Dates.diffDays(r.from, r.to) + 1)) }];

    const cats = Calc.byCategory(s, txs, r.from, r.to).filter(c => c.cents > 0);
    if (cats.length && Calc.category(s, cats[0].categoryId)) {
      const c = cats[0], q = QUIPS[c.categoryId];
      out.push({ kind: 'category', name: c.name, icon: c.icon, cents: c.cents, share: Money.pct((c.cents * 100) / total, 0),
        quip: q && q[0] === c.name ? q[1] : null,
        next: cats.slice(1, 4).map(x => ({ name: x.name, icon: x.icon, cents: x.cents, w: x.cents / c.cents })) });
    }

    const cmp = Calc.monthCompare(txs, sel, today, cy);
    if ((s.history || cmp.prev.from >= s.windowStart) && cmp.previous > 0) {
      out.push({ kind: 'compare', month, prevMonth: Dates.cap(cmp.prevMonthName), current: cmp.current, previous: cmp.previous, diff: cmp.diff, direction: cmp.direction });
    }

    // i budget non hanno uno storico: si possono giudicare solo per il mese appena finito
    if (cy.cmp(sel, StoryData.lastClosed(today, cy)) === 0) {
      const goals = [];
      // raggiunto = quello che Insight non segnala come superato (al 100% esatto Insight dice superato)
      const add = (name, icon, spent, budget) => { const st = Calc.budgetStatus(spent, budget); if (st && st.level !== 'over') goals.push({ name, icon, left: st.remaining }); };
      add('Budget del mese', 'check', total, s.budget.totalCents);
      for (const id of Object.keys(s.budget.byCategory)) {
        const c = Calc.category(s, id);
        if (c && !c.archived) add(c.name, c.icon, cats.reduce((a, x) => (x.categoryId === id ? x.cents : a), 0), s.budget.byCategory[id]);
      }
      if (goals.length) out.push({ kind: 'goals', goals });
    }
    out.push({ kind: 'end', month });
    return out;
  },

  /* ---------------- Il nostro anno: 12 mesi di budget (per l'anno in corso, fin qui) ---------------- */
  yearAvailable(s, y, today, cy) {
    const a = cy.range(y, 1).from, b = cy.range(y, 12).to;
    return StoryData.txs(s).some(t => t.type === 'expense' && t.date >= a && t.date <= b);
  },
  yearSlides(s, y, today, cy) {
    if (!StoryData.yearAvailable(s, y, today, cy)) return [];
    const all = StoryData.txs(s), a = cy.range(y, 1).from, b = cy.range(y, 12).to;
    const txs = all.filter(t => t.type === 'expense' && t.date >= a && t.date <= b);
    const total = txs.reduce((n, t) => n + t.amountCents, 0), open = b >= today;
    const months = Array.from({ length: 12 }, (_, i) => { const r = cy.range(y, i + 1); return { m: i + 1, name: cy.monthName(i + 1), cents: Calc.sumExpenses(txs, r.from, r.to), done: r.to < today }; });
    const used = months.filter(m => m.cents > 0), closed = used.filter(m => m.done);
    const first = used[0], last = used[used.length - 1];
    const out = [{ kind: 'cover', year: y, open, period: first.m === last.m ? 'Solo ' + first.name + ', per ora' : 'Da ' + first.name + ' a ' + last.name, whole: true },
      { kind: 'total', whole: true, year: y, cents: total, count: txs.length, perMonth: used.length > 1 ? Math.round(total / used.length) : null }];
    if (used.length > 1) out.push({ kind: 'months', months, top: used.reduce((p, m) => (m.cents > p.cents ? m : p)), low: closed.length > 1 ? closed.reduce((p, m) => (m.cents < p.cents ? m : p)) : null });
    const cats = Calc.byCategory(s, txs, a, b).filter(c => c.cents > 0);
    if (cats.length) out.push({ kind: 'category', whole: true, name: cats[0].name, icon: cats[0].icon, cents: cats[0].cents, share: Money.pct((cats[0].cents * 100) / total, 0), quip: null, next: cats.slice(1, 4).map(c => ({ name: c.name, icon: c.icon, cents: c.cents })) });
    const trips = (s.trips || []).filter(t => t.to >= a && t.from <= b && t.from <= today).map(t => ({ name: t.name, cents: Plan.trip(s, t, today).total })).filter(t => t.cents > 0).sort((p, q) => q.cents - p.cents);
    if (trips.length) out.push({ kind: 'trips', trips: trips.slice(0, 5), more: Math.max(0, trips.length - 5) });
    out.push({ kind: 'yend', year: y, open, share: { year: y, count: txs.length, months: months.map(m => m.cents), cats: cats.slice(0, 3).map(c => ({ name: c.name, pct: Money.pct((c.cents * 100) / total, 0) })) } });
    return out;
  }
};
