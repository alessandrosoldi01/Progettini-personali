/* Animazioni di ricarica, spesa e quota saldata (con il movimento attivo) e pulsante "Saldato" nell'avviso. */
import assert from 'node:assert/strict';
import path from 'node:path';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, phone, shot, setLook, today } from './nuova-setup.mjs';
const look = process.env.LOOKS || 'wallet'; let failed = false;
const ok = t => console.log('  ✓ ' + t), gone = (p, s) => p.waitForSelector(s, { state: 'detached' });
const T = async (p, s) => norm(await p.locator(s).first().textContent()), cents = t => Number(t.replace(/[^\d]/g, ''));
const frames = async (p, name, times) => { let t = 0; for (const [i, at] of times.entries()) { await p.waitForTimeout(Math.max(0, at - t)); const t0 = Date.now(); await p.screenshot({ path: path.join(SHOTS, look + '-' + name + '-' + i + '.png') }); t = at + Date.now() - t0; } };
const keys = async (p, s) => { for (const c of s) await p.click('[data-k="' + c + '"]'); };
const still = p => p.evaluate(() => { const e = document.querySelector('.mom-p'), r = e.getBoundingClientRect(); const out = Array.from(e.children).filter(x => !x.matches('.mom-sheen')).map(x => x.getBoundingClientRect()).reduce((a, x) => Math.max(a, x.right - r.right, r.left - x.left), -99); return [out, Math.round(r.left), Math.round(innerWidth - r.right)]; });
try {
  await E.adminSet('transactions', 'aff', { type: 'expense', amountCents: 80000, date: today, cardId: 'conto', categoryId: 'casa', note: 'Affitto', splitCents: 40000, createdBy: U.ale.uid, authorId: 'ale', createdAt: 1700000002000 });
  const opt = { fresh: true, reducedMotion: 'no-preference', ...(process.env.VIDEO ? { recordVideo: { dir: SHOTS, size: { width: 390, height: 844 } } } : {}) };
  const g = await phone(srv, U.giu, opt);
  await setLook(g, look === 'classica' ? 'classica' : 'nuova', look === 'classica' ? null : look); await g.click('#nav-home'); await g.waitForTimeout(3200);
  // ricarica
  const b0 = cents(await T(g, '#home-total'));
  await g.click('#btn-add-income'); await keys(g, '1500'); await g.locator('#dlg-entry .cat').first().click(); await g.waitForTimeout(400); await g.click('#entry-save');
  await g.waitForSelector('#moment'); await frames(g, 'ricarica', [250, 700, 1450]);
  assert.equal(cents(await T(g, '#moment .mom-a')), 150000); assert.equal(cents(await T(g, '#moment .mom-b b')), b0 + 150000); const m = await still(g); assert.ok(m[0] <= 1 && m[1] >= 20 && m[2] >= 20, 'pannello: ' + m);
  assert.equal(await g.evaluate(() => getComputedStyle(document.querySelector('#toast')).opacity), '0'); assert.match(await T(g, '#toast'), /Ricarica salvata/); await gone(g, '#moment'); assert.equal(cents(await T(g, '#home-total')), b0 + 150000); ok('Ricarica: importo e saldo salgono al valore giusto, poi sparisce');
  // spesa: toccando si toglie subito e il tocco arriva al pulsante
  await g.click('#btn-add-expense'); await keys(g, '64,90'); await g.click('[data-cat="alimentari"]'); await g.waitForTimeout(300); await g.click('#entry-save'); await g.waitForSelector('#moment'); await frames(g, 'spesa', [250, 600, 1200]);
  assert.match(await T(g, '#moment .mom-a'), /64,90/); assert.equal(cents(await T(g, '#moment .mom-b b')), b0 + 143510);
  if (process.env.VIDEO) await gone(g, '#moment'); await g.click('#nav-insight'); assert.equal(await g.locator('#moment').count(), 0); await g.click('#nav-home'); ok('Spesa: saldo che scende; un tocco la chiude e il pulsante sotto risponde');
  // "Saldato"
  for (const w of [320, 390]) { await g.setViewportSize({ width: w, height: 844 }); await g.waitForTimeout(150); await shot(g, look + '-avviso-' + w); const o = await g.evaluate(() => { const y = s => document.querySelector(s).getBoundingClientRect(), a = y('.px-owe'), b = y('#split-paid'), c = document.querySelector('#split-out'); return [b.right <= a.right - 8, b.height >= 44, c.scrollWidth <= c.clientWidth + 1]; }); assert.deepEqual(o, [true, true, true], 'avviso a ' + w); }
  await g.click('#split-paid'); assert.match(await T(g, '#dlg-alert'), /Hai mandato 400,00 € ad Alessandro\?.*Da Conto Giulia a Conto corrente/); await g.waitForTimeout(350); await shot(g, look + '-conferma'); await g.click('#dlg-alert .alert-btns .btn:first-child'); await g.waitForTimeout(300); assert.equal(await g.locator('#split-paid').count(), 1); assert.equal((await E.adminList('transactions')).filter(x => x.data.settles).length, 0);
  await g.click('#split-paid'); await g.waitForTimeout(500); await g.click('#dlg-alert .alert-btns .btn:last-child'); await g.waitForSelector('#moment'); await frames(g, 'saldato', [350, 900, 1500, 2150]); assert.match(await T(g, '#moment'), /400,00 €\s*Siete pari\s*Da Giulia ad Alessandro/); await gone(g, '#split-out'); await gone(g, '#moment');
  let l = []; for (let i = 0; i < 40 && !l.length; i++) { l = (await E.adminList('transactions')).filter(x => x.data.settles); await g.waitForTimeout(100); } assert.equal(l.length, 1); assert.equal(l[0].data.amountCents, 40000); assert.equal(l[0].data.fromCardId, 'gconto'); assert.equal(cents(await T(g, '#home-total')), b0 + 143510 - 40000); ok('Saldato: una conferma, un giroconto solo, avviso sparito e saldi giusti');
  await g.waitForTimeout(700); assert.equal(await g.locator('.press-w').count(), 0);
  assert.deepEqual(problems.filter(x => !/cleardot|502|transport errored/.test(x)), []); await g.context().close();
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); for (const c of browser.contexts()) for (const q of c.pages()) await q.screenshot({ path: SHOTS + '/errore.png' }).catch(() => {}); }
await browser.close(); await srv.close(); console.log((failed ? 'MOMENTI: FALLITO ' : 'MOMENTI: OK ') + SHOTS); process.exit(failed ? 1 : 0);
