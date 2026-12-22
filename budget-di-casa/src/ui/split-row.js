/* La spunta "Spesa condivisa" con la quota dell'altra persona, usata in Nuova spesa e nelle spese da prevedere. */
import { h } from './dom.js';
import { icon } from './icons.js';
import { Money } from '../core/money.js';
import { Split } from '../core/split.js';

/** st: { on, quota } (quota = testo scritto a mano, null = metà). amount() in centesimi, debtor() persona o null. */
/** chip: la spunta sta a parte ("Dividi", accanto alla nota) e la riga con la quota appare solo se è attiva. */
export function splitRow({ id, st, amount, debtor, onChange, chip }) {
  const box = h('input', { type: 'checkbox', id, class: 'sp-in', checked: st.on });
  const sub = h('span', { class: 'sp-s' });
  const quota = h('input', { type: 'text', id: id + '-quota', class: 'sp-q num', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done' });
  const right = h('span', { class: 'sp-r' }, quota, h('span', { 'aria-hidden': 'true' }, '€'));
  const ck = h('span', { class: 'sp-ck', 'aria-hidden': 'true' }, icon('check', chip ? 13 : 15, 3)), text = h('span', { class: 'sp-t' }, 'Spesa condivisa', sub);
  const el = h('div', { class: 'px sp-row' }, chip ? text : h('label', { class: 'sp-l' }, box, ck, text), right);
  const tick = chip ? h('label', { class: 'px sp-chip' }, box, ck, h('span', null, 'Dividi', h('span', { class: 'sr-only' }, ': spesa condivisa'))) : null;
  const api = {
    el, chip: tick,
    update() {
      const p = debtor(), a = amount() || 0;
      el.hidden = !p || (!!chip && !st.on);
      if (tick) tick.hidden = !p;
      if (!p) return;
      right.hidden = !st.on;
      quota.setAttribute('aria-label', 'Quota di ' + p.name + ' in euro');
      if (st.quota === null) quota.value = Money.toInput(Split.half(a));
      sub.textContent = !st.on ? p.name + ' ti manda la sua parte' : 'Quota di ' + p.name + (st.quota === null ? ', la metà' : '');
      if (p.toMe) sub.textContent = !st.on ? 'Tu mandi la tua parte' : 'La tua quota' + (st.quota === null ? ', la metà' : '');
    },
    /** Centesimi della quota, 0 se non condivisa, null se la quota scritta non va bene. */
    value() {
      if (!st.on || !debtor()) return 0;
      const a = amount() || 0;
      if (st.quota === null) return Split.half(a);
      const v = Money.parse(st.quota);
      return v !== null && v > 0 && v <= a ? v : null;
    }
  };
  box.addEventListener('change', () => { st.on = box.checked; if (!st.on) st.quota = null; api.update(); if (onChange) onChange(); });
  quota.addEventListener('focus', () => quota.select());
  quota.addEventListener('input', () => { st.quota = quota.value.trim() || null; if (onChange) onChange(); });
  quota.addEventListener('blur', () => { const v = st.quota === null ? null : Money.parse(st.quota); if (st.quota === null || (v !== null && v === Split.half(amount() || 0))) st.quota = null; else if (v !== null && v > 0) quota.value = st.quota = Money.toInput(v); api.update(); });
  quota.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); quota.blur(); } });
  api.update();
  return api;
}
export const splitState = (splitCents, amountCents) => ({ on: splitCents > 0, quota: splitCents > 0 && splitCents !== Split.half(amountCents) ? Money.toInput(splitCents) : null });
