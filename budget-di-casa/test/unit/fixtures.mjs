/* Dati finti per i test unitari (mai usati dall'app). */
import { DEFAULT_CATEGORIES } from '../../src/core/constants.js';

export const UID_A = 'test-uid-a';
export const UID_G = 'test-uid-g';

let seq = 0;
export function tx(type, date, amountCents, extra) {
  seq += 1;
  return Object.assign({ id: 't' + seq, type, date, amountCents, note: '', createdBy: UID_A, createdAt: seq }, extra || {});
}
export const E = (date, cardId, categoryId, cents, note, by) => tx('expense', date, cents, { cardId, categoryId, note: note || '', createdBy: by || (cardId.startsWith('g') ? UID_G : UID_A) });
export const I = (date, cardId, categoryId, cents, note, by) => tx('income', date, cents, { cardId, categoryId, note: note || '', createdBy: by || (cardId.startsWith('g') ? UID_G : UID_A) });
export const T = (date, fromCardId, toCardId, cents, note, by) => tx('transfer', date, cents, { fromCardId, toCardId, note: note || '', createdBy: by || UID_A });

export function baseState(transactions, extra) {
  return Object.assign({
    uid: UID_A, me: 'ale',
    profiles: { [UID_A]: 'ale', [UID_G]: 'giu' },
    cards: [
      { id: 'a-intesa', ownerUid: UID_A, ownerId: 'ale', name: 'Carta Intesa', style: 'aurora', last4: '4821', initialCents: 50000, archived: false },
      { id: 'a-revolut', ownerUid: UID_A, ownerId: 'ale', name: 'Revolut', style: 'notte', last4: '', initialCents: 35000, archived: false },
      { id: 'g-carta', ownerUid: UID_G, ownerId: 'giu', name: 'Carta Giulia', style: 'orchidea', last4: '7305', initialCents: 40000, archived: false },
      { id: 'g-old', ownerUid: UID_G, ownerId: 'giu', name: 'Vecchia', style: 'notte', last4: '', initialCents: 1000, archived: true }
    ],
    categories: DEFAULT_CATEGORIES.map(c => Object.assign({ archived: false, order: 0 }, c)),
    transactions: transactions || [],
    history: [],
    budget: { totalCents: 0, byCategory: {} },
    recurring: [],
    cycleStart: 27,
    preSums: {}
  }, extra || {});
}
