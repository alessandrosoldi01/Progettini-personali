/* Elementi di interfaccia condivisi: tema, toast, dialoghi, animazioni, riga transazione. */
import { $, h } from './dom.js';
import { icon } from './icons.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { Calc } from '../core/calc.js';
import { Prefs } from './prefs.js';

/* ---------------- Grafica: Classica o Nuova (scelta su questo telefono). La logica è la stessa per tutte e due ---------------- */
export const SKINS = [['wallet', 'Wallet'], ['minimal', 'Minimal'], ['notte', 'Notte'], ['auto', 'Automatico']];
export const Look = {
  isNew() { return Prefs.get().look === 'nuova'; },
  /** Tema della grafica Nuova da mostrare adesso; Automatico segue l'iPhone (chiaro = Minimal, scuro = Notte). */
  skin() {
    const s = Prefs.get().skin;
    if (s !== 'auto') return s;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'notte' : 'minimal';
  }
};

/* ---------------- Tema: segue la persona (Aurora per Alessandro, Orchidea per Giulia) ---------------- */
export const Theme = {
  apply(personId) {
    const root = document.documentElement;
    root.dataset.theme = personId === 'giu' ? 'orchidea' : 'aurora';
    if (Look.isNew()) {
      root.dataset.look = 'nuova';
      root.dataset.skin = Look.skin();
      root.dataset.mode = root.dataset.skin === 'minimal' ? 'light' : 'dark';
    } else {
      delete root.dataset.look; delete root.dataset.skin;
      root.dataset.mode = Prefs.get().mode === 'light' ? 'light' : 'dark';
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg-solid').trim() || '#0B0D1A');
  }
};

/* ---------------- Toast (aria-live) ---------------- */
export const Toast = {
  timer: null,
  show(msg, opts) {
    const o = opts || {};
    const el = $('#toast');
    if (!el) return;
    el.replaceChildren(icon(o.icon || 'check', 18, 2.4), h('span', null, msg));
    el.classList.toggle('nonav', $('#nav').hidden);
    el.classList.toggle('quiet', !!o.quiet); // c'è già l'animazione: il messaggio resta solo per i lettori di schermo
    el.setAttribute('role', o.error ? 'alert' : 'status');
    el.classList.add('show');
    clearTimeout(Toast.timer);
    Toast.timer = setTimeout(() => el.classList.remove('show'), o.ms || (o.error ? 6000 : 2800));
  },
  error(msg) { Toast.show(msg, { icon: 'alert', error: true }); }
};

/* ---------------- Dialoghi e sheet (dialog nativo: focus trap + Esc) ---------------- */
export const Modal = {
  init() {
    document.querySelectorAll('dialog').forEach(d => {
      d.addEventListener('close', () => {
        if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove('modal-open');
        const cb = d._onClose; d._onClose = null;
        const t = d._trigger; d._trigger = null;
        if (cb) cb(d.returnValue);
        Modal.restoreFocus(t);
      });
      d.addEventListener('click', e => {
        if (e.target === d && d.classList.contains('sheet')) d.close('cancel');
      });
    });
  },
  open(d, trigger) {
    d._trigger = trigger || document.activeElement;
    d.returnValue = '';
    if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute('open', ''); } }
    document.documentElement.classList.add('modal-open');
  },
  close(d) { if (d && d.open) d.close('done'); },
  closeAll() { document.querySelectorAll('dialog[open]').forEach(d => { d._trigger = null; d._onClose = null; d.close('cancel'); }); },
  anyOpen() { return !!document.querySelector('dialog[open]'); },
  restoreFocus(t) {
    setTimeout(() => {
      const open = document.querySelectorAll('dialog[open]');
      const top = open.length ? open[open.length - 1] : null;
      const ae = document.activeElement;
      let el = t && t.isConnected ? t : null;
      if (!el && t && t.dataset && t.dataset.fk) el = document.querySelector('[data-fk="' + CSS.escape(t.dataset.fk) + '"]');
      if (el && top && !top.contains(el)) el = null;
      if (!el) {
        if (ae && ae !== document.body && ae.isConnected && (!top || top.contains(ae))) return;
        el = top ? top.querySelector('button, input, select, textarea') : $('#main h1');
      }
      if (el && document.activeElement !== el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignora */ } }
    }, 0);
  },
  sheetHeader(title, titleId, onClose, right) {
    return [h('div', { class: 'grab', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-hdr' },
        h('button', { class: 'linkbtn', type: 'button', onclick: onClose }, 'Chiudi'),
        h('h2', { id: titleId }, title),
        right || h('span', { class: 'spacer', 'aria-hidden': 'true' }))];
  }
};

export const Dialog = {
  confirm(o) {
    return new Promise(resolve => {
      const d = $('#dlg-alert');
      let result = false;
      const ok = h('button', { class: 'btn btn-lg ' + (o.danger ? 'btn-dangerfill' : 'btn-primary'), type: 'button', onclick: () => { result = true; d.close('ok'); } }, o.confirmText || 'Conferma');
      const no = h('button', { class: 'btn btn-lg', type: 'button', onclick: () => d.close('cancel') }, o.cancelText || 'Annulla');
      d.replaceChildren(h('div', { class: 'alert-in' },
        h('h2', { id: 'alert-title' }, o.title),
        h('p', { id: 'alert-desc' }, o.message),
        o.detail ? h('div', { class: 'detail' }, o.detail) : null,
        h('div', { class: 'alert-btns' }, no, ok)));
      Modal.open(d);
      d._onClose = () => resolve(result);
      no.focus();
    });
  }
};

/* ---------------- Animazioni (rispettano prefers-reduced-motion) ---------------- */
export const Anim = {
  shown: {},
  reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); },
  /** Conteggio animato di un importo (memorizza l'ultimo valore mostrato per chiave). */
  money(el, key, cents, opts) {
    const o = opts || {};
    el.dataset.cents = String(cents);
    const has = Object.prototype.hasOwnProperty.call(Anim.shown, key);
    const from = has ? Anim.shown[key] : (o.fromZero ? 0 : cents);
    Anim.shown[key] = cents;
    const fmt = v => Money.format(v, o);
    // splitEur: il simbolo € sta in un elemento a parte (stesso testo, per dargli uno stile diverso)
    const put = v => {
      const t = fmt(v);
      if (o.splitEur && t.endsWith('€')) el.replaceChildren(t.slice(0, -1), h('span', { class: 'cur' }, '€')); else el.textContent = t;
    };
    if (from === cents || Anim.reduced()) { put(cents); return; }
    put(from);
    const t0 = performance.now(), dur = 800;
    const step = now => {
      if (!el.isConnected) return;
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      put(Math.round(from + (cents - from) * e));
      if (p < 1) requestAnimationFrame(step); else put(cents);
    };
    requestAnimationFrame(step);
  },
  /** Barre di avanzamento: animate alla prima comparsa, immediate negli aggiornamenti in tempo reale. */
  fills(root, instant) {
    const els = root.querySelectorAll('.fill[data-w]');
    const set = () => els.forEach(el => { el.style.setProperty('width', el.dataset.w); });
    if (instant || Anim.reduced()) {
      els.forEach(el => el.style.setProperty('transition', 'none'));
      set();
    } else requestAnimationFrame(() => requestAnimationFrame(set));
  }
};

/* ---------------- Vista riga transazione (condivisa) ---------------- */
export const TxView = {
  describe(s, t, today, ctx) {
    const c = ctx || {};
    const rel = Dates.rel(t.date, today);
    if (t.type === 'transfer') {
      const fromN = Calc.cardName(s, t.fromCardId), toN = Calc.cardName(s, t.toCardId);
      if (Calc.isWithdrawal(t)) {
        const into = c.cardId === t.toCardId;
        return { icon: 'wallet', neutral: true, title: t.note || 'Prelievo', cls: 'neutral',
          sub: c.cardId ? (into ? 'Prelievo da ' + fromN : 'Prelievo in contanti') + ' · ' + rel : 'Prelievo · ' + fromN + ' → ' + toN,
          amount: c.cardId ? Money.format(into ? t.amountCents : -t.amountCents, { plus: true }) : Money.format(t.amountCents) };
      }
      if (c.cardId) {
        const out = t.fromCardId === c.cardId;
        return { icon: 'swap', neutral: true, title: t.note || 'Giroconto', cls: 'neutral',
          sub: (out ? 'Verso ' + toN : 'Da ' + fromN) + ' · ' + rel,
          amount: Money.format(out ? -t.amountCents : t.amountCents, { plus: true }) };
      }
      return { icon: 'swap', neutral: true, title: t.note || 'Giroconto', cls: 'neutral',
        sub: 'Giroconto · ' + fromN + ' → ' + toN, amount: Money.format(t.amountCents) };
    }
    const cat = Calc.category(s, t.categoryId);
    const catName = cat ? cat.name : 'Senza categoria';
    const ic = cat ? cat.icon : 'tag';
    const owner = Calc.personName(Calc.txOwner(s, t));
    const sub = c.cardId ? (t.type === 'income' ? 'Ricarica' : catName) + ' · ' + rel
      : owner + ' · ' + Calc.cardName(s, t.cardId);
    const title = t.note || catName;
    if (t.type === 'income') return { icon: ic, title, sub, cls: 'pos', amount: Money.format(t.amountCents, { plus: true }), catName };
    return { icon: ic, title, sub, cls: '', amount: Money.format(-t.amountCents), catName };
  }
};
