/* Dettagli in sola lettura: carte e movimenti dell'altra persona (trasparenza totale, ma si modifica
   solo ciò che è proprio, come nelle regole Firestore). */
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Modal } from '../ui/ui.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { Split } from '../core/split.js';
import { App } from '../app.js';

const row = (label, value) => h('div', { class: 'drow' }, h('dt', null, label), h('dd', null, value));

export const Detail = {
  tx(t, trigger) {
    const s = App.state, d = $('#dlg-sheet'), cy = App.cy();
    const close = () => Modal.close(d);
    const author = Calc.txAuthor(s, t);
    const authorName = Calc.personName(author) || 'l’altra persona';
    const l = cy.label(t.date);
    const amount = t.type === 'expense' ? Money.format(-t.amountCents) : t.type === 'income' ? Money.format(t.amountCents, { plus: true }) : Money.format(t.amountCents);
    const owner = id => { const c = Calc.card(s, id); return c && c.shared ? ' (di casa)' : c && c.ownerId ? ' (' + Calc.personName(c.ownerId) + ')' : ''; };
    const rows = [row('Data', Dates.long(t.date)), row('Mese di budget', cy.name(l.y, l.m))];
    if (t.type === 'transfer') rows.push(row('Da', Calc.cardName(s, t.fromCardId) + owner(t.fromCardId)), row('A', Calc.cardName(s, t.toCardId) + owner(t.toCardId)));
    else rows.push(row('Carta', Calc.cardName(s, t.cardId) + owner(t.cardId)), row('Categoria', Calc.categoryName(s, t.categoryId)));
    if (t.splitCents && Split.debtorOf(s, t.cardId)) rows.push(row('Quota di ' + Split.debtorOf(s, t.cardId).name, Money.format(t.splitCents) + (Split.left(s, t) ? ', da saldare' : ', saldata')));
    if (t.note) rows.push(row('Nota', t.note));
    const masc = t.type === 'transfer';
    rows.push(row(masc ? 'Registrato da' : 'Registrata da', authorName));
    const noun = masc ? (Calc.isWithdrawal(t) ? 'questo prelievo' : 'questo giroconto') : t.type === 'income' ? 'questa ricarica' : 'questa spesa';
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader(Calc.txLabel(t), 'sheet-title', close),
      h('div', { class: 'dbig num' + (t.type === 'income' ? ' pos' : '') }, amount),
      h('dl', { class: 'dlist' }, rows),
      h('div', { class: 'dnote' }, icon('lock', 18, 2), h('span', null, (masc ? 'Registrato da ' : 'Registrata da ') + authorName + ': solo ' + (author ? Calc.personName(author) : 'chi l’ha registrato') + ' può modificare o eliminare ' + noun + '.'))));
    Modal.open(d, trigger);
    const b = d.querySelector('.sheet-hdr .linkbtn'); if (b) b.focus({ preventScroll: true });
  },

  card(c, trigger) {
    const s = App.state, d = $('#dlg-sheet');
    const close = () => Modal.close(d);
    const owner = c.shared ? 'Alessandro e Giulia' : (Calc.personName(c.ownerId) || 'l’altra persona');
    const bal = Calc.cardBalance(c, s.transactions, s.preSums);
    const preview = h('div', { class: 'preview', 'aria-hidden': 'true' },
      h('div', { class: 'wback cb-' + c.style }),
      h('div', { class: 'wcard' + (c.shared ? ' wcash' : '') + ' cs-' + c.style },
        h('div', { class: 'wcard-top' }, h('span', { class: 'wcard-name' }, c.name), c.last4 ? h('span', { class: 'wcard-l4' }, '•••• ' + c.last4) : null),
        h('div', null, h('div', { class: 'wcard-own' }, 'Saldo calcolato · ' + owner), h('div', { class: 'wcard-bal' }, Money.format(bal)))));
    const rows = [row('Titolare', owner), row('Saldo attuale', Money.format(bal)), row('Saldo iniziale', Money.format(c.initialCents))];
    if (c.last4) rows.push(row('Ultime 4 cifre', c.last4));
    if (c.archived) rows.push(row('Stato', 'Archiviata'));
    const lock = c.shared
      ? 'Contanti di casa, condivisi: entrambi possono prelevare, spendere in contanti e rimetterli in banca con un giroconto. Ogni movimento resta di chi l’ha registrato. La carta si vede in Home finché ci sono contanti.'
      : 'Solo ' + owner + ' può modificare questa carta. Puoi usarla nei giroconti e vedere tutti i suoi movimenti.';
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader(c.shared ? 'Contanti di casa' : 'Carta di ' + owner, 'sheet-title', close),
      preview,
      h('dl', { class: 'dlist' }, rows),
      h('div', { class: 'dnote' }, icon(c.shared ? 'info' : 'lock', 18, 2), h('span', null, lock)),
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg', type: 'button', id: 'detail-card-txs', onclick: () => {
        close();
        App.filters = Object.assign(Calc.defaultFilters(), { cardId: c.id, period: 'all' });
        App.month = null;
        App.setTab('insight', { anchor: 'movimenti' });
      } }, icon('search', 18, 2), 'Vedi i movimenti'))));
    Modal.open(d, trigger);
    const b = d.querySelector('.sheet-hdr .linkbtn'); if (b) b.focus({ preventScroll: true });
  }
};
