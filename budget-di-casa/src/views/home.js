/* Home personale: le proprie carte (wallet) e, finché ci sono contanti, i Contanti di casa (condivisi), azioni rapide, ricorrenti da confermare, ultimi movimenti. */
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Anim, Look, Toast, TxView } from '../ui/ui.js';
import { Prefs } from '../ui/prefs.js';
import { SyncBar } from '../ui/syncbar.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { MAX_CENTS, NBSP } from '../core/constants.js';
import { App, balanceNote } from '../app.js';
import { Entry } from './entry.js';
import { Editors } from './editors.js';
import { Story } from './story.js';
import { Moment } from '../ui/moment.js';
import { Plus } from './plus.js';
import { Split } from '../core/split.js';

let importView = null; // modulo dell'importazione da screenshot, caricato al primo uso

export const Home = {
  render() {
    const s = App.state, me = s.me, person = Calc.person(me), today = App.today(), cy = App.cy();
    const own = Calc.myCards(s);
    const cards = Home.cards();
    if (!cards.some(c => c.id === App.sel)) App.sel = cards.length ? cards[0].id : null;
    const view = h('div', { class: 'view view-home' });
    // grafica Nuova: stessi pulsanti e stessi dati, disposti in un altro modo (stili in nuova.css)
    const neu = Look.isNew(), skin = neu ? Look.skin() : null;
    if (neu) {
      view.append(h('header', { class: 'hdr' },
        h('div', { class: 'hdr-l' }, h('h1', { class: 'hello', tabindex: '-1' }, 'Ciao, ' + person.name), SyncBar.el()),
        Home.avatar(person)));
    } else {
      view.append(h('header', { class: 'hdr' },
      h('div', null, h('div', { class: 'hello' }, 'Ciao, ' + person.name), h('h1', { class: 'h1', tabindex: '-1' }, 'Le tue carte')),
        Home.avatar(person)));
      view.append(SyncBar.el());
    }
    const owe = Plus.oweAlert(); if (owe) view.append(owe);
    const tot = h('strong', { class: 'num', id: 'home-total' });
    Anim.money(tot, 'ptotal:' + me, Calc.personTotal(s, me), { fromZero: App.animateCards, splitEur: skin === 'minimal' });
    if (neu && Money.format(Calc.personTotal(s, me)).length > 10) tot.classList.add('long');
    view.append(h('p', { class: 'ptotal' }, h('span', null, 'Totale personale'), tot,
      h('span', null, '· ' + own.length + (own.length === 1 ? ' carta' : ' carte'))));
    const note = balanceNote(s); if (note) view.append(note);
    if (skin === 'wallet' || skin === 'minimal') {
      view.append(h('div', { class: 'cards-' + skin + (App.animateCards ? ' anim-in' : ''), id: 'home-cards', role: 'group', 'aria-label': 'Le tue carte' }, Home.cardStack(skin)));
    } else view.append(Home.carousel(cards));
    // azioni
    const sel = () => App.sel;
    view.append(h('div', { class: 'actions' },
      h('button', { class: 'btn btn-lg btn-primary f15', type: 'button', id: 'btn-add-expense', 'data-fk': 'add-expense', onclick: e => Entry.open({ mode: 'expense', cardId: sel(), trigger: e.currentTarget }) }, icon('plus', 18, 2.4), 'Aggiungi spesa'),
      h('button', { class: 'btn btn-lg f1', type: 'button', id: 'btn-add-income', 'data-fk': 'add-income', onclick: e => Entry.open({ mode: 'income', cardId: sel(), trigger: e.currentTarget }) }, 'Ricarica')));
    view.append(h('div', { class: 'pills' },
      h('button', { class: 'pill', type: 'button', id: 'btn-transfer', 'data-fk': 'transfer', onclick: e => Entry.open({ mode: 'transfer', fromId: sel(), trigger: e.currentTarget }) }, icon('swap', neu ? 22 : 18), 'Giroconto'),
      own.length ? h('button', { class: 'pill', type: 'button', id: 'btn-withdraw', 'data-fk': 'withdraw', onclick: e => Entry.open({ mode: 'withdrawal', fromId: sel(), trigger: e.currentTarget }) }, icon('wallet', neu ? 22 : 18), 'Prelievo') : null,
      h('button', { class: 'pill', type: 'button', id: 'btn-import', 'data-fk': 'import', onclick: e => Home.openImport(e.currentTarget) }, icon('scan', neu ? 22 : 18), neu ? h('span', null, 'Importa', h('span', { class: 'sr-only' }, ' da screenshot')) : 'Importa da screenshot'),
      h('button', { class: 'pill', type: 'button', id: 'btn-manage-cards', onclick: () => App.setTab('settings', { anchor: 'sec-cards' }) }, icon('card', neu ? 22 : 18), neu ? h('span', null, 'Gestisci', h('span', { class: 'sr-only' }, ' carte')) : 'Gestisci carte'),
      cards.length > 1 ? h('button', { class: 'pill', type: 'button', id: 'btn-reorder', 'data-fk': 'reorder', onclick: e => Editors.reorder(e.currentTarget) }, icon('reorder', neu ? 22 : 18), 'Riordina') : null));
    view.append(Plus.todayCard());
    if (neu) { const st = Story.homeCard(); if (st) view.append(st); }
    const owed = Plus.splitCard(); if (owed) view.append(owed);
    // ricorrenti da confermare (solo quelle sulle proprie carte)
    for (const r of Calc.pendingRecurring(s, today, me, cy)) view.append(Home.dueCard(r));
    // movimenti della carta selezionata
    const box = neu ? h('div', { class: 'paper' }) : view;
    if (neu) view.append(box);
    box.append(h('div', { class: 'sec' },
      h('h2', { id: 'home-txs-title', tabindex: '-1' }, 'Ultimi movimenti', h('span', { class: 'h2s', id: 'home-txs-sub' })),
      h('button', { class: 'linkbtn sm', type: 'button', id: 'home-see-all', onclick: () => Home.seeAll() }, 'Vedi tutti')));
    box.append(h('div', { class: 'list', id: 'home-txs' }));
    return view;
  },
  /** Le carte nell'ordine scelto: le proprie (ordine salvato) e i Contanti dove li ha messi questo telefono. */
  cards() { return Calc.walletCards(App.state, Prefs.get().cashPos); },
  avatar(person) {
    return h('button', { class: 'avatar', type: 'button', id: 'home-avatar', 'aria-label': 'Profilo di ' + person.name + ': apri le impostazioni', onclick: () => App.setTab('settings') }, person.initial);
  },
  /** Carosello delle carte (grafica Classica e tema Notte). */
  carousel(cards) {
    const wallet = h('div', { class: 'wallet', id: 'wallet', role: 'region', 'aria-roledescription': 'carosello', 'aria-label': 'Le tue carte: scorri per cambiare carta' });
    cards.forEach((c, i) => wallet.append(Home.slide(c, i, cards.length)));
    wallet.append(h('div', { class: 'slide', role: 'group', 'aria-label': 'Nuova carta' },
      h('button', { class: 'wadd', type: 'button', id: 'home-add-card', 'data-fk': 'add-card', onclick: e => Editors.card(null, e.currentTarget) },
        h('span', { class: 'ic', 'aria-hidden': 'true' }, icon('plus', 26, 2.2)), 'Aggiungi carta')));
    const pager = h('div', { class: 'pager', id: 'pager' });
    for (let i = 0; i <= cards.length; i++) {
      pager.append(h('button', { class: 'pdot', type: 'button', 'data-fk': 'pdot:' + i, 'aria-label': i < cards.length ? 'Mostra ' + cards[i].name : 'Mostra Aggiungi carta', onclick: () => Home.goTo(i) }, h('span')));
    }
    return h('div', { class: App.animateCards ? 'anim-in' : '' }, wallet, pager);
  },
  /* ---------------- Carte nei temi Wallet e Minimal: tutte visibili, un tocco sceglie ---------------- */
  cardStack(skin) {
    const s = App.state, cards = Home.cards();
    const add = (cls, label, sz) => h('button', { class: cls, type: 'button', id: 'home-add-card', 'data-fk': 'add-card', 'aria-label': 'Aggiungi carta', onclick: e => Editors.card(null, e.currentTarget) }, icon('plus', sz, 2.3), label);
    if (skin === 'minimal') return [...cards.map(c => Home.cardRow(c)), add('crow-add', 'Aggiungi carta', 18)];
    if (!cards.length) return [add('wadd', 'Aggiungi carta', 26)];
    const front = cards.find(c => c.id === App.sel) || cards[0], i = cards.indexOf(front);
    const slide = Home.slide(front, i, cards.length);
    slide.setAttribute('tabindex', '-1');
    slide.dataset.fk = 'front';
    if (!front.shared) slide.querySelector('.wcard-top').after(h('span', { class: 'wchip', 'aria-hidden': 'true' }));
    return [add('wadd-s', 'Carta', 18),
      h('div', { class: 'stack' }, cards.filter(c => c !== front).map(c => h('button', {
        class: 'peek ' + (c.shared ? 'wcash ' : '') + 'cs-' + c.style, type: 'button', 'data-card': c.id, 'data-fk': 'pick:' + c.id, 'aria-label': 'Mostra ' + c.name + ', saldo ' + Home.balance(c), onclick: () => Home.pick(c.id)
      }, h('span', { class: 'wcard-name' }, c.name), h('span', { class: 'num' }, Home.balance(c)))), slide)];
  },
  balance(c) { return Money.format(Calc.cardBalance(c, App.state.transactions, App.state.preSums)); },
  cardRow(c) {
    const on = c.id === App.sel, s = App.state, other = Calc.otherPerson(s.me);
    const neg = c.shared && Calc.cardBalance(c, s.transactions, s.preSums) < 0;
    return h('div', { class: 'crow' + (on ? ' on' : ''), 'data-card': c.id },
      h('button', { class: 'crow-b', type: 'button', 'aria-pressed': String(on), 'data-fk': 'pick:' + c.id, onclick: e => (c.id === App.sel ? Plus.openCard(c, e.currentTarget, null) : Home.pick(c.id)) },
        h('span', { class: 'cdot cs-' + c.style, 'aria-hidden': 'true' }),
        h('span', { class: 'crow-t' }, h('span', { class: 'wcard-name' }, c.name),
          neg ? h('span', { class: 'crow-s neg', id: 'cash-neg' }, 'Spesi più contanti di quelli prelevati: controlla i movimenti')
            : c.shared || c.last4 ? h('span', { class: 'crow-s' }, c.shared ? 'Di casa, con ' + (other ? other.name : 'l’altra persona') : '•••• ' + c.last4) : null),
        h('span', { class: 'num crow-a' }, Home.balance(c))),
      on && !c.shared ? h('button', { class: 'crow-e', type: 'button', 'aria-label': 'Modifica carta ' + c.name, 'data-fk': 'edit-card:' + c.id, onclick: e => Editors.card(c, e.currentTarget) }, icon('pencil', 18, 2)) : null);
  },
  /** Sceglie la carta (come scorrere il carosello): cambiano la carta in evidenza e i suoi movimenti. */
  pick(id) {
    const box = $('#home-cards'); if (!box || id === App.sel) return;
    const skin = Look.skin();
    App.sel = id;
    box.classList.remove('anim-in');
    box.classList.add('picked');
    box.replaceChildren(...Home.cardStack(skin));
    const el = box.querySelector(skin === 'minimal' ? '[data-fk="pick:' + CSS.escape(id) + '"]' : '.slide');
    if (el) el.focus({ preventScroll: true });
    Home.renderTxs();
  },
  slide(c, i, n) {
    const s = App.state;
    const bal = Calc.cardBalance(c, s.transactions, s.preSums);
    const balEl = h('div', { class: 'wcard-bal' });
    Anim.money(balEl, 'bal:' + c.id, bal, { fromZero: App.animateCards });
    if (Money.format(bal).length > 11) balEl.classList.add('sm');
    if (c.shared) return Home.cashSlide(c, i, n, bal, balEl);
    return h('div', { class: 'slide', 'data-card': c.id, role: 'group', 'aria-roledescription': 'carta', 'aria-label': c.name + ', ' + (i + 1) + ' di ' + n },
      h('div', { class: 'wback cb-' + c.style, 'aria-hidden': 'true' }),
      h('div', { class: 'wcard cs-' + c.style },
        h('div', { class: 'wcard-top' }, h('span', { class: 'wcard-name' }, c.name),
          c.last4 ? h('span', { class: 'wcard-l4' }, h('span', { 'aria-hidden': 'true' }, '•••• '), h('span', { class: 'sr-only' }, 'termina con '), c.last4) : null),
        h('div', null, h('div', { class: 'wcard-lbl' }, 'Saldo disponibile'), balEl), Home.opener(c),
        h('button', { class: 'wcard-edit', type: 'button', 'aria-label': 'Modifica carta ' + c.name, 'data-fk': 'edit-card:' + c.id, onclick: e => Editors.card(c, e.currentTarget) }, icon('pencil', 18, 2))));
  },
  /** Tocco sulla carta: si apre a tutto schermo con i suoi movimenti (la matita resta sopra e modifica). */
  opener(c) {
    return h('button', { class: 'wcard-open', type: 'button', 'data-fk': 'open-card:' + c.id, 'aria-label': 'Apri ' + c.name + ' e i suoi movimenti', onclick: e => Plus.openCard(c, e.currentTarget, e.currentTarget.closest('.wcard')) });
  },
  /** Contanti di casa: carta condivisa, senza titolare né modifica; avviso se il saldo è negativo. */
  cashSlide(c, i, n, bal, balEl) {
    const other = Calc.otherPerson(App.state.me);
    const neg = bal < 0;
    return h('div', { class: 'slide', 'data-card': c.id, role: 'group', 'aria-roledescription': 'carta', 'aria-label': 'Contanti di casa, condivisi, ' + (i + 1) + ' di ' + n },
      h('div', { class: 'wback cb-' + c.style, 'aria-hidden': 'true' }),
      h('div', { class: 'wcard wcash cs-' + c.style },
        h('div', { class: 'wcard-top' }, h('span', { class: 'wcard-name' }, c.name),
          h('span', { class: 'wcard-tag' }, icon('wallet', 14, 2.2), 'Di casa')),
        h('div', null, h('div', { class: 'wcard-lbl' }, neg ? 'Saldo negativo' : 'Contanti disponibili · con ' + (other ? other.name : 'l’altra persona')), balEl,
          neg ? h('div', { class: 'wcard-warn', id: 'cash-neg', role: 'note' }, icon('alert', 14, 2.4), 'Spesi più contanti di quelli prelevati: controlla i movimenti') : null), Home.opener(c)));
  },
  step(wallet) {
    const a = wallet.children[0], b = wallet.children[1];
    return a && b ? b.offsetLeft - a.offsetLeft : wallet.clientWidth || 1;
  },
  mounted() {
    const wallet = $('#wallet');
    if (!wallet) { Home.renderTxs(); return; }
    const cards = Home.cards();
    const idx = Math.max(0, cards.findIndex(c => c.id === App.sel));
    wallet.scrollLeft = idx * Home.step(wallet);
    let timer = null;
    wallet.addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(() => Home.syncFromScroll(), 90); }, { passive: true });
    Home.updatePager(idx);
    Home.renderTxs();
  },
  syncFromScroll() {
    const wallet = $('#wallet'); if (!wallet) return;
    const cards = Home.cards();
    const i = Math.max(0, Math.min(cards.length, Math.round(wallet.scrollLeft / Home.step(wallet))));
    Home.updatePager(i);
    // la carta si legge dallo schermo: i dati possono essere già in un altro ordine (es. subito dopo "Riordina")
    const el = wallet.children[i], id = el && el.dataset.card;
    if (id && id !== App.sel && cards.some(c => c.id === id)) { App.sel = id; Home.renderTxs(); }
  },
  goTo(i) {
    const wallet = $('#wallet'); if (!wallet) return;
    wallet.scrollTo({ left: i * Home.step(wallet), behavior: Anim.reduced() ? 'auto' : 'smooth' });
    setTimeout(Home.syncFromScroll, Anim.reduced() ? 0 : 420);
  },
  updatePager(i) {
    const p = $('#pager'); if (!p) return;
    Array.from(p.children).forEach((d, k) => d.setAttribute('aria-current', k === i ? 'true' : 'false'));
  },
  renderTxs() {
    const box = $('#home-txs'); if (!box) return;
    const s = App.state, today = App.today(), cid = App.sel;
    const card = Calc.card(s, cid);
    $('#home-txs-sub').textContent = card ? card.name + (card.last4 ? ' · •••• ' + card.last4 : '') : '';
    $('#home-see-all').hidden = !card;
    if (!card) {
      box.replaceChildren(h('div', { class: 'empty' }, h('strong', null, 'Nessuna carta'), 'Aggiungi la tua prima carta per iniziare a registrare le spese.'));
      return;
    }
    const txs = Calc.sortTxs(s.transactions.filter(t => Calc.txTouchesCard(t, cid))).slice(0, 6);
    if (!txs.length) {
      box.replaceChildren(h('div', { class: 'empty' }, h('strong', null, 'Nessun movimento recente su ' + card.name), 'Tocca “Aggiungi spesa” per registrare il primo.'));
      return;
    }
    box.replaceChildren(...txs.map(t => {
      const v = TxView.describe(s, t, today, { cardId: cid });
      const ro = !Calc.canEditTx(t, App.uid);
      return h('button', { class: 'txrow', type: 'button', 'data-fk': 'tx:' + t.id, 'data-tx': t.id, onclick: e => Entry.open({ tx: t, trigger: e.currentTarget }) },
        h('span', { class: 'txic' + (v.neutral ? ' neutral' : ''), 'data-ic': v.icon, 'aria-hidden': 'true' }, icon(v.icon, 20)),
        h('span', { class: 'txmain' }, h('span', { class: 'txt' }, v.title),
          h('span', { class: 'txs' }, v.sub + (ro ? ' · di' + NBSP + Calc.personName(Calc.txAuthor(s, t)) : ''))),
        h('span', { class: 'txa' + (v.cls ? ' ' + v.cls : '') }, v.amount));
    }));
  },
  /** Importazione da screenshot: il codice (e il lettore di testo) si scarica solo adesso, la prima volta. */
  openImport(trigger) {
    if (trigger.getAttribute('aria-busy') === 'true') return;
    trigger.setAttribute('aria-busy', 'true');
    importView = importView || import('./import.js');
    importView.then(m => m.ImportView.open(trigger), () => {
      importView = null;
      Toast.error('Non riesco ad aprire l’importazione: controlla la connessione e riprova.');
    }).finally(() => trigger.removeAttribute('aria-busy'));
  },
  seeAll() {
    App.filters = Object.assign(Calc.defaultFilters(), { cardId: App.sel, period: 'all' });
    App.month = null;
    App.txLimit = 60;
    App.setTab('insight', { anchor: 'movimenti' });
  },
  dueCard(r) {
    const s = App.state, today = App.today(), cy = App.cy();
    const due = Calc.recurringDueDate(r, today, cy);
    const inputId = 'due-in-' + r.id, errId = 'due-err-' + r.id;
    const input = h('input', { id: inputId, type: 'text', inputmode: 'decimal', autocomplete: 'off', value: Money.toInput(r.amountCents), 'aria-describedby': errId });
    const err = h('div', { class: 'ferr', id: errId, 'aria-live': 'polite' });
    const q = r.splitCents ? h('p', { class: 'px sp-due' }) : null, who = q ? Split.debtorOf(s, r.cardId) : null;
    if (who) { const upd = () => { q.textContent = 'Condivisa: ' + who.name + ' ti manderà ' + Money.format(Split.scale(r.splitCents, r.amountCents, Money.parse(input.value) || 0)); }; input.addEventListener('input', upd); upd(); }
    return h('section', { class: 'due', 'aria-labelledby': 'due-t-' + r.id, 'data-rec': r.id },
      h('span', { class: 'badge' }, icon('repeat', 14, 2.2), 'Da confermare'),
      h('div', { class: 'due-h' }, h('div', null,
        h('h3', { class: 'due-t', id: 'due-t-' + r.id }, r.description),
        h('div', { class: 'due-s' }, Calc.categoryName(s, r.categoryId) + ' · ' + Calc.cardName(s, r.cardId) + ' · ' + (due <= today ? 'previsto il ' : 'in arrivo il ') + Dates.short(due)))),
      h('div', { class: 'due-row' },
        h('label', { class: 'sr-only', for: inputId }, 'Importo di ' + r.description + ' in euro'),
        h('div', { class: 'money-in' }, input, h('span', { 'aria-hidden': 'true' }, '€')),
        h('button', { class: 'btn', type: 'button', 'data-fk': 'due-skip:' + r.id, onclick: () => Home.skipDue(r) }, 'Salta'),
        h('button', { class: 'btn btn-primary', type: 'button', 'data-fk': 'due-ok:' + r.id, onclick: () => Home.confirmDue(r, input, err) }, 'Conferma')),
      who ? q : null, err);
  },
  confirmDue(r, input, err) {
    const cents = Money.parse(input.value);
    if (cents === null || cents <= 0 || cents > MAX_CENTS) {
      err.textContent = 'Importo non valido: scrivi ad esempio 29,90.';
      input.setAttribute('aria-invalid', 'true'); input.focus(); return;
    }
    input.blur();
    const c = Calc.card(App.state, r.cardId), before = Calc.cardBalance(c, App.state.transactions, App.state.preSums);
    ctx.actions.confirmRecurring(r, cents, App.cy());
    const q = Split.scale(r.splitCents, r.amountCents, cents), who = q ? Split.debtorOf(App.state, r.cardId) : null;
    const owes = who ? who.name + ' ti deve ' + Money.format(q) : null;
    const quiet = Moment.money({ kind: 'expense', cents, title: r.description, card: c.name, before, extra: owes });
    Toast.show(r.description + ' registrata: ' + Money.format(-cents) + (owes ? '. ' + owes : ''), { quiet });
    const t = $('#home-txs-title'); if (t) t.focus({ preventScroll: true });
  },
  skipDue(r) {
    ctx.actions.skipRecurring(r, App.cy());
    Toast.show(r.description + ': saltata per questo mese', { icon: 'info' });
    const t = $('#home-txs-title'); if (t) t.focus({ preventScroll: true });
  }
};
