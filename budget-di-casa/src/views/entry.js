/* Aggiungi / modifica spesa, ricarica, giroconto (tastierino con la virgola, importi in centesimi).
   Spese e ricariche solo sulle proprie carte; i giroconti possono coinvolgere le carte dell'altra persona.
   I movimenti registrati dall'altra persona si aprono in sola lettura. */
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Modal, Dialog, Toast, Anim, TxView } from '../ui/ui.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { PEOPLE, NBSP, MAX_INT_DIGITS } from '../core/constants.js';
import { App } from '../app.js';
import { Editors } from './editors.js';
import { Detail } from './detail.js';

const NOUN = { expense: 'spesa', income: 'ricarica', transfer: 'giroconto' };

export const Entry = {
  st: null,
  open(o) {
    const s = App.state, uid = App.uid, today = App.today();
    const tx = o.tx || null;
    if (tx && !Calc.canEditTx(tx, uid)) { Detail.tx(tx, o.trigger); return; }
    const mine = Calc.myCards(s);
    if (!tx && !mine.length) {
      Toast.show('Aggiungi prima una tua carta.', { icon: 'info' });
      Editors.card(null, o.trigger);
      return;
    }
    const active = id => { const c = Calc.card(s, id); return c && !c.archived ? id : null; };
    const activeMine = id => { const c = Calc.card(s, id); return c && !c.archived && c.ownerUid === uid ? id : null; };
    const def = activeMine(o.cardId) || (mine[0] ? mine[0].id : null);
    const fromId = tx && tx.type === 'transfer' ? tx.fromCardId : (active(o.fromId) || def);
    Entry.st = {
      editing: tx ? tx.id : null, original: tx, mode: tx ? tx.type : (o.mode || 'expense'),
      buffer: tx ? Money.bufferFrom(tx.amountCents) : '',
      cardId: tx && tx.type !== 'transfer' ? tx.cardId : def,
      fromId, toId: tx && tx.type === 'transfer' ? tx.toCardId : Entry.defaultTo(fromId),
      categoryId: tx && tx.type !== 'transfer' ? tx.categoryId : null,
      catByMode: {}, date: tx ? tx.date : today, note: tx ? (tx.note || '') : '', errField: null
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
    const other = all.find(c => c.ownerId !== from.ownerId);
    return (other || all[0] || {}).id || null;
  },
  build() {
    const st = Entry.st, s = App.state, today = App.today();
    const d = $('#dlg-entry');
    const noun = NOUN[st.mode];
    const title = st.editing ? 'Modifica ' + noun : (st.mode === 'transfer' ? 'Nuovo giroconto' : 'Nuova ' + noun);
    const saveTxt = st.editing ? 'Salva modifiche' : 'Salva ' + noun;
    const inner = h('div', { class: 'full-in' });
    inner.append(h('div', { class: 'sheet-hdr' },
      h('button', { class: 'linkbtn', type: 'button', id: 'entry-cancel', onclick: () => Modal.close(d) }, 'Annulla'),
      h('h2', { id: 'entry-title', tabindex: '-1' }, title),
      st.editing ? h('button', { class: 'linkbtn danger end', type: 'button', id: 'entry-delete', onclick: () => Entry.remove() }, 'Elimina')
        : h('span', { class: 'spacer', 'aria-hidden': 'true' })));
    if (!st.editing) {
      inner.append(h('div', { class: 'seg entry-type', role: 'group', 'aria-label': 'Tipo di movimento' },
        [['expense', 'Spesa'], ['income', 'Ricarica'], ['transfer', 'Giroconto']].map(([m, l]) =>
          h('button', { type: 'button', 'aria-pressed': String(st.mode === m), 'data-mode': m, onclick: () => Entry.setMode(m) }, l))));
    }
    inner.append(h('div', { class: 'sr-only', id: 'amount-label' }, 'Importo'),
      h('output', { class: 'amount', id: 'entry-amount', 'aria-labelledby': 'amount-label', 'aria-live': 'polite' }));
    if (st.mode === 'transfer') {
      inner.append(h('div', { class: 'xfer' },
        h('span', { class: 'xl', id: 'xfer-from-l' }, 'Da'), Entry.cardChip(st.fromId, 'from'),
        h('span', { class: 'xl', id: 'xfer-to-l' }, 'A'), Entry.cardChip(st.toId, 'to')));
    } else {
      inner.append(h('div', { class: 'cc-row' }, Entry.cardChip(st.cardId, 'card')));
      const cats = s.categories.filter(c => c.kind === st.mode && (!c.archived || c.id === st.categoryId));
      inner.append(h('div', { class: 'cats' + (cats.length <= 4 ? ' one' : ''), id: 'entry-cats', role: 'group', 'aria-label': 'Categoria' },
        cats.map(c => h('button', { class: 'cat', type: 'button', 'aria-pressed': String(st.categoryId === c.id), 'data-cat': c.id,
          onclick: e => Entry.pickCat(c.id, e.currentTarget) }, icon(c.icon, 18, 1.9), c.name))));
      if (!cats.length) inner.append(h('p', { class: 'hint mt8' }, 'Nessuna categoria disponibile: aggiungine una in Impostazioni.'));
    }
    const dateText = h('span', { id: 'entry-date-text' }, Dates.rel(st.date, today));
    const dateInput = h('input', { type: 'date', id: 'entry-date', value: st.date, max: today, 'aria-label': 'Data: ' + Dates.long(st.date),
      onchange: e => Entry.setDate(e.target.value), oninput: e => Entry.setDate(e.target.value),
      onclick: e => { try { if (e.target.showPicker) e.target.showPicker(); } catch (err) { /* picker nativo al tocco */ } } });
    inner.append(h('div', { class: 'meta-row' },
      h('label', { class: 'datechip' }, icon('calendar', 18), dateText, dateInput),
      h('input', { class: 'notein', type: 'text', id: 'entry-note', maxlength: '80', autocomplete: 'off', enterkeyhint: 'done',
        placeholder: 'Nota (facoltativa)', 'aria-label': 'Nota (facoltativa)', value: st.note,
        oninput: e => { st.note = e.target.value; if (st.errField === 'note') Entry.error(''); },
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } })));
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'];
    inner.append(h('div', { class: 'keypad', role: 'group', 'aria-label': 'Tastierino importo' }, keys.map(k =>
      h('button', { class: 'key', type: 'button', 'data-k': k, 'aria-label': k === 'back' ? 'Cancella' : k === ',' ? 'Virgola' : null,
        onclick: () => Entry.press(k) }, k === 'back' ? icon('del', 24, 1.8) : k))));
    inner.append(h('div', { class: 'entry-err', id: 'entry-err', role: 'alert' }));
    inner.append(h('div', { class: 'entry-foot' }, h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'entry-save', onclick: () => Entry.save() }, saveTxt)));
    d.replaceChildren(inner);
    Entry.updateAmount();
    requestAnimationFrame(() => Entry.revealCat(null, false));
  },
  cardChip(id, which) {
    const s = App.state, c = Calc.card(s, id);
    const bal = c ? Calc.cardBalance(c, s.transactions, s.preSums) : 0;
    const who = c && c.ownerUid !== App.uid ? ' (' + Calc.personName(c.ownerId) + ')' : '';
    const name = c ? c.name + who : 'Scegli la carta';
    const txt = c ? name + ' · ' + Money.format(bal) : name;
    // giroconto: nome e saldo su due righe, così il saldo non viene mai tagliato
    const label = c && which !== 'card'
      ? h('span', { class: 'cc-t cc-2' }, h('span', { class: 'cc-n' }, name), h('span', { class: 'cc-b' }, 'Saldo ' + Money.format(bal)))
      : h('span', { class: 'cc-t' }, txt);
    return h('button', { class: 'cardchip', type: 'button', id: 'chip-' + which, 'aria-haspopup': 'dialog',
      'aria-label': (which === 'from' ? 'Da: ' : which === 'to' ? 'A: ' : 'Carta: ') + txt + '. Cambia carta',
      onclick: e => Entry.chooseCard(which, e.currentTarget) },
    c ? h('span', { class: 'mini cs-' + c.style, 'aria-hidden': 'true' }) : null,
    label, icon('chev', 16, 2));
  },
  chooseCard(which, trigger) {
    const st = Entry.st;
    const cur = which === 'from' ? st.fromId : which === 'to' ? st.toId : st.cardId;
    const titles = { from: 'Da quale carta?', to: 'Verso quale carta?', card: 'Scegli la carta' };
    Picker.card({ title: titles[which], selected: cur, onlyMine: which === 'card', keep: which === 'card' ? (st.original && st.original.cardId) : null,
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
    st.mode = m; st.categoryId = st.catByMode[m] || null;
    Entry.error('');
    Entry.build();
    const b = $('#dlg-entry [data-mode="' + m + '"]'); if (b) b.focus({ preventScroll: true });
  },
  pickCat(id, btn) {
    Entry.st.categoryId = id;
    document.querySelectorAll('#entry-cats .cat').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === id)));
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
    el.classList.toggle('m', len > 8 && len <= 10);
    el.classList.toggle('s', len > 10);
  },
  error(msg, field) {
    const e = $('#entry-err'); if (e) e.textContent = msg || '';
    if (Entry.st) Entry.st.errField = msg ? (field || null) : null;
  },
  draft() {
    const st = Entry.st;
    const amountCents = Money.parse(st.buffer) || 0;
    const note = (st.note || '').trim();
    return st.mode === 'transfer'
      ? { type: 'transfer', amountCents, fromCardId: st.fromId, toCardId: st.toId, date: st.date, note }
      : { type: st.mode, amountCents, cardId: st.cardId, categoryId: st.categoryId, date: st.date, note };
  },
  save() {
    const st = Entry.st, s = App.state, today = App.today();
    const draft = Entry.draft();
    const errors = Calc.validateTx(s, draft, today, { uid: App.uid, original: st.original });
    if (errors.length) {
      const e0 = errors[0];
      Entry.error(e0.msg, e0.field);
      if (e0.field === 'note') { const n = $('#entry-note'); if (n) n.focus(); }
      if (e0.field === 'category') {
        const c = $('#entry-cats');
        if (c) { c.classList.remove('need'); void c.offsetWidth; c.classList.add('need'); const b = c.querySelector('.cat'); if (b) b.focus({ preventScroll: true }); }
      }
      return;
    }
    let msg;
    if (st.editing) {
      msg = ctx.actions.updateTx(st.original, draft) ? 'Modifiche salvate' : 'Nessuna modifica da salvare';
    } else {
      ctx.actions.addTx(draft);
      if (draft.type === 'transfer') msg = 'Giroconto salvato: ' + Money.format(draft.amountCents) + ' da ' + Calc.cardName(s, draft.fromCardId) + ' a ' + Calc.cardName(s, draft.toCardId);
      else msg = (draft.type === 'expense' ? 'Spesa salvata: ' + Money.format(-draft.amountCents) : 'Ricarica salvata: ' + Money.format(draft.amountCents, { plus: true })) + ' su ' + Calc.cardName(s, draft.cardId);
    }
    const fc = Calc.card(s, draft.type === 'transfer' ? draft.fromCardId : draft.cardId);
    if (!st.editing && fc && fc.ownerUid === App.uid && !fc.archived) App.sel = fc.id;
    Modal.close($('#dlg-entry'));
    Toast.show(msg);
  },
  async remove() {
    const st = Entry.st, s = App.state, t = st.original; if (!t) return;
    const noun = NOUN[t.type];
    const v = TxView.describe(s, t, App.today());
    const ok = await Dialog.confirm({
      title: t.type === 'transfer' ? 'Eliminare questo giroconto?' : 'Eliminare questa ' + noun + '?',
      message: 'Il saldo verrà ricalcolato su tutti e due i telefoni. L’operazione non si può annullare.',
      detail: v.title + ' · ' + v.amount + ' · ' + Dates.long(t.date), confirmText: 'Elimina', danger: true });
    if (!ok) return;
    Modal.close($('#dlg-entry'));
    ctx.actions.deleteTx(t);
    Toast.show(Dates.cap(noun) + ' eliminat' + (t.type === 'transfer' ? 'o' : 'a'));
  }
};

/* ---------------- Scelta carta (sheet) ---------------- */
export const Picker = {
  card(o) {
    const s = App.state, d = $('#dlg-sheet2');
    const order = PEOPLE.slice().sort((a, b) => (a.id === s.me ? -1 : b.id === s.me ? 1 : 0));
    const close = () => Modal.close(d);
    const body = h('div', { class: 'sheet-in' }, Modal.sheetHeader(o.title, 'sheet2-title', close));
    for (const p of order) {
      if (o.onlyMine && p.id !== s.me) continue;
      const cards = s.cards.filter(c => c.ownerId === p.id && (!c.archived || c.id === o.keep));
      if (!cards.length) continue;
      body.append(h('div', { class: 'pick-h' }, p.id === s.me ? 'Le tue carte' : 'Carte di ' + p.name));
      for (const c of cards) {
        const isSel = c.id === o.selected, isEx = c.id === o.exclude;
        body.append(h('button', { class: 'pick', type: 'button', 'aria-pressed': String(isSel), disabled: isEx, 'data-card': c.id,
          onclick: () => { d._trigger = null; close(); o.onPick(c.id); } },
        h('span', { class: 'mini cs-' + c.style, 'aria-hidden': 'true' }),
        h('span', { class: 'pl' }, h('span', { class: 'pt' }, c.name),
          h('span', { class: 'ps' }, (c.last4 ? '•••• ' + c.last4 + ' · ' : '') + (isEx ? 'già scelta' : 'saldo ' + Money.format(Calc.cardBalance(c, s.transactions, s.preSums))))),
        isSel ? h('span', { class: 'ck' }, icon('check', 20, 2.4)) : null));
      }
    }
    if (o.onlyMine) body.append(h('p', { class: 'hint mt12' }, 'Spese e ricariche si registrano solo sulle tue carte. Per spostare soldi verso le carte dell’altra persona usa il giroconto.'));
    d.replaceChildren(body);
    Modal.open(d, o.trigger);
    const first = d.querySelector('.pick[aria-pressed="true"]') || d.querySelector('.pick:not([disabled])');
    if (first) first.focus({ preventScroll: true });
  }
};
