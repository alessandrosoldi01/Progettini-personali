/* I tre momenti dell'app: soldi che entrano, soldi che escono, quota saldata.
   Un pannello che si apre, fa vedere il saldo che cambia e se ne va da solo. È solo decorazione: non blocca i
   tocchi, è nascosto ai lettori di schermo (per loro resta il messaggio) e con "Riduci movimento" non c'è. */
import { $, h, sv } from './dom.js';
import { icon } from './icons.js';
import { Anim } from './ui.js';
import { Money } from '../core/money.js';

const EASE = 'cubic-bezier(.2,.8,.2,1)';

function count(el, from, to, delay, ms, opts) {
  const put = v => { el.textContent = Money.format(v, opts); };
  put(from);
  const t0 = performance.now() + delay;
  const step = now => {
    if (!el.isConnected) return;
    const p = Math.max(0, Math.min(1, (now - t0) / ms)), e = 1 - Math.pow(1 - p, 4);
    put(p < 1 ? Math.round(from + (to - from) * e) : to);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Apre il pannello e lo toglie dopo ms. false = non si può mostrare (movimento ridotto): resta il messaggio normale. */
function play(kind, ms, kids) {
  Moment.stop();
  if (Anim.reduced() || !document.body.animate) return false;
  const panel = h('div', { class: 'mom-p' }, ...kids, h('i', { class: 'mom-sheen' }));
  const el = h('div', { class: 'mom mom-' + kind, id: 'moment', 'aria-hidden': 'true' }, h('div', { class: 'mom-bg' }), panel);
  const open = document.querySelectorAll('dialog[open]');
  (open.length ? open[open.length - 1] : document.body).append(el);
  Moment.timer = setTimeout(() => {
    const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    panel.animate([{ transform: 'none' }, { transform: 'translateY(-14px) scale(.96)' }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    out.onfinish = () => el.remove();
    setTimeout(() => el.remove(), 400);
  }, ms);
  // toccando qualsiasi cosa si toglie subito, e il tocco arriva comunque al pulsante sotto
  document.addEventListener('pointerdown', () => Moment.stop(el), { once: true, capture: true, passive: true });
  return true;
}

const ring = ic => h('span', { class: 'mom-ring' },
  sv('svg', { viewBox: '0 0 72 72', width: 72, height: 72 }, sv('circle', { cx: 36, cy: 36, r: 33, class: 'mom-r0' }), sv('circle', { cx: 36, cy: 36, r: 33, class: 'mom-r1', pathLength: 100, transform: 'rotate(-90 36 36)' })),
  h('span', { class: 'mom-arrow' }, icon(ic, 30, 2.4)), h('span', { class: 'mom-ok' }, icon('check', 32, 2.8)));

export const Moment = {
  timer: null,
  stop(only) {
    const el = $('#moment');
    if (!el || (only && el !== only)) return;
    clearTimeout(Moment.timer); el.remove();
  },
  /** Ricarica o spesa: importo, carta e saldo che passa da prima a dopo. */
  money({ kind, cents, title, card, before, extra }) {
    const inc = kind === 'income', signed = inc ? cents : -cents;
    const amount = h('strong', { class: 'mom-a num' }), bal = h('b', { class: 'num' });
    const ok = play(kind, inc ? 2100 : 1700, [ring(inc ? 'down' : 'up'), h('span', { class: 'mom-t' }, title), amount,
      h('span', { class: 'mom-b' }, h('span', null, card), bal), extra ? h('span', { class: 'mom-x' }, extra) : null]);
    if (!ok) return false;
    if (inc) count(amount, 0, cents, 150, 850, { plus: true }); else amount.textContent = Money.format(signed);
    count(bal, before, before + signed, inc ? 500 : 300, 850);
    return true;
  },
  /** Quota saldata: l'importo passa da chi paga a chi riceve, poi i due cerchi si uniscono. */
  settle({ cents, from, to, even }) {
    const who = (p, side) => h('span', { class: 'mom-who ' + side, 'data-p': p.id }, p.name.charAt(0));
    return play('settle', 2600, [h('span', { class: 'mom-pair' }, who(from, 'l'), h('span', { class: 'mom-way' }, h('i')), h('span', { class: 'mom-coin' }, '€'), who(to, 'r'), h('span', { class: 'mom-seal' }, icon('check', 22, 3))),
      h('span', { class: 'mom-h' }, h('strong', { class: 'num' }, Money.format(cents)), h('strong', null, even ? 'Siete pari' : 'Quota saldata')),
      h('span', { class: 'mom-t' }, 'Da ' + from.name + (/^a/i.test(to.name) ? ' ad ' : ' a ') + to.name)]);
  }
};

const PRESS = '.btn,.key,.pill,.px-today,.px-split';
/** Luce che parte dal punto toccato. */
export function initPress() {
  document.addEventListener('touchstart', () => {}, { passive: true }); // senza, Safari su iPhone non accende :active
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest(PRESS);
    if (!b || b.disabled || Anim.reduced() || !b.animate) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.1;
    const dot = h('i', { class: 'press-dot', style: { width: d + 'px', height: d + 'px', left: e.clientX - r.left - d / 2 + 'px', top: e.clientY - r.top - d / 2 + 'px' } });
    const wrap = h('i', { class: 'press-w', 'aria-hidden': 'true' }, dot);
    // a riposo il pulsante resta com'era: la posizione relativa serve solo mentre c'è la luce
    if (getComputedStyle(b).position === 'static') b.classList.add('pressing');
    b.append(wrap);
    const end = () => { wrap.remove(); if (!b.querySelector('.press-w')) b.classList.remove('pressing'); };
    dot.animate([{ transform: 'scale(.12)', opacity: 0.3 }, { transform: 'scale(1)', opacity: 0 }], { duration: 560, easing: EASE, fill: 'forwards' }).onfinish = end;
    setTimeout(end, 700);
  }, { passive: true });
}
