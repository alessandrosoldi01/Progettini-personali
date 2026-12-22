/* Impostazioni: profilo e uscita, aspetto (solo questo telefono), mese di budget (condiviso, con l'elenco
   dei mesi personalizzati), carte (si modificano solo le proprie), categorie, budget, spese ricorrenti. */
/* global __APP_VERSION__ */
import { ctx } from '../ctx.js';
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Theme, Look, SKINS, Toast } from '../ui/ui.js';
import { Prefs } from '../ui/prefs.js';
import { SyncBar } from '../ui/syncbar.js';
import { Money } from '../core/money.js';
import { Calc } from '../core/calc.js';
import { Dates } from '../core/dates.js';
import { createCycle } from '../core/cycle.js';
import { App } from '../app.js';
import { Editors } from './editors.js';
import { Detail } from './detail.js';

export const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'sviluppo';

export const Settings = {
  render() {
    const s = App.state, me = s.me, person = Calc.person(me), other = Calc.otherPerson(me);
    const view = h('div', { class: 'view view-settings' });
    view.append(h('header', { class: 'hdr' }, h('div', null, h('h1', { class: 'h1', tabindex: '-1' }, 'Impostazioni'))));
    view.append(SyncBar.el());
    const group = (id, title, ...kids) => h('section', { class: 'group', 'aria-labelledby': id }, h('h2', { id, tabindex: '-1' }, title), ...kids);
    const item = (o, ...kids) => h(o.onclick ? 'button' : 'div', Object.assign({ class: 'gitem' + (o.cls ? ' ' + o.cls : ''), type: o.onclick ? 'button' : null }, o.attrs || {}, { onclick: o.onclick || null }), ...kids);
    const chev = () => h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('chevr', 18, 2));

    // profilo
    view.append(group('sec-profile', 'Profilo', h('div', { class: 'glist' },
      item({}, h('span', { class: 'avatar sm', 'aria-hidden': 'true' }, person.initial),
        h('span', { class: 'gl' }, h('span', { class: 'gt' }, 'Accesso come ' + person.name),
          h('span', { class: 'gs' }, (Look.isNew() ? 'Grafica Nuova' : 'Tema ' + person.themeName) + ' · dati condivisi con ' + other.name))),
      item({ cls: 'accent', onclick: () => App.logout({ confirm: true }), attrs: { id: 'btn-logout' } }, icon('logout', 20, 2), h('span', { class: 'gl' }, 'Cambia utente / Esci')))));

    // aspetto (preferenza di questo telefono)
    const mode = Prefs.get().mode;
    const modeBtn = (m, l, ic) => h('button', { type: 'button', 'aria-pressed': String(mode === m), 'data-modebtn': m, 'data-fk': 'mode:' + m,
      onclick: () => {
        Prefs.set({ mode: m });
        Theme.apply(me);
        document.querySelectorAll('[data-modebtn]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modebtn === m)));
      } }, icon(ic, 18, 2), l);
    // grafica: Classica o Nuova, e tema della Nuova. Cambia solo l'aspetto, i dati restano gli stessi
    const pref = Prefs.get(), neu = Look.isNew();
    const setLook = patch => { Prefs.set(patch); Theme.apply(me); App.render({ keep: true }); };
    const lookBtn = (v, l) => h('button', { type: 'button', 'aria-pressed': String(pref.look === v), 'data-lookbtn': v, 'data-fk': 'look:' + v, onclick: () => setLook({ look: v }) }, l);
    const skinBtn = ([v, l]) => h('button', { class: 'skin', type: 'button', 'aria-pressed': String(pref.skin === v), 'data-skinbtn': v, 'data-fk': 'skin:' + v, onclick: () => setLook({ skin: v }) },
      h('span', { class: 'skin-p sp-' + v, 'aria-hidden': 'true' }, (v === 'auto' ? ['minimal', 'notte'] : [v]).map(k => h('span', { class: 'sp sp-' + k + '-in' }, ['a', 'b', 'c', 'd', 'e'].map(x => h('span', { class: 'sp-' + x })))) ),
      h('span', { class: 'skin-l' }, l));
    view.append(group('sec-look', 'Aspetto', h('div', { class: 'glist' },
      h('div', { class: 'seg-wrap' }, h('div', { class: 'seg-l', id: 'look-l' }, 'Grafica su questo telefono'),
        h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'look-l' }, lookBtn('classica', 'Classica'), lookBtn('nuova', 'Nuova'))),
      neu ? h('div', { class: 'seg-wrap' }, h('div', { class: 'seg-l', id: 'skin-l' }, 'Tema'),
        h('div', { class: 'skins', role: 'group', 'aria-labelledby': 'skin-l' }, SKINS.map(skinBtn)),
        h('p', { class: 'hint skin-h' }, 'Automatico segue l’iPhone: Minimal quando è chiaro, Notte quando è scuro.')) : null,
      neu ? null :
      h('div', { class: 'seg-wrap' }, h('div', { class: 'seg-l', id: 'mode-l' }, 'Tema su questo telefono'),
        h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'mode-l' }, modeBtn('dark', 'Scuro', 'moon'), modeBtn('light', 'Chiaro', 'sun'))))));

    // mese di budget (condiviso)
    const cy = App.cy();
    const cyc = h('select', { class: 'inp', id: 'cycle-start' }, Array.from({ length: 28 }, (_, i) => h('option', { value: String(i + 1) }, String(i + 1))));
    cyc.value = String(cy.start);
    const cycHint = h('p', { class: 'hint below', id: 'cycle-hint' });
    const cycText = c => {
      const l = c.label(App.today());
      const some = c.customMonths().some(o => o.status === 'custom');
      cycHint.textContent = (c.start === 1
        ? 'Il mese di budget coincide con il mese di calendario' + (some ? ', tranne i mesi personalizzati qui sotto.' : '.')
        : 'Ora: ' + c.name(l.y, l.m) + ', ' + c.text(l.y, l.m) + '. Le spese dal ' + c.start + ' in poi contano nel mese dopo' + (some ? ', tranne nei mesi personalizzati qui sotto.' : '.')) + ' Vale per tutti e due.';
    };
    cycText(cy);
    cyc.addEventListener('change', () => {
      const v = Number(cyc.value);
      const before = new Set(cy.customMonths().filter(o => o.status === 'ignored').map(o => o.key));
      const next = createCycle(v, s.cycleOverrides);
      cycText(next);
      if (!ctx.actions.setCycleStart(v)) return;
      // un mese personalizzato che con il nuovo giorno si sovrapporrebbe ai vicini non si applica più: lo si dice subito
      const lost = next.customMonths().filter(o => o.status === 'ignored' && !before.has(o.key)).map(o => next.name(o.y, o.m));
      Toast.show('Il mese di budget ora parte il ' + v + ': vale anche per ' + other.name + '.' +
        (lost.length ? ' Attenzione: ' + lost.join(' e ') + (lost.length > 1 ? ' non si possono più applicare' : ' non si può più applicare') + ', controlla i mesi personalizzati.' : ''), lost.length ? { icon: 'warn', ms: 6000 } : undefined);
    });
    // mesi con inizio personalizzato (tredicesima, ecc.): tocco = modifica o ripristino
    const customs = cy.customMonths();
    const monthItem = o => item({ onclick: e => Editors.monthStart(o.y, o.m, e.currentTarget), attrs: { 'data-fk': 'set-month:' + o.key, 'data-month': o.key, 'aria-haspopup': 'dialog' } },
      icon('calendar', 20, 2),
      h('span', { class: 'gl' }, h('span', { class: 'gt' }, cy.name(o.y, o.m)),
        h('span', { class: 'gs' }, o.status === 'ignored'
          ? 'Non applicato: la data salvata (' + Dates.short(o.date) + ') si sovrappone a un mese vicino'
          : cy.text(o.y, o.m) + (o.status === 'same' ? ' · come la regola normale' : ''))),
      o.status === 'ignored' ? h('span', { class: 'gv warnv' }, icon('warn', 18, 2.2)) : null, chev());
    view.append(group('sec-cycle', 'Mese di budget', h('div', { class: 'glist' },
      h('div', { class: 'seg-wrap' }, h('label', { class: 'seg-l', for: 'cycle-start' }, 'Il mese di budget parte il giorno'),
        h('div', { class: 'selw' }, cyc, icon('chev', 16, 2)))), cycHint,
    h('h3', { class: 'pick-h cyc-h', id: 'cycle-custom-h' }, 'Mesi personalizzati'),
    customs.length
      ? h('div', { class: 'glist', id: 'cycle-custom', role: 'group', 'aria-labelledby': 'cycle-custom-h' }, customs.map(monthItem))
      : h('p', { class: 'hint below', id: 'cycle-custom-empty' }, 'Nessun mese personalizzato. Se un mese deve partire in un giorno diverso, per esempio Gennaio dal 18 dicembre perché arriva la tredicesima, aprilo in Insight e tocca “Modifica inizio del mese”. Solo quel mese cambia: il mese prima si accorcia da solo.')));

    // carte
    const cardItem = c => {
      const mine = Calc.canEditCard(c, App.uid);
      return item({ onclick: e => (mine ? Editors.card(c, e.currentTarget) : Detail.card(c, e.currentTarget)), attrs: { 'data-fk': 'set-card:' + c.id } },
        h('span', { class: 'mini' + (c.shared ? ' wcash' : '') + ' cs-' + c.style, 'aria-hidden': 'true' }),
        h('span', { class: 'gl' }, h('span', { class: 'gt' }, c.name, mine || c.shared ? null : h('span', { class: 'ro' }, icon('lock', 12, 2.4), 'sola lettura')),
          h('span', { class: 'gs' }, (c.shared ? 'Di casa · condivisi' : Calc.personName(c.ownerId)) + (c.last4 ? ' · •••• ' + c.last4 : '') + (c.archived ? ' · archiviata' : ''))),
        h('span', { class: 'gv' }, Money.format(Calc.cardBalance(c, s.transactions, s.preSums))), chev());
    };
    const mineActive = s.cards.filter(c => !c.archived && !c.shared && c.ownerUid === App.uid);
    const othersActive = s.cards.filter(c => !c.archived && !c.shared && c.ownerUid !== App.uid).concat(Calc.cashVisible(s) ? [Calc.cashCard(s)] : []);
    const archived = s.cards.filter(c => c.archived && !c.shared);
    view.append(group('sec-cards', 'Carte',
      h('div', { class: 'glist' }, mineActive.map(cardItem),
        item({ cls: 'accent', onclick: e => Editors.card(null, e.currentTarget), attrs: { id: 'btn-new-card' } }, icon('plus', 20, 2.2), h('span', { class: 'gl' }, 'Aggiungi carta'))),
      othersActive.length ? h('div', { class: 'glist mt10' }, othersActive.map(cardItem)) : null,
      archived.length ? h('div', { class: 'glist mt10' }, archived.map(cardItem)) : null,
      h('p', { class: 'hint below' }, 'Salviamo solo nome, stile, ultime 4 cifre facoltative e saldo iniziale: mai numero completo, CVV o IBAN. Ognuno modifica solo le proprie carte.')));

    // categorie (condivise)
    const catItem = c => item({ onclick: e => Editors.category(c, e.currentTarget), attrs: { 'data-fk': 'set-cat:' + c.id } },
      h('span', { class: 'txic sm', 'data-ic': c.icon, 'aria-hidden': 'true' }, icon(c.icon, 18)),
      h('span', { class: 'gl' }, h('span', { class: 'gt' }, c.name),
        h('span', { class: 'gs' }, (c.kind === 'income' ? 'Ricarica' : 'Spesa') + (c.archived ? ' · archiviata' : ''))), chev());
    const cats = s.categories.slice().sort((a, b) => (a.archived - b.archived) || (a.kind === b.kind ? 0 : a.kind === 'expense' ? -1 : 1));
    view.append(group('sec-cats', 'Categorie', h('div', { class: 'glist' }, cats.map(catItem),
      item({ cls: 'accent', onclick: e => Editors.category(null, e.currentTarget), attrs: { id: 'btn-new-cat' } }, icon('plus', 20, 2.2), h('span', { class: 'gl' }, 'Aggiungi categoria')))));

    // budget (condiviso)
    const nb = Object.keys(s.budget.byCategory).length;
    view.append(group('sec-budget', 'Budget', h('div', { class: 'glist' },
      item({ onclick: e => Editors.budget(e.currentTarget), attrs: { id: 'btn-budget' } }, icon('wallet', 20, 2),
        h('span', { class: 'gl' }, h('span', { class: 'gt' }, 'Budget mensile'),
          h('span', { class: 'gs' }, nb ? nb + (nb === 1 ? ' categoria con budget' : ' categorie con budget') : 'Nessun budget per categoria')),
        h('span', { class: 'gv' }, s.budget.totalCents ? Money.format(s.budget.totalCents) : 'Non impostato'), chev()))));

    // spese ricorrenti (condivise)
    const recItem = r => item({ onclick: e => Editors.recurring(r, e.currentTarget), attrs: { 'data-fk': 'set-rec:' + r.id } }, icon('repeat', 20, 2),
      h('span', { class: 'gl' }, h('span', { class: 'gt' }, r.description),
        h('span', { class: 'gs' }, Calc.cardName(s, r.cardId) + ' · ' + Calc.categoryName(s, r.categoryId) + ' · giorno ' + r.day)),
      h('span', { class: 'gv' }, Money.format(r.amountCents)), chev());
    view.append(group('sec-rec', 'Spese ricorrenti', h('div', { class: 'glist' }, s.recurring.map(recItem),
      item({ cls: 'accent', onclick: e => Editors.recurring(null, e.currentTarget), attrs: { id: 'btn-new-rec' } }, icon('plus', 20, 2.2), h('span', { class: 'gl' }, 'Nuova spesa ricorrente'))),
    h('p', { class: 'hint below' }, 'Ogni mese compaiono nella Home del titolare della carta come “Da confermare”: non registriamo nulla da soli.')));

    view.append(h('p', { class: 'note' }, icon('info', 18, 2), h('span', null,
      'I dati sono salvati su Firebase e condivisi con ' + other.name + ' in tempo reale. Anche senza rete l’app funziona: le modifiche partono da sole quando torna la connessione.',
      ctx.fb && !ctx.fb.persistent ? ' Su questo browser la copia offline non è disponibile.' : null)));
    view.append(h('p', { class: 'version' }, 'Budget di Casa · versione ' + VERSION));
    return view;
  }
};
