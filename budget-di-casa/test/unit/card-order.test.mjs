import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Model } from '../../src/core/model.js';

const UID = 'uid-prova-1';
const parse = (id, extra) => Model.card(id, Object.assign({ ownerUid: UID, name: 'Carta ' + id }, extra), {});

test('Carte: l’ordine scelto a mano viene letto solo se è un numero', () => {
  assert.equal(parse('a', { order: 2 }).order, 2);
  assert.equal(parse('a', { order: 0 }).order, 0);
  assert.equal(parse('a', {}).order, null);
  assert.equal(parse('a', { order: '1' }).order, null);
  assert.equal(parse('a', { order: NaN }).order, null);
});

test('Carte: ordinate a mano prima, poi per data di creazione; una carta appena creata (data non ancora nota) va in fondo', () => {
  const c = [
    parse('vecchia', { createdAt: 1000 }),
    parse('b', { order: 1, createdAt: 3000 }),
    parse('nuova-pendente', {}),            // createdAt ancora assente (scrittura non confermata)
    parse('a', { order: 0, createdAt: 2000 }),
    parse('recente', { createdAt: 5000 })
  ].map(x => Object.assign(x, { createdAt: x.id === 'nuova-pendente' ? null : x.createdAt }));
  const ids = c.sort(Model.cardCompare).map(x => x.id);
  assert.deepEqual(ids, ['a', 'b', 'vecchia', 'recente', 'nuova-pendente']);
});

test('Carte: senza nessun ordine scelto resta l’ordine di creazione (come prima)', () => {
  const c = [parse('z', { createdAt: 30 }), parse('x', { createdAt: 10 }), parse('y', { createdAt: 20 })];
  assert.deepEqual(c.sort(Model.cardCompare).map(x => x.id), ['x', 'y', 'z']);
});

test('Carte: a parità di ordine decide la data, poi l’id (ordine sempre stabile)', () => {
  const c = [parse('b', { order: 1, createdAt: 5 }), parse('a', { order: 1, createdAt: 5 }), parse('c', { order: 1, createdAt: 4 })];
  assert.deepEqual(c.sort(Model.cardCompare).map(x => x.id), ['c', 'a', 'b']);
});

test('Carte: cardDoc salva l’ordine solo se c’è', () => {
  const base = { name: 'X', style: 'aurora', last4: '', initialCents: 0, archived: false };
  assert.equal('order' in Model.cardDoc(base, UID, 'ale'), false);
  assert.equal(Model.cardDoc(Object.assign({ order: 3 }, base), UID, 'ale').order, 3);
  assert.equal(Model.cardDoc(Object.assign({ order: 0 }, base), UID, 'ale').order, 0);
});
