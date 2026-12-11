/* CSV per Excel/Numbers in italiano: separatore ";", importi con la virgola, UTF-8 con BOM. Funzioni pure. */
import { TX_LABEL } from './constants.js';
import { Money } from './money.js';
import { Dates } from './dates.js';
import { Calc } from './calc.js';

export const Csv = {
  HEADER: ['Data', 'Tipo', 'Persona', 'Carta', 'Categoria', 'Nota', 'Importo', 'Da carta', 'A carta', 'Mese di budget', 'Registrata da'],

  /** Testo sicuro: niente formule involontarie, virgolette raddoppiate, quoting se serve. */
  text(v) {
    let s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[;"\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  },

  build(state, txs, cy) {
    const lines = [Csv.HEADER.join(';')];
    for (const t of Calc.sortTxs(txs)) {
      const owner = Calc.personName(Calc.txOwner(state, t));
      let card = '', cat = '', amount, from = '', to = '';
      if (t.type === 'transfer') {
        from = Calc.cardName(state, t.fromCardId); to = Calc.cardName(state, t.toCardId);
        card = from; amount = Money.csv(t.amountCents);
      } else {
        card = Calc.cardName(state, t.cardId); cat = Calc.categoryName(state, t.categoryId);
        amount = Money.csv(t.type === 'expense' ? -t.amountCents : t.amountCents);
      }
      const l = cy.label(t.date);
      lines.push([
        Dates.ddmmyyyy(t.date), Csv.text(TX_LABEL[t.type]), Csv.text(owner), Csv.text(card), Csv.text(cat),
        Csv.text(t.note || ''), amount, Csv.text(from), Csv.text(to), Csv.text(Dates.monthLabel(l.y, l.m)),
        Csv.text(Calc.personName(Calc.txAuthor(state, t)))
      ].join(';'));
    }
    return '\ufeff' + lines.join('\r\n') + '\r\n';
  },

  fileName(today) { return 'budget-di-casa-' + today + '.csv'; }
};
