/* Importa da screenshot: scelta delle immagini, lettura sul telefono (OCR), controllo dei movimenti trovati
   e salvataggio in un colpo solo. Questo file (con il lettore di testo) si scarica solo quando si apre
   l'importazione. Le immagini restano in memoria il tempo della lettura: non vengono inviate né salvate. */
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Modal, Dialog, Toast, Anim } from '../ui/ui.js';
import { Prefs } from '../ui/prefs.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { MAX_CENTS, CASH_CARD_ID } from '../core/constants.js';
import { parsePage, mergeRows } from '../core/ocr-parse.js';
import { ImportReview, composeNote } from '../core/import-review.js';
import { createOcrEngine } from '../ocr/engine.js';
import { CardStyle } from '../core/card-style.js';
import { App } from '../app.js';
import { Picker } from './entry.js';
import { Editors } from './editors.js';
import { errorMessage } from '../data/actions.js';

const dlg = () => $('#dlg-import');
const FORMAT_NAME = { mps: 'MPS', buddy: 'Buddybank' };
const TYPE_LABEL = { expense: 'Spesa', income: 'Ricarica', transfer: 'Giroconto' };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

const ERRORS = {
  none: ['Non riconosco questo elenco', 'Servono screenshot dell’elenco movimenti con data, descrizione e importo ben leggibili (per esempio di MPS o Buddybank). Prova con uno screenshot intero, senza ritagli né zoom.'],
  other: ['Sono screenshot di un’altra app', 'Importa un elenco alla volta: prima finisci con questo, poi riapri l’importazione per l’altro.'],
  'ocr/offline': ['Serve la connessione, solo la prima volta', 'Per leggere gli screenshot scarico il lettore di testo (circa 3 MB). Collegati a internet e riprova: dopo funziona anche offline.'],
  'ocr/init': ['Non riesco ad avviare il lettore di testo', 'Controlla la connessione e riprova. Se non funziona ancora, chiudi e riapri l’app.'],
  'ocr/image': ['Non riesco ad aprire l’immagine', 'Scegli uno screenshot (PNG o JPG) dalla galleria delle foto.'],
  'ocr/failed': ['Lettura non riuscita', 'Riprova. Se succede ancora, chiudi e riapri l’app.']
};

let S = null; // sessione di importazione aperta (null = chiusa)

function session(trigger) {
  return {
    phase: 'start', job: 0, engine: null, format: null, cardId: null, rows: [], items: [], shots: 0,
    skipped: 0, failed: 0, added: null, open: null, error: null, retry: null, index: null, input: null,
    cards: 0, unread: 0, edges: [], // card intere e non lette; righe ai bordi di ogni screenshot (card tagliate)
    unsub: null, timer: null, histAsked: false, saving: false, trigger
  };
}

/* ---------------- Pezzi dell'interfaccia ---------------- */
function header() {
  return h('div', { class: 'sheet-hdr' },
    h('button', { class: 'linkbtn', type: 'button', id: 'imp-close', onclick: () => ImportView.requestClose() }, 'Chiudi'),
    h('h2', { id: 'imp-title', tabindex: '-1' }, 'Importa da screenshot'),
    h('span', { class: 'spacer', 'aria-hidden': 'true' }));
}

/** Campo file (nascosto ma raggiungibile da tastiera) + etichetta con l'aspetto di un pulsante. */
function picker(text, cls) {
  if (!S.input) {
    S.input = h('input', { type: 'file', id: 'imp-file', class: 'imp-file', accept: 'image/*', multiple: true,
      onchange: e => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (files.length) ImportView.read(files);
      } });
  }
  return [S.input, h('label', { for: 'imp-file', class: 'btn imp-pick ' + (cls || 'btn-xl btn-primary btn-block') }, icon('image', 20, 2), text)];
}

function amountOf(it) {
  if (!it.cents) return { text: '— €', cls: ' neutral', aria: 'importo da scrivere' };
  if (it.type === 'expense') return { text: Money.format(-it.cents), cls: '' };
  if (it.type === 'income') return { text: Money.format(it.cents, { plus: true }), cls: ' pos' };
  return { text: Money.format(it.sign < 0 ? -it.cents : it.cents, { plus: true }), cls: ' neutral' };
}

function metaOf(it) {
  const s = App.state;
  const parts = [Dates.rel(it.date, App.today())];
  if (isWd(it)) parts.push('Prelievo verso i Contanti di casa');
  else if (it.type === 'transfer') parts.push(it.peerId ? (it.sign < 0 ? 'Giroconto verso ' : 'Giroconto da ') + Calc.cardName(s, it.peerId) : 'Giroconto');
  else parts.push(TYPE_LABEL[it.type]);
  if (it.note.trim()) parts.push(it.note.trim());
  return parts.join(' · ');
}

const proposal = it => it.type === 'transfer' && it.proposed && !it.answered;
/** Prelievo: giroconto in uscita verso i Contanti di casa. */
const isWd = it => it.type === 'transfer' && it.sign < 0 && it.peerId === CASH_CARD_ID;
const needsCheck = it => it.checks.amount || it.checks.date || (it.checks.sign && it.type !== 'transfer') || it.status === 'maybe' || !!it.pairMsg || !!it.quota || proposal(it);
const badge = (text, cls, ic) => h('span', { class: 'imp-b ' + cls }, icon(ic, 14, 2.2), text);

function rowHead(it) {
  const a = amountOf(it);
  const ck = h('input', { type: 'checkbox', class: 'imp-ckin', id: 'imp-ck-' + it.key, 'data-f': it.key + ':ck', checked: it.selected,
    'aria-label': 'Includi ' + (it.desc || (it.manual ? 'riga aggiunta a mano' : 'movimento')) + ', ' + (a.aria || a.text) + ', ' + Dates.long(it.date),
    'aria-describedby': 'imp-info-' + it.key, onchange: e => ImportView.toggle(it, e.target.checked) });
  return [
    h('label', { class: 'imp-ck' }, ck, h('span', { class: 'imp-box', 'aria-hidden': 'true' }, icon('check', 16, 3))),
    h('div', { class: 'imp-txt' }, h('span', { class: 'imp-desc' }, it.desc || (it.manual ? 'Riga aggiunta a mano' : 'Senza descrizione')), h('span', { class: 'imp-meta' }, metaOf(it))),
    h('span', { class: 'imp-amt' + a.cls }, a.text)];
}

function rowInfo(it) {
  const s = App.state;
  const out = [];
  const b = [];
  if (it.status === 'dup') b.push(badge(it.statusMsg, 'dup', 'check'));
  if (it.manual) b.push(badge('Aggiunta a mano', 'in', 'pencil'));
  if (it.checks.amount) b.push(badge('Controlla l’importo', 'warn', 'alert'));
  if (it.checks.date) b.push(badge('Controlla la data', 'warn', 'alert'));
  if (it.checks.sign && it.type !== 'transfer') b.push(badge(it.type === 'income' ? 'È davvero un’entrata?' : 'È davvero una spesa?', 'warn', 'alert'));
  if (it.type === 'income' && !it.status) b.push(badge('In entrata', 'in', 'down'));
  if (it.type === 'transfer' && !proposal(it) && !it.status) b.push(isWd(it) ? badge('Prelievo', 'in', 'wallet') : badge('Giroconto', 'in', 'swap'));
  if (b.length) out.push(h('div', { class: 'imp-badges' }, b));
  if (it.status === 'maybe') {
    const other = it.type === 'income' ? 'un’altra entrata' : it.type === 'transfer' ? 'un altro giroconto' : 'un’altra spesa';
    out.push(h('p', { class: 'imp-msg warn' }, it.statusMsg + '. Includi la riga solo se è ' + other + '.'));
  }
  if (it.quota) {
    out.push(h('div', { class: 'imp-q' },
      h('p', { class: 'imp-qt' }, h('span', { class: 'imp-b xfer' }, icon('swap', 14, 2.2), 'Possibile quota'), h('span', null, (it.sign < 0 ? 'È la tua quota di ' : 'È la quota di ' + (Calc.otherPerson(s.me) || {}).name + ' per ') + it.quota.title + '?')),
      h('div', { class: 'imp-qb' },
        h('button', { class: 'btn btn-primary', type: 'button', 'data-f': it.key + ':yes', onclick: () => ImportView.answerQuota(it) }, 'Sì, è la quota'),
        h('button', { class: 'btn', type: 'button', 'data-f': it.key + ':no', onclick: () => ImportView.answer(it, false) }, it.sign < 0 ? 'No, è una spesa' : 'No, è un’entrata'))));
  } else if (proposal(it) && isWd(it)) {
    out.push(h('div', { class: 'imp-q' },
      h('p', { class: 'imp-qt' }, h('span', { class: 'imp-b xfer' }, icon('wallet', 14, 2.2), 'Possibile prelievo'), h('span', null, 'È un prelievo di contanti? Andrà nei Contanti di casa, condivisi.')),
      h('div', { class: 'imp-qb' },
        h('button', { class: 'btn btn-primary', type: 'button', 'data-f': it.key + ':yes', onclick: () => ImportView.answer(it, true) }, 'Sì, è un prelievo'),
        h('button', { class: 'btn', type: 'button', 'data-f': it.key + ':no', onclick: () => ImportView.answer(it, false) }, 'No, è una spesa'))));
  } else if (proposal(it)) {
    const peer = it.peerId ? Calc.cardName(s, it.peerId) : null;
    const q = it.sign < 0 ? (peer ? 'È un giroconto verso ' + peer + '?' : 'È un giroconto verso un’altra carta?')
      : (peer ? 'È un giroconto da ' + peer + '?' : 'È un giroconto da un’altra carta?');
    out.push(h('div', { class: 'imp-q' },
      h('p', { class: 'imp-qt' }, h('span', { class: 'imp-b xfer' }, icon('swap', 14, 2.2), 'Possibile giroconto'), h('span', null, q)),
      h('div', { class: 'imp-qb' },
        h('button', { class: 'btn btn-primary', type: 'button', 'data-f': it.key + ':yes', onclick: () => ImportView.answer(it, true) }, 'Sì, è un giroconto'),
        h('button', { class: 'btn', type: 'button', 'data-f': it.key + ':no', onclick: () => ImportView.answer(it, false) }, it.sign < 0 ? 'No, è una spesa' : 'No, è un’entrata'))));
  }
  if (it.pairMsg) out.push(h('p', { class: 'imp-msg warn' }, it.pairMsg));
  if (it.old) out.push(h('p', { class: 'imp-msg' }, s.historyStatus === 'loading' ? 'Controllo i movimenti più vecchi…' : 'Movimento vecchio: non posso controllare se è già inserito.'));
  if (it.error) out.push(h('p', { class: 'imp-msg err' }, it.error));
  return out;
}

function rowTools(it) {
  const s = App.state;
  const label = it.desc || 'movimento';
  let sel;
  if (it.type === 'transfer') {
    const id = 'imp-peer-' + it.key;
    const cards = Calc.activeCards(s).filter(c => c.id !== S.cardId && !c.shared);
    sel = h('div', { class: 'imp-selw' },
      h('span', { class: 'imp-pre', 'aria-hidden': 'true' }, it.sign < 0 ? 'Verso' : 'Da'),
      h('label', { class: 'sr-only', for: id }, (it.sign < 0 ? 'Carta che riceve il giroconto: ' : 'Carta da cui arriva il giroconto: ') + label),
      h('div', { class: 'selw imp-selbox' },
        h('select', { class: 'inp imp-sel', id, 'data-f': it.key + ':peer', onchange: e => ImportView.setPeer(it, e.target.value) },
          h('option', { value: '', selected: !it.peerId }, 'Scegli la carta'),
          cards.map(c => h('option', { value: c.id, selected: c.id === it.peerId }, c.name + (c.ownerUid !== App.uid ? ' (' + Calc.personName(c.ownerId) + ')' : ''))),
          // i Contanti di casa (prelievo) si possono scegliere anche se la carta non c'è ancora: nasce al salvataggio
          it.sign < 0 || Calc.cashVisible(s) ? h('option', { value: CASH_CARD_ID, selected: it.peerId === CASH_CARD_ID }, it.sign < 0 ? 'Contanti di casa (prelievo)' : 'Contanti di casa') : null),
        icon('chev', 16, 2)));
  } else {
    const id = 'imp-cat-' + it.key;
    const cur = ImportReview.categoryOf(it);
    const cats = s.categories.filter(c => c.kind === it.type && (!c.archived || c.id === cur));
    sel = h('div', { class: 'imp-selw' },
      h('label', { class: 'sr-only', for: id }, 'Categoria: ' + label),
      h('div', { class: 'selw imp-selbox' },
        h('select', { class: 'inp imp-sel', id, 'data-f': it.key + ':cat', onchange: e => ImportView.setCat(it, e.target.value) },
          cats.length ? cats.map(c => h('option', { value: c.id, selected: c.id === cur }, c.name)) : h('option', { value: '' }, 'Nessuna categoria')),
        icon('chev', 16, 2)));
  }
  const open = S.open === it.key;
  return [sel, h('button', { class: 'linkbtn sm imp-editbtn', type: 'button', 'data-f': it.key + ':edit', 'aria-expanded': String(open),
    'aria-controls': 'imp-edit-' + it.key, 'aria-label': (open ? 'Chiudi la modifica: ' : 'Modifica: ') + label,
    onclick: () => ImportView.toggleEdit(it) }, icon(open ? 'x' : 'pencil', 16, 2), open ? 'Chiudi' : 'Modifica')];
}

function rowEditor(it) {
  const k = it.key, today = App.today();
  const date = h('input', { type: 'date', class: 'inp', id: 'imp-d-' + k, value: it.date, max: today, required: true,
    onchange: e => ImportView.setDate(it, e.target.value) });
  const amount = h('input', { type: 'text', class: 'inp num imp-amtin', id: 'imp-a-' + k, value: it.cents ? Money.toInput(it.cents) : '', inputmode: 'decimal',
    placeholder: '0,00', autocomplete: 'off', enterkeyhint: 'done', oninput: e => ImportView.setAmount(it, e.target.value, false), onchange: e => ImportView.setAmount(it, e.target.value, true) });
  const desc = h('input', { type: 'text', class: 'inp', id: 'imp-t-' + k, value: it.desc, maxlength: '80', autocomplete: 'off', enterkeyhint: 'done',
    oninput: e => ImportView.setDesc(it, e.target.value, false), onchange: e => ImportView.setDesc(it, e.target.value, true) });
  const note = h('input', { type: 'text', class: 'inp', id: 'imp-n-' + k, value: it.note, maxlength: '40', autocomplete: 'off', enterkeyhint: 'done',
    placeholder: 'Facoltativa', oninput: e => ImportView.setNote(it, e.target.value) });
  const blurOnEnter = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  for (const i of [amount, desc, note]) i.addEventListener('keydown', blurOnEnter);
  return [
    h('div', { class: 'imp-grid' }, Editors.field('imp-d-' + k, 'Data', date), Editors.field('imp-a-' + k, 'Importo (€)', amount)),
    Editors.field('imp-t-' + k, 'Descrizione', desc),
    h('div', { class: 'field' }, h('span', { class: 'flabel', id: 'imp-ty-' + k }, 'Tipo'),
      h('div', { class: 'seg imp-seg', role: 'group', 'aria-labelledby': 'imp-ty-' + k },
        ['expense', 'income', 'transfer'].map(t => h('button', { type: 'button', 'data-t': t, 'aria-pressed': String(it.type === t), onclick: () => ImportView.setType(it, t) }, TYPE_LABEL[t])))),
    Editors.field('imp-n-' + k, 'Nota', note),
    h('p', { class: 'hint imp-preview', id: 'imp-pv-' + k }, previewOf(it)),
    h('button', { class: 'btn btn-block imp-done', type: 'button', onclick: () => ImportView.toggleEdit(it) }, 'Fatto'),
    it.manual ? h('button', { class: 'linkbtn sm danger imp-del', type: 'button', onclick: () => ImportView.removeRow(it) }, icon('trash', 16, 2), 'Elimina questa riga') : null].filter(Boolean);
}

const previewOf = it => 'Nel movimento: «' + (composeNote(it.desc, it.note) || '—') + '»';

/** Ridisegna intestazione, avvisi e strumenti di una riga (mai l'editor aperto: chi scrive non perde il campo). */
function paintRow(it) {
  const li = document.getElementById('imp-row-' + it.key);
  if (!li) return;
  const ae = document.activeElement;
  const f = ae && li.contains(ae) && !ae.closest('.imp-edit') && ae.dataset ? ae.dataset.f : null;
  li.className = 'imp-row' + (it.selected ? '' : ' off') + (needsCheck(it) ? ' warn' : '') + (it.error ? ' bad' : '');
  const [head, info, tools, edit] = li.children;
  head.replaceChildren(...rowHead(it));
  const inf = rowInfo(it);
  info.replaceChildren(...inf);
  info.hidden = !inf.length;
  tools.replaceChildren(...rowTools(it));
  if (S.open === it.key && edit.hidden) { edit.replaceChildren(...rowEditor(it)); edit.hidden = false; }
  else if (S.open !== it.key && !edit.hidden) { edit.replaceChildren(); edit.hidden = true; }
  if (!edit.hidden) {
    const pv = edit.querySelector('.imp-preview'); if (pv) pv.textContent = previewOf(it);
    edit.querySelectorAll('.imp-seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === it.type)));
  }
  if (f) { const t = li.querySelector('[data-f="' + CSS.escape(f) + '"]'); if (t) t.focus({ preventScroll: true }); }
}

function rowEl(it) {
  return h('li', { class: 'imp-row', id: 'imp-row-' + it.key, 'data-key': it.key },
    h('div', { class: 'imp-head' }), h('div', { class: 'imp-info', id: 'imp-info-' + it.key }), h('div', { class: 'imp-tools' }),
    h('div', { class: 'imp-edit', id: 'imp-edit-' + it.key, hidden: true }));
}

/**
 * Card tagliate rimaste fuori dall'elenco: quelle in cima allo screenshot più in alto e in fondo a quello
 * più in basso. Le altre stanno, intere, nello screenshot accanto (sovrapposto o che continua da lì).
 */
function lostCuts() {
  const rows = S.rows;
  const now = r => { let x = r; for (let k = 0; x && x.twin && k < 50; k++) x = x.twin; return x; };
  let n = 0;
  for (const e of S.edges) {
    if (e.cutTop && rows.indexOf(now(e.first)) === 0) n += e.cutTop;
    if (e.cutBottom && rows.length && rows.indexOf(now(e.last)) === rows.length - 1) n += e.cutBottom;
  }
  return n;
}

function notes() {
  const out = [];
  const note = (text, warn) => h('p', { class: 'dnote' + (warn ? ' warnnote' : '') }, icon(warn ? 'alert' : 'info', 18, 2), h('span', null, text));
  // rete di sicurezza: card intere viste negli screenshot e righe lette
  if (S.cards) {
    const many = S.shots > 1;
    const count = 'Card intere ' + (many ? 'negli screenshot' : 'nello screenshot') + ': ' + S.cards + ' · righe lette: ' + (S.cards - S.unread);
    if (S.unread) {
      out.push(note(count + '. ' + (S.unread === 1 ? 'Una card non sono riuscito a leggerla' : S.unread + ' card non sono riuscito a leggerle') +
        ': controlla lo screenshot e aggiungi quello che manca con «Aggiungi riga».', true));
    } else out.push(note(count + (many ? ' (quelle ripetute contano una volta).' : '.')));
  }
  const lost = lostCuts();
  if (lost) {
    out.push(note((lost === 1 ? 'Una card era tagliata' : lost + ' card erano tagliate') + ' dal bordo ' + (S.shots > 1 ? 'degli screenshot' : 'dello screenshot') +
      ': ' + (lost === 1 ? 'l’ho lasciata fuori. Se ti serve, aggiungi uno screenshot che la mostri intera.' : 'le ho lasciate fuori. Se ti servono, aggiungi uno screenshot che le mostri intere.')));
  }
  if (S.added !== null) {
    out.push(note(S.added ? (S.added === 1 ? 'Aggiunto 1 movimento nuovo' : 'Aggiunti ' + S.added + ' movimenti nuovi') + ': le parti già lette contano una volta sola.'
      : 'Nessun movimento nuovo: le righe di questo screenshot c’erano già.'));
  }
  if (S.skipped) out.push(note((S.skipped === 1 ? '1 screenshot è' : S.skipped + ' screenshot sono') + ' di un’altra app: ' + (S.skipped === 1 ? 'l’ho lasciato' : 'li ho lasciati') + ' da parte. Importa' + (S.skipped === 1 ? 'lo' : 'li') + ' dopo, a parte.', true));
  if (S.failed) out.push(note((S.failed === 1 ? 'In 1 screenshot' : 'In ' + S.failed + ' screenshot') + ' non ho trovato movimenti leggibili.', true));
  const dup = S.items.filter(it => it.status === 'dup').length;
  if (dup) out.push(note((dup === 1 ? '1 movimento risulta già inserito: l’ho lasciato fuori' : dup + ' movimenti risultano già inseriti: li ho lasciati fuori') + ' (puoi includerli lo stesso).'));
  return out;
}

function paintNotes() { const n = $('#imp-notes'); if (n) n.replaceChildren(...notes()); }

function paintFooter() {
  const sum = ImportReview.summary(S.items);
  const cnt = $('#imp-count'), btn = $('#imp-save'), pend = $('#imp-pend');
  if (!cnt || !btn) return;
  cnt.textContent = (sum.n === 1 ? '1 di ' + sum.total + ' selezionato' : sum.n + ' di ' + sum.total + ' selezionati') +
    (sum.n ? ' · Totale ' + Money.format(sum.net, { plus: true }) : '');
  const ask = S.items.filter(it => proposal(it) && !it.selected && !it.status).length;
  pend.textContent = ask ? (ask === 1 ? '1 possibile giroconto da confermare' : ask + ' possibili giroconti da confermare') : '';
  btn.textContent = sum.n ? (sum.n === 1 ? 'Aggiungi 1 movimento' : 'Aggiungi ' + sum.n + ' movimenti') : 'Nessun movimento selezionato';
  btn.disabled = !sum.n;
}

function setFootErr(msg) { const e = $('#imp-err'); if (e) e.textContent = msg || ''; }

/* ---------------- Schermate ---------------- */
const Screens = {
  start() {
    return [header(),
      h('div', { class: 'imp-hero', 'aria-hidden': 'true' }, icon('scan', 32, 1.9)),
      h('p', { class: 'lead imp-lead' }, 'Fai uno screenshot dell’elenco movimenti nell’app della banca e sceglilo qui: preparo i movimenti, tu li controlli e li aggiungi.'),
      h('ul', { class: 'imp-tips' },
        h('li', null, icon('check', 18, 2.2), h('span', null, 'Pensato per gli elenchi di MPS e Buddybank; con altre app funziona se data, descrizione e importo sono leggibili.')),
        h('li', null, icon('image', 18, 2), h('span', null, 'Puoi sceglierne più di uno: le parti che si ripetono contano una volta sola.')),
        h('li', null, icon('shield', 18, 2), h('span', null, 'Gli screenshot si leggono sul telefono: non vengono inviati né salvati.'))),
      h('p', { class: 'hint imp-first' }, 'La prima volta scarico il lettore di testo (circa 3 MB); poi funziona anche offline.'),
      h('div', { class: 'imp-foot' }, picker('Scegli screenshot'))];
  },
  reading() {
    return [header(),
      h('div', { class: 'imp-reading' },
        h('span', { class: 'spinner imp-spin', 'aria-hidden': 'true' }),
        h('p', { class: 'imp-rtext', id: 'imp-status', role: 'status', 'aria-live': 'polite', tabindex: '-1' }, 'Preparo il lettore di testo…'),
        h('div', { class: 'track imp-track', id: 'imp-progress', role: 'progressbar', 'aria-label': 'Avanzamento della lettura',
          'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, h('div', { class: 'fill imp-fill' })),
        h('p', { class: 'hint' }, 'Le immagini restano sul telefono.'),
        h('button', { class: 'btn imp-cancel', type: 'button', id: 'imp-cancel', onclick: () => ImportView.cancelRead() }, 'Annulla'))];
  },
  error() {
    const [title, text] = ERRORS[S.error] || ERRORS.none;
    return [header(),
      h('div', { class: 'imp-err' },
        h('div', { class: 'imp-hero warn', 'aria-hidden': 'true' }, icon('alert', 30, 2)),
        h('h3', { class: 'imp-h', id: 'imp-err-title', tabindex: '-1' }, title),
        h('p', { class: 'lead imp-lead' }, text)),
      h('div', { class: 'imp-foot' },
        S.retry ? h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'imp-retry', onclick: () => ImportView.read(S.retry) }, 'Riprova') : null,
        picker(S.retry ? 'Scegli altri screenshot' : 'Scegli un altro screenshot', S.retry ? 'btn-lg btn-block' : null),
        S.items.length ? h('button', { class: 'btn btn-lg btn-block', type: 'button', id: 'imp-back', onclick: () => ImportView.show('review', { focus: '#imp-found' }) }, 'Torna ai movimenti') : null)];
  },
  review() {
    const s = App.state, c = Calc.card(s, S.cardId), n = S.items.filter(it => !it.manual).length, hand = S.items.length - n;
    const fname = FORMAT_NAME[S.format];
    const chip = h('button', { class: 'cardchip', type: 'button', id: 'imp-card', 'aria-haspopup': 'dialog',
      'aria-label': 'Carta: ' + (c ? c.name : 'nessuna') + '. Cambia carta',
      onclick: e => Picker.card({ title: 'Su quale carta?', selected: S.cardId, onlyMine: true, trigger: e.currentTarget, onPick: id => ImportView.setCard(id) }) },
    c ? h('span', { class: 'mini cs-' + c.style, 'aria-hidden': 'true' }) : null, h('span', { class: 'cc-t' }, c ? c.name : 'Scegli la carta'), icon('chev', 16, 2));
    return [header(),
      h('div', { class: 'imp-sum' },
        h('h3', { class: 'imp-h', id: 'imp-found', tabindex: '-1' }, 'Ho trovato ' + plural(n, 'movimento', 'movimenti')),
        h('p', { class: 'imp-sub' }, (fname ? 'Elenco ' + fname : 'Elenco movimenti') + ' · ' + plural(S.shots, 'screenshot', 'screenshot') +
          (hand ? ' · ' + (hand === 1 ? '1 riga aggiunta' : hand + ' righe aggiunte') + ' a mano' : '') + ' · controlla e scegli cosa aggiungere')),
      h('div', { class: 'imp-cardrow' }, h('span', { class: 'imp-cardl', 'aria-hidden': 'true' }, 'Sulla carta'), chip),
      h('div', { class: 'imp-notes', id: 'imp-notes' }, notes()),
      h('ul', { class: 'imp-list', id: 'imp-list', 'aria-label': 'Movimenti trovati' }, S.items.map(rowEl)),
      h('div', { class: 'imp-more' },
        h('button', { class: 'btn btn-lg btn-block', type: 'button', id: 'imp-addrow', onclick: () => ImportView.addRow() }, icon('plus', 20, 2.2), 'Aggiungi riga'),
        picker('Aggiungi altri screenshot', 'btn-lg btn-block')),
      h('div', { class: 'imp-foot' },
        h('p', { class: 'imp-count', id: 'imp-count', role: 'status', 'aria-live': 'polite' }),
        h('p', { class: 'imp-pend', id: 'imp-pend' }),
        h('div', { class: 'imp-ferr', id: 'imp-err', role: 'alert' }),
        h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'imp-save', onclick: () => ImportView.save() }, 'Aggiungi'))];
  }
};

function onClose() {
  const d = dlg();
  d.removeEventListener('close', onClose);
  d.removeEventListener('cancel', onCancel);
  const sess = S;
  S = null;
  if (!sess) return;
  sess.job += 1;
  if (sess.engine) sess.engine.terminate().catch(() => {});
  if (sess.unsub) sess.unsub();
  clearTimeout(sess.timer);
  d.replaceChildren();
}
function onCancel(e) { e.preventDefault(); ImportView.requestClose(); }

/** Nuovi dati (anche dall'altro telefono): si ricontrollano i movimenti già inseriti. */
function onStore(kind) {
  if (kind === 'meta' || !S) return;
  clearTimeout(S.timer);
  S.timer = setTimeout(() => {
    if (!S || S.phase !== 'review') return;
    const c = Calc.card(App.state, S.cardId);
    if (!c || c.archived || c.ownerUid !== App.uid) {
      S.cardId = ImportReview.pickCard(App.state, S.format, null, null);
      ImportView.show('review');
      return;
    }
    refresh();
  }, 150);
}

function refresh() {
  ImportReview.annotate(S.items, { state: App.state, cardId: S.cardId, today: App.today() });
  for (const it of S.items) paintRow(it);
  paintNotes();
  paintFooter();
  maybeHistory();
}

/** Movimenti più vecchi dei mesi caricati: si scarica lo storico per controllare i doppioni. */
function maybeHistory() {
  const s = App.state;
  if (S.histAsked || s.history || !S.items.some(it => it.old)) return;
  S.histAsked = true;
  ctx.store.loadHistory();
}

const compatible = (a, b) => !a || !b || a === b || a === 'generic' || b === 'generic';

export const ImportView = {
  open(trigger) {
    const s = App.state;
    if (!Calc.myCards(s).length) {
      Toast.show('Aggiungi prima una tua carta.', { icon: 'info' });
      Editors.card(null, trigger);
      return;
    }
    const d = dlg();
    if (S) onClose();
    S = session(trigger);
    d.addEventListener('close', onClose);
    d.addEventListener('cancel', onCancel);
    S.unsub = ctx.store.onChange(onStore);
    ImportView.show('start', { noFocus: true });
    Modal.open(d, trigger);
    const t = $('#imp-title'); if (t) t.focus({ preventScroll: true });
  },
  show(phase, opts) {
    const o = opts || {};
    if (!S) return;
    S.phase = phase;
    const inner = h('div', { class: 'full-in imp imp-' + phase });
    inner.append(...(Screens[phase] || Screens.start)());
    dlg().replaceChildren(inner);
    if (phase === 'review') { for (const it of S.items) paintRow(it); paintFooter(); }
    if (o.noFocus) return;
    const f = (o.focus && $(o.focus)) || $('#imp-title');
    if (f) f.focus({ preventScroll: true });
  },
  async requestClose() {
    if (!S) return;
    if (S.phase === 'review' && S.items.some(it => it.selected)) {
      const ok = await Dialog.confirm({ title: 'Uscire senza aggiungere?', message: 'I movimenti letti dagli screenshot non verranno salvati.', confirmText: 'Esci', cancelText: 'Resta' });
      if (!ok) return;
    }
    Modal.close(dlg());
  },

  /* ---------------- Lettura ---------------- */
  async read(files) {
    const sess = S;
    if (!sess || !files.length) return;
    const job = ++sess.job;
    const alive = () => S === sess && sess.job === job;
    sess.retry = null;
    ImportView.show('reading', { focus: '#imp-status' });
    const n = files.length;
    let cur = 0;
    const status = text => { const el = $('#imp-status'); if (el && el.textContent !== text) el.textContent = text; };
    const progress = p => {
      const bar = $('#imp-progress'); if (!bar) return;
      const v = Math.max(0, Math.min(100, Math.round(p * 100)));
      bar.setAttribute('aria-valuenow', String(v));
      bar.firstChild.style.setProperty('width', v + '%');
    };
    const onProgress = m => {
      if (!alive()) return;
      const p = Number(m.progress) || 0;
      if (m.status === 'loading language traineddata') { status('Carico i dati della lingua italiana…'); progress(0.05 + 0.15 * p); }
      else if (m.status === 'recognizing text') progress(0.2 + 0.8 * (cur + p) / n);
      else if (m.status === 'initializing tesseract') progress(0.05 * p);
    };
    let engine;
    try {
      engine = await createOcrEngine({ onProgress });
    } catch (e) {
      if (!alive()) return;
      sess.retry = e && (e.code === 'ocr/offline' || e.code === 'ocr/init') ? files : null;
      ImportView.fail((e && e.code) || 'ocr/init');
      return;
    }
    if (!alive()) { engine.terminate().catch(() => {}); return; }
    sess.engine = engine;
    const results = [];
    let imageErrors = 0, readErrors = 0;
    for (let i = 0; i < n; i++) {
      cur = i;
      status(n > 1 ? 'Sto leggendo lo screenshot ' + (i + 1) + ' di ' + n + '…' : 'Sto leggendo lo screenshot…');
      try {
        const page = await engine.read(files[i], { today: App.today() });
        if (!alive()) return;
        results.push(parsePage(page, { today: App.today() }));
      } catch (e) {
        if (!alive()) return;
        if (e && e.code === 'ocr/image') imageErrors += 1; else readErrors += 1;
      }
    }
    sess.engine = null;
    engine.terminate().catch(() => {});
    ImportView.ingest(results, { imageErrors, readErrors, total: n });
  },
  cancelRead() {
    const sess = S; if (!sess) return;
    sess.job += 1;
    if (sess.engine) { sess.engine.terminate().catch(() => {}); sess.engine = null; }
    ImportView.show(sess.items.length ? 'review' : 'start', { focus: sess.items.length ? '#imp-found' : null });
  },
  fail(code) {
    S.error = code;
    ImportView.show('error', { focus: '#imp-err-title' });
  },
  /** Risultati letti -> righe da controllare (unite a quelle degli screenshot precedenti). */
  ingest(results, info) {
    const sess = S, s = App.state;
    const lists = [];
    let skipped = 0, empty = 0;
    for (const r of results) {
      if (!r.rows.length) { empty += 1; continue; }
      if (!compatible(sess.format, r.format)) { skipped += 1; continue; }
      if (!sess.format) sess.format = r.format;
      lists.push(r.rows);
      sess.cards += r.cards || 0;
      sess.unread += r.unread || 0;
      sess.edges.push({ first: r.rows[0], last: r.rows[r.rows.length - 1], cutTop: r.cutTop || 0, cutBottom: r.cutBottom || 0 });
    }
    if (!lists.length) {
      const code = skipped ? 'other' : info.imageErrors === info.total ? 'ocr/image' : info.readErrors && !empty ? 'ocr/failed' : 'none';
      if (sess.items.length && skipped) {
        sess.skipped += skipped; sess.added = null;
        ImportView.show('review', { focus: '#imp-found' });
        return;
      }
      ImportView.fail(code);
      return;
    }
    const first = !sess.items.length;
    sess.shots += lists.length;
    sess.skipped += skipped;
    sess.failed += empty + info.imageErrors + info.readErrors;
    if (first) {
      sess.cardId = ImportReview.pickCard(s, sess.format, Prefs.get().importCards[sess.format || 'generic'], App.sel);
      sess.index = ImportReview.categoryIndex(s.transactions.concat(s.history || []));
    }
    const known = new Map(sess.items.map(it => [it.row, it]));
    sess.rows = mergeRows([sess.rows].concat(lists));
    const bctx = { state: s, cardId: sess.cardId, format: sess.format, index: sess.index };
    let added = 0;
    sess.items = sess.rows.map(r => {
      const it = known.get(r);
      if (!it) { added += 1; return ImportReview.item(r, 0, bctx); }
      // la stessa riga letta meglio nello screenshot nuovo: data sicura al posto di quella dedotta
      if (!it.userDate && it.date !== r.date) { it.date = r.date; it.checks.date = !!r.dateCheck; }
      if (!it.edited && it.checks.amount && !r.amountCheck) it.checks.amount = false;
      return it;
    }).concat(sess.items.filter(it => it.manual)); // le righe aggiunte a mano restano in fondo
    sess.added = first ? null : added;
    ImportReview.annotate(sess.items, { state: s, cardId: sess.cardId, today: App.today() });
    ImportView.show('review', { focus: '#imp-found' });
    maybeHistory();
  },

  /* ---------------- Modifiche nella schermata di controllo ---------------- */
  /** Riga aggiunta a mano (una card che la lettura ha saltato): si apre subito per scrivere importo e nome. */
  addRow() {
    if (!S) return;
    const row = { idx: -1, desc: '', method: null, cents: 0, sign: -1, signed: 0, explicitSign: false, date: App.today(), dateFrom: 'manual',
      dateCheck: false, amountCheck: false, signCheck: false, reasons: [] };
    const it = ImportReview.item(row, 0, { state: App.state, cardId: S.cardId, format: S.format, index: S.index });
    Object.assign(it, { manual: true, touched: true, edited: true, selected: true, badAmount: true });
    S.items.push(it);
    S.open = it.key;
    ImportReview.annotate(S.items, { state: App.state, cardId: S.cardId, today: App.today() });
    ImportView.show('review', { focus: '#imp-a-' + it.key });
    const li = document.getElementById('imp-row-' + it.key);
    if (li) li.scrollIntoView({ block: 'nearest' });
  },
  removeRow(it) {
    if (!S || !it.manual) return;
    S.items = S.items.filter(x => x !== it);
    if (S.open === it.key) S.open = null;
    ImportView.show('review', { focus: '#imp-addrow' });
  },
  setCard(id) {
    if (!S) return;
    if (id !== S.cardId) {
      S.cardId = id;
      const s = App.state;
      const bctx = { state: s, cardId: id, format: S.format, index: S.index };
      // le righe non toccate si ripropongono per la carta nuova (giroconti e categorie dipendono dalla carta)
      S.items = S.items.map(it => {
        if (!it.touched && !it.edited) { const n = ImportReview.item(it.row, 0, bctx); n.key = it.key; return n; }
        if (it.peerId === id || (it.type === 'transfer' && !it.peerId)) it.peerId = ImportReview.peerCard(s, id, S.format);
        it.error = '';
        return it;
      });
      ImportReview.annotate(S.items, { state: s, cardId: id, today: App.today() });
    }
    ImportView.show('review', { focus: '#imp-card' });
  },
  toggle(it, on) {
    it.selected = !!on; it.touched = true; it.error = '';
    if (on && proposal(it)) it.answered = true;
    paintRow(it); paintFooter(); setFootErr('');
  },
  /** Il bonifico salda una quota: diventa un giroconto che ricorda le spese saldate. */
  answerQuota(it) {
    const q = it.quota; if (!q) return;
    it.type = 'transfer'; it.peerId = q.peerId || it.peerId; it.settles = q.settles;
    ImportView.answer(it, true);
  },
  answer(it, yes) {
    it.touched = true; it.error = '';
    if (yes) {
      if (!it.peerId) {
        it.error = 'Scegli la carta del giroconto qui sotto.';
        paintRow(it);
        const sel = $('#imp-peer-' + it.key); if (sel) sel.focus();
        return;
      }
      it.type = 'transfer';
    } else it.type = it.sign < 0 ? 'expense' : 'income';
    it.answered = true; it.selected = true;
    refresh();
    const ck = $('#imp-ck-' + it.key); if (ck) ck.focus({ preventScroll: true });
  },
  setType(it, t) {
    if (it.type === t) return;
    if (t === 'expense') it.sign = -1; else if (t === 'income') it.sign = 1;
    else if (!it.peerId) it.peerId = ImportReview.peerCard(App.state, S.cardId, S.format);
    if (t !== 'transfer') it.settles = null;
    it.type = t; it.answered = true; it.touched = true; it.edited = true; it.error = '';
    refresh();
  },
  setPeer(it, id) {
    it.peerId = id || null; it.edited = true; it.error = '';
    if (id && proposal(it)) { it.answered = true; it.selected = true; it.touched = true; }
    refresh();
  },
  setCat(it, id) {
    if (it.type === 'transfer' || !id) return;
    it.cat[it.type] = id; it.edited = true; it.error = '';
    paintRow(it);
  },
  setDate(it, v) {
    const ok = Dates.isValid(v) && v <= App.today();
    const err = $('#imp-d-' + it.key + '-err');
    if (err) err.textContent = ok ? '' : 'Scegli una data fino a oggi.';
    if (!ok) return;
    it.date = v; it.userDate = true; it.edited = true; it.checks.date = false; it.error = '';
    refresh();
  },
  setAmount(it, v, done) {
    const c = Money.parse(v);
    const ok = c !== null && c !== 0 && Math.abs(c) <= MAX_CENTS;
    if (ok) { it.cents = Math.abs(c); it.checks.amount = false; it.badAmount = false; it.edited = true; } else it.badAmount = true;
    const err = $('#imp-a-' + it.key + '-err');
    const input = $('#imp-a-' + it.key);
    if (done || ok) {
      if (err) err.textContent = ok ? '' : 'Importo non valido: scrivi ad esempio 32,50.';
      if (input) { if (ok) input.removeAttribute('aria-invalid'); else input.setAttribute('aria-invalid', 'true'); }
    }
    if (ok) it.error = '';
    if (done) refresh(); else { paintRow(it); paintFooter(); }
  },
  setDesc(it, v, done) {
    it.desc = String(v || '').replace(/\s+/g, ' ').trim(); it.edited = true;
    if (done) refresh(); else paintRow(it);
  },
  setNote(it, v) {
    it.note = String(v || ''); it.edited = true;
    paintRow(it);
  },
  toggleEdit(it) {
    const prev = S.open ? S.items.find(x => x.key === S.open) : null;
    S.open = S.open === it.key ? null : it.key;
    if (prev && prev !== it) paintRow(prev);
    paintRow(it);
    const btn = $('#imp-row-' + it.key + ' .imp-editbtn');
    if (btn) btn.focus({ preventScroll: true });
    // i campi appena aperti devono vedersi (sopra la barra in basso, grazie a scroll-padding)
    const li = S.open === it.key && document.getElementById('imp-row-' + it.key);
    if (li) li.scrollIntoView({ block: 'nearest', behavior: Anim.reduced() ? 'auto' : 'smooth' });
  },

  /* ---------------- Salvataggio ---------------- */
  save() {
    if (!S || S.saving) return;
    const s = App.state, today = App.today();
    const card = Calc.card(s, S.cardId);
    if (!card || card.archived || card.shared || card.ownerUid !== App.uid) {
      setFootErr('Scegli una delle tue carte.');
      const c = $('#imp-card'); if (c) c.focus();
      return;
    }
    const chosen = S.items.filter(it => it.selected);
    if (!chosen.length) return;
    const drafts = [], bad = [];
    const needCash = chosen.some(it => it.type === 'transfer' && it.peerId === CASH_CARD_ID);
    const vs = needCash ? Calc.withCash(s) : s;
    for (const it of chosen) {
      let msg = '';
      if (it.badAmount) msg = it.manual && !it.cents ? 'Scrivi l’importo in “Modifica”.' : 'Importo non valido: correggilo in “Modifica”.';
      else if (it.type === 'transfer' && !it.peerId) msg = 'Scegli la carta del giroconto.';
      else {
        const d = ImportReview.toDraft(it, S.cardId);
        const errs = Calc.validateTx(vs, d, today, { uid: App.uid });
        if (errs.length) msg = errs[0].msg; else drafts.push(d);
      }
      it.error = msg;
      if (msg) bad.push(it);
    }
    if (bad.length) {
      for (const it of chosen) paintRow(it);
      setFootErr(bad.length === 1 ? 'Sistema il movimento evidenziato: ' + bad[0].error : 'Sistema i ' + bad.length + ' movimenti evidenziati.');
      const li = $('#imp-row-' + bad[0].key);
      if (li) {
        li.scrollIntoView({ block: 'center' });
        const t = li.querySelector('select, .imp-editbtn'); if (t) t.focus({ preventScroll: true });
      }
      return;
    }
    S.saving = true;
    if (needCash && !Calc.cashCard(s)) {
      // primo prelievo: prima la carta Contanti di casa (una sola, transazione online), poi i movimenti
      const btn = $('#imp-save');
      if (btn) btn.setAttribute('aria-busy', 'true');
      setFootErr('');
      ctx.actions.ensureCashCard().then(() => ImportView.commit(drafts, card), err => {
        S.saving = false;
        if (btn) btn.removeAttribute('aria-busy');
        setFootErr(errorMessage(err));
      });
      return;
    }
    ImportView.commit(drafts, card);
  },
  commit(drafts, card) {
    if (!S) return;
    ctx.actions.importTxs(drafts);
    Prefs.set({ importCards: Object.assign({}, Prefs.get().importCards, { [S.format || 'generic']: S.cardId }) });
    CardStyle.hints = Prefs.get().importCards;
    App.sel = S.cardId;
    const n = drafts.length;
    Modal.close(dlg());
    App.queueRefresh();
    Toast.show((n === 1 ? '1 movimento aggiunto' : n + ' movimenti aggiunti') + ' su ' + card.name);
  }
};
