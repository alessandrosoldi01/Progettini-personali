/* Insight famiglia: saldo totale, speso nel mese di budget, confronto sullo stesso periodo, budget,
   grafici accessibili (SVG con descrizione), saldi per carta, movimenti con filtri, ricerca ed export CSV.
   Si può scorrere tra i mesi di budget caricati (i più vecchi si caricano solo su richiesta) e fino al mese
   prossimo, così si può già cambiare il suo giorno di inizio (es. Gennaio dal 18 dic per la tredicesima). */
import { ctx } from '../ctx.js';
import { $, h, sv, svTitle } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Anim, Look, Modal, TxView } from '../ui/ui.js';
import { SyncBar } from '../ui/syncbar.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { Csv } from '../core/csv.js';
import { PEOPLE, PERIODS, MINUS, NBSP } from '../core/constants.js';
import { App, balanceNote } from '../app.js';
import { Entry } from './entry.js';
import { Editors } from './editors.js';
import { Detail } from './detail.js';
import { Story } from './story.js';
import { Plus } from './plus.js';

export const Insight = {
  cur: null, // { sel, cur, min, isCur } dell'ultimo disegno

  /** Movimenti disponibili: finestra in diretta + storico (se caricato). */
  txs(s) { return s.history ? s.history.concat(s.transactions) : s.transactions; },

  /** Mesi consultabili: da quello interamente nella finestra in diretta (o dal più vecchio dello storico) al mese prossimo. */
  bounds(s, cy, today) {
    const cur = cy.label(today);
    const max = cy.shift(cur.y, cur.m, 1);
    let min = cur;
    for (let k = 1; k < 120; k++) {
      const m = cy.shift(cur.y, cur.m, -k);
      if (cy.range(m.y, m.m).from >= s.windowStart) min = m; else break;
    }
    if (s.history && s.history.length) {
      const oldest = s.history.reduce((a, t) => (t.date < a ? t.date : a), s.windowStart);
      const lo = cy.label(oldest);
      if (cy.cmp(lo, min) < 0) min = lo;
    }
    let sel = App.month || cur;
    if (cy.cmp(sel, max) > 0) sel = max;
    if (cy.cmp(sel, min) < 0) sel = min;
    return { sel, cur, min, max, isCur: cy.cmp(sel, cur) === 0, isFuture: cy.cmp(sel, cur) > 0 };
  },

  render() {
    const s = App.state, today = App.today(), cy = App.cy();
    const b = Insight.bounds(s, cy, today);
    Insight.cur = b;
    const { sel, isCur, isFuture } = b;
    const r = cy.range(sel.y, sel.m);
    const txs = Insight.txs(s);
    const view = h('div', { class: 'view view-insight' });
    view.append(h('header', { class: 'hdr' }, h('div', null,
      h('h1', { class: 'h1', tabindex: '-1' }, 'Insight famiglia'),
      h('div', { class: 'sub-h' }, 'Alessandro e Giulia, in tempo reale'))));
    view.append(SyncBar.el());
    view.append(Insight.monthNav(s, cy, b));
    const head = Plus.headline(sel); if (head) view.append(head);
    // saldo famiglia (sempre quello di oggi)
    const nCards = Calc.activeCards(s).length;
    const fam = h('div', { class: 'hero-v num', id: 'family-total' });
    Anim.money(fam, 'family', Calc.familyTotal(s), { fromZero: App.animateCards });
    const hero = h('section', { class: 'hero', 'aria-label': 'Saldo totale famiglia' },
      h('div', null, h('div', { class: 'hero-l' }, 'Saldo totale famiglia, oggi'), fam),
      h('div', { class: 'hero-r' }, nCards + (nCards === 1 ? ' carta' : ' carte'), h('br'), 'di entrambi'));
    const note = balanceNote(s);
    // speso + confronto
    const spent = Calc.sumExpenses(txs, r.from, r.to);
    const cmp = Calc.monthCompare(txs, sel, today, cy);
    const prevKnown = !!s.history || cmp.prev.from >= s.windowStart;
    const since = isCur ? Insight.since(r.from, today) : Dates.cap(cy.text(sel.y, sel.m));
    const tiles = h('div', { class: 'tiles' },
      h('section', { class: 'tile', 'aria-labelledby': 'tile-spent-l' },
        h('div', { class: 'tile-l', id: 'tile-spent-l' }, isCur ? 'Speso questo mese' : 'Speso a ' + cy.monthName(sel.m)),
        h('div', { class: 'tile-v num', id: 'spent-month' }, Money.format(spent)),
        h('div', { class: 'tile-s' }, isFuture ? 'Non ancora iniziato: ' + cy.text(sel.y, sel.m) : since + ', senza giroconti e prelievi')),
      Insight.compareTile(cmp, prevKnown, isFuture));
    const budget = Insight.budgetBox(s, txs, spent, r, isCur ? 'cur' : isFuture ? 'future' : 'past');
    const inc = Plus.incomeBox(sel, isCur, isFuture);
    const cash = Insight.cashBox(s, txs, r, isCur);
    // grafici
    const charts = [
      h('div', { class: 'sec' }, h('h2', null, isCur ? 'Il mese in grafici' : cy.name(sel.y, sel.m) + ' in grafici')),
      Insight.chartCategories(Calc.byCategory(s, txs, r.from, r.to), sel, cy),
      Insight.chartMonths(Calc.lastMonths(txs, sel, 6, cy).map(m => Object.assign(m, { missing: !s.history && cy.range(m.y, m.m).from < s.windowStart })), s),
      Insight.chartSplit(Calc.splitByPerson(s, txs, r.from, r.to), sel, cy)];
    const cards = Insight.cardsBox(s), movs = Insight.movimenti(s, b, cy);
    // stessi blocchi, ordine diverso: nella grafica Nuova prima il mese, poi i saldi di oggi
    const parts = Look.isNew()
      ? [h('div', { class: 'isum' }, tiles, budget), inc, Story.insightButton(sel), Plus.tools(), Story.yearButton(sel), ...charts, h('div', { class: 'ibal' }, hero, note, cards), cash, movs]
      : [hero, note, tiles, budget, inc, cash, Plus.tools(), ...charts, cards, movs];
    view.append(...parts.filter(Boolean));
    return view;
  },
  mounted() { Insight.refreshList(); },

  /* ---------------- Mese di budget ---------------- */
  monthNav(s, cy, b) {
    const { sel, cur, min, max, isCur } = b;
    const prev = cy.shift(sel.y, sel.m, -1), next = cy.shift(sel.y, sel.m, 1);
    const canPrev = cy.cmp(sel, min) > 0, canNext = cy.cmp(sel, max) < 0;
    const custom = cy.isCustom(sel.y, sel.m);
    const go = (m, focusId) => {
      App.month = cy.cmp(m, cur) === 0 ? null : m;
      App.txLimit = 60;
      App.render({ focusSel: '#' + focusId });
      const f = $('#' + focusId);
      if (!f || f.disabled) { const l = $('#mn-label'); if (l) l.focus({ preventScroll: true }); }
    };
    const nav = h('div', { class: 'monthnav', role: 'group', 'aria-label': 'Mese di budget' },
      h('button', { class: 'mn-btn', type: 'button', id: 'mn-prev', disabled: !canPrev, 'aria-label': 'Mese precedente: ' + cy.name(prev.y, prev.m), onclick: () => go(prev, 'mn-prev') }, icon('chevl', 22, 2.2)),
      h('div', { class: 'mn-label', id: 'mn-label', tabindex: '-1', 'aria-live': 'polite' },
        h('b', { id: 'mn-name' }, cy.name(sel.y, sel.m)), h('span', { id: 'mn-period' }, cy.text(sel.y, sel.m)),
        custom ? h('span', { class: 'badge mn-badge', id: 'mn-custom' }, icon('calendar', 14, 2.2), 'Mese personalizzato') : null),
      h('button', { class: 'mn-btn', type: 'button', id: 'mn-next', disabled: !canNext, 'aria-label': 'Mese successivo: ' + cy.name(next.y, next.m), onclick: () => go(next, 'mn-next') }, icon('chevr', 22, 2.2)));
    const extra = h('div', { class: 'mn-today' });
    extra.append(h('button', { class: 'linkbtn sm', type: 'button', id: 'mn-edit', 'data-fk': 'mn-edit', 'aria-haspopup': 'dialog',
      'aria-label': 'Modifica inizio del mese: ' + cy.name(sel.y, sel.m), onclick: e => Editors.monthStart(sel.y, sel.m, e.currentTarget) },
    icon('calendar', 16, 2), 'Modifica inizio del mese'));
    if (!isCur) extra.append(h('button', { class: 'linkbtn sm', type: 'button', id: 'mn-today', onclick: () => go(cur, 'mn-label') }, 'Torna al mese in corso'));
    if (!canPrev && !s.history) extra.append(Insight.historyButton(s, 'Mesi precedenti'));
    return h('div', null, nav, extra);
  },
  historyButton(s, label) {
    if (s.historyStatus === 'loading') return h('span', { class: 'loadrow' }, h('span', { class: 'spinner sm', 'aria-hidden': 'true' }), 'Caricamento dello storico…');
    return h('button', { class: 'linkbtn sm', type: 'button', 'data-fk': 'history:' + label, onclick: () => Insight.loadHistory() }, icon('download', 16, 2), label);
  },
  loadHistory() { ctx.store.loadHistory(); },

  /** "Dal 27 nov all’11 dic", "Il 27 nov" */
  since(from, today) {
    if (from === today) return 'Il ' + Dates.short(today);
    return 'Dal ' + Dates.short(from) + ' ' + Dates.alDay(Dates.parts(today).d) + Dates.short(today);
  },
  compareTile(cmp, known, future) {
    const label = (cmp.partial ? 'Rispetto allo stesso periodo di ' : 'Rispetto a ') + cmp.prevMonthName;
    const span = r => (r.from === r.to ? Dates.short(r.from) : Dates.short(r.from) + '–' + Dates.short(r.to));
    const range = span(cmp.cur) + ' contro ' + span(cmp.prev);
    let val, cls = '', sub;
    if (future) {
      val = [h('span', null, '—')];
      sub = 'Il confronto comincia quando inizia il mese.';
    } else if (!known) {
      val = [h('span', null, '—')];
      sub = 'I movimenti di ' + cmp.prevMonthName + ' non sono ancora caricati.';
    } else if (cmp.pct === null) {
      val = [h('span', null, cmp.current ? 'Nuovo' : '0%')];
      sub = 'Nessuna spesa ' + (cmp.partial ? 'nello stesso periodo di ' : 'a ') + cmp.prevMonthName + '.';
    } else if (cmp.direction === 'up') {
      cls = 'bad'; val = [icon('up', 18, 2.4), h('span', null, '+' + Money.pct(cmp.pct))];
      sub = Money.format(cmp.diff) + ' in più (' + range + ')';
    } else if (cmp.direction === 'down') {
      cls = 'good'; val = [icon('down', 18, 2.4), h('span', null, MINUS + Money.pct(cmp.pct))];
      sub = Money.format(-cmp.diff) + ' in meno (' + range + ')';
    } else {
      val = [icon('equal', 18, 2.4), h('span', null, '0%')];
      sub = 'Stessa spesa (' + range + ')';
    }
    return h('section', { class: 'tile', 'aria-labelledby': 'tile-cmp-l', id: 'tile-compare' },
      h('div', { class: 'tile-l', id: 'tile-cmp-l' }, label),
      h('div', { class: 'tile-v ' + cls }, val),
      h('div', { class: 'tile-s' }, sub));
  },

  /* ---------------- Budget ---------------- */
  /** mode: 'cur' (mese in corso), 'past' (passato), 'future' (mese prossimo, non ancora iniziato). */
  statusLine(st, label, mode) {
    const isCur = mode === 'cur';
    const rest = mode === 'past' ? 'Avanzati ' : 'Restano ';
    if (st.level === 'over') return h('div', { class: 'status over' }, icon('alert', 16, 2.2),
      h('span', null, (label ? label + ': budget superato' : 'Budget superato') + ' di ' + Money.format(-st.remaining) + ' (' + Math.floor(st.pct) + '%).'));
    if (st.level === 'warn') return h('div', { class: 'status warn' }, icon('warn', 16, 2.2),
      h('span', null, 'Attenzione: ' + (label ? label + ' oltre' : 'oltre') + ' l’80% del budget (' + Math.floor(st.pct) + '%). ' + rest + Money.format(st.remaining) + '.'));
    return label ? null : h('div', { class: 'status' }, icon('info', 16, 2),
      h('span', null, (isCur ? 'Hai usato il ' : 'Usato il ') + Math.floor(st.pct) + '% del budget. ' + rest + Money.format(st.remaining) + '.'));
  },
  bar(st, thin, label) {
    const w = Math.min(100, st.pct).toFixed(1) + '%';
    return h('div', { class: 'track' + (thin ? ' thin' : ''), role: 'progressbar', 'aria-label': label,
      'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.floor(Math.min(100, st.pct))), 'aria-valuetext': Math.floor(st.pct) + '% usato' },
    h('div', { class: 'fill ' + (st.level === 'ok' ? '' : st.level), 'data-w': w }));
  },
  budgetBox(s, txs, spent, r, mode) {
    const b = s.budget;
    const box = h('section', { class: 'box', 'aria-labelledby': 'budget-l', id: 'budget-box' });
    const st = Calc.budgetStatus(spent, b.totalCents);
    if (!st) {
      box.append(h('div', { class: 'box-h' }, h('b', { id: 'budget-l' }, 'Budget mensile')),
        h('div', { class: 'status' }, icon('info', 16, 2), h('span', null, 'Nessun budget impostato.')));
    } else {
      box.append(h('div', { class: 'box-h' }, h('b', { id: 'budget-l' }, 'Budget mensile'),
        h('span', { class: 'num' }, Money.short(spent).replace(NBSP + '€', '') + ' / ' + Money.short(b.totalCents))),
      Insight.bar(st, false, 'Budget mensile usato'), Insight.statusLine(st, null, mode));
    }
    const ids = Object.keys(b.byCategory).filter(id => b.byCategory[id] > 0 && Calc.category(s, id));
    if (ids.length) {
      const per = Calc.byCategory(s, txs, r.from, r.to);
      const wrap = h('div', { class: 'bcat' });
      for (const id of ids) {
        const name = Calc.categoryName(s, id);
        const cs = Calc.budgetStatus(per.reduce((a, x) => (x.categoryId === id ? a + x.cents : a), 0), b.byCategory[id]);
        wrap.append(h('div', { class: 'bcat-row' },
          h('div', { class: 'bcat-h' }, h('span', null, name), h('span', { class: 'num' }, Money.format(cs.spent) + ' / ' + Money.format(cs.budget))),
          Insight.bar(cs, true, 'Budget ' + name + ' usato'), Insight.statusLine(cs, name, mode)));
      }
      box.append(wrap);
    }
    box.append(h('div', { class: 'box-foot' },
      h('button', { class: 'linkbtn sm', type: 'button', id: 'btn-edit-budget', onclick: e => Editors.budget(e.currentTarget) }, icon('pencil', 16, 2), st || ids.length ? 'Modifica budget' : 'Imposta budget')));
    return box;
  },

  /**
   * Contanti di casa nel mese di budget scelto: compare solo se nel periodo c'è stato un prelievo o se ci sono
   * ancora contanti (saldo ≠ 0). I prelievi non sono spese; le spese pagate in contanti sì (e sono già nel totale).
   */
  cashBox(s, txs, r, isCur) {
    const c = Calc.cashSummary(s, txs, r.from, r.to);
    if (!c.show) return null;
    const row = (label, v, cls, id) => h('div', { class: 'cash-row' + (cls ? ' ' + cls : '') }, h('span', null, label), h('b', { id }, Money.format(v)));
    const box = h('section', { class: 'box cash-box', 'aria-labelledby': 'cash-l', id: 'cash-box' },
      h('div', { class: 'box-h' }, h('b', { id: 'cash-l' }, 'Contanti'), h('span', null, isCur ? 'questo mese' : 'nel mese')),
      row('Prelevati', c.withdrawn, '', 'cash-withdrawn'),
      row('Spesi in contanti', c.spent, '', 'cash-spent'));
    if (c.spent > 0) for (const p of c.byPerson) if (p.cents > 0) box.append(row(p.name, p.cents, 'cash-sub', 'cash-spent-' + p.personId));
    if (c.deposited > 0) box.append(row('Rimessi in banca', c.deposited, '', 'cash-deposited'));
    box.append(row('Ancora in contanti, oggi', c.balance, c.balance < 0 ? 'cash-neg' : '', 'cash-balance'));
    box.append(h('p', { class: 'hint mt8' }, c.balance < 0
      ? 'Il saldo è negativo: sono state registrate più spese in contanti dei prelievi. Controlla i movimenti dei Contanti.'
      : 'I prelievi non sono spese: nel totale e nel budget contano solo le spese pagate in contanti.'));
    return box;
  },

  /* ---------------- Grafici (SVG accessibili) ---------------- */
  chartCategories(rows, sel, cy) {
    const total = rows.reduce((a, r) => a + r.cents, 0);
    const fig = h('figure', { class: 'chart', id: 'chart-cat' },
      h('h3', { id: 'chart-cat-t' }, 'Spese per categoria'),
      h('div', { class: 'csub' }, cy.name(sel.y, sel.m) + ' · totale ' + Money.format(total)));
    if (!rows.length) { fig.append(h('p', { class: 'csub' }, 'Nessuna spesa in questo mese.')); return fig; }
    if (Look.isNew()) { fig.append(Insight.catBars(rows, total)); return fig; }
    const W = 320, rowH = 30, labelW = 112, valW = 76, barMax = W - labelW - valW - 6;
    const H = rows.length * rowH, max = rows[0].cents || 1;
    const desc = rows.map(r => r.name + ' ' + Money.format(r.cents)).join(', ');
    const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Spese per categoria: ' + desc });
    rows.forEach((r, i) => {
      const cyy = i * rowH + rowH / 2, w = Math.max(3, Math.round((r.cents / max) * barMax)), y = cyy - 7;
      const name = r.name.length > 15 ? r.name.slice(0, 14) + '…' : r.name;
      const x0 = labelW, rr = Math.min(4, w);
      const d = 'M' + x0 + ' ' + y + 'h' + (w - rr) + 'a' + rr + ' ' + rr + ' 0 0 1 ' + rr + ' ' + rr + 'v' + (14 - 2 * rr) + 'a' + rr + ' ' + rr + ' 0 0 1 -' + rr + ' ' + rr + 'h-' + (w - rr) + 'z';
      svg.append(sv('g', { class: 'bar' },
        svTitle(r.name + ': ' + Money.format(r.cents) + ' (' + Money.pct((r.cents * 100) / total, 0) + ')'),
        sv('text', { x: 0, y: cyy + 4 }, name),
        sv('path', { d, class: 'mk' }),
        sv('text', { x: x0 + w + 6, y: cyy + 4, class: 'num' }, Money.format(r.cents))));
    });
    fig.append(svg);
    return fig;
  },
  /** Grafica Nuova: icona, nome intero e importo sopra una barra a tutta larghezza (stessi numeri della Classica). */
  catBars(rows, total) {
    const max = rows[0].cents || 1;
    return h('ul', { class: 'cbars' }, rows.map(r => {
      const pct = Money.pct((r.cents * 100) / total, 0);
      return h('li', { class: 'cbar' },
        h('span', { class: 'txic', 'data-ic': r.icon, 'aria-hidden': 'true' }, icon(r.icon, 18)),
        h('span', { class: 'cb-n' }, r.name),
        h('span', { class: 'cb-v num' }, Money.format(r.cents), h('span', { class: 'cb-p' }, pct)),
        h('span', { class: 'cb-t', 'aria-hidden': 'true' }, h('i', { 'data-ic': r.icon, style: { width: Math.max(1.5, (r.cents / max) * 100).toFixed(1) + '%' } })));
    }));
  },
  chartMonths(months, s) {
    const missing = months.some(m => m.missing);
    const fig = h('figure', { class: 'chart', id: 'chart-months' },
      h('h3', null, 'Andamento ultimi 6 mesi'),
      h('div', { class: 'csub' }, 'Spese totali per mese di budget, senza giroconti. Il mese scelto è evidenziato.'));
    const W = 320, H = 176, base = 144, top = 22, slot = W / months.length, bw = Look.isNew() ? 36 : 24;
    const max = Math.max(1, ...months.map(m => (m.missing ? 0 : m.cents)));
    const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': 'Spese per mese: ' + months.map(m => m.name + ' ' + (m.missing ? 'non caricato' : Money.format(m.cents))).join(', ') });
    svg.append(sv('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, class: 'ax' }));
    months.forEach((m, i) => {
      const cx = slot * i + slot / 2;
      const hgt = !m.missing && m.cents ? Math.max(3, Math.round((m.cents / max) * (base - top - 6))) : 0;
      const g = sv('g', { class: 'bar' }, svTitle(Dates.cap(m.name) + ': ' + (m.missing ? 'non caricato' : Money.format(m.cents))));
      if (hgt) {
        const x = cx - bw / 2, rr = Math.min(4, hgt);
        g.append(sv('path', { class: m.current ? 'mk' : 'mk-dim',
          d: 'M' + x + ' ' + base + 'v-' + (hgt - rr) + 'a' + rr + ' ' + rr + ' 0 0 1 ' + rr + ' -' + rr + 'h' + (bw - 2 * rr) + 'a' + rr + ' ' + rr + ' 0 0 1 ' + rr + ' ' + rr + 'v' + (hgt - rr) + 'z' }));
      }
      g.append(sv('text', { x: cx, y: base - hgt - 7, 'text-anchor': 'middle', class: 'num' + (m.cents && !m.missing ? '' : ' tm'), 'font-size': '11' }, m.missing ? '—' : Money.short(m.cents)));
      g.append(sv('text', { x: cx, y: base + 20, 'text-anchor': 'middle', class: m.current ? 'tb' : 'tm' }, m.label));
      svg.append(g);
    });
    fig.append(svg);
    if (missing) fig.append(h('div', { class: 'csub mt8' }, '“—” = mese non ancora caricato. ', Insight.historyButton(s, 'Carica i mesi precedenti')));
    return fig;
  },
  chartSplit(parts, sel, cy) {
    const total = parts.reduce((a, p) => a + p.cents, 0);
    const fig = h('figure', { class: 'chart', id: 'chart-split' },
      h('h3', null, 'Ripartizione Alessandro / Giulia'),
      h('div', { class: 'csub' }, 'Spese di ' + cy.monthName(sel.m) + ' per titolare della carta'));
    if (!total) { fig.append(h('p', { class: 'csub' }, 'Nessuna spesa in questo mese.')); return fig; }
    const label = parts.map(p => p.name + ' ' + Math.round(p.pct) + '% (' + Money.format(p.cents) + ')').join(', ');
    const bar = h('div', { class: 'split', role: 'img', 'aria-label': 'Ripartizione spese: ' + label });
    for (const p of parts) {
      if (!p.cents) continue;
      bar.append(h('div', { class: 'p-' + p.personId, style: { flex: p.cents + ' 1 0' } }, p.pct >= 14 ? Math.round(p.pct) + '%' : ''));
    }
    const legend = h('div', { class: 'legend' }, parts.map(p => h('div', null,
      h('span', { class: 'sw p-' + p.personId, 'aria-hidden': 'true' }),
      h('span', null, p.name), h('span', { class: 'lv' }, Money.format(p.cents) + ' · ' + Math.round(p.pct) + '%'))));
    fig.append(bar, legend);
    return fig;
  },

  /* ---------------- Saldi per carta (tutte, anche dell'altra persona) ---------------- */
  cardsBox(s) {
    const order = PEOPLE.slice().sort((a, b) => (a.id === s.me ? -1 : b.id === s.me ? 1 : 0));
    const list = h('div', { class: 'glist' });
    for (const p of order) {
      const cards = Calc.activeCards(s, p.id);
      if (!cards.length) continue;
      for (const c of cards) {
        const mine = Calc.canEditCard(c, App.uid);
        list.append(h('button', { class: 'gitem', type: 'button', 'data-fk': 'ins-card:' + c.id,
          onclick: e => (mine ? Editors.card(c, e.currentTarget) : Detail.card(c, e.currentTarget)) },
        h('span', { class: 'mini cs-' + c.style, 'aria-hidden': 'true' }),
        h('span', { class: 'gl' }, h('span', { class: 'gt' }, c.name),
          h('span', { class: 'gs' }, p.name + (c.last4 ? ' · •••• ' + c.last4 : '') + (mine ? '' : ' · sola lettura'))),
        h('span', { class: 'gv' }, Money.format(Calc.cardBalance(c, s.transactions, s.preSums)))));
      }
    }
    const cash = Calc.cashVisible(s) ? Calc.cashCard(s) : null;
    if (cash) {
      list.append(h('button', { class: 'gitem', type: 'button', 'data-fk': 'ins-card:' + cash.id, onclick: e => Detail.card(cash, e.currentTarget) },
        h('span', { class: 'mini wcash cs-' + cash.style, 'aria-hidden': 'true' }),
        h('span', { class: 'gl' }, h('span', { class: 'gt' }, cash.name), h('span', { class: 'gs' }, 'Di casa · condivisi')),
        h('span', { class: 'gv' }, Money.format(Calc.cashBalance(s)))));
    }
    if (!list.childNodes.length) list.append(h('div', { class: 'gitem' }, h('span', { class: 'gl gs' }, 'Nessuna carta attiva.')));
    const totals = order.map(p => p.name + ' ' + Money.format(Calc.personTotal(s, p.id))).join(' · ');
    return h('section', { class: 'group', 'aria-labelledby': 'sec-ins-cards' },
      h('h2', { id: 'sec-ins-cards' }, 'Saldi per carta'), list, h('p', { class: 'hint below' }, totals));
  },

  /* ---------------- Movimenti: filtri + elenco ---------------- */
  periodLabel(id, b, cy) {
    if (id === 'month') return b.isCur ? 'Questo mese' : Dates.cap(cy.monthName(b.sel.m));
    if (id === 'prev') { if (b.isCur) return 'Mese scorso'; const p = cy.shift(b.sel.y, b.sel.m, -1); return Dates.cap(cy.monthName(p.m)); }
    return (PERIODS.find(p => p.id === id) || PERIODS[3]).label;
  },
  movimenti(s, b, cy) {
    const f = App.filters;
    const wrap = h('section', { 'aria-labelledby': 'movimenti' });
    wrap.append(h('div', { class: 'sec' },
      h('h2', { id: 'movimenti', tabindex: '-1' }, 'Movimenti'),
      h('button', { class: 'linkbtn sm', type: 'button', id: 'btn-csv', onclick: e => Insight.exportCsv(e.currentTarget) }, icon('download', 16, 2), 'Esporta CSV')));
    const pchips = [['all', 'Tutti']].concat(PEOPLE.map(p => [p.id, p.name])).map(([id, l]) =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f.person === id), 'data-person': id, 'data-fk': 'person-chip:' + id,
        onclick: () => { App.filters.person = id; Insight.refresh(); } }, l));
    const extra = (f.cardId !== 'all' ? 1 : 0) + (f.categoryId !== 'all' ? 1 : 0);
    pchips.push(h('button', { class: 'chip', type: 'button', id: 'btn-filters', 'aria-haspopup': 'dialog', 'aria-pressed': String(extra > 0),
      onclick: e => Insight.openFilters(e.currentTarget) }, icon('filter', 16, 2), 'Filtri', extra ? h('span', { class: 'cnt' }, String(extra)) : null));
    wrap.append(h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtra per persona', id: 'chips-person' }, pchips));
    wrap.append(h('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo', id: 'chips-period' }, PERIODS.map(p =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f.period === p.id), 'data-period': p.id, 'data-fk': 'period-chip:' + p.id,
        onclick: () => { App.filters.period = p.id; Insight.refresh(); } }, Insight.periodLabel(p.id, b, cy)))));
    let deb = null;
    wrap.append(h('div', { class: 'search', role: 'search' }, icon('search', 20, 2),
      h('input', { type: 'search', id: 'ins-search', value: f.q, placeholder: 'Cerca nota, categoria o carta', 'aria-label': 'Cerca nei movimenti',
        autocomplete: 'off', enterkeyhint: 'search',
        oninput: e => { App.filters.q = e.target.value; clearTimeout(deb); deb = setTimeout(() => { App.txLimit = 60; Insight.refreshList(); }, 120); } })));
    wrap.append(h('div', { class: 'active-f', id: 'ins-active' }));
    wrap.append(h('p', { class: 'summary', id: 'ins-summary', 'aria-live': 'polite' }));
    wrap.append(h('div', { class: 'txlist', id: 'ins-list' }));
    return wrap;
  },
  refresh() {
    const f = App.filters;
    document.querySelectorAll('#chips-person [data-person]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.person === f.person)));
    document.querySelectorAll('#chips-period [data-period]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.period === f.period)));
    const fb = $('#btn-filters');
    if (fb) {
      const extra = (f.cardId !== 'all' ? 1 : 0) + (f.categoryId !== 'all' ? 1 : 0);
      fb.setAttribute('aria-pressed', String(extra > 0));
      const old = fb.querySelector('.cnt'); if (old) old.remove();
      if (extra) fb.append(h('span', { class: 'cnt' }, String(extra)));
    }
    App.txLimit = 60;
    Insight.refreshList();
  },
  filtered(s) {
    const b = Insight.cur || Insight.bounds(s, App.cy(), App.today());
    return Calc.filterTxs(s, Insight.txs(s), App.filters, App.today(), App.cy(), b.sel);
  },
  refreshList() {
    const list = $('#ins-list'); if (!list) return;
    const s = App.state, today = App.today(), f = App.filters, cy = App.cy();
    const b = Insight.cur || Insight.bounds(s, cy, today);
    const txs = Insight.filtered(s);
    // filtri attivi (carta/categoria) rimovibili
    const act = $('#ins-active');
    const pillsA = [];
    if (f.cardId !== 'all') pillsA.push(['Carta: ' + Calc.cardName(s, f.cardId), () => { f.cardId = 'all'; Insight.refresh(); }]);
    if (f.categoryId !== 'all') pillsA.push(['Categoria: ' + (f.categoryId === '__transfer' ? 'Giroconti e prelievi' : f.categoryId === '__withdrawal' ? 'Prelievi' : Calc.categoryName(s, f.categoryId)), () => { f.categoryId = 'all'; Insight.refresh(); }]);
    act.replaceChildren(...pillsA.map(([l, fn]) => h('button', { class: 'pill', type: 'button', onclick: fn, 'aria-label': 'Rimuovi filtro ' + l }, l, icon('x', 16, 2.2))));
    const exp = txs.filter(t => t.type === 'expense').reduce((a, t) => a + t.amountCents, 0);
    const inc = txs.filter(t => t.type === 'income').reduce((a, t) => a + t.amountCents, 0);
    $('#ins-summary').replaceChildren(h('b', null, txs.length + (txs.length === 1 ? ' movimento' : ' movimenti')),
      ' · spese ' + Money.format(exp) + ' · ricariche ' + Money.format(inc));
    // lo storico più vecchio della finestra in diretta si carica solo su richiesta
    const range = Calc.periodRange(f.period, today, cy, b.sel);
    const partial = !s.history && (!range || range.from < s.windowStart);
    const historyRow = partial ? h('div', { class: 'loadrow', id: 'ins-history' },
      s.historyStatus === 'error'
        ? h('span', null, 'Impossibile caricare i movimenti più vecchi. ', h('button', { class: 'linkbtn sm', type: 'button', onclick: () => Insight.loadHistory() }, 'Riprova'))
        : s.historyStatus === 'loading'
          ? [h('span', { class: 'spinner sm', 'aria-hidden': 'true' }), 'Caricamento dei movimenti più vecchi…']
          : [h('span', null, 'Sono mostrati i movimenti dal ' + Dates.long(s.windowStart) + '.'),
            h('button', { class: 'linkbtn sm', type: 'button', id: 'btn-history', onclick: () => Insight.loadHistory() }, 'Carica anche i precedenti')]) : null;
    if (!txs.length) {
      list.replaceChildren(h('div', { class: 'empty inlist' }, h('strong', null, 'Nessun movimento'), 'Nessun risultato con questi filtri.',
        h('div', null, h('button', { class: 'linkbtn', type: 'button', id: 'btn-reset-filters', onclick: () => {
          const q = $('#ins-search');
          App.filters = Calc.defaultFilters(); App.filters.period = 'all';
          if (q) q.value = '';
          Insight.refresh();
        } }, 'Azzera filtri'))), ...(historyRow ? [historyRow] : []));
      return;
    }
    const shown = txs.slice(0, App.txLimit);
    const nodes = [];
    for (const g of Calc.groupByDay(shown, today)) {
      nodes.push(h('h3', { class: 'day' }, g.label));
      for (const t of g.items) {
        const v = TxView.describe(s, t, today);
        const ro = !Calc.canEditTx(t, App.uid);
        nodes.push(h('button', { class: 'txline', type: 'button', 'data-fk': 'itx:' + t.id, 'data-tx': t.id, onclick: e => Entry.open({ tx: t, trigger: e.currentTarget }) },
          h('span', { class: 'txic' + (v.neutral ? ' neutral' : ''), 'data-ic': v.icon, 'aria-hidden': 'true' }, icon(v.icon, 18)),
          h('span', { class: 'txmain' }, h('span', { class: 'txt' }, v.title, v.catName && v.catName !== v.title ? h('span', { class: 'sr-only' }, ', ' + v.catName) : null),
            h('span', { class: 'txs' }, v.sub + (ro && t.type === 'transfer' ? ' · di' + NBSP + Calc.personName(Calc.txAuthor(s, t)) : ''))),
          h('span', { class: 'txa' + (v.cls ? ' ' + v.cls : '') }, v.amount)));
      }
    }
    if (txs.length > shown.length) nodes.push(h('button', { class: 'btn btn-block mt12', type: 'button', id: 'btn-more', onclick: () => { App.txLimit += 60; Insight.refreshList(); } }, 'Mostra altri ' + Math.min(60, txs.length - shown.length)));
    else if (historyRow) nodes.push(historyRow);
    list.replaceChildren(...nodes);
  },
  openFilters(trigger) {
    const s = App.state, d = $('#dlg-sheet'), f = App.filters;
    const close = () => Modal.close(d);
    const cardSel = h('select', { class: 'inp', id: 'f-card' }, h('option', { value: 'all' }, 'Tutte le carte'),
      PEOPLE.map(p => {
        const list = s.cards.filter(c => c.ownerId === p.id);
        return list.length ? h('optgroup', { label: p.name }, list.map(c => h('option', { value: c.id }, c.name + (c.archived ? ' (archiviata)' : '')))) : null;
      }),
      Calc.cashCard(s) ? h('optgroup', { label: 'Di casa' }, h('option', { value: Calc.cashCard(s).id }, 'Contanti')) : null);
    const catSel = h('select', { class: 'inp', id: 'f-cat' }, h('option', { value: 'all' }, 'Tutte le categorie'),
      h('optgroup', { label: 'Spese' }, s.categories.filter(c => c.kind === 'expense').map(c => h('option', { value: c.id }, c.name + (c.archived ? ' (archiviata)' : '')))),
      h('optgroup', { label: 'Ricariche' }, s.categories.filter(c => c.kind === 'income').map(c => h('option', { value: c.id }, c.name + (c.archived ? ' (archiviata)' : '')))),
      h('option', { value: '__transfer' }, 'Giroconti e prelievi'),
      h('option', { value: '__withdrawal' }, 'Solo prelievi'));
    cardSel.value = Calc.card(s, f.cardId) ? f.cardId : 'all';
    catSel.value = f.categoryId === '__transfer' || f.categoryId === '__withdrawal' || Calc.category(s, f.categoryId) ? f.categoryId : 'all';
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader('Filtri', 'sheet-title', close),
      h('div', { class: 'field' }, h('label', { class: 'flabel', for: 'f-card' }, 'Carta'), h('div', { class: 'selw' }, cardSel, icon('chev', 16, 2))),
      h('div', { class: 'field' }, h('label', { class: 'flabel', for: 'f-cat' }, 'Categoria'), h('div', { class: 'selw' }, catSel, icon('chev', 16, 2))),
      h('p', { class: 'hint mt12' }, 'Persona e periodo si scelgono con i pulsanti sopra l’elenco.'),
      h('div', { class: 'sheet-btns' },
        h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'f-apply', onclick: () => { f.cardId = cardSel.value; f.categoryId = catSel.value; close(); Insight.refresh(); } }, 'Applica filtri'),
        h('button', { class: 'btn btn-lg', type: 'button', id: 'f-clear', onclick: () => { f.cardId = 'all'; f.categoryId = 'all'; close(); Insight.refresh(); } }, 'Azzera carta e categoria'))));
    Modal.open(d, trigger);
    cardSel.focus({ preventScroll: true });
  },

  /* ---------------- Export CSV ---------------- */
  exportCsv(trigger) {
    const s = App.state, d = $('#dlg-sheet'), cy = App.cy(), today = App.today();
    const b = Insight.cur || Insight.bounds(s, cy, today);
    const txs = Insight.filtered(s);
    const csv = Csv.build(s, txs, cy);
    const name = Csv.fileName(today);
    const close = () => Modal.close(d);
    const ta = h('textarea', { class: 'csv', id: 'csv-text', readOnly: true, spellcheck: 'false', 'aria-describedby': 'csv-desc' });
    ta.value = csv;
    const status = h('div', { class: 'copy-status', id: 'csv-status', 'aria-live': 'polite' });
    const period = Insight.periodLabel(App.filters.period, b, cy).toLowerCase();
    const file = () => new File([csv], name, { type: 'text/csv' });
    let canShareFile = false;
    try { canShareFile = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file()] })); } catch (e) { canShareFile = false; }
    const btns = [];
    if (canShareFile) {
      btns.push(h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'csv-share', onclick: async () => {
        try { await navigator.share({ files: [file()], title: name }); status.textContent = ''; } catch (e) { if (e && e.name !== 'AbortError') status.textContent = 'Condivisione non riuscita: usa “Copia CSV”.'; }
      } }, icon('share', 18, 2), 'Condividi file CSV'));
    }
    btns.push(h('button', { class: 'btn btn-lg' + (canShareFile ? '' : ' btn-primary'), type: 'button', id: 'csv-download', onclick: () => {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = h('a', { href: url, download: name, class: 'hidden' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      status.classList.add('ok');
      status.textContent = 'File ' + name + ' creato.';
    } }, icon('download', 18, 2), 'Scarica file CSV'));
    btns.push(h('button', { class: 'btn btn-lg', type: 'button', id: 'csv-copy', onclick: () => Insight.copy(csv, ta, status) }, icon('copy', 18, 2), 'Copia CSV'));
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader('Esporta CSV', 'sheet-title', close),
      h('p', { class: 'hint csv-desc', id: 'csv-desc' },
        txs.length + (txs.length === 1 ? ' movimento' : ' movimenti') + ' con i filtri attivi (' + period + '). Separatore “;”, importi con la virgola, colonna “Mese di budget”, UTF-8 con BOM: si apre bene in Excel e Numbers.'),
      h('label', { class: 'flabel block', for: 'csv-text' }, 'Testo CSV'), ta, status,
      h('div', { class: 'sheet-btns' }, btns)));
    Modal.open(d, trigger);
    d.querySelector('.sheet-btns .btn').focus({ preventScroll: true });
  },
  async copy(text, ta, status) {
    const done = ok => {
      status.textContent = ok ? 'CSV copiato negli appunti: incollalo in un foglio di calcolo o in una nota.'
        : 'Copia automatica non consentita qui: il testo è selezionato, usa Copia dal menu del telefono.';
      status.classList.toggle('ok', ok);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); done(true); return; }
    } catch (e) { /* ripiego sotto */ }
    let ok = false;
    try { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); } catch (e) { ok = false; }
    done(ok);
  }
};
