/* Spese condivise: paga una persona, l'altra le deve la sua quota (`splitCents` sulla spesa).
   La quota si salda con un normale giroconto che ricorda le spese saldate (`settles: { idSpesa: centesimi }`).
   Chi deve quanto non si salva da nessuna parte: si ricava dai movimenti, quindi eliminando il giroconto la quota
   torna da saldare. La spesa resta contata una volta sola, per intero. */
import { Calc } from './calc.js';
import { Dates } from './dates.js';

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const txsOf = s => (s.history ? s.history.concat(s.transactions) : s.transactions);

export const Split = {
  /** Metà proposta: se non si divide esatta, il centesimo in più resta a chi ha pagato. */
  half(cents) { return Math.floor((cents || 0) / 2); },
  /** Quota quando l'importo cambia (ricorrenti): stessa proporzione. */
  scale(split, from, to) {
    if (!split || !from) return 0;
    if (split === Split.half(from)) return Split.half(to);
    return Math.min(to, Math.round((split * to) / from));
  },
  /** Chi deve la quota di una spesa pagata con questa carta (i Contanti di casa sono già di tutti e due: nessuno). */
  debtorOf(s, cardId) {
    const c = Calc.card(s, cardId);
    return c && !c.shared && c.ownerId ? Calc.otherPerson(c.ownerId) : null;
  },
  /** { idSpesa: centesimi già saldati }. Se l'importo del giroconto è stato corretto, conta in proporzione. */
  settled(s) {
    const out = {};
    for (const t of txsOf(s)) {
      if (t.type !== 'transfer' || !t.settles) continue;
      const ids = Object.keys(t.settles), sum = ids.reduce((a, k) => a + t.settles[k], 0);
      for (const k of ids) out[k] = (hasOwn(out, k) ? out[k] : 0) + (sum === t.amountCents ? t.settles[k] : Math.round((t.settles[k] * t.amountCents) / sum));
    }
    return out;
  },
  left(s, t, settled) {
    if (t.type !== 'expense' || !t.splitCents || !Split.debtorOf(s, t.cardId)) return 0;
    const map = settled || Split.settled(s);
    return Math.max(0, t.splitCents - (hasOwn(map, t.id) ? map[t.id] : 0));
  },
  /** Quote ancora da saldare che `me` deve ricevere ('in') o mandare ('out'), dalla più vecchia. */
  open(s, me, dir) {
    const map = Split.settled(s), out = [];
    for (const t of txsOf(s)) {
      const left = Split.left(s, t, map);
      if (left && (Split.debtorOf(s, t.cardId).id === me) === (dir === 'out')) out.push({ tx: t, left });
    }
    return out.sort((a, b) => (a.tx.date < b.tx.date ? -1 : a.tx.date > b.tx.date ? 1 : a.tx.createdAt - b.tx.createdAt));
  },
  total(list) { return list.reduce((a, x) => a + x.left, 0); },
  title(s, t) { return t.note || Calc.categoryName(s, t.categoryId); },
  /** Carte proposte: quella che ha pagato riceve; manda l'ultima usata per una quota, altrimenti la prima. */
  cards(s, list) {
    const pay = Calc.card(s, list[0].tx.cardId), debtor = Calc.otherPerson(pay.ownerId).id;
    const from = Calc.activeCards(s, debtor), to = Calc.activeCards(s, pay.ownerId);
    const last = Calc.sortTxs(txsOf(s).filter(t => t.settles && from.some(c => c.id === t.fromCardId)))[0];
    return { from, to, fromId: last ? last.fromCardId : from.length ? from[0].id : null, toId: to.some(c => c.id === pay.id) ? pay.id : to.length ? to[0].id : null };
  },
  /** Giroconto che salda le quote scelte. L'id dipende da cosa salda: se lo toccate in due, non si raddoppia. */
  settlement(s, list, o) {
    const settles = {}, map = Split.settled(s);
    for (const x of list) settles[x.tx.id] = x.left;
    const key = list.map(x => x.tx.id + ':' + (hasOwn(map, x.tx.id) ? map[x.tx.id] : 0) + ':' + x.left).sort().join('|');
    let a = 5381, b = 52711;
    for (let i = 0; i < key.length; i++) { a = (Math.imul(a, 33) ^ key.charCodeAt(i)) >>> 0; b = (Math.imul(b, 31) + key.charCodeAt(i)) >>> 0; }
    const id = 'quota-' + (list.length === 1 ? list[0].tx.id.slice(0, 40) + '-' : '') + a.toString(36) + b.toString(36);
    const note = list.length === 1 ? 'Quota ' + Split.title(s, list[0].tx) : 'Quote di ' + list.length + ' spese';
    return { id, draft: { type: 'transfer', amountCents: Split.total(list), date: o.date, fromCardId: o.fromId, toCardId: o.toId, note: note.slice(0, 80), settles } };
  },
  /**
   * Un bonifico letto da uno screenshot è una quota da saldare? Stesso verso e importo di una spesa sola o di tutte
   * insieme, e non prima della spesa. used = id già abbinati ad altre righe.
   */
  match(s, cardId, signed, date, used) {
    const c = Calc.card(s, cardId);
    if (!c || c.shared || !c.ownerId || !signed) return null;
    const cents = Math.abs(signed);
    const list = Split.open(s, c.ownerId, signed > 0 ? 'in' : 'out').filter(x => !used.has(x.tx.id) && Dates.diffDays(date, x.tx.date) <= 3);
    const one = list.filter(x => x.left === cents);
    const hit = one.length ? [one[0]] : list.length > 1 && Split.total(list) === cents ? list : null;
    if (!hit) return null;
    const settles = {}; for (const x of hit) settles[x.tx.id] = x.left;
    const k = Split.cards(s, hit);
    return { settles, peerId: signed > 0 ? k.fromId : k.toId, title: hit.length === 1 ? '«' + Split.title(s, hit[0].tx) + '»' : hit.length + ' spese condivise' };
  }
};
