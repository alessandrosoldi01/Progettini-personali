/* Primo avvio di un account: le proprie carte con il saldo iniziale, le categorie predefinite,
   il mese di budget. Nessun dato di esempio. */
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { SyncBar } from '../ui/syncbar.js';
import { Money } from '../core/money.js';
import { Calc } from '../core/calc.js';
import { DEFAULT_CATEGORIES } from '../core/constants.js';
import { App } from '../app.js';
import { Editors } from './editors.js';

export const Onboarding = {
  render(keep) {
    const s = App.state, me = s.me, person = Calc.person(me), other = Calc.otherPerson(me);
    const cy = App.cy(), l = cy.label(App.today());
    const mine = Calc.myCards(s);
    const theirs = Calc.activeCards(s, other.id);
    const cats = s.categories.length ? s.categories.filter(c => !c.archived) : DEFAULT_CATEGORIES;
    const err = h('div', { class: 'form-err', id: 'onb-err', role: 'alert' });
    const cardRows = mine.map(c => h('button', { class: 'onb-card', type: 'button', 'data-fk': 'onb-card:' + c.id, onclick: e => Editors.card(c, e.currentTarget) },
      h('span', { class: 'mini cs-' + c.style, 'aria-hidden': 'true' }),
      h('span', { class: 'pl' }, h('span', { class: 'pt' }, c.name), h('span', { class: 'ps' }, 'Saldo ' + Money.format(Calc.cardBalance(c, s.transactions, s.preSums)))),
      icon('pencil', 18, 2)));
    const catList = kind => h('ul', { class: 'catchips', 'aria-label': kind === 'expense' ? 'Categorie di spesa' : 'Categorie di ricarica' },
      cats.filter(c => c.kind === kind).map(c => h('li', { 'data-ic': c.icon }, icon(c.icon, 16, 2), c.name)));
    $('#nav').hidden = true;
    $('#main').replaceChildren(h('div', { class: 'onb' + (keep ? '' : ' view-enter') },
      h('h1', { tabindex: '-1' }, (me === 'giu' ? 'Benvenuta, ' : 'Benvenuto, ') + person.name),
      h('p', { class: 'lead' }, 'Prepariamo l’app in tre passi. Quello che inserisci è condiviso con ' + other.name + ' e arriva sul suo telefono in pochi secondi.'),
      SyncBar.el(),
      h('section', { class: 'step', 'aria-labelledby': 'onb-s1' },
        h('div', { class: 'step-h' }, h('span', { class: 'step-n' + (mine.length ? ' done' : ''), 'aria-hidden': 'true' }, mine.length ? icon('check', 16, 2.6) : '1'),
          h('h2', { id: 'onb-s1' }, 'Le tue carte')),
        h('p', null, 'Aggiungi le carte che usi con il saldo di oggi: da lì in poi il saldo si calcola da solo con spese, ricariche e giroconti. Mai numero completo, CVV o IBAN.'),
        mine.length ? h('div', { class: 'onb-cards' }, cardRows) : null,
        h('button', { class: 'btn btn-lg btn-block mt12', type: 'button', id: 'onb-add-card', onclick: e => Editors.card(null, e.currentTarget) }, icon('plus', 18, 2.4), mine.length ? 'Aggiungi un’altra carta' : 'Aggiungi carta'),
        theirs.length ? h('p', null, other.name + ' ha già ' + theirs.length + (theirs.length === 1 ? ' carta' : ' carte') + ': le vedrai in Insight.') : null),
      h('section', { class: 'step', 'aria-labelledby': 'onb-s2' },
        h('div', { class: 'step-h' }, h('span', { class: 'step-n done', 'aria-hidden': 'true' }, icon('check', 16, 2.6)), h('h2', { id: 'onb-s2' }, 'Le categorie')),
        h('p', null, 'Sono già pronte e condivise. Puoi cambiarle quando vuoi in Impostazioni.'),
        catList('expense'), catList('income')),
      h('section', { class: 'step', 'aria-labelledby': 'onb-s3' },
        h('div', { class: 'step-h' }, h('span', { class: 'step-n done', 'aria-hidden': 'true' }, icon('check', 16, 2.6)), h('h2', { id: 'onb-s3' }, 'Il mese di budget')),
        h('p', null, cy.start === 1
          ? 'Il mese di budget coincide con il mese di calendario.'
          : 'Il mese di budget parte il giorno ' + cy.start + ' e prende il nome del mese in cui finisce: ora siamo in ' + cy.name(l.y, l.m) + ' (' + cy.text(l.y, l.m) + ').'),
        h('p', null, 'Il giorno di inizio si cambia in Impostazioni e vale per tutti e due.')),
      err,
      h('div', { class: 'onb-foot' },
        h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'onb-start', onclick: () => {
          if (!Calc.myCards(App.state).length) { err.textContent = 'Aggiungi almeno una carta, oppure scegli “Più tardi”.'; $('#onb-add-card').focus(); return; }
          App.finishOnboarding(false);
        } }, 'Inizia'),
        h('button', { class: 'linkbtn', type: 'button', id: 'onb-later', onclick: () => App.finishOnboarding(true) }, 'Più tardi'))));
    if (keep) return;
    window.scrollTo(0, 0);
    const h1 = $('#main h1'); if (h1) h1.focus({ preventScroll: true });
  },
  refresh() {
    const f = App.captureFocus();
    const y = window.scrollY;
    Onboarding.render(true);
    window.scrollTo(0, y);
    if (f) App.restoreFocus(f);
  }
};
