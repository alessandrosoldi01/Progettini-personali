/* Editor (sheet): carte (solo le proprie), categorie, budget, spese ricorrenti, inizio di un mese di budget. */
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon, ICON_NAMES } from '../ui/icons.js';
import { Modal, Dialog, Toast } from '../ui/ui.js';
import { Money } from '../core/money.js';
import { Calc } from '../core/calc.js';
import { Dates } from '../core/dates.js';
import { Prefs } from '../ui/prefs.js';
import { CARD_STYLES, CAT_ICON_CHOICES, PEOPLE, MAX_CENTS } from '../core/constants.js';
import { splitRow, splitState } from '../ui/split-row.js';
import { Split } from '../core/split.js';
import { CardStyle, MATERIALS, COLORS, DESIGNS } from '../core/card-style.js';
import { App } from '../app.js';
import { Detail } from './detail.js';

const sheet = () => $('#dlg-sheet');

/* Testi delle date con l'articolo giusto: "il 18 dic", "l’8 dic", "del 27 gen", "al 27 dic". */
const il = iso => Dates.ilDay(Dates.parts(iso).d) + Dates.short(iso);
const del = iso => Dates.delDay(Dates.parts(iso).d) + Dates.short(iso);
const al = iso => Dates.alDay(Dates.parts(iso).d) + Dates.short(iso);
const monthOnly = m => Dates.cap(Dates.monthName(m));
const daysOf = r => { const n = Dates.diffDays(r.from, r.to) + 1; return n + (n === 1 ? ' giorno' : ' giorni'); };

export const Editors = {
  field(id, label, input, hint) {
    return h('div', { class: 'field' }, h('label', { class: 'flabel', for: id }, label), input,
      hint ? h('div', { class: 'hint', id: id + '-hint' }, hint) : null, h('div', { class: 'ferr', id: id + '-err', 'aria-live': 'polite' }));
  },
  setErr(id, msg) {
    const e = $('#' + id + '-err'), i = $('#' + id);
    if (e) e.textContent = msg || '';
    if (i) { if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
    if (msg && i) i.focus();
    return !msg;
  },
  selectField(id, label, el, hint) { return Editors.field(id, label, h('div', { class: 'selw' }, el, icon('chev', 16, 2)), hint); },

  /* ---------------- Carta (solo dell'utente collegato) ---------------- */
  card(card, trigger, opts) {
    const o = opts || {};
    const s = App.state, me = s.me;
    if (card && !Calc.canEditCard(card, App.uid)) { Detail.card(card, trigger); return; }
    const d = sheet(), c = card;
    // finché lo stile non si sceglie a mano, MPS e Buddybank si riconoscono da sole (anche mentre si scrive il nome)
    const base = c ? c.rawStyle : (me === 'giu' ? 'orchidea' : 'aurora');
    const st = { style: c ? c.style : base, touched: c ? c.styleSet : false };
    const mk = Object.assign({ material: 'metallo', color: 'blu', design: 'onde' }, CardStyle.parse(st.style));
    const close = () => Modal.close(d);
    const name = h('input', { class: 'inp', id: 'ce-name', type: 'text', maxlength: '24', autocomplete: 'off', value: c ? c.name : '', placeholder: 'Es. Carta Intesa' });
    const l4 = h('input', { class: 'inp', id: 'ce-l4', type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '19', value: c ? c.last4 : '', placeholder: 'Es. 4821', 'aria-describedby': 'ce-l4-hint' });
    const init = h('input', { class: 'inp', id: 'ce-init', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: c ? Money.toInput(c.initialCents) : '', placeholder: '0,00', 'aria-describedby': 'ce-init-hint' });
    const pv = { name: h('span', { class: 'wcard-name' }), l4: h('span', { class: 'wcard-l4' }), bal: h('div', { class: 'wcard-bal' }), own: h('div', { class: 'wcard-own' }) };
    const pvCard = h('div', { class: 'wcard' }, h('div', { class: 'wcard-top' }, pv.name, pv.l4), h('div', null, pv.own, pv.bal));
    const pvBack = h('div', { class: 'wback' });
    const moves = c ? Calc.cardBalance(c, s.transactions, s.preSums) - c.initialCents : 0;
    const update = () => {
      if (!st.touched) { st.style = CardStyle.effective(c ? c.id : null, name.value, base, false); mark(); }
      pvCard.className = 'wcard cs-' + st.style; pvBack.className = 'wback cb-' + st.style;
      pv.name.textContent = name.value.trim() || 'Nuova carta';
      pv.l4.textContent = /^\d{4}$/.test(l4.value) ? '•••• ' + l4.value : '';
      const ic = Money.parse(init.value);
      pv.bal.textContent = Money.format((ic === null ? 0 : ic) + moves);
      pv.own.textContent = 'Saldo calcolato · ' + Calc.personName(me);
    };
    l4.addEventListener('input', () => {
      const r = Calc.sanitizeLast4(l4.value);
      if (l4.value !== r.value) l4.value = r.value;
      Editors.setErr('ce-l4', r.trimmed ? 'Abbiamo tenuto solo le ultime 4 cifre: il numero completo non va mai inserito.' : '');
      if (r.trimmed) l4.focus();
      update();
    });
    name.addEventListener('input', update); init.addEventListener('input', update);
    const sw = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Stile della carta' }, CARD_STYLES.map(x => h('button', {
      class: 'swatch cs-' + x.id, type: 'button', 'aria-pressed': String(st.style === x.id), 'aria-checked': String(st.style === x.id), 'data-style': x.id,
      onclick: () => choose(x.id) }, h('span', { class: 'ck', 'aria-hidden': 'true' }, icon('check', 14, 3)), x.name)),
    h('button', { class: 'swatch px-mk', type: 'button', id: 'ce-make', 'data-style': 'x', 'aria-expanded': 'false', onclick: () => choose(CardStyle.make(mk.material, mk.color, mk.design)) }, h('span', { class: 'ck', 'aria-hidden': 'true' }, icon('check', 14, 3)), 'Crea la tua'));
    const opt = (key, label, list) => h('div', { class: 'mk-r', role: 'group', 'aria-label': label }, h('span', { class: 'flabel' }, label), h('div', { class: 'mk-o mk-' + key }, list.map(([v, l]) => h('button', {
      type: 'button', 'data-mk': key + ':' + v, class: key === 'color' ? 'mk-c cs-x mt-opaco di-liscio co-' + v : 'mk-b', 'aria-label': l, 'aria-pressed': 'false',
      onclick: () => { mk[key] = v; choose(CardStyle.make(mk.material, mk.color, mk.design)); } }, key === 'color' ? icon('check', 16, 3) : l))));
    const maker = h('div', { class: 'mk', id: 'ce-maker', hidden: true }, opt('material', 'Materiale', MATERIALS), opt('color', 'Colore', COLORS), opt('design', 'Disegno', DESIGNS));
    function choose(style) { st.style = style; st.touched = true; mark(); update(); }
    function mark() {
      const own = !!CardStyle.parse(st.style);
      sw.querySelectorAll('.swatch').forEach(b => { const on = own ? b.dataset.style === 'x' : b.dataset.style === st.style; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-checked', String(on)); });
      const m = $('#ce-make', sw); m.className = 'swatch px-mk ' + (own ? 'cs-' + st.style : ''); m.setAttribute('aria-expanded', String(own));
      maker.hidden = !own;
      maker.querySelectorAll('[data-mk]').forEach(b => { const [k, v] = b.dataset.mk.split(':'); b.setAttribute('aria-pressed', String(mk[k] === v)); });
    }
    const save = () => {
      const nm = name.value.trim();
      if (!Editors.setErr('ce-name', !nm ? 'Scrivi un nome per la carta.' : Calc.looksSensitive(nm) ? 'Non inserire il numero della carta nel nome.' : '')) return;
      const last4 = l4.value.trim();
      if (!Editors.setErr('ce-l4', last4 === '' || /^\d{4}$/.test(last4) ? '' : 'Inserisci esattamente 4 cifre oppure lascia vuoto.')) return;
      const ic = init.value.trim() === '' ? 0 : Money.parse(init.value);
      if (!Editors.setErr('ce-init', ic !== null && Math.abs(ic) <= MAX_CENTS ? '' : 'Importo non valido: scrivi ad esempio 250,00.')) return;
      const fields = Object.assign({ name: nm, last4, initialCents: ic }, st.touched ? { style: st.style, styleSet: true } : c ? {} : { style: base });
      close();
      if (c) {
        Toast.show(ctx.actions.updateCard(c, fields) ? 'Carta aggiornata' : 'Nessuna modifica da salvare', { icon: 'check' });
      } else {
        const id = ctx.actions.createCard(Object.assign({ archived: false }, fields));
        App.sel = id;
        Toast.show('Carta aggiunta: ' + nm);
        if (o.onSaved) o.onSaved(id);
      }
    };
    const archiveBtn = c ? h('button', { class: 'btn btn-lg btn-danger', type: 'button', id: 'ce-archive', onclick: async () => {
      if (!c.archived) {
        const ok = await Dialog.confirm({ title: 'Archiviare ' + c.name + '?', message: 'Non comparirà più nella Home né nei saldi totali. I suoi movimenti restano nello storico e puoi ripristinarla quando vuoi.', confirmText: 'Archivia', danger: true });
        if (!ok) return;
      }
      close();
      ctx.actions.updateCard(c, { archived: !c.archived });
      Toast.show(c.archived ? 'Carta ripristinata' : 'Carta archiviata');
    } }, icon(c.archived ? 'restore' : 'archive', 18, 2), c.archived ? 'Ripristina carta' : 'Archivia carta') : null;
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader(c ? 'Modifica carta' : 'Nuova carta', 'sheet-title', close),
      h('div', { class: 'preview', 'aria-hidden': 'true' }, pvBack, pvCard),
      Editors.field('ce-name', 'Nome della carta', name),
      h('div', { class: 'field' }, h('span', { class: 'flabel' }, 'Stile'), sw, maker),
      Editors.field('ce-l4', 'Ultime 4 cifre (facoltative)', l4, 'Solo le ultime 4 cifre. Non inserire mai il numero completo, il CVV o l’IBAN.'),
      Editors.field('ce-init', 'Saldo iniziale (€)', init, c
        ? 'Il saldo mostrato è sempre calcolato: saldo iniziale + ricariche − spese ± giroconti.'
        : 'Il saldo di oggi. Da qui in poi si calcola da solo: + ricariche − spese ± giroconti.'),
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'ce-save', onclick: save }, c ? 'Salva modifiche' : 'Aggiungi carta'), archiveBtn)));
    update();
    Modal.open(d, trigger);
    name.focus({ preventScroll: true });
  },

  /* ---------------- Riordino delle proprie carte (frecce: accessibile, niente trascinamento) ---------------- */
  reorder(trigger) {
    const d = sheet(), close = () => Modal.close(d);
    let list = Calc.walletCards(App.state, Prefs.get().cashPos).slice();
    const startIds = list.map(c => c.id).join('|');
    const ol = h('ol', { class: 'ordlist', id: 'ord-list' });
    const live = h('div', { class: 'sr-only', id: 'ord-live', 'aria-live': 'polite' });
    const move = (i, dir) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return;
      const c = list[i]; list[i] = list[j]; list[j] = c;
      draw(c.id, dir);
      live.textContent = c.name + ' spostata in posizione ' + (j + 1) + ' di ' + list.length;
    };
    const draw = (focusId, dir) => {
      ol.replaceChildren(...list.map((c, i) => h('li', { class: 'ordrow', 'data-card': c.id },
        h('span', { class: 'mini ' + (c.shared ? 'wcash ' : '') + 'cs-' + c.style, 'aria-hidden': 'true' }),
        h('span', { class: 'ordtxt' }, h('span', { class: 'ordn' }, c.name), c.shared || c.last4 ? h('span', { class: 'ords' }, c.shared ? 'Di casa' : '•••• ' + c.last4) : null),
        h('button', { class: 'ordbtn', type: 'button', 'data-dir': 'up', 'aria-label': 'Sposta ' + c.name + ' più in alto', disabled: i === 0, onclick: () => move(i, -1) }, icon('up', 20, 2.2)),
        h('button', { class: 'ordbtn', type: 'button', 'data-dir': 'down', 'aria-label': 'Sposta ' + c.name + ' più in basso', disabled: i === list.length - 1, onclick: () => move(i, 1) }, icon('down', 20, 2.2)))));
      if (focusId) {
        const row = ol.querySelector('[data-card="' + CSS.escape(focusId) + '"]');
        const want = row && row.querySelector('[data-dir="' + (dir < 0 ? 'up' : 'down') + '"]');
        const btn = want && !want.disabled ? want : row && row.querySelector('.ordbtn:not([disabled])');
        if (btn) btn.focus({ preventScroll: true });
      }
    };
    const save = () => {
      close();
      if (list.map(c => c.id).join('|') === startIds) { Toast.show('Nessuna modifica da salvare', { icon: 'info' }); return; }
      // i Contanti sono di tutti e due: la loro posizione resta su questo telefono, nel database va solo l'ordine delle proprie carte
      const own = list.filter(c => !c.shared), at = list.findIndex(c => c.shared);
      if (at >= 0) Prefs.set({ cashPos: at === own.length ? null : at });
      ctx.actions.reorderCards(own.map(c => c.id));
      App.render({ keep: true });
      Toast.show('Ordine delle carte aggiornato', { icon: 'check' });
    };
    draw();
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader('Riordina le carte', 'sheet-title', close),
      h('p', { class: 'lead' }, 'Usa le frecce per scegliere l’ordine in cui vedi le tue carte nella Home. ' + (list.some(c => c.shared) ? 'La posizione dei Contanti vale solo su questo telefono.' : 'Vale solo per le tue carte.')),
      ol, live,
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'ord-save', onclick: save }, 'Salva ordine'))));
    Modal.open(d, trigger);
    const first = ol.querySelector('.ordbtn:not([disabled])'); if (first) first.focus({ preventScroll: true });
  },

  /* ---------------- Categoria (condivisa) ---------------- */
  category(cat, trigger) {
    const s = App.state, d = sheet(), c = cat;
    const st = { kind: c ? c.kind : 'expense', icon: c ? c.icon : 'tag' };
    const close = () => Modal.close(d);
    const name = h('input', { class: 'inp', id: 'cat-name', type: 'text', maxlength: '20', autocomplete: 'off', value: c ? c.name : '', placeholder: 'Es. Animali' });
    const kindSeg = c ? null : h('div', { class: 'seg', role: 'group', 'aria-label': 'Tipo di categoria' }, [['expense', 'Spesa'], ['income', 'Ricarica']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(st.kind === k), 'data-kind': k, onclick: () => { st.kind = k; kindSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === k))); } }, l)));
    const icons = h('div', { class: 'icons', role: 'group', 'aria-label': 'Icona' }, CAT_ICON_CHOICES.map(k => h('button', {
      class: 'iconopt', type: 'button', 'aria-pressed': String(st.icon === k), 'aria-checked': String(st.icon === k), 'aria-label': ICON_NAMES[k] || k, 'data-icon': k, 'data-ic': k,
      onclick: () => { st.icon = k; icons.querySelectorAll('.iconopt').forEach(b => { const on = b.dataset.icon === k; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-checked', String(on)); }); } }, icon(k, 22, 1.9))));
    const save = () => {
      const nm = name.value.trim();
      if (!Editors.setErr('cat-name', nm ? '' : 'Scrivi un nome.')) return;
      const dup = s.categories.some(x => x.id !== (c && c.id) && x.kind === st.kind && !x.archived && Calc.normalize(x.name) === Calc.normalize(nm));
      if (!Editors.setErr('cat-name', dup ? 'Esiste già una categoria con questo nome.' : '')) return;
      close();
      if (c) Toast.show(ctx.actions.updateCategory(c, { name: nm, icon: st.icon }) ? 'Categoria aggiornata' : 'Nessuna modifica da salvare');
      else { ctx.actions.createCategory({ name: nm, icon: st.icon, kind: st.kind, archived: false }); Toast.show('Categoria aggiunta: ' + nm); }
    };
    const arch = c ? h('button', { class: 'btn btn-lg btn-danger', type: 'button', id: 'cat-archive', onclick: async () => {
      if (!c.archived) {
        const ok = await Dialog.confirm({ title: 'Archiviare “' + c.name + '”?', message: 'Non sarà più proposta quando aggiungi un movimento. I movimenti già registrati la mantengono.', confirmText: 'Archivia', danger: true });
        if (!ok) return;
      }
      close();
      ctx.actions.updateCategory(c, { archived: !c.archived });
      Toast.show(c.archived ? 'Categoria ripristinata' : 'Categoria archiviata');
    } }, icon(c.archived ? 'restore' : 'archive', 18, 2), c.archived ? 'Ripristina categoria' : 'Archivia categoria') : null;
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader(c ? 'Modifica categoria' : 'Nuova categoria', 'sheet-title', close),
      Editors.field('cat-name', 'Nome', name),
      kindSeg ? h('div', { class: 'field' }, h('span', { class: 'flabel' }, 'Tipo'), kindSeg) : null,
      h('div', { class: 'field' }, h('span', { class: 'flabel' }, 'Icona'), icons),
      h('p', { class: 'hint mt12' }, 'Le categorie sono condivise: le modifiche valgono per tutti e due.'),
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'cat-save', onclick: save }, c ? 'Salva modifiche' : 'Aggiungi categoria'), arch)));
    Modal.open(d, trigger);
    name.focus({ preventScroll: true });
  },

  /* ---------------- Budget (condiviso, un documento per elemento) ---------------- */
  budget(trigger) {
    const s = App.state, d = sheet(), b = s.budget;
    const close = () => Modal.close(d);
    const tot = h('input', { class: 'inp', id: 'bud-total', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: b.totalCents ? Money.toInput(b.totalCents) : '', placeholder: 'Es. 1.800,00' });
    const cats = s.categories.filter(c => c.kind === 'expense' && (!c.archived || b.byCategory[c.id]));
    const inputs = cats.map(c => ({ c, el: h('input', { class: 'inp', id: 'bud-' + c.id, type: 'text', inputmode: 'decimal', autocomplete: 'off', value: b.byCategory[c.id] ? Money.toInput(b.byCategory[c.id]) : '', placeholder: 'Nessuno' }) }));
    const save = () => {
      const parse = (el, id) => {
        if (!el.value.trim()) return 0;
        const v = Money.parse(el.value);
        return Editors.setErr(id, v !== null && v >= 0 && v <= MAX_CENTS ? '' : 'Importo non valido.') ? v : null;
      };
      const total = parse(tot, 'bud-total'); if (total === null) return;
      const by = {};
      for (const x of inputs) { const v = parse(x.el, 'bud-' + x.c.id); if (v === null) return; if (v > 0) by[x.c.id] = v; }
      close();
      Toast.show(ctx.actions.saveBudget({ totalCents: total, byCategory: by }) ? 'Budget salvato' : 'Nessuna modifica da salvare');
    };
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader('Budget mensile', 'sheet-title', close),
      Editors.field('bud-total', 'Budget totale del mese (€)', tot, 'Avviso oltre l’80% e oltre il 100%. Vale per ogni mese di budget e per tutti e due. Lascia vuoto per non usarlo.'),
      h('div', { class: 'pick-h mt20' }, 'Per categoria (facoltativo)'),
      inputs.map(x => Editors.field('bud-' + x.c.id, x.c.name, x.el)),
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'bud-save', onclick: save }, 'Salva budget'))));
    Modal.open(d, trigger);
    tot.focus({ preventScroll: true });
  },

  /* ---------------- Inizio di un singolo mese di budget (condiviso) ---------------- */
  /** Messaggio chiaro per una data non accettata da cycle.check. */
  monthStartError(c, cy, y, m) {
    if (c.reason === 'invalid') return 'Scegli una data valida.';
    if (c.reason === 'conflict') {
      const names = c.others.map(o => cy.name(o.y, o.m)).join(' e ');
      return 'Questa data cambierebbe anche ' + names + ', che ha una data salvata. Ripristina prima ' + (c.others.length > 1 ? 'quei mesi.' : 'quel mese.');
    }
    if (c.value === null) {
      // ripristino bloccato: il mese prima o quello dopo è personalizzato e occupa già il giorno normale
      const k = c.target <= c.after ? -1 : 1, o = cy.shift(y, m, k);
      return 'Non si può tornare ' + al(c.target) + ': ' + cy.name(o.y, o.m) + ' ora parte ' + il(k < 0 ? c.after : c.before) + '. Cambia prima ' + cy.name(o.y, o.m) + '.';
    }
    return 'Il mese deve partire dopo ' + il(c.after) + ' e prima ' + del(c.before) + '.';
  },
  /**
   * Sheet "Inizio del mese" per il mese di budget {y, m}: data di inizio (input nativo), intervallo ammesso,
   * anteprima del mese e di quello prima, Salva e (se personalizzato) Ripristina. Ogni controllo usa il ciclo
   * più recente: se l'altro telefono ha appena cambiato un mese vicino, vale la sua modifica.
   */
  monthStart(y, m, trigger) {
    const d = sheet();
    const close = () => Modal.close(d);
    const other = Calc.otherPerson(App.state.me);
    const name = Dates.monthLabel(y, m);
    const cy0 = App.cy();
    const prev = cy0.shift(y, m, -1), next = cy0.shift(y, m, 1);
    const def = cy0.defaultStartOf(y, m), defDay = Dates.parts(def).d;
    const saved = cy0.savedOf(y, m);
    const al0 = cy0.allowed(y, m);
    const inp = h('input', { class: 'inp', id: 'ms-date', type: 'date', min: al0.min, max: al0.max, value: cy0.startOf(y, m), required: 'required', 'aria-describedby': 'ms-date-hint ms-preview' });
    const cur = h('p', { class: 'ms-cur', id: 'ms-cur' });
    const badge = h('span', { class: 'badge hidden', id: 'ms-badge' }, icon('calendar', 14, 2.2), 'Mese personalizzato');
    const hint = h('span');
    const pv = h('div', { class: 'ms-pv', id: 'ms-preview', 'aria-live': 'polite' });
    const warn = h('div', { class: 'dnote warnnote hidden', id: 'ms-warn', role: 'note' }, icon('warn', 18, 2.2), h('span'));
    const line = (txt, strong) => h('p', { class: strong ? 'ms-pv-main' : null }, txt);
    const update = () => {
      const cy = App.cy();
      const al1 = cy.allowed(y, m);
      inp.min = al1.min; inp.max = al1.max;
      cur.textContent = 'Ora va ' + cy.text(y, m) + '.';
      badge.classList.toggle('hidden', !cy.isCustom(y, m));
      hint.textContent = 'Scegli un giorno tra ' + il(al1.min) + ' e ' + il(al1.max) + ', così non si sovrappone a ' +
        monthOnly(prev.m) + ' (parte ' + il(al1.after) + ') né a ' + monthOnly(next.m) + ' (parte ' + il(al1.before) + ').';
      const ign = cy.isIgnored(y, m) ? cy.savedOf(y, m) : null;
      warn.classList.toggle('hidden', !ign);
      if (ign) warn.lastChild.textContent = 'La data salvata per questo mese (' + Dates.short(ign) + ') non si può usare perché si sovrappone a un mese vicino: per ora vale la regola normale. Scegli un’altra data oppure ripristina.';
      const c = cy.check(y, m, inp.value || '');
      Editors.setErr('ms-date', c.ok || !inp.value ? '' : Editors.monthStartError(c, cy, y, m));
      if (!c.ok) { pv.replaceChildren(line(inp.value ? 'Con questa data i mesi si sovrapporrebbero.' : 'Scegli il giorno in cui parte il mese.')); return c; }
      if (!c.changed) { pv.replaceChildren(line('Nessuna modifica: ' + monthOnly(m) + ' va ' + cy.text(y, m) + '.')); return c; }
      if (c.target === cy.startOf(y, m)) {
        // si cancella solo una data salvata che non cambia nulla (non applicata o uguale alla regola normale)
        pv.replaceChildren(line('Salvando si cancella la data salvata: i periodi non cambiano, ' + monthOnly(m) + ' resta ' + cy.text(y, m) + '.'));
        return c;
      }
      const n = c.next;
      pv.replaceChildren(
        line(monthOnly(m) + ' andrà ' + n.text(y, m) + ' (' + daysOf(n.range(y, m)) + ').', true),
        line(monthOnly(prev.m) + ' andrà ' + n.text(prev.y, prev.m) + ' (' + daysOf(n.range(prev.y, prev.m)) + ').'),
        line(monthOnly(next.m) + ' resta ' + n.text(next.y, next.m) + '.'));
      return c;
    };
    const done = (c, restored) => {
      close();
      if (!c.changed) { Toast.show('Nessuna modifica da salvare', { icon: 'info' }); return; }
      Toast.show(name + (restored || c.value === null ? ' torna a partire ' : ' ora parte ') + il(c.target) + ': vale anche per ' + other.name + '.');
    };
    const save = () => {
      if (!inp.value) { Editors.setErr('ms-date', 'Scegli una data valida.'); return; }
      const c = ctx.actions.setMonthStart(y, m, inp.value);
      if (!c.ok) { update(); Editors.setErr('ms-date', Editors.monthStartError(c, App.cy(), y, m)); return; }
      done(c, false);
    };
    const restore = () => {
      const c = ctx.actions.setMonthStart(y, m, null);
      if (!c.ok) { Editors.setErr('ms-date', Editors.monthStartError(c, App.cy(), y, m)); return; }
      done(c, true);
    };
    inp.addEventListener('input', update);
    inp.addEventListener('change', update);
    const field = Editors.field('ms-date', 'Il mese parte il', inp, hint);
    const reset = saved !== null
      ? h('button', { class: 'btn btn-lg', type: 'button', id: 'ms-reset', 'aria-label': 'Ripristina ' + Dates.ilDay(defDay) + defDay + ': ' + name + ' torna a partire ' + il(def), onclick: restore },
        icon('restore', 18, 2), 'Ripristina ' + Dates.ilDay(defDay) + defDay)
      : null;
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader('Inizio del mese', 'sheet-title', close),
      h('div', { class: 'ms-head' }, h('h3', { class: 'ms-name', id: 'ms-name' }, name), cur, badge),
      h('p', { class: 'hint ms-info' }, 'Un singolo mese può partire prima o dopo il solito. Esempio: la tredicesima arriva il 18 dicembre? Fai partire Gennaio il 18 dic: Dicembre finirà il 17 dic e da Febbraio torna la regola normale. Le spese restano con la loro data, cambia solo il mese in cui contano. Vale anche per ' + other.name + '.'),
      warn, field, pv,
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 'ms-save', onclick: save }, 'Salva'), reset)));
    update();
    Editors.setErr('ms-date', '');
    Modal.open(d, trigger);
  },

  /* ---------------- Spesa ricorrente (condivisa) ---------------- */
  recurring(rec, trigger) {
    const s = App.state, d = sheet(), r = rec;
    const close = () => Modal.close(d);
    const desc = h('input', { class: 'inp', id: 're-desc', type: 'text', maxlength: '30', autocomplete: 'off', value: r ? r.description : '', placeholder: 'Es. Affitto' });
    const order = PEOPLE.slice().sort((a, b) => (a.id === s.me ? -1 : b.id === s.me ? 1 : 0));
    const cardSel = h('select', { class: 'inp', id: 're-card' }, order.map(p => {
      const list = s.cards.filter(c => c.ownerId === p.id && (!c.archived || (r && r.cardId === c.id)));
      return list.length ? h('optgroup', { label: p.id === s.me ? 'Le tue carte' : 'Carte di ' + p.name }, list.map(c => h('option', { value: c.id }, c.name + (c.archived ? ' (archiviata)' : '')))) : null;
    }));
    const expCats = s.categories.filter(c => c.kind === 'expense' && (!c.archived || (r && r.categoryId === c.id)));
    const catSel = h('select', { class: 'inp', id: 're-cat' }, expCats.map(c => h('option', { value: c.id }, c.name)));
    const amt = h('input', { class: 'inp', id: 're-amt', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: r ? Money.toInput(r.amountCents) : '', placeholder: 'Es. 29,90' });
    const day = h('select', { class: 'inp', id: 're-day' }, Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, 'Giorno ' + (i + 1))));
    const mine = Calc.myCards(s)[0];
    cardSel.value = r ? r.cardId : (mine ? mine.id : (Calc.activeCards(s)[0] || {}).id || '');
    catSel.value = r && r.categoryId ? r.categoryId : (expCats.some(c => c.id === 'bollette') ? 'bollette' : (expCats[0] || {}).id || '');
    day.value = String(r ? r.day : 1);
    const split = splitRow({ id: 're-split', st: splitState(r ? r.splitCents : 0, r ? r.amountCents : 0), amount: () => Money.parse(amt.value) || 0,
      debtor: () => { const p = Split.debtorOf(s, cardSel.value); return p ? { name: p.name, toMe: p.id === s.me } : null; }, onChange: () => { splitErr.textContent = ''; } });
    const splitErr = h('div', { class: 'ferr', id: 're-split-err', role: 'alert' });
    amt.addEventListener('input', split.update); cardSel.addEventListener('change', split.update);
    const save = () => {
      const ds = desc.value.trim();
      if (!Editors.setErr('re-desc', !ds ? 'Scrivi una descrizione.' : Calc.looksSensitive(ds) ? 'Non scrivere numeri di carta o IBAN.' : '')) return;
      if (!Editors.setErr('re-card', Calc.card(s, cardSel.value) ? '' : 'Scegli una carta.')) return;
      if (!Editors.setErr('re-cat', Calc.category(s, catSel.value) ? '' : 'Scegli una categoria.')) return;
      const a = Money.parse(amt.value);
      if (!Editors.setErr('re-amt', a !== null && a > 0 && a <= MAX_CENTS ? '' : 'Scrivi un importo maggiore di zero.')) return;
      const fields = { description: ds, cardId: cardSel.value, categoryId: catSel.value, amountCents: a, day: Number(day.value), active: true, splitCents: split.value() };
      if (fields.splitCents === null) { splitErr.textContent = 'La quota deve essere maggiore di zero e non più della spesa.'; $('#re-split-quota').focus(); return; }
      close();
      if (r) Toast.show(ctx.actions.updateRecurring(r, fields) ? 'Spesa ricorrente aggiornata' : 'Nessuna modifica da salvare');
      else { ctx.actions.createRecurring(fields); Toast.show('Spesa ricorrente creata'); }
    };
    const del = r ? h('button', { class: 'btn btn-lg btn-danger', type: 'button', id: 're-delete', onclick: async () => {
      const ok = await Dialog.confirm({ title: 'Eliminare “' + r.description + '”?', message: 'Non comparirà più tra le spese da confermare. I movimenti già registrati restano.', confirmText: 'Elimina', danger: true });
      if (!ok) return;
      close(); ctx.actions.deleteRecurring(r); Toast.show('Spesa ricorrente eliminata');
    } }, icon('trash', 18, 2), 'Elimina') : null;
    d.replaceChildren(h('div', { class: 'sheet-in' }, Modal.sheetHeader(r ? 'Spesa ricorrente' : 'Nuova spesa ricorrente', 'sheet-title', close),
      Editors.field('re-desc', 'Descrizione', desc),
      Editors.selectField('re-card', 'Carta', cardSel, 'Ogni mese la troverà da confermare il titolare della carta, nella sua Home.'),
      Editors.selectField('re-cat', 'Categoria', catSel),
      Editors.field('re-amt', 'Ultimo importo (€)', amt, 'Ogni mese potrai correggerlo prima di confermare.'), split.el, splitErr,
      Editors.selectField('re-day', 'Giorno del mese', day),
      h('div', { class: 'sheet-btns' }, h('button', { class: 'btn btn-lg btn-primary', type: 'button', id: 're-save', onclick: save }, r ? 'Salva modifiche' : 'Crea spesa ricorrente'), del)));
    Modal.open(d, trigger);
    desc.focus({ preventScroll: true });
  }
};
