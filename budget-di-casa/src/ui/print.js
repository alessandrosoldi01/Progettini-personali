/* Il gesto dell'app: la spesa appena salvata si stampa su uno scontrino, che entra nella carta usata.
   Solo decorazione (nascosta ai lettori di schermo, non blocca i tocchi); con "Riduci movimento" non c'è. */
import { $, h } from './dom.js';
import { icon } from './icons.js';
import { Anim } from './ui.js';

export function printReceipt({ title, amount, sub, date, ic }) {
  const old = $('#rcpt'); if (old) old.remove();
  if (Anim.reduced() || !document.body.animate) return;
  const paper = h('div', { class: 'rcpt-p' },
    h('span', { class: 'rcpt-i', 'data-ic': ic }, icon(ic, 26, 1.9)),
    h('b', null, title), h('span', { class: 'rcpt-s' }, sub), h('strong', { class: 'num' }, amount), h('span', { class: 'rcpt-s rcpt-d' }, date));
  const box = h('div', { class: 'rcpt', id: 'rcpt', 'aria-hidden': 'true' }, h('div', { class: 'rcpt-m' }), h('div', { class: 'rcpt-w' }, paper));
  const open = document.querySelectorAll('dialog[open]');
  (open.length ? open[open.length - 1] : document.body).append(box);
  const end = () => box.remove();
  // stampa a scatti, come una stampante vera
  paper.animate([{ transform: 'translateY(-101%)' }, { transform: 'none' }], { duration: 620, easing: 'steps(14,end)', fill: 'both' });
  setTimeout(() => {
    if (!box.isConnected) return;
    // vola verso la carta in Home (o svanisce verso il basso)
    const card = document.querySelector('#plus-card .wcard, .stack .slide .wcard, .wallet .wcard, .crow.on');
    const a = box.getBoundingClientRect(), b = card ? card.getBoundingClientRect() : null;
    const dy = b && b.bottom > 0 && b.top < innerHeight ? (b.top + b.height / 2) - (a.top + a.height / 2) : 160;
    box.firstChild.style.setProperty('opacity', '0');
    const an = box.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(' + (dy - 26) + 'px) scale(.62)', opacity: 1, offset: 0.65 }, { transform: 'translateY(' + dy + 'px) scale(.3)', opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' });
    an.onfinish = end;
  }, 1350);
  setTimeout(end, 2600);
}
