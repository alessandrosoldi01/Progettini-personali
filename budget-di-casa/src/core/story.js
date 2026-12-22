/* "Il nostro mese" (solo grafica Nuova): dai movimenti già salvati ricava le schermate del riepilogo.
   Legge soltanto, con gli stessi calcoli di Insight. Se un dato manca, la sua schermata non c'è.
   Nessun confronto tra le due persone. */
import { Calc } from './calc.js';
import { Dates } from './dates.js';
import { Money } from './money.js';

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
  }
};
