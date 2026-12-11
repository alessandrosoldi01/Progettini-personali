/* Money: importi sempre interi in centesimi (mai float). Funzioni pure. */
import { NBSP, MINUS, MAX_INT_DIGITS } from './constants.js';

export const Money = {
  group(intDigits) { return String(intDigits).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); },

  /** "32,50" -> 3250 · "32" -> 3200 · "0,5" -> 50 · "1.234,56" -> 123456 · "29.90" -> 2990. null se non valido. */
  parse(input) {
    if (input === null || input === undefined) return null;
    let s = String(input).replace(/[\s\u00a0\u202f€]/g, '');
    if (!s) return null;
    let neg = false;
    if (s[0] === '-' || s[0] === MINUS) { neg = true; s = s.slice(1); }
    if (s[0] === '+') s = s.slice(1);
    if (!s) return null;
    let intPart;
    let decPart = '';
    if (s.includes(',')) {
      const parts = s.split(',');
      if (parts.length !== 2) return null;
      [intPart, decPart] = parts;
      if (intPart.includes('.')) {
        if (!/^\d{1,3}(\.\d{3})+$/.test(intPart)) return null;
        intPart = intPart.replace(/\./g, '');
      }
    } else if (s.includes('.')) {
      const parts = s.split('.');
      if (parts.length === 2 && parts[1].length <= 2) [intPart, decPart] = parts;
      else if (/^\d{1,3}(\.\d{3})+$/.test(s)) intPart = s.replace(/\./g, '');
      else return null;
    } else intPart = s;
    if (intPart === '') intPart = '0';
    if (!/^\d+$/.test(intPart) || !/^\d{0,2}$/.test(decPart)) return null;
    if (intPart.replace(/^0+/, '').length > 9) return null;
    const cents = Number(intPart) * 100 + Number((decPart + '00').slice(0, 2));
    if (!Number.isSafeInteger(cents)) return null;
    return neg ? -cents : cents;
  },

  /** Tastierino importo: restituisce il nuovo buffer testuale. */
  keypad(buffer, key) {
    const b = buffer || '';
    if (key === 'back') return b.slice(0, -1);
    if (key === 'clear') return '';
    if (key === ',') {
      if (b.includes(',')) return b;
      return (b === '' ? '0' : b) + ',';
    }
    if (/^\d$/.test(key)) {
      const [i, d] = b.split(',');
      if (d !== undefined) return d.length >= 2 ? b : b + key;
      if (i === '0') return key;
      if (i.length >= MAX_INT_DIGITS) return b;
      return b + key;
    }
    return b;
  },

  /** Buffer del tastierino a partire da un importo (per la modifica). */
  bufferFrom(cents) {
    const abs = Math.abs(Math.round(Number(cents) || 0));
    const e = Math.floor(abs / 100);
    const c = abs % 100;
    return c ? e + ',' + String(c).padStart(2, '0') : String(e);
  },

  /** Parti per il display del tastierino: testo digitato + decimali "fantasma". */
  displayParts(buffer) {
    const b = buffer || '';
    if (!b) return { typed: '0', ghost: ',00', empty: true };
    const [i, d] = b.split(',');
    const typedInt = Money.group(i || '0');
    if (d === undefined) return { typed: typedInt, ghost: ',00', empty: false };
    return { typed: typedInt + ',' + d, ghost: '0'.repeat(2 - d.length), empty: false };
  },

  /** 123456 -> "1.234,56 €" (spazio non separabile prima di €, segno meno tipografico). */
  format(cents, opts) {
    const o = opts || {};
    const c = Math.round(Number(cents) || 0);
    const abs = Math.abs(c);
    let s = Money.group(String(Math.floor(abs / 100))) + ',' + String(abs % 100).padStart(2, '0');
    if (!o.noSymbol) s += NBSP + '€';
    if (c < 0) s = (o.ascii ? '-' : MINUS) + s;
    else if (o.plus && c > 0) s = '+' + s;
    return s;
  },

  /** Arrotondato all'euro, per le etichette dei grafici. */
  short(cents) {
    const c = Math.round(Number(cents) || 0);
    const s = Money.group(String(Math.round(Math.abs(c) / 100))) + NBSP + '€';
    return c < 0 ? MINUS + s : s;
  },

  /** Formato per CSV: "-1234,56" (niente separatore delle migliaia, niente simbolo). */
  csv(cents) {
    const c = Math.round(Number(cents) || 0);
    const abs = Math.abs(c);
    return (c < 0 ? '-' : '') + Math.floor(abs / 100) + ',' + String(abs % 100).padStart(2, '0');
  },

  /** Formato per i campi di testo modificabili: "29,90". */
  toInput(cents) { return Money.csv(cents); },

  pct(value, digits) {
    const d = digits === undefined ? 1 : digits;
    const v = Math.abs(Number(value) || 0).toFixed(d).replace('.', ',');
    return (d > 0 ? v.replace(/,0+$/, '') : v) + '%';
  }
};
