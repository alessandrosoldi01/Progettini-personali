/* Aggiungi / modifica spesa, ricarica, giroconto, prelievo (tastierino con la virgola, importi in centesimi).
   Spese e ricariche solo sulle proprie carte o sui Contanti di casa (carta condivisa); i giroconti possono
   coinvolgere le carte dell'altra persona. Il prelievo è un giroconto da una propria carta ai Contanti di casa:
   non è una spesa; al primo prelievo la carta Contanti si crea da sola (transazione, serve la rete).
   I movimenti registrati dall'altra persona si aprono in sola lettura. */
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Modal, Dialog, Toast, Anim, Look, TxView } from '../ui/ui.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { PEOPLE, NBSP, MAX_INT_DIGITS, CASH_CARD_ID, CASH_CARD } from '../core/constants.js';
import { App } from '../app.js';
import { Editors } from './editors.js';
import { Detail } from './detail.js';
import { splitRow, splitState } from '../ui/split-row.js';
import { Split } from '../core/split.js';
import { Moment } from '../ui/moment.js';
import { errorMessage } from '../data/actions.js';

let receiptView = null; // lettura degli scontrini, caricata al primo uso

const NOUN = { expense: 'spesa', income: 'ricarica', transfer: 'giroconto', withdrawal: 'prelievo' };
const MASC = { transfer: true, withdrawal: true };
const modeOf = t => (Calc.isWithdrawal(t) ? 'withdrawal' : t.type);

export const Entry = {
  st: null,
  open(o) {
    const s = App.state, uid = App.uid, today = App.today();
    const tx = o.tx || null;
    if (tx && !Calc.canEditTx(tx, uid)) { Detail.tx(tx, o.trigger); return; }
    const mine = Calc.myCards(s);
    const mode = tx ? modeOf(tx) : (o.mode || 'expense');
    const cashOk = Calc.cashVisible(s) && (mode === 'expense' || mode === 'income' || mode === 'transfer');
    if (!tx && !mine.length && !cashOk) {
      Toast.show('Aggiungi prima una tua carta.', { icon: 'info' });
      Editors.card(null, o.trigger);
      return;
    }
    const active = id => { const c = Calc.card(s, id); return c && !c.archived ? id : null; };
    const activeMine = id => { const c = Calc.card(s, id); return c && !c.archived && c.ownerUid === uid ? id : null; };
    const cash = Calc.cashVisible(s) ? CASH_CARD_ID : null;
    const firstMine = mine[0] ? mine[0].id : null;
    const def = activeMine(o.cardId) || (o.cardId && o.cardId === cash ? cash : null) || firstMine || cash;
    const fromId = tx && tx.type === 'transfer' ? tx.fromCardId
      : mode === 'withdrawal' ? (activeMine(o.fromId) || activeMine(o.cardId) || firstMine) : (active(o.fromId) || def);
    Entry.st = {
      editing: tx ? tx.id : null, original: tx, mode,
      buffer: tx ? Money.bufferFrom(tx.amountCents) : '',
      cardId: tx && tx.type !== 'transfer' ? tx.cardId : def,
      fromId, toId: tx && tx.type === 'transfer' ? tx.toCardId : mode === 'withdrawal' ? CASH_CARD_ID : Entry.defaultTo(fromId),
      categoryId: tx && tx.type !== 'transfer' ? tx.categoryId : null,
      catByMode: {}, date: tx ? tx.date : today, note: tx ? (tx.note || '') : '', errField: null,
      split: tx && tx.type === 'expense' ? splitState(tx.splitCents, tx.amountCents) : { on: false, quota: null }
    };
    Entry.build();
    Modal.open($('#dlg-entry'), o.trigger);
    const first = $('#entry-title');
    if (first) first.focus({ preventScroll: true });
  },
  /** Carta di destinazione proposta: preferibilmente dell'altra persona. */
  defaultTo(fromId) {
    const s = App.state, from = Calc.card(s, fromId);
    const all = Calc.activeCards(s).filter(c => c.id !== fromId);
    if (!from) return all.length ? all[0].id : null;
    const other = all.find(c => c.ownerId && c.ownerId !== from.ownerId);
    return (other || all[0] || {}).id || null;
  },
  build() {
    const st = Entry.st, s = App.state, today = App.today();
    const d = $('#dlg-entry');
    const noun = NOUN[st.mode];
    const title = st.editing ? 'Modifica ' + noun : (MASC[st.mode] ? 'Nuovo ' : 'Nuova ') + noun;
    const saveTxt = st.editing ? 'Salva modifiche' : 'Salva ' + noun;
    const inner = h('div', { class: 'full-in' });
    // grafica Nuova: stessi campi e stesse azioni. Notte colora la parte alta, Wallet mette importo, carta, data e nota su uno scontrino
    const skin = Look.isNew() ? Look.skin() : null;
    let top = inner;
    if (skin === 'notte') { top = h('div', { class: 'etop' }); inner.append(top); }
    if (skin) Entry.tint(inner);
    top.append(h('div', { class: 'sheet-hdr' },
      h('button', { class: 'linkbtn', type: 'button', id: 'entry-cancel', onclick: () => Modal.close(d) }, 'Annulla'),
      h('h2', { id: 'entry-title', tabindex: '-1' }, title),
      st.editing ? h('button', { class: 'linkbtn danger end', type: 'button', id: 'entry-delete', onclick: () => Entry.remove() }, 'Elimina')
        : st.mode === 'expense' ? Entry.receiptButton() : h('span', { class: 'spacer', 'aria-hidden': 'true' })));
    if (!st.editing) {
      top.append(h('div', { class: 'seg entry-type', role: 'group', 'aria-label': 'Tipo di movimento' },
        [['expense', 'Spesa'], ['income', 'Ricarica'], ['transfer', 'Giroconto'], ['withdrawal', 'Prelievo']].map(([m, l]) =>
          h('button', { type: 'button', 'aria-pressed': String(st.mode === m), 'data-mode': m, onclick: () => Entry.setMode(m) }, l))));
    }
    if (skin === 'wallet') { top = h('div', { class: 'eslip' }); inner.append(top); }
    top.append(h('div', { class: 'sr-only', id: 'amount-label' }, 'Importo'),
      h('output', { class: 'amount', id: 'entry-amount', 'aria-labelledby': 'amount-label', 'aria-live': 'polite' }));
    if (st.mode === 'withdrawal') {
      const cashC = Calc.card(s, CASH_CARD_ID);
      const cashBal = cashC ? Calc.cardBalance(cashC, s.transactions, s.preSums) : 0;
      top.append(h('div', { class: 'xfer' },
        h('span', { class: 'xl', id: 'xfer-from-l' }, 'Da'), Entry.cardChip(st.fromId, 'from'),
        h('span', { class: 'xl', id: 'xfer-to-l' }, 'A'),
        h('div', { class: 'cardchip static', id: 'chip-cash', role: 'note', 'aria-label': 'A: Contanti di casa, saldo ' + Money.format(cashBal) },
          h('span', { class: 'mini wcash cs-' + CASH_CARD.style, 'aria-hidden': 'true' }),
          h('span', { class: 'cc-t cc-2' }, h('span', { class: 'cc-n' }, 'Contanti di casa'), h('span', { class: 'cc-b' }, cashC ? 'Saldo ' + Money.format(cashBal) : 'Si crea con questo prelievo')))),
      h('p', { class: 'hint mt8 wd-hint', id: 'wd-hint' }, 'I contanti vanno nella carta “Contanti” di casa, condivisa con ' + (Calc.otherPerson(s.me) || {}).name + '. Il prelievo non è una spesa: conteranno le spese pagate in contanti.'));
    } else if (st.mode === 'transfer') {
      top.append(h('div', { class: 'xfer' },
        h('span', { class: 'xl', id: 'xfer-from-l' }, 'Da'), Entry.cardChip(st.fromId, 'from'),
        h('span', { class: 'xl', id: 'xfer-to-l' }, 'A'), Entry.cardChip(st.toId, 'to')));
    } else {
      top.append(h('div', { class: 'cc-row' }, Entry.cardChip(st.cardId, 'card')));
      const cats = s.categories.filter(c => c.kind === st.mode && (!c.archived || c.id === st.categoryId));
      inner.append(h('div', { class: 'cats' + (cats.length <= 4 ? ' one' : ''), id: 'entry-cats', role: 'group', 'aria-label': 'Categoria' },
        cats.map(c => h('button', { class: 'cat', type: 'button', 'aria-pressed': String(st.categoryId === c.id), 'data-cat': c.id, 'data-ic': c.icon,
          onclick: e => Entry.pickCat(c.id, e.currentTarget) }, icon(c.icon, 18, 1.9), c.name))));
      if (!cats.length) inner.append(h('p', { class: 'hint mt8' }, 'Nessuna categoria disponibile: aggiungine una in Impostazioni.'));
    }
    const dateText = h('span', { id: 'entry-date-text' }, Dates.rel(st.date, today));
    const dateInput = h('input', { type: 'date', id: 'entry-date', value: st.date, max: today, 'aria-label': 'Data: ' + Dates.long(st.date),
      onchange: e => Entry.setDate(e.target.value), oninput: e => Entry.setDate(e.target.value),
      onclick: e => { try { if (e.target.showPicker) e.target.showPicker(); } catch (err) { /* picker nativo al tocco */ } } });
    Entry.split = null;
    if (st.mode === 'expense') Entry.split = splitRow({ id: 'entry-split', chip: true, st: st.split, amount: () => Money.parse(st.buffer) || 0, debtor: () => Split.debtorOf(App.state, st.cardId),
      onChange: () => { if (st.errField === 'split') Entry.error(''); requestAnimationFrame(() => Entry.revealCat(null, false)); } });
    (skin === 'wallet' ? top : inner).append(h('div', { class: 'meta-row' },
      h('label', { class: 'datechip' }, icon('calendar', 18), dateText, dateInput),
      h('input', { class: 'notein', type: 'text', id: 'entry-note', maxlength: '80', autocomplete: 'off', enterkeyhint: 'done',
        placeholder: 'Nota (facoltativa)', 'aria-label': 'Nota (facoltativa)', value: st.note,
        oninput: e => { st.note = e.target.value; if (st.errField === 'note') Entry.error(''); },
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } }), Entry.split ? Entry.split.chip : null));
    if (Entry.split) {
      inner.append(Entry.split.el);
      const got = st.original ? st.original.splitCents - Split.left(s, st.original) : 0;
      if (st.original && st.original.splitCents && got > 0) inner.append(h('p', { class: 'hint sp-got' }, 'Quota già ricevuta: ' + Money.format(got) + '.'));
    }
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'];
    inner.append(h('div', { class: 'keypad', role: 'group', 'aria-label': 'Tastierino importo' }, keys.map(k =>
      h('button', { class: 'key', type: 'button', 'data-k': k, 'aria-label': k === 'back' ? 'Cancella' : k === ',' ? 'Virgola' : null,
        onclick: () => Entry.press(k) }, k === 'back' ? icon('del', 24, 1.8) : k))));
    const err = h('div', { class: 'entry-err', id: 'entry-err', role: 'alert' });
    if (!skin) inner.append(err);
    // grafica Nuova: l'errore sta nella fascia fissa del pulsante, così si vede sempre
    inner.append(h('div', { class: 'entry-foot' }, skin ? err : null, h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'entry-save', onclick: () => Entry.save() }, saveTxt)));
    d.replaceChildren(inner);
    Entry.updateAmount();
    requestAnimationFrame(() => Entry.revealCat(null, false));
  },
  /** "Scontrino": foto o immagine -> importo, data, negozio e categoria proposti, da controllare. */
  receiptButton() {
    const input = h('input', { type: 'file', id: 'entry-receipt-file', class: 'imp-file', accept: 'image/*', tabindex: '-1', 'aria-hidden': 'true', 'aria-label': 'Foto dello scontrino', onchange: () => {
      const f = input.files && input.files[0]; input.value = '';
      if (f) Entry.readReceipt(f);
    } });
    return h('span', { class: 'px rc-w' }, h('button', { class: 'linkbtn end', type: 'button', id: 'entry-receipt', 'aria-label': 'Leggi da uno scontrino', onclick: () => input.click() }, icon('scan', 18, 2), 'Scontrino'), input);
  },
  readReceipt(file) {
    const st = Entry.st;
    receiptView = receiptView || import('./receipt.js');
    receiptView.then(m => m.ReceiptView.read(file, $('#entry-receipt'), r => {
      if (Entry.st !== st || !$('#dlg-entry').open) return;
      if (r.total) st.buffer = Money.bufferFrom(r.total);
      if (r.date) st.date = r.date;
      if (r.shop && !st.note.trim()) st.note = r.shop;
      if (r.categoryId && !st.categoryId) st.categoryId = r.categoryId;
      Entry.build();
    }), () => { receiptView = null; Toast.error('Non riesco ad aprire la lettura: controlla la connessione e riprova.'); });
  },
  /** Colore della finestra nella grafica Nuova: categoria scelta, oppure tipo di movimento. */
  tint(el) {
    const st = Entry.st, c = Calc.category(App.state, st.categoryId);
    const move = st.mode === 'transfer' || st.mode === 'withdrawal';
    el.dataset.ic = move ? 'move' : c ? c.icon : 'none';
  },
  cardChip(id, which) {
    const s = App.state, c = Calc.card(s, id);
    const bal = c ? Calc.cardBalance(c, s.transactions, s.preSums) : 0;
    const who = c && c.shared ? ' di casa' : c && c.ownerUid !== App.uid ? ' (' + Calc.personName(c.ownerId) + ')' : '';
    const name = c ? c.name + who : 'Scegli la carta';
    const txt = c ? name + ' · ' + Money.format(bal) : name;
    // giroconto: nome e saldo su due righe, così il saldo non viene mai tagliato
    const label = c && which !== 'card'
      ? h('span', { class: 'cc-t cc-2' }, h('span', { class: 'cc-n' }, name), h('span', { class: 'cc-b' }, 'Saldo ' + Money.format(bal)))
      : h('span', { class: 'cc-t' }, txt);
    return h('button', { class: 'cardchip', type: 'button', id: 'chip-' + which, 'aria-haspopup': 'dialog',
      'aria-label': (which === 'from' ? 'Da: ' : which === 'to' ? 'A: ' : 'Carta: ') + txt + '. Cambia carta',
      onclick: e => Entry.chooseCard(which, e.currentTarget) },
    c ? h('span', { class: 'mini ' + (c.shared ? 'wcash ' : '') + 'cs-' + c.style, 'aria-hidden': 'true' }) : null,
    label, icon('chev', 16, 2));
  },
  chooseCard(which, trigger) {
    const st = Entry.st;
    const cur = which === 'from' ? st.fromId : which === 'to' ? st.toId : st.cardId;
    const titles = { from: st.mode === 'withdrawal' ? 'Da quale carta prelevi?' : 'Da quale carta?', to: 'Verso quale carta?', card: 'Scegli la carta' };
    const o = st.original;
    const keep = which === 'card' ? (o && o.cardId) : which === 'from' ? (o && o.fromCardId) : (o && o.toCardId);
    Picker.card({ title: titles[which], selected: cur, onlyMine: which === 'card' || st.mode === 'withdrawal', keep,
      includeCash: st.mode !== 'withdrawal', withdrawal: st.mode === 'withdrawal',
      exclude: which === 'to' ? st.fromId : which === 'from' ? st.toId : null, trigger,
      onPick: id => {
        if (which === 'from') { st.fromId = id; if (st.toId === id) st.toId = Entry.defaultTo(id); }
        else if (which === 'to') st.toId = id;
        else st.cardId = id;
        Entry.build();
        const chip = $('#chip-' + which); if (chip) chip.focus({ preventScroll: true });
      } });
  },
  setMode(m) {
    const st = Entry.st; if (st.mode === m) return;
    st.catByMode[st.mode] = st.categoryId;
    const s = App.state;
    if (m === 'withdrawal') {
      const ok = id => { const c = Calc.card(s, id); return c && !c.archived && !c.shared && c.ownerUid === App.uid ? id : null; };
      st.fromId = ok(st.fromId) || ok(st.cardId) || (Calc.myCards(s)[0] || {}).id || null;
      st.toId = CASH_CARD_ID;
    } else if (st.mode === 'withdrawal' && m === 'transfer') st.toId = Entry.defaultTo(st.fromId);
    st.mode = m; st.categoryId = st.catByMode[m] || null;
    Entry.error('');
    Entry.build();
    const b = $('#dlg-entry [data-mode="' + m + '"]'); if (b) b.focus({ preventScroll: true });
  },
  pickCat(id, btn) {
    Entry.st.categoryId = id;
    document.querySelectorAll('#entry-cats .cat').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === id)));
    if (Look.isNew()) Entry.tint($('#dlg-entry .full-in'));
    Entry.error('');
    Entry.revealCat(btn, true);
  },
  /** Porta la categoria scelta interamente in vista, fermandosi su un punto di snap. */
  revealCat(btn, smooth) {
    const c = $('#entry-cats');
    const b = btn || (c && c.querySelector('.cat[aria-pressed="true"]'));
    if (!c || !b || !c.clientWidth) return;
    const pad = 20, cr = c.getBoundingClientRect();
    const pos = el => el.getBoundingClientRect().left - cr.left + c.scrollLeft;
    const left = pos(b), right = left + b.offsetWidth;
    const maxL = c.scrollWidth - c.clientWidth;
    let target = null;
    if (left < c.scrollLeft + pad - 1) target = left - pad;
    else if (right > c.scrollLeft + c.clientWidth - pad + 1) {
      const need = right + pad - c.clientWidth;
      const snaps = Array.from(c.querySelectorAll('.cat'), x => pos(x) - pad).filter(v => v >= need - 1).sort((x, y) => x - y);
      target = Math.min(snaps.length ? snaps[0] : left - pad, left - pad);
    }
    if (target === null) return;
    c.scrollTo({ left: Math.max(0, Math.min(target, maxL)), behavior: smooth && !Anim.reduced() ? 'smooth' : 'auto' });
  },
  setDate(v) {
    if (!Dates.isValid(v)) return;
    const st = Entry.st; st.date = v;
    if (st.errField === 'date') Entry.error('');
    const t = $('#entry-date-text'); if (t) t.textContent = Dates.rel(v, App.today());
    const i = $('#entry-date'); if (i) i.setAttribute('aria-label', 'Data: ' + Dates.long(v));
  },
  press(k) {
    const st = Entry.st; if (!st) return;
    const before = st.buffer;
    st.buffer = Money.keypad(st.buffer, k);
    if (before === st.buffer && /^\d$/.test(k)) {
      const [i, dec] = before.split(',');
      Entry.error(dec !== undefined ? 'Dopo la virgola bastano 2 cifre.' : (i || '').length >= MAX_INT_DIGITS ? 'Importo massimo: 999.999,99 €.' : '');
    } else if (before === st.buffer && k === ',') Entry.error('La virgola c’è già.');
    else if (st.errField === 'amount' || !st.errField) Entry.error('');
    Entry.updateAmount();
  },
  updateAmount() {
    const el = $('#entry-amount'); if (!el) return;
    const p = Money.displayParts(Entry.st.buffer);
    el.replaceChildren(h('span', { class: p.empty ? 'ghost' : '' }, p.typed), h('span', { class: 'ghost' }, p.ghost), NBSP + '€');
    const len = (p.typed + p.ghost).length;
    el.dataset.len = String(len);
    el.classList.toggle('m', len > 8 && len <= 10);
    el.classList.toggle('s', len > 10);
    if (Entry.split) Entry.split.update();
  },
  error(msg, field) {
    const e = $('#entry-err'); if (e) e.textContent = msg || '';
    if (Entry.st) Entry.st.errField = msg ? (field || null) : null;
  },
  draft() {
    const st = Entry.st;
    const amountCents = Money.parse(st.buffer) || 0;
    const note = (st.note || '').trim();
    if (st.mode === 'withdrawal') return { type: 'transfer', amountCents, fromCardId: st.fromId, toCardId: CASH_CARD_ID, date: st.date, note };
    return st.mode === 'transfer'
      ? { type: 'transfer', amountCents, fromCardId: st.fromId, toCardId: st.toId, date: st.date, note }
      : { type: st.mode, amountCents, cardId: st.cardId, categoryId: st.categoryId, date: st.date, note, ...(st.mode === 'expense' ? { splitCents: Entry.split ? Entry.split.value() : 0 } : {}) };
  },
  save() {
    const st = Entry.st, today = App.today();
    if (!st || st.busy) return;
    const draft = Entry.draft();
    const wd = Calc.isWithdrawal(draft);
    const s = wd ? Calc.withCash(App.state) : App.state;
    const errors = Calc.validateTx(s, draft, today, { uid: App.uid, original: st.original });
    if (!errors.length && st.mode === 'withdrawal') {
      const f = Calc.card(s, draft.fromCardId);
      if (!f || f.shared || f.ownerUid !== App.uid) errors.push({ field: 'card', msg: 'Scegli una delle tue carte da cui prelevare.' });
    }
    if (!errors.length && (draft.type === 'expense' || draft.type === 'income')) {
      const c = Calc.card(s, draft.cardId);
      if (c && c.shared && !Calc.canUseForEntry(s, c, App.uid, st.original && st.original.cardId)) errors.push({ field: 'card', msg: 'Nei Contanti di casa non ci sono soldi: registra prima un prelievo.' });
    }
    if (!errors.length && draft.splitCents === null) errors.push({ field: 'split', msg: 'La quota deve essere maggiore di zero e non più della spesa.' });
    if (errors.length) {
      const e0 = errors[0];
      Entry.error(e0.msg, e0.field);
      if (e0.field === 'split') { const q = $('#entry-split-quota'); if (q) q.focus(); }
      if (e0.field === 'note') { const n = $('#entry-note'); if (n) n.focus(); }
      if (e0.field === 'category') {
        const c = $('#entry-cats');
        if (c) { c.classList.remove('need'); void c.offsetWidth; c.classList.add('need'); const b = c.querySelector('.cat'); if (b) b.focus({ preventScroll: true }); }
      }
      return;
    }
    // primo prelievo: prima si crea (una volta sola) la carta Contanti di casa, poi si registra il movimento
    if (wd && !Calc.cashCard(App.state)) {
      st.busy = true;
      const btn = $('#entry-save');
      if (btn) { btn.setAttribute('aria-busy', 'true'); btn.disabled = true; btn.textContent = 'Preparo i Contanti di casa…'; }
      ctx.actions.ensureCashCard().then(() => {
        st.busy = false;
        if (Entry.st === st) Entry.commit(draft);
      }, err => {
        st.busy = false;
        if (btn) { btn.removeAttribute('aria-busy'); btn.disabled = false; btn.textContent = st.editing ? 'Salva modifiche' : 'Salva ' + NOUN[st.mode]; }
        if (Entry.st === st) Entry.error(errorMessage(err), 'card');
      });
      return;
    }
    Entry.commit(draft);
  },
  commit(draft) {
    const st = Entry.st, s = App.state;
    let msg;
    const bc = draft.type === 'transfer' ? null : Calc.card(s, draft.cardId), before = bc ? Calc.cardBalance(bc, s.transactions, s.preSums) : 0;
    if (st.editing) {
      msg = ctx.actions.updateTx(st.original, draft) ? 'Modifiche salvate' : 'Nessuna modifica da salvare';
    } else {
      ctx.actions.addTx(draft);
      if (Calc.isWithdrawal(draft)) msg = 'Prelievo salvato: ' + Money.format(draft.amountCents) + ' da ' + Calc.cardName(s, draft.fromCardId) + ' ai Contanti di casa';
      else if (draft.type === 'transfer') msg = 'Giroconto salvato: ' + Money.format(draft.amountCents) + ' da ' + Calc.cardName(s, draft.fromCardId) + ' a ' + Calc.cardName(s, draft.toCardId);
      else msg = (draft.type === 'expense' ? 'Spesa salvata: ' + Money.format(-draft.amountCents) : 'Ricarica salvata: ' + Money.format(draft.amountCents, { plus: true })) + ' su ' + Calc.cardName(s, draft.cardId);
      if (draft.splitCents) msg += '. ' + Split.debtorOf(s, draft.cardId).name + ' ti deve ' + Money.format(draft.splitCents);
    }
    const fc = Calc.card(s, draft.type === 'transfer' ? draft.fromCardId : draft.cardId);
    if (!st.editing && fc && !fc.archived && (fc.shared || fc.ownerUid === App.uid)) App.sel = fc.id;
    Modal.close($('#dlg-entry'));
    let shown = false;
    if (!st.editing && fc && draft.type !== 'transfer') {
      const c = Calc.category(s, draft.categoryId);
      shown = Moment.money({ kind: draft.type, cents: draft.amountCents, title: draft.note || (c ? c.name : draft.type === 'income' ? 'Ricarica' : 'Spesa'), card: fc.name, before, extra: draft.splitCents ? Split.debtorOf(s, draft.cardId).name + ' ti deve ' + Money.format(draft.splitCents) : null });
    }
    Toast.show(msg, { quiet: shown });
  },
  async remove() {
    const st = Entry.st, s = App.state, t = st.original; if (!t) return;
    const m = modeOf(t), noun = NOUN[m];
    const v = TxView.describe(s, t, App.today());
    const ok = await Dialog.confirm({
      title: MASC[m] ? 'Eliminare questo ' + noun + '?' : 'Eliminare questa ' + noun + '?',
      message: (t.splitCents && Split.left(s, t) < t.splitCents ? 'La quota già ricevuta resta come giroconto. ' : t.settles ? 'La quota tornerà da saldare. ' : '') + 'Il saldo verrà ricalcolato su tutti e due i telefoni. L’operazione non si può annullare.',
      detail: v.title + ' · ' + v.amount + ' · ' + Dates.long(t.date), confirmText: 'Elimina', danger: true });
    if (!ok) return;
    Modal.close($('#dlg-entry'));
    ctx.actions.deleteTx(t);
    Toast.show(Dates.cap(noun) + ' eliminat' + (MASC[m] ? 'o' : 'a'));
  }
};

/* ---------------- Scelta carta (sheet) ---------------- */
export const Picker = {
  card(o) {
    const s = App.state, d = $('#dlg-sheet2');
    const order = PEOPLE.slice().sort((a, b) => (a.id === s.me ? -1 : b.id === s.me ? 1 : 0));
    const close = () => Modal.close(d);
    const body = h('div', { class: 'sheet-in' }, Modal.sheetHeader(o.title, 'sheet2-title', close));
    const groups = [];
    for (const p of order) {
      if (o.onlyMine && p.id !== s.me) continue;
      const cards = s.cards.filter(c => !c.shared && c.ownerId === p.id && (!c.archived || c.id === o.keep));
      if (cards.length) groups.push([p.id === s.me ? 'Le tue carte' : 'Carte di ' + p.name, cards]);
    }
    // Contanti di casa: solo se ci sono contanti (o se il movimento che si modifica li usa già)
    const cash = Calc.cashCard(s);
    if (o.includeCash && cash && (Calc.cashVisible(s) || cash.id === o.keep || cash.id === o.selected)) groups.push(['Di casa (condivisi)', [cash]]);
    for (const [label, cards] of groups) {
      body.append(h('div', { class: 'pick-h' }, label));
      for (const c of cards) {
        const isSel = c.id === o.selected, isEx = c.id === o.exclude;
        body.append(h('button', { class: 'pick', type: 'button', 'aria-pressed': String(isSel), disabled: isEx, 'data-card': c.id,
          onclick: () => { d._trigger = null; close(); o.onPick(c.id); } },
        h('span', { class: 'mini ' + (c.shared ? 'wcash ' : '') + 'cs-' + c.style, 'aria-hidden': 'true' }),
        h('span', { class: 'pl' }, h('span', { class: 'pt' }, c.name),
          h('span', { class: 'ps' }, (c.last4 ? '•••• ' + c.last4 + ' · ' : '') + (isEx ? 'già scelta' : 'saldo ' + Money.format(Calc.cardBalance(c, s.transactions, s.preSums))))),
        isSel ? h('span', { class: 'ck' }, icon('check', 20, 2.4)) : null));
      }
    }
    if (o.withdrawal) body.append(h('p', { class: 'hint mt12' }, 'Si preleva da una delle tue carte: i contanti finiscono nei Contanti di casa.'));
    else if (o.onlyMine) body.append(h('p', { class: 'hint mt12' }, 'Spese e ricariche si registrano sulle tue carte o sui Contanti di casa (quando ci sono contanti). Per spostare soldi verso le carte dell’altra persona usa il giroconto.'));
    d.replaceChildren(body);
    Modal.open(d, o.trigger);
    const first = d.querySelector('.pick[aria-pressed="true"]') || d.querySelector('.pick:not([disabled])');
    if (first) first.focus({ preventScroll: true });
  }
};
