/* "Scontrino" in Nuova spesa: si fotografa lo scontrino e l'app propone importo, data, negozio e categoria.
   Si legge sul telefono (stesso lettore dell'importazione); la foto non viene salvata né inviata.
   Non registra nulla: riempie i campi, poi si controlla e si salva come sempre. */
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Modal, Toast } from '../ui/ui.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Plan } from '../core/plan.js';
import { ImportReview } from '../core/import-review.js';
import { parseReceipt, mergeReceipts } from '../core/receipt.js';
import { createOcrEngine } from '../ocr/engine.js';
import { App } from '../app.js';

const FAIL = {
  'ocr/image': 'Non riesco ad aprire questa foto. Provane un’altra.',
  'ocr/offline': 'La prima volta serve la connessione per scaricare il lettore. Riprova quando sei online.'
};

export const ReceiptView = {
  async read(file, trigger, fill) {
    const d = $('#dlg-sheet2'); let stop = false, engine = null;
    const bar = h('i'), msg = h('p', { class: 'px-lead', id: 'rc-msg', role: 'status' }, 'Preparo il lettore…');
    const close = () => Modal.close(d);
    d.replaceChildren(h('div', { class: 'sheet-in' }, h('div', { class: 'grab', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-hdr' }, h('button', { class: 'linkbtn', type: 'button', id: 'rc-cancel', onclick: close }, 'Annulla'), h('h2', { id: 'sheet2-title' }, 'Leggo lo scontrino'), h('span', { class: 'spacer', 'aria-hidden': 'true' })),
      h('div', { class: 'rc-scan', 'aria-hidden': 'true' }, icon('scan', 56, 1.4)), msg, h('div', { class: 'px-line rc-line', 'aria-hidden': 'true' }, bar),
      h('p', { class: 'hint' }, 'La foto resta su questo telefono e non viene conservata.')));
    Modal.open(d, trigger);
    d._onClose = () => { stop = true; if (engine) engine.terminate(); };
    try {
      engine = await createOcrEngine({ onProgress: m => { if (m.status === 'recognizing text') { msg.textContent = 'Leggo importo e data…'; bar.style.setProperty('width', Math.round(20 + m.progress * 80) + '%'); } else bar.style.setProperty('width', '12%'); } });
      if (stop) { engine.terminate(); return; }
      const [one, two] = (await engine.readReceipt(file)).map(l => parseReceipt(l, App.today()));
      const r = mergeReceipts(one, two);
      if (stop) return;
      close();
      if (!r.total && !r.date && !r.shop) { Toast.error('Non riesco a leggere lo scontrino. Riprova con più luce e il foglio ben steso.'); return; }
      const s = App.state, cat = r.shop ? ImportReview.suggestCategory(s, ImportReview.categoryIndex(Plan.txs(s)), r.shop, 'expense') : null;
      fill(Object.assign(r, { categoryId: cat && cat !== 'altro' ? cat : null }));
      const got = [r.total ? Money.format(r.total) : null, r.date ? Dates.short(r.date) : null, r.shop || null].filter(Boolean).join(', ');
      Toast.show(r.total ? (r.sure ? 'Letto: ' + got + '. Controlla e salva.' : 'Forse ' + got + ': controlla bene l’importo.') : 'Importo non trovato: scrivilo tu. Letto: ' + got + '.', { icon: r.total && r.sure ? 'check' : 'warn', ms: 5000 });
    } catch (e) {
      if (stop) return;
      close();
      Toast.error(FAIL[e && e.code] || 'La lettura non è riuscita. Riprova.');
    }
  }
};
