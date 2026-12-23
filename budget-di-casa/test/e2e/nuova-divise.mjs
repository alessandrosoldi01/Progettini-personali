/* Spese condivise in tutte le grafiche, con due telefoni: ricorrente, spesa normale, quota a mano, saldo, eliminazione. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, phone, shot, setLook, measure, today } from './nuova-setup.mjs';
import { Dates } from '../../src/core/dates.js';
const ok = t => console.log('  ✓ ' + t); let failed = false; const bad = [];
const gone = (p, s) => p.waitForSelector(s + '[open]', { state: 'detached' }), T = async (p, s) => norm(await p.locator(s).first().textContent());
const looks = (process.env.LOOKS || 'wallet notte minimal classica').split(' ');
const check = async (p, name) => { await shot(p, name); for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(120); if (w === 320) await shot(p, name + '-320'); for (const x of await measure(p)) if (!/oltre il bordo (wcard-|home-add|btn-add-income|chip|btn-filters|cat$)|pdot/.test(x)) bad.push(name + ' ' + w + ': ' + x); } };
const txs = async () => E.adminList('transactions'), keys = async (p, s) => { for (const c of s) await p.click('[data-k="' + c + '"]'); };
try {
  await E.adminSet('recurring', 'aff', { description: 'Affitto', amountCents: 80000, day: Dates.parts(today).d, cardId: 'conto', categoryId: 'casa', active: true, createdAt: 1700000000001 });
  const p = await phone(srv, U.ale, { fresh: true }), g = await phone(srv, U.giu, { fresh: true });
  await setLook(p, looks[0] === 'classica' ? 'classica' : 'nuova', looks[0] === 'classica' ? null : looks[0]); await p.click('#nav-home');
  assert.equal(await p.locator('.px-split').count(), 0); const base = await T(p, '#home-total');
  // la spesa da prevedere diventa condivisa
  await p.click('#today-card'); await p.click('#today-calendar'); await p.click('[data-fk="cal:aff"]'); await p.locator('#re-split').check({ force: true }); assert.equal(await p.inputValue('#re-split-quota'), '400,00');
  await p.fill('#re-amt', '900'); assert.equal(await p.inputValue('#re-split-quota'), '450,00'); await p.fill('#re-amt', '800'); await p.locator('#re-split-quota').scrollIntoViewIfNeeded(); await shot(p, looks[0] + '-ricorrente');
  await p.fill('#re-split-quota', '900'); await p.click('#re-save'); assert.match(await T(p, '#re-split-err'), /non più della spesa/); await p.fill('#re-split-quota', '400'); await p.click('#re-save'); await gone(p, '#dlg-sheet'); await p.click('#plus-back'); await p.click('#plus-back'); await gone(p, '#dlg-plus');
  await p.waitForSelector('[data-rec="aff"] .sp-due'); assert.match(await T(p, '[data-rec="aff"] .sp-due'), /Giulia ti manderà 400,00 €/); await p.evaluate(() => document.querySelector('[data-rec="aff"]').scrollIntoView({ block: 'center' })); await shot(p, looks[0] + '-da-confermare');
  await p.click('[data-fk="due-ok:aff"]'); await p.waitForSelector('#split-in'); assert.match(await T(p, '#split-in'), /Giulia deve mandarti.*400,00 €.*Affitto/); await g.waitForSelector('#split-out'); assert.match(await T(g, '#split-out'), /Devi mandare 400,00 € ad Alessandro.*Affitto/); assert.equal(await p.locator('#split-out').count(), 0); ok('Affitto: spunta, conferma, e la quota appare su tutti e due i telefoni');
  // spesa normale, metà automatica col centesimo
  await p.click('#btn-add-expense'); await keys(p, '32,51'); await p.click('[data-cat="ristoranti"]'); await p.click('#entry-split-quota', { trial: true, timeout: 300 }).then(() => assert.fail('quota visibile senza spunta'), () => {}); await p.click('label:has(#entry-split)'); assert.equal(await p.inputValue('#entry-split-quota'), '16,25'); await check(p, looks[0] + '-nuova-spesa');
  for (const [w, hh, t, b] of [[375, 667, 20, 0], [375, 812, 50, 34], [393, 852, 59, 34], [390, 844, 47, 34]]) { // schermi veri: con la quota aperta il tastierino resta intero
    await p.evaluate(([x, y]) => { const r = document.documentElement; r.style.setProperty('--sat', x + 'px'); r.style.setProperty('--sab', y + 'px'); }, [t, b]); await p.setViewportSize({ width: w, height: hh }); await p.waitForTimeout(150); if (hh < 830) await shot(p, looks[0] + '-spesa-' + hh);
    const o = await p.evaluate(() => { const y = s => document.querySelector('#dlg-entry ' + s).getBoundingClientRect(), k = document.querySelector('#dlg-entry .keypad'); return [Math.round(y('#entry-save').top - y('.keypad').bottom), k.scrollHeight - k.clientHeight]; });
    if (looks[0] !== 'classica' && (o[0] < 0 || o[1] > 1)) bad.push(looks[0] + ' tastierino coperto a ' + w + 'x' + hh + ': ' + o);
  }
  await p.evaluate(() => { const r = document.documentElement; r.style.removeProperty('--sat'); r.style.removeProperty('--sab'); }); await p.setViewportSize({ width: 390, height: 844 });
  await p.click('#entry-save'); await gone(p, '#dlg-entry'); await p.waitForFunction(() => /416,25/.test(document.querySelector('#split-in').textContent)); ok('Spesa normale condivisa: la metà si calcola da sola');
  for (const k of looks) { for (const x of [p, g]) { await setLook(x, k === 'classica' ? 'classica' : 'nuova', k === 'classica' ? null : k); await x.click('#nav-home'); } await check(p, k + '-home'); await p.click('#split-in'); await check(p, k + '-ricevere'); await p.click('#plus-back'); await gone(p, '#dlg-plus'); await check(g, k + '-avviso'); assert.ok(await g.evaluate(() => { const y = i => document.querySelector(i).getBoundingClientRect().top; return y('#split-out') < y('#home-total'); }), 'avviso non in cima'); await g.click('#split-out'); await check(g, k + '-mandare'); await g.click('#plus-back'); await gone(g, '#dlg-plus'); }
  await g.reload(); await g.waitForSelector('#split-out'); ok('Avviso in cima solo a chi deve i soldi, e torna a ogni apertura');
  // Giulia manda solo l'affitto; Alessandro riceve la cena
  await g.click('#split-out'); await g.locator('[data-split]').filter({ hasNotText: 'Affitto' }).click(); assert.equal(await T(g, '#splits-total'), '400,00 €'); const was = await T(g, '#home-total'); await g.click('#splits-save'); await gone(g, '#dlg-plus');
  await p.waitForFunction(() => { const e = document.querySelector('#split-in'); return e && /16,25/.test(e.textContent) && !/416/.test(e.textContent); }); assert.notEqual(await T(g, '#home-total'), was);
  await p.click('#split-in'); await p.click('#splits-save'); await gone(p, '#dlg-plus'); await p.waitForSelector('#split-in', { state: 'detached' }); await g.waitForSelector('#split-out', { state: 'detached' });
  const cents = t => Number(t.replace(/[^\d]/g, '')); assert.equal(cents(base) - cents(await T(p, '#home-total')), 80000 + 3251 - 40000 - 1625); ok('Saldate una da Giulia e una da Alessandro: i saldi tornano al centesimo');
  const all = await txs(), sett = all.filter(x => x.data.settles); assert.equal(sett.length, 2); assert.equal(sett.find(x => x.data.createdBy === U.giu.uid).data.amountCents, 40000);
  // eliminare il giroconto riapre la quota; togliere la spunta la chiude
  await p.click('[data-tx="' + sett.find(x => x.data.createdBy === U.ale.uid).id + '"]'); await p.click('#entry-delete'); await p.click('#dlg-alert .alert-btns .btn:last-child'); await gone(p, '#dlg-entry'); await p.waitForSelector('#split-in');
  const cena = all.find(x => x.data.splitCents === 1625); await p.click('[data-tx="' + cena.id + '"]'); assert.equal(await p.isChecked('#entry-split'), true); await p.click('label:has(#entry-split)'); await p.click('#entry-save'); await gone(p, '#dlg-entry'); await p.waitForSelector('#split-in', { state: 'detached' }); ok('Giroconto eliminato: quota di nuovo aperta. Spunta tolta: chiusa');
  assert.deepEqual(bad, [], bad.join('\n')); ok('Misure a 390 e 320 punti');
  assert.deepEqual(problems.filter(t => !/cleardot|502|transport errored/.test(t)), []); ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); console.log(bad.join('\n')); console.log(problems.slice(0, 5).join('\n')); for (const c of browser.contexts()) for (const [i, q] of c.pages().entries()) await q.screenshot({ path: SHOTS + '/errore-' + browser.contexts().indexOf(c) + i + '.png' }).catch(() => {}); }
await browser.close(); await srv.close(); console.log((failed ? 'DIVISE: FALLITO ' : 'DIVISE: OK ') + SHOTS); process.exit(failed ? 1 : 0);
