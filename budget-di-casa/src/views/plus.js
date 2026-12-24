/* Schermate in più, tutte dentro la finestra #dlg-plus: "Puoi spendere oggi", abbonamenti e bollette, viaggi ed eventi,
   carta aperta a tutto schermo. I calcoli stanno in core/plan.js. L'unica cosa che si scrive sono i viaggi (documenti
   a parte in `settings`): i movimenti non vengono mai modificati da qui. */
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Anim, Dialog, Modal, Toast, TxView } from '../ui/ui.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { Plan } from '../core/plan.js';
import { Moment } from '../ui/moment.js';
import { Split } from '../core/split.js';
import { App } from '../app.js';
import { Editors } from './editors.js';
import { Entry } from './entry.js';
import { Detail } from './detail.js';

const dlg = () => $('#dlg-plus');
let fresh = null; // viaggio appena creato: il dato arriva dall'archivio un istante dopo
let stack = []; // [{ name, arg }]: l'ultima è quella mostrata

const row = (label, value, cls) => h('div', { class: 'px-row' + (cls ? ' ' + cls : '') }, h('span', null, label), h('b', { class: 'num' }, value));
const chev = () => h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('chevr', 18, 2));
const span = (a, b) => (a === b ? Dates.short(a) : Dates.short(a) + ' – ' + Dates.short(b));
const toWho = p => (/^a/i.test(p.name) ? 'ad ' : 'a ') + p.name;
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

export const Plus = {
  /* ---------------- Finestra ---------------- */
  open(name, arg, trigger) {
    stack = [{ name, arg }];
    const d = dlg();
    Plus.draw();
    Modal.open(d, trigger);
    d._onClose = () => { stack = []; d.replaceChildren(); };
    $('#plus-title').focus({ preventScroll: true });
  },
  push(name, arg) { stack.push({ name, arg }); Plus.draw(true); },
  back() { if (stack.length < 2) { Plus.close(); return; } stack.pop(); Plus.draw(true); },
  close() { Modal.close(dlg()); },
  /** Dati nuovi (anche dall'altro telefono): si ridisegna senza disturbare chi scrive o sta scegliendo le spese. */
  refresh() {
    const top = stack[stack.length - 1];
    if (!top || !dlg().open || top.name === 'tripEdit' || top.name === 'tripPick') return;
    const y = dlg().firstChild.scrollTop, ae = document.activeElement, fk = ae && dlg().contains(ae) ? ae.id || ae.dataset.fk : null;
    Plus.draw();
    dlg().firstChild.scrollTop = y;
    const el = fk && (document.getElementById(fk) || dlg().querySelector('[data-fk="' + CSS.escape(fk) + '"]'));
    if (el) el.focus({ preventScroll: true });
  },
  draw(focus) {
    const top = stack[stack.length - 1], v = VIEWS[top.name](top.arg);
    if (!v) { Plus.back(); return; } // es. viaggio eliminato dall'altro telefono
    dlg().replaceChildren(h('div', { class: 'full-in px-full' + (v.cls ? ' ' + v.cls : '') },
      h('div', { class: 'sheet-hdr' },
        h('button', { class: 'linkbtn', type: 'button', id: 'plus-back', onclick: () => Plus.back() }, stack.length > 1 ? 'Indietro' : 'Chiudi'),
        h('h2', { id: 'plus-title', tabindex: '-1' }, v.title), v.right || h('span', { class: 'spacer', 'aria-hidden': 'true' })),
      ...v.body));
    Anim.fills(dlg(), true);
    if (focus) $('#plus-title').focus({ preventScroll: true });
  },

  /* ---------------- Home e Insight ---------------- */
  /** "Puoi spendere oggi": un numero solo. Senza budget invita a impostarlo. */
  todayCard() {
    const p = Plan.today(App.state, App.today(), App.cy());
    if (!p) return h('button', { class: 'px px-today none', type: 'button', id: 'today-card', 'data-fk': 'today-card', onclick: e => Editors.budget(e.currentTarget) },
      h('span', { class: 'px-t1' }, h('b', null, 'Quanto potete spendere oggi?'), h('span', null, 'Impostate un budget mensile e lo trovate qui.')), chev());
    const over = p.state !== 'ok';
    const used = p.quota ? Math.min(100, (p.spentToday / p.quota) * 100) : 100;
    const days = p.days === 1 ? 'ultimo giorno del mese' : 'ancora ' + p.days + ' giorni';
    return h('button', { class: 'px px-today ' + p.state, type: 'button', id: 'today-card', 'data-fk': 'today-card', onclick: e => Plus.open('today', null, e.currentTarget) },
      h('span', { class: 'px-t1' },
        h('span', null, p.state === 'over' ? 'Budget del mese finito' : over ? 'Per oggi siete oltre di' : 'Potete spendere oggi'),
        h('b', { class: 'px-num num', id: 'today-num' }, Money.format(p.state === 'over' ? 0 : Math.abs(p.left)))),
      h('span', { class: 'px-t2' }, days, chev()),
      h('span', { class: 'px-line', 'aria-hidden': 'true' }, h('i', { style: { width: (over ? 100 : Math.max(0, 100 - used)).toFixed(1) + '%' } })));
  },
  /** Promemoria in cima alla Home di chi deve una quota: c'è a ogni apertura e non si chiude, sparisce quando è saldata. */
  oweAlert() {
    const s = App.state, list = Split.open(s, s.me, 'out'), other = Calc.otherPerson(s.me);
    if (!list.length || !other) return null;
    const view = e => Plus.open('splits', { dir: 'out', off: {}, date: App.today() }, e.currentTarget);
    return h('section', { class: 'px px-owe', 'aria-label': 'Da mandare ' + toWho(other) },
      h('button', { class: 'px-owe-m', type: 'button', id: 'split-out', 'data-fk': 'split-out', onclick: view },
        h('b', null, 'Devi mandare ', h('span', { class: 'num' }, Money.format(Split.total(list))), ' ', h('span', { class: 'num' }, toWho(other))),
        h('span', null, list.length === 1 ? 'Per: ' + Split.title(s, list[0].tx) : 'Per ' + list.length + ' spese divise', chev())),
      h('button', { class: 'btn px-owe-b', type: 'button', id: 'split-paid', 'data-fk': 'split-paid', 'aria-label': 'Saldato: ho mandato ' + Money.format(Split.total(list)) + ' ' + toWho(other), onclick: e => Plus.paid(e, view) }, icon('check', 18, 2.8), 'Saldato'));
  },
  /** "Saldato" dall'avviso: una conferma sola, con le carte proposte. Se nel frattempo le quote cambiano si ricontrolla. */
  async paid(e, view) {
    const s = App.state, list = Split.open(s, s.me, 'out'), other = Calc.otherPerson(s.me), key = l => l.map(x => x.tx.id + ':' + x.left).join();
    if (!list.length) return;
    const ev = { currentTarget: e.currentTarget }, k = Split.cards(s, list);
    if (!k.fromId || !k.toId) { view(ev); return; }
    const ok = await Dialog.confirm({ title: 'Hai mandato ' + Money.format(Split.total(list)) + ' ' + toWho(other) + '?',
      message: 'Registro il passaggio con la data di oggi. L’app non sposta soldi: il bonifico si fa dalla banca.',
      detail: 'Da ' + Calc.cardName(s, k.fromId) + ' a ' + Calc.cardName(s, k.toId), confirmText: 'Saldato', cancelText: 'Non ancora' });
    if (!ok) return;
    const now = Split.open(App.state, App.state.me, 'out');
    if (key(now) !== key(list)) { Toast.show('Le quote sono appena cambiate: ricontrolla.', { icon: 'info' }); return; }
    Plus.settle(now, { fromId: k.fromId, toId: k.toId, date: App.today() }, 'out');
  },
  /** Registra il giroconto delle quote e lo festeggia. */
  settle(list, o, dir) {
    const s = App.state, me = Calc.person(s.me), other = Calc.otherPerson(s.me), inc = dir === 'in';
    const rest = Split.total(Split.open(s, s.me, 'in')) + Split.total(Split.open(s, s.me, 'out')) - Split.total(list);
    const d = ctx.actions.settleSplits(list, o);
    const quiet = Moment.settle({ cents: d.amountCents, from: inc ? other : me, to: inc ? me : other, even: rest === 0 });
    Toast.show((inc ? 'Ricevuti ' : 'Saldato: ') + Money.format(d.amountCents) + ' su ' + Calc.cardName(s, o.toId), { quiet });
  },
  /** "Giulia deve mandarti 400 €", finché non è saldata. */
  splitCard() {
    const dir = 'in', s = App.state, list = Split.open(s, s.me, dir), other = Calc.otherPerson(s.me);
    if (!list.length || !other) return null;
    return h('button', { class: 'px px-split', type: 'button', id: 'split-' + dir, 'data-fk': 'split-' + dir, onclick: e => Plus.open('splits', { dir, off: {}, date: App.today() }, e.currentTarget) },
      h('span', { class: 'px-t1' }, h('span', null, other.name + ' deve mandarti'), h('b', { class: 'px-num num' }, Money.format(Split.total(list)))),
      h('span', { class: 'px-t2' }, list.length === 1 ? Split.title(s, list[0].tx) : list.length + ' spese', chev()));
  },
  /** "Avete speso il 45% dei vostri incassi mensili": spese del mese sulle ricariche dello stesso mese. */
  incomeBox(sel, isCur, isFuture) {
    const cy = App.cy(), v = Plan.incomeShare(App.state, sel, cy);
    if (isFuture && !v.income && !v.spent) return null;
    const of = isCur ? 'dei vostri incassi mensili' : 'degli incassi di ' + cy.monthName(sel.m);
    if (v.pct === null) return h('section', { class: 'px px-inc none', id: 'ins-income', 'aria-label': 'Speso sugli incassi' },
      h('b', null, 'Nessun incasso ' + (isCur ? 'questo mese' : 'a ' + cy.monthName(sel.m))),
      h('p', null, 'Segnate lo stipendio con “Ricarica” e qui vedrete quanta parte ne avete spesa.'));
    const over = v.left < 0;
    return h('section', { class: 'px px-inc' + (over ? ' over' : ''), id: 'ins-income', 'aria-label': 'Speso sugli incassi' },
      h('p', { class: 'px-inc-t' }, 'Avete speso ', h('b', { class: 'px-num num' }, v.pct + '%'), ' ', h('span', null, of)),
      h('span', { class: 'px-line', 'aria-hidden': 'true' }, h('i', { style: { width: Math.min(100, v.pct) + '%' } })),
      h('p', null, Money.format(v.spent) + ' su ' + Money.format(v.income) + ' di ricariche. ', h('span', null, over ? 'Avete speso ' + Money.format(-v.left) + ' in più di quanto è entrato.' : v.left ? (isCur ? 'Restano ' : 'Sono rimasti ') + Money.format(v.left) + '.' : 'Li avete spesi tutti.')));
  },
  headline(sel) {
    const v = Plan.headline(App.state, sel, App.today(), App.cy());
    if (!v) return null;
    return h('section', { class: 'px px-head ' + v.tone, id: 'ins-headline', 'aria-label': 'In breve' }, h('p', { class: 'px-h1' }, v.title), h('p', { class: 'px-h2' }, v.text));
  },
  /** I pulsanti delle schermate in più, in Insight. */
  tools() {
    const s = App.state, today = App.today(), c = Plan.calendar(s, today, App.cy());
    const trip = s.trips.find(t => t.from <= today && t.to >= today) || s.trips[0];
    const b = (id, ic, title, sub, on) => h('button', { class: 'gitem', type: 'button', id, 'data-fk': id, onclick: on }, h('span', { class: 'txic', 'aria-hidden': 'true' }, icon(ic, 20)),
      h('span', { class: 'gl' }, h('span', { class: 'gt' }, title), h('span', { class: 'gs' }, sub)), chev());
    return h('section', { class: 'px group px-tools', 'aria-label': 'Altro' }, h('div', { class: 'glist' },
      b('btn-calendar', 'calendar', 'Abbonamenti e bollette', c.items.length ? (c.left ? 'Ancora ' + Money.format(c.left) + ' questo mese' : 'Tutto a posto questo mese') : 'Cosa sta per uscire e quanto costa in un anno', e => Plus.open('calendar', null, e.currentTarget)),
      b('btn-trips', 'plane', 'Viaggi ed eventi', trip ? trip.name + ', ' + Money.format(Plan.trip(s, trip, today).total) : 'Il totale di una vacanza o di una festa', e => Plus.open('trips', null, e.currentTarget))));
  },
  /** Righe di movimenti come in Home, raggruppate per giorno. */
  days(list, cardId) {
    const s = App.state, today = App.today();
    return Calc.groupByDay(list, today).map(g => h('div', { class: 'px-day' }, h('h3', null, g.label), g.items.map(t => {
      const v = TxView.describe(s, t, today, cardId ? { cardId } : {}), sub = v.sub.replace(/ · (oggi|ieri|\d+ \p{L}+)$/iu, '');
      return h('button', { class: 'txrow', type: 'button', 'data-fk': 'px-tx:' + t.id, onclick: e => Entry.open({ tx: t, trigger: e.currentTarget }) },
        h('span', { class: 'txic' + (v.neutral ? ' neutral' : ''), 'data-ic': v.icon, 'aria-hidden': 'true' }, icon(v.icon, 20)),
        h('span', { class: 'txmain' }, h('span', { class: 'txt' }, v.title), sub && sub !== v.title ? h('span', { class: 'txs' }, sub) : null),
        h('span', { class: 'txa' + (v.cls ? ' ' + v.cls : '') }, v.amount));
    })));
  },
  bars(rows) {
    const max = rows.length ? rows[0].cents : 1;
    return h('ul', { class: 'px-bars' }, rows.map(r => h('li', null, h('span', null, r.name), h('b', { class: 'num' }, Money.format(r.cents)), h('i', { 'aria-hidden': 'true' }, h('i', { 'data-ic': r.icon, style: { width: Math.max(2, (r.cents / max) * 100).toFixed(1) + '%' } })))));
  },
  /** La carta esce dalla tasca: parte da dove si trova in Home e si apre a tutto schermo. */
  openCard(c, trigger, from) {
    const r = from ? from.getBoundingClientRect() : null;
    Plus.open('card', c.id, trigger);
    const el = $('#plus-card');
    if (!r || !el || Anim.reduced() || !el.animate) return;
    const b = el.getBoundingClientRect();
    el.animate([{ transform: 'translateY(' + (r.top - b.top) + 'px) scale(' + (r.width / b.width) + ')' }, { transform: 'translateY(-14px) scale(1.02)', offset: 0.7 }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
};

/* ================= Le schermate ================= */
const VIEWS = {
  today() {
    const p = Plan.today(App.state, App.today(), App.cy());
    if (!p) return null;
    const f = Plan.forecast(App.state, App.today(), App.cy());
    const text = p.state === 'over' ? 'Tra spese fatte e ricorrenti in arrivo il budget del mese è già impegnato.'
      : p.state === 'done' ? 'Oggi avete superato la quota. Nessun problema: si ricalcola da sola sui giorni che restano.'
        : 'Se oggi spendete meno, la differenza si divide sui prossimi giorni.';
    return { title: 'Spesa di oggi', cls: 'px-v-today', body: [
      h('p', { class: 'px-big num ' + p.state }, Money.format(p.state === 'over' ? 0 : p.left)),
      h('p', { class: 'px-lead' }, 'oggi, in due. ' + text),
      p.tomorrow !== null ? h('p', { class: 'px-lead' }, 'Da domani: ', h('b', { class: 'num' }, Money.format(p.tomorrow)), ' al giorno.') : null,
      h('h3', { class: 'px-sec' }, 'Come si calcola'),
      h('div', { class: 'px-box' }, row('Budget del mese', Money.format(p.budget)), row('Già spesi', Money.format(-p.spent)), row('Ricorrenti ancora da pagare', Money.format(-p.upcoming)),
        row(p.free < 0 ? 'Oltre il budget' : 'Restano fino al ' + Dates.short(p.to), Money.format(Math.abs(p.free)), 'tot'),
        row('Giorni che mancano, oggi compreso', String(p.days)), row('Quota di oggi', Money.format(p.quota)), row('Spesi oggi', Money.format(-p.spentToday))),
      f ? h('h3', { class: 'px-sec' }, 'Previsione di fine mese') : null,
      f ? h('div', { class: 'px-box' }, row('Di questo passo', 'circa ' + Money.short(f.cents)), row('Budget', Money.format(f.budget)), f.top ? row('Pesa di più', f.top.name) : null) : null,
      f ? h('p', { class: 'hint' }, 'È una stima dal ritmo dei primi ' + f.elapsed + ' giorni, con le ricorrenti in arrivo.') : null,
      h('div', { class: 'sheet-btns' },
        h('button', { class: 'btn btn-lg', type: 'button', id: 'today-calendar', onclick: () => Plus.push('calendar') }, icon('calendar', 18, 2), 'Abbonamenti e bollette'),
        h('button', { class: 'btn btn-lg', type: 'button', id: 'today-budget', onclick: e => Editors.budget(e.currentTarget) }, icon('pencil', 18, 2), 'Modifica budget'))] };
  },

  calendar() {
    const s = App.state, today = App.today(), cy = App.cy(), l = cy.label(today), c = Plan.calendar(s, today, cy);
    const STATE = { done: 'Pagata', skip: 'Saltata', due: 'Da confermare', next: 'In arrivo' };
    const add = h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'cal-add', onclick: e => Editors.recurring(null, e.currentTarget) }, icon('plus', 18, 2.4), 'Aggiungi');
    if (!c.items.length) return { title: 'Spese fisse', body: [h('div', { class: 'px-empty' }, icon('calendar', 40, 1.6), h('b', null, 'Ancora nessuna spesa fissa'), h('p', null, 'Aggiungi affitto, bollette e abbonamenti: vedrete cosa sta per uscire e quanto costa in un anno.'), add)] };
    // griglia del mese di budget: settimane da lunedì a domenica
    const byDay = {}; for (const x of c.items) (byDay[x.date] = byDay[x.date] || []).push(x);
    const cells = []; for (let i = (Dates.weekday(c.from) + 6) % 7; i > 0; i--) cells.push(h('span', { class: 'px-c off' }));
    for (let d = c.from; d <= c.to; d = Dates.addDays(d, 1)) {
      const its = byDay[d] || [], st = its.length ? (its.find(x => x.state === 'due') || its.find(x => x.state === 'next') || its[0]).state : '';
      cells.push(h('span', { class: 'px-c' + (d === today ? ' now' : '') + (st ? ' has is-' + st : '') }, String(Dates.parts(d).d)));
    }
    const nextOne = c.items.find(x => x.state === 'next');
    return { title: 'Spese fisse', body: [
      h('p', { class: 'px-big num' }, Money.format(c.year)),
      h('p', { class: 'px-lead' }, 'in un anno, cioè ', h('b', { class: 'num' }, Money.format(c.month)), ' al mese.' + (nextOne ? ' La prossima: ' + nextOne.rec.description + ', ' + Dates.short(nextOne.date) + '.' : '')),
      h('div', { class: 'px-cal', 'aria-hidden': 'true' }, ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => h('span', { class: 'px-w' }, x)), cells),
      h('h3', { class: 'px-sec' }, cy.name(l.y, l.m)),
      h('div', { class: 'glist' }, c.items.map(x => h('button', { class: 'gitem px-rec is-' + x.state, type: 'button', 'data-fk': 'cal:' + x.rec.id, onclick: e => Editors.recurring(x.rec, e.currentTarget) },
        h('span', { class: 'px-date num' }, String(Dates.parts(x.date).d)),
        h('span', { class: 'gl' }, h('span', { class: 'gt' }, x.rec.description), h('span', { class: 'gs' }, STATE[x.state] + ' · ' + Calc.cardName(s, x.rec.cardId) + (x.rec.splitCents ? ', condivisa' : ''))),
        h('span', { class: 'gv' }, Money.format(x.rec.amountCents))))),
      h('p', { class: 'hint' }, 'Il costo annuo è l’importo di oggi per 12 mesi. Le conferme si fanno in Home, come sempre.'),
      h('div', { class: 'sheet-btns' }, add)] };
  },

  /** Quote da saldare: si scelgono le spese e si registra un solo giroconto. arg: { dir, off, fromId, toId, date }. */
  splits(a) {
    const s = App.state, today = App.today(), other = Calc.otherPerson(s.me), list = Split.open(s, s.me, a.dir), inc = a.dir === 'in';
    const title = inc ? 'Da ricevere' : 'Da mandare';
    if (!list.length) return { title, body: [h('div', { class: 'px-empty' }, icon('check', 40, 1.8), h('b', null, 'Siete pari'), h('p', null, 'Nessuna quota da saldare.'))] };
    const k = Split.cards(s, list);
    const ok = (id, cards) => (cards.some(c => c.id === id) ? id : null);
    a.fromId = ok(a.fromId, k.from) || k.fromId; a.toId = ok(a.toId, k.to) || k.toId;
    const on = () => list.filter(x => !a.off[x.tx.id]);
    const tot = h('b', { class: 'num', id: 'splits-total' });
    const go = h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'splits-save', onclick: () => {
      const l = on(); if (!l.length || !a.fromId || !a.toId) return;
      Plus.close();
      Plus.settle(l, { fromId: a.fromId, toId: a.toId, date: a.date }, a.dir);
    } }, inc ? 'Ricevuti' : 'Saldato');
    const upd = () => { const l = on(); tot.textContent = Money.format(Split.total(l)); go.disabled = !l.length || !a.fromId || !a.toId; };
    const sel = (id, cards, key) => { const e = h('select', { class: 'inp', id, onchange: () => { a[key] = e.value; } }, cards.map(c => h('option', { value: c.id }, c.name))); e.value = a[key] || ''; return e; };
    const date = h('input', { class: 'inp', id: 'splits-date', type: 'date', value: a.date, max: today, onchange: () => { if (Dates.isValid(date.value) && date.value <= today) a.date = date.value; else date.value = a.date; } });
    const none = !k.from.length ? (inc ? other.name : 'Tu') : null;
    upd();
    return { title, cls: 'px-pick', body: [
      h('p', { class: 'px-lead' }, inc ? 'Quando ' + other.name + ' ti manda i soldi, spunta le spese e tocca “Ricevuti”.' : 'Quando hai mandato i soldi ' + toWho(other) + ', spunta le spese e tocca “Saldato”.'),
      h('div', { class: 'px-day' }, list.map(x => h('button', { class: 'txrow', type: 'button', 'aria-pressed': String(!a.off[x.tx.id]), 'data-split': x.tx.id, 'data-fk': 'split:' + x.tx.id, onclick: e => { a.off[x.tx.id] = !a.off[x.tx.id]; e.currentTarget.setAttribute('aria-pressed', String(!a.off[x.tx.id])); upd(); } },
        h('span', { class: 'px-ck', 'aria-hidden': 'true' }, icon('check', 16, 3)),
        h('span', { class: 'txmain' }, h('span', { class: 'txt' }, Split.title(s, x.tx)), h('span', { class: 'txs' }, Dates.short(x.tx.date) + ', spesa di ' + Money.format(x.tx.amountCents))), h('span', { class: 'txa' }, Money.format(x.left))))),
      none ? h('p', { class: 'hint' }, none + (inc ? ' non ha' : ' non hai') + ' ancora una carta nell’app: serve per registrare il passaggio.') : h('div', { class: 'px-two' }, Editors.selectField('splits-from', inc ? 'Dalla carta di ' + other.name : 'Dalla tua carta', sel('splits-from', k.from, 'fromId')), Editors.selectField('splits-to', inc ? 'Sulla tua carta' : 'Sulla carta di ' + other.name, sel('splits-to', k.to, 'toId'))),
      none ? null : Editors.field('splits-date', 'Data', date),
      h('p', { class: 'hint' }, 'Si registra un giroconto: nei totali di casa la spesa resta contata una volta sola.'),
      h('div', { class: 'px-foot' }, h('span', null, 'Totale ', tot), go)] };
  },
  trips() {
    const s = App.state, today = App.today();
    const add = h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'trip-new', onclick: () => Plus.push('tripEdit', null) }, icon('plus', 18, 2.4), 'Nuovo viaggio o evento');
    if (!s.trips.length) return { title: 'Viaggi ed eventi', body: [h('div', { class: 'px-empty' }, icon('plane', 40, 1.6), h('b', null, 'Quanto è costata la vacanza?'), h('p', null, 'Crea un viaggio con le sue date: le spese di quei giorni si sommano da sole, senza cambiare categorie né budget.'), add)] };
    return { title: 'Viaggi ed eventi', body: [
      h('div', { class: 'px-trips' }, s.trips.map(t => { const x = Plan.trip(s, t, today); return h('button', { class: 'px-ticket', type: 'button', 'data-fk': 'trip:' + t.id, 'data-trip': t.id, onclick: () => Plus.push('trip', t.id) },
        h('span', { class: 'px-tk' }, h('b', null, t.name), h('span', null, span(t.from, t.to) + ' ' + Dates.parts(t.to).y)),
        h('span', { class: 'px-tv' }, h('b', { class: 'num' }, Money.format(x.total)), h('span', null, x.status === 'now' ? 'in corso' : x.status === 'future' ? 'in arrivo' : plural(x.list.length, 'spesa', 'spese')))); })),
      h('div', { class: 'sheet-btns' }, add)] };
  },
  trip(id) {
    const s = App.state, today = App.today(), t = s.trips.find(x => x.id === id);
    if (!t) return id === fresh ? { title: 'Viaggi ed eventi', body: [h('p', { class: 'px-lead', role: 'status' }, 'Un attimo…')] } : null;
    if (id === fresh) fresh = null;
    const x = Plan.trip(s, t, today);
    const when = x.status === 'now' ? 'Giorno ' + x.passed + ' di\u00a0' + x.days : x.status === 'future' ? (n => (n === 1 ? 'Si parte domani' : 'Tra ' + n + ' giorni'))(Dates.diffDays(today, t.from)) : plural(x.days, 'giorno', 'giorni');
    return { title: t.name, right: h('button', { class: 'linkbtn end', type: 'button', id: 'trip-edit', onclick: () => Plus.push('tripEdit', t.id) }, 'Modifica'), body: [
      h('div', { class: 'px-ticket big' }, h('span', { class: 'px-tk' }, h('span', null, span(t.from, t.to) + ' ' + Dates.parts(t.to).y), h('b', { class: 'num', id: 'trip-total' }, Money.format(x.total))),
        h('span', { class: 'px-tv' }, h('b', null, when), h('span', null, x.perDay && x.list.length ? Money.format(x.perDay) + ' al giorno' : plural(x.list.length, 'spesa', 'spese')))),
      x.complete ? null : h('p', { class: 'hint' }, 'Alcune spese sono più vecchie di quelle già caricate. ', h('button', { class: 'linkbtn sm', type: 'button', id: 'trip-history', onclick: () => ctx.store.loadHistory() }, s.historyStatus === 'loading' ? 'Carico…' : 'Carica')),
      x.cats.length ? h('h3', { class: 'px-sec' }, 'Dove sono andati') : null, x.cats.length ? Plus.bars(x.cats) : null,
      h('div', { class: 'px-sech' }, h('h3', { class: 'px-sec' }, 'Spese'), h('button', { class: 'linkbtn sm', type: 'button', id: 'trip-pick', onclick: () => Plus.push('tripPick', t.id) }, icon('pencil', 16, 2), 'Scegli')),
      ...(x.list.length ? Plus.days(x.list) : [h('p', { class: 'px-lead' }, x.status === 'future' && t.auto ? 'Le spese di quei giorni arriveranno qui da sole. Hai già comprato i biglietti? Aggiungili con “Scegli”.' : 'Ancora nessuna spesa. Aggiungile con “Scegli”.')])] };
  },
  tripEdit(id) {
    const s = App.state, today = App.today(), t = id ? s.trips.find(x => x.id === id) : null;
    if (id && !t) return null;
    const st = { auto: t ? t.auto : true };
    const name = h('input', { class: 'inp', id: 'tr-name', type: 'text', maxlength: '30', autocomplete: 'off', value: t ? t.name : '', placeholder: 'Es. Vacanza in Grecia' });
    const from = h('input', { class: 'inp', id: 'tr-from', type: 'date', value: t ? t.from : today }), to = h('input', { class: 'inp', id: 'tr-to', type: 'date', value: t ? t.to : Dates.addDays(today, 6) });
    from.addEventListener('change', () => { if (Dates.isValid(from.value) && to.value < from.value) to.value = from.value; });
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Quali spese' }, [[true, 'Quelle di quei giorni'], [false, 'Le scelgo io']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(st.auto === v), 'data-auto': String(v), onclick: () => { st.auto = v; seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.auto === String(v)))); } }, l)));
    const save = () => {
      const nm = name.value.trim();
      if (!Editors.setErr('tr-name', !nm ? 'Scrivi un nome.' : Calc.looksSensitive(nm) ? 'Non scrivere numeri di carta o IBAN.' : '')) return;
      if (!Editors.setErr('tr-from', Dates.isValid(from.value) ? '' : 'Scegli il primo giorno.')) return;
      if (!Editors.setErr('tr-to', !Dates.isValid(to.value) ? 'Scegli l’ultimo giorno.' : to.value < from.value ? 'La fine viene prima dell’inizio.' : Dates.diffDays(from.value, to.value) > 366 ? 'Al massimo un anno.' : '')) return;
      const f = { name: nm, from: from.value, to: to.value, auto: st.auto };
      if (t) { Toast.show(ctx.actions.updateTrip(t, f) ? 'Modifiche salvate' : 'Nessuna modifica da salvare'); Plus.back(); } else {
        const nid = ctx.actions.createTrip(f);
        fresh = nid; stack.pop(); stack.push({ name: 'trip', arg: nid });
        Toast.show(nm + ' creato: lo vede anche ' + Calc.otherPerson(s.me).name);
        Plus.draw(true);
      }
    };
    const del = t ? h('button', { class: 'btn btn-lg btn-danger', type: 'button', id: 'tr-delete', onclick: async () => {
      if (!await Dialog.confirm({ title: 'Eliminare “' + t.name + '”?', message: 'Sparisce solo il raggruppamento. Le spese restano dove sono, su tutti e due i telefoni.', confirmText: 'Elimina', danger: true })) return;
      ctx.actions.deleteTrip(t); stack = stack.filter(v => v.arg !== t.id);
      if (stack.length) Plus.draw(true); else Plus.close();
      Toast.show('Eliminato: ' + t.name);
    } }, icon('trash', 18, 2), 'Elimina') : null;
    return { title: t ? 'Modifica' : 'Nuovo viaggio', body: [
      Editors.field('tr-name', 'Nome', name), h('div', { class: 'px-two' }, Editors.field('tr-from', 'Dal', from), Editors.field('tr-to', 'Al', to)),
      h('div', { class: 'field' }, h('span', { class: 'flabel' }, 'Quali spese'), seg, h('p', { class: 'hint' }, 'Puoi sempre aggiungerne o toglierne una alla volta. Affitto e altre ricorrenti restano fuori.')),
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'tr-save', onclick: save }, t ? 'Salva modifiche' : 'Crea'), del)] };
  },
  tripPick(id) {
    const s = App.state, today = App.today(), t = s.trips.find(x => x.id === id);
    if (!t) return null;
    const lo = Dates.addDays(t.from, -120), hi = Dates.addDays(t.to, 45), was = {}, now = {};
    const list = Calc.sortTxs(Plan.txs(s).filter(x => x.type === 'expense' && ((x.date >= lo && x.date <= hi) || Plan.inTrip(t, x))));
    for (const x of list) was[x.id] = now[x.id] = Plan.inTrip(t, x);
    const tot = h('b', { class: 'num', id: 'pick-total' });
    const upd = () => { tot.textContent = Money.format(list.reduce((a, x) => a + (now[x.id] ? x.amountCents : 0), 0)); };
    upd();
    const save = () => {
      const marks = {}; for (const x of list) if (now[x.id] !== was[x.id]) marks[x.id] = now[x.id];
      Toast.show(ctx.actions.markTrip(t, marks) ? 'Spese aggiornate' : 'Nessuna modifica da salvare'); Plus.back();
    };
    return { title: 'Scegli le spese', cls: 'px-pick', body: [
      list.length ? null : h('p', { class: 'px-lead' }, 'Nessuna spesa vicina a queste date.'),
      ...Calc.groupByDay(list, today).map(g => h('div', { class: 'px-day' }, h('h3', null, g.label), g.items.map(x => { const v = TxView.describe(s, x, today); return h('button', { class: 'txrow', type: 'button', 'aria-pressed': String(now[x.id]), 'data-pick': x.id, onclick: e => { now[x.id] = !now[x.id]; e.currentTarget.setAttribute('aria-pressed', String(now[x.id])); upd(); } },
        h('span', { class: 'px-ck', 'aria-hidden': 'true' }, icon('check', 16, 3)), h('span', { class: 'txmain' }, h('span', { class: 'txt' }, v.title), h('span', { class: 'txs' }, v.sub)), h('span', { class: 'txa' }, v.amount)); }))),
      h('div', { class: 'px-foot' }, h('span', null, 'Totale ', tot), h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'pick-save', onclick: save }, 'Salva'))] };
  },

  card(id) {
    const s = App.state, today = App.today(), cy = App.cy(), c = Calc.card(s, id);
    if (!c) return null;
    const l = cy.label(today), r = cy.range(l.y, l.m), bal = Calc.cardBalance(c, s.transactions, s.preSums);
    const all = Calc.sortTxs(Plan.txs(s).filter(t => Calc.txTouchesCard(t, id))), month = all.filter(t => t.date >= r.from && t.date <= r.to);
    const out = month.reduce((a, t) => a + Math.max(0, -Calc.txDelta(t, id)), 0), inn = month.reduce((a, t) => a + Math.max(0, Calc.txDelta(t, id)), 0);
    const mine = Calc.canEditCard(c, App.uid), cap = 150;
    return { title: c.name, cls: 'px-v-card', right: h('button', { class: 'linkbtn end', type: 'button', id: 'plus-card-edit', onclick: e => (mine ? Editors.card(c, e.currentTarget) : Detail.card(c, e.currentTarget)) }, mine ? 'Modifica' : 'Dettagli'), body: [
      h('div', { class: 'preview', id: 'plus-card' }, h('div', { class: 'wcard' + (c.shared ? ' wcash' : '') + ' cs-' + c.style },
        h('div', { class: 'wcard-top' }, h('span', { class: 'wcard-name' }, c.name), c.last4 ? h('span', { class: 'wcard-l4' }, '•••• ' + c.last4) : null),
        h('div', null, h('div', { class: 'wcard-own' }, c.shared ? 'Contanti di casa' : 'Saldo disponibile'), h('div', { class: 'wcard-bal' + (Money.format(bal).length > 11 ? ' sm' : '') }, Money.format(bal))))),
      h('div', { class: 'px-inout' }, h('div', null, h('span', null, 'Uscite di ' + cy.monthName(l.m)), h('b', { class: 'num' }, Money.format(-out))), h('div', null, h('span', null, 'Entrate di ' + cy.monthName(l.m)), h('b', { class: 'num pos' }, Money.format(inn, { plus: true })))),
      Calc.canUseForEntry(s, c, App.uid) ? h('div', { class: 'px-acts' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'plus-card-expense', onclick: e => Entry.open({ mode: 'expense', cardId: id, trigger: e.currentTarget }) }, icon('plus', 18, 2.4), 'Aggiungi spesa')) : null,
      ...(all.length ? Plus.days(all.slice(0, cap), id) : [h('p', { class: 'px-lead' }, 'Nessun movimento su questa carta.')]),
      all.length > cap ? h('p', { class: 'hint' }, 'Qui ci sono gli ultimi ' + cap + ' movimenti: gli altri sono in Insight.') : null] };
  }
};
