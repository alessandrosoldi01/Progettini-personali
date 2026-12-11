import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Money } from '../../src/core/money.js';
import { Dates } from '../../src/core/dates.js';

test('Money.parse: formati italiani e interi in centesimi', () => {
  assert.equal(Money.parse('32,50'), 3250);
  assert.equal(Money.parse('32'), 3200);
  assert.equal(Money.parse('0,5'), 50);
  assert.equal(Money.parse('1.234,56'), 123456);
  assert.equal(Money.parse('29.90'), 2990);
  assert.equal(Money.parse(' 12,30 € '), 1230);
  assert.equal(Money.parse('-12,3'), -1230);
  assert.equal(Money.parse('−5'), -500);
  for (const bad of ['abc', '', '1,234', '1,2,3', '12.34.5', null, undefined, '1234567890,00', '1.23,00']) {
    assert.equal(Money.parse(bad), null, String(bad));
  }
  assert.ok(Number.isInteger(Money.parse('0,1') + Money.parse('0,2')), 'niente float');
  assert.equal(Money.parse('0,1') + Money.parse('0,2'), 30);
});

test('Money.keypad: tastierino con virgola', () => {
  const seq = keys => keys.reduce((b, k) => Money.keypad(b, k), '');
  assert.equal(seq(['3', '2', ',', '5', '0']), '32,50');
  assert.equal(Money.parse(seq(['3', '2', ',', '5', '0'])), 3250);
  assert.equal(seq(['3', '2']), '32');
  assert.equal(Money.parse(seq(['3', '2'])), 3200);
  assert.equal(seq([',', '5']), '0,5');
  assert.equal(seq(['1', ',', '2', '3', '4']), '1,23');
  assert.equal(seq(['1', ',', ',', '5']), '1,5');
  assert.equal(seq(['0', '0', '7']), '7');
  assert.equal(seq(['1', '2', '3', '4', '5', '6', '7']), '123456');
  assert.equal(seq(['3', '2', ',', '5', 'back', 'back']), '32');
  assert.equal(seq(['9', 'clear']), '');
  assert.equal(Money.bufferFrom(3250), '32,50');
  assert.equal(Money.bufferFrom(3200), '32');
  assert.equal(Money.bufferFrom(5), '0,05');
});

test('Money.displayParts: decimali fantasma', () => {
  assert.deepEqual(Money.displayParts(''), { typed: '0', ghost: ',00', empty: true });
  assert.deepEqual(Money.displayParts('1234'), { typed: '1.234', ghost: ',00', empty: false });
  assert.deepEqual(Money.displayParts('32,5'), { typed: '32,5', ghost: '0', empty: false });
});

test('Money.format: 1.234,56 € con spazio non separabile e segno tipografico', () => {
  assert.equal(Money.format(123456), '1.234,56 €');
  assert.equal(Money.format(-3250), '−32,50 €');
  assert.equal(Money.format(5, { plus: true }), '+0,05 €');
  assert.equal(Money.format(100000000), '1.000.000,00 €');
  assert.equal(Money.format(0), '0,00 €');
  assert.equal(Money.format(-150, { ascii: true, noSymbol: true }), '-1,50');
  assert.equal(Money.short(123456), '1.235 €');
  assert.equal(Money.csv(-123456), '-1234,56');
  assert.equal(Money.toInput(2990), '29,90');
  assert.equal(Money.pct(4.56), '4,6%');
  assert.equal(Money.pct(100), '100%');
  assert.equal(Money.pct(33.333, 0), '33%');
});

test('Dates: oggi nel fuso Europe/Rome (anche con telefono in UTC) e ora legale', () => {
  assert.equal(Dates.today(new Date('2026-12-11T22:59:59Z')), '2026-12-11');
  assert.equal(Dates.today(new Date('2026-12-11T23:00:00Z')), '2026-12-12'); // inverno: UTC+1
  assert.equal(Dates.today(new Date('2026-07-01T21:59:00Z')), '2026-07-01');
  assert.equal(Dates.today(new Date('2026-07-01T22:00:00Z')), '2026-07-02'); // estate: UTC+2
  assert.equal(Dates.today(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
});

test('Dates: aritmetica su stringhe YYYY-MM-DD', () => {
  assert.equal(Dates.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(Dates.addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(Dates.addDays('2026-03-29', 1), '2026-03-30'); // cambio ora legale
  assert.deepEqual(Dates.addMonths(2026, 12, 1), { y: 2027, m: 1 });
  assert.deepEqual(Dates.addMonths(2027, 1, -1), { y: 2026, m: 12 });
  assert.deepEqual(Dates.addMonths(2027, 1, -13), { y: 2025, m: 12 });
  assert.equal(Dates.daysIn(2027, 2), 28);
  assert.equal(Dates.daysIn(2028, 2), 29);
  assert.equal(Dates.diffDays('2026-12-27', '2027-01-05'), 9);
  assert.ok(Dates.isValid('2028-02-29'));
  assert.ok(!Dates.isValid('2027-02-29'));
  assert.ok(!Dates.isValid('2027-13-01'));
  assert.ok(!Dates.isValid('27-01-2027'));
  assert.equal(Dates.rel('2026-12-11', '2026-12-11'), 'Oggi');
  assert.equal(Dates.rel('2026-12-10', '2026-12-11'), 'Ieri');
  assert.equal(Dates.rel('2025-12-10', '2026-12-11'), '10 dic 2025');
  assert.equal(Dates.dayLabel('2026-12-07', '2026-12-11'), 'Lunedì 7 dicembre');
  assert.equal(Dates.ddmmyyyy('2027-01-05'), '05/01/2027');
});
