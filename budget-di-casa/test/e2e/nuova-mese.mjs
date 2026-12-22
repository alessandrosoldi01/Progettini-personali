/* "Il nostro mese": invito in Home, storie, salto, rivedere da Insight, mesi senza dati. Non deve scrivere nulla. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, today, problems, norm, browser, srv, old, phone, shot, setLook, measure } from './nuova-setup.mjs';
import { Dates } from '../../src/core/dates.js';
import { createCycle } from '../../src/core/cycle.js';
import { Money } from '../../src/core/money.js';
const ok = t => console.log('  ✓ ' + t);
let failed = false;
const cy = createCycle(27), cur = cy.label(today), M = cy.shift(cur.y, cur.m, -1), P = cy.shift(cur.y, cur.m, -2), r = cy.range(M.y, M.m), pr = cy.range(P.y, P.m);
const name = m => Dates.cap(cy.monthName(m.m)), eur = c => norm(Money.format(c));
let n = 0;
const exp = (date, cents, cat, who) => { n += 1; const u = who === 'giu' ? U.giu : U.ale; return E.adminSet('transactions', 'm' + n, { type: 'expense', date, amountCents: cents, cardId: who === 'giu' ? 'gconto' : 'conto', categoryId: cat, createdBy: u.uid, authorId: who || 'ale', createdAt: 1690000000000 + n, note: '' }); };
await exp(r.from, 41230, 'alimentari'); await exp(Dates.addDays(r.from, 9), 18500, 'alimentari', 'giu'); await exp(Dates.addDays(r.from, 4), 23990, 'casa'); await exp(r.to, 8940, 'ristoranti', 'giu'); await exp(Dates.addDays(r.from, 6), 6200, 'bollette');
await exp(pr.from, 61000, 'casa'); await exp(pr.to, 50460, 'alimentari', 'giu');
await E.adminSet('budget', 'cat_casa', { amountCents: 30000, categoryId: 'casa' }); await E.adminSet('budget', 'cat_ristoranti', { amountCents: 8940, categoryId: 'ristoranti' }); await E.adminSet('budget', 'cat_alimentari', { amountCents: 50000, categoryId: 'alimentari' });
const TOT = 41230 + 18500 + 23990 + 8940 + 6200, PREV = 111460;
const COLS = ['cards', 'categories', 'budget', 'recurring', 'transactions', 'settings'];
const dump = async () => JSON.stringify(await Promise.all(COLS.map(async c => (await E.adminList(c)).sort((a, b) => (a.id < b.id ? -1 : 1)))));
const kind = p => p.evaluate(() => (document.querySelector('#dlg-story[open] .story') || { dataset: {} }).dataset.kind || null);
const text = async p => norm(await p.evaluate(() => Array.from(document.querySelectorAll('#story-body p, #story-body li, #story-body .st-bh'), e => e.textContent).join(' | ')));
const KINDS = ['cover', 'total', 'category', 'compare', 'goals', 'end'];
try {
  const before = await dump();
  const page = await phone(srv, U.ale);
  assert.equal(await page.locator('#story-card').count(), 0); await page.click('#nav-insight'); await page.click('#mn-prev'); assert.equal(await page.locator('#story-replay').count(), 0);
  ok('Classica: nessun invito e nessun pulsante');
  const bad = [];
  for (const skin of ['wallet', 'minimal', 'notte']) {
    await page.evaluate(() => { const k = 'bdc.prefs.v1', p = JSON.parse(localStorage.getItem(k)); delete p.storySeen; localStorage.setItem(k, JSON.stringify(p)); });
    await page.reload(); await page.waitForSelector('#home-total'); await page.waitForSelector('.syncbar.ok'); await page.waitForTimeout(400);
    await setLook(page, 'nuova', skin); await page.click('#nav-home');
    await page.waitForSelector('#story-card'); await shot(page, 'm-' + skin + '-home');
    for (const b of await measure(page)) if (!/wcard-edit|wcard-open|home-add-card|pdot/.test(b)) bad.push(skin + ' home ' + b); // il carosello sborda di proposito
    await page.click('#story-open');
    for (const [i, k] of KINDS.entries()) {
      assert.equal(await kind(page), k);
      const t = await text(page);
      if (k === 'cover') assert.ok(t.includes(name(M)) && t.includes(String(M.y)), t);
      if (k === 'total') assert.ok(t.includes(eur(TOT)) && t.includes('in 5 spese') && t.includes(eur(Math.round(TOT / (Dates.diffDays(r.from, r.to) + 1)))), t);
      if (k === 'category') assert.ok(t.includes('Alimentari') && t.includes(eur(59730)) && t.includes('60%') && t.includes('Casa' + eur(23990)), t);
      if (k === 'compare') assert.ok(t.includes(eur(PREV - TOT)) && t.includes('in meno') && t.includes(name(P) + eur(PREV)), t);
      if (k === 'goals') assert.ok(t.includes('Budget del mese' + 'avanzati ' + eur(120000 - TOT)) && t.includes('Casa') && !t.includes('Ristoranti') && !t.includes('Alimentari'), t);
      assert.ok(!/Alessandro|Giulia/.test(t), 'nessun confronto tra persone: ' + t);
      await shot(page, 'm-' + skin + '-' + (i + 1) + k);
      for (const w of [390, 320]) {
        await page.setViewportSize({ width: w, height: w === 320 ? 568 : 844 }); await page.waitForTimeout(80);
        for (const b of await measure(page)) bad.push(skin + ' ' + k + ' ' + w + ' ' + b);
        const o = await page.evaluate(() => { const b = document.querySelector('#story-body'), g = b.querySelector('.st-big'), s = b.querySelector('.st-slide'); return [b.scrollWidth > b.clientWidth + 1, g.scrollWidth > g.clientWidth + 1, b.scrollHeight - b.clientHeight, s.clientWidth]; });
        if (o[0] || o[1]) bad.push(skin + ' ' + k + ' ' + w + ' testo oltre il bordo'); if (w === 390 && o[2] > 1) bad.push(skin + ' ' + k + ' non sta in una schermata: ' + o[2]);
        if (w === 320 && (k === 'category' || k === 'goals')) await shot(page, 'm-' + skin + '-' + k + '-320');
      }
      await page.setViewportSize({ width: 390, height: 844 });
      if (k !== 'end') await page.click('#story-next');
    }
    await page.click('#story-again'); assert.equal(await kind(page), 'cover');
    await page.click('#story-close'); await page.waitForSelector('#dlg-story[open]', { state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('#story-card'), null, { timeout: 3000 }) /* dopo averlo visto l’invito sparisce */;
    // rivedere da Insight; mese in corso e mese vuoto senza pulsante
    await page.click('#nav-insight'); assert.equal(await page.locator('#story-replay').count(), 0, 'mese in corso');
    await page.click('#mn-prev'); await page.waitForSelector('#story-replay'); await shot(page, 'm-' + skin + '-insight');
    await page.click('#story-replay'); assert.equal(await kind(page), 'cover'); await page.keyboard.press('Escape'); await page.waitForSelector('#dlg-story[open]', { state: 'detached' });
    await page.click('#mn-prev'); await page.click('#story-replay');
    const seq = []; for (let i = 0; i < 8; i++) { const k = await kind(page); seq.push(k); if (k === 'end') break; await page.click('#story-next'); }
    assert.deepEqual(seq, ['cover', 'total', 'category', 'end'], 'mese più vecchio: niente confronto né obiettivi'); await page.click('#story-done');
    await page.click('#mn-prev'); assert.equal(await page.locator('#story-replay').count(), 0, 'mese senza dati'); await page.click('#mn-today');
    ok('Tema ' + skin + ': schermate, numeri, chiusura, rivedere, mesi senza dati');
  }
  assert.equal(bad.join('\n'), '', bad.join('\n')); ok('Misure e contrasti, a 390 e 320 punti');
  // con le animazioni: avanza da sola, pausa, tocchi, pressione lunga, trascinamento, salto
  const g = await phone(srv, U.giu, { reducedMotion: 'no-preference' });
  await setLook(g, 'nuova', 'notte'); await g.click('#nav-home'); await g.click('#story-open'); await g.waitForTimeout(300);
  await g.touchscreen.tap(320, 420); assert.equal(await kind(g), 'total'); await g.waitForTimeout(1000); assert.equal(norm(await g.textContent('#story-total')), eur(TOT), 'conteggio finito sul totale giusto');
  await g.touchscreen.tap(40, 420); assert.equal(await kind(g), 'cover');
  await g.click('#story-pause'); await g.waitForTimeout(6600); assert.equal(await kind(g), 'cover', 'in pausa resta ferma');
  await g.click('#story-pause'); await g.waitForFunction(() => document.querySelector('.story').dataset.kind === 'total', null, { timeout: 7500 });
  await g.mouse.move(300, 420); await g.mouse.down(); await g.waitForTimeout(700); await g.mouse.up(); assert.equal(await kind(g), 'total', 'pressione lunga: non cambia');
  await g.mouse.move(200, 300); await g.mouse.down(); await g.mouse.move(205, 460, { steps: 4 }); await g.mouse.up(); await g.waitForSelector('#dlg-story[open]', { state: 'detached' }); await g.waitForFunction(() => !document.querySelector('#story-card'));
  await g.evaluate(() => { const k = 'bdc.prefs.v1', p = JSON.parse(localStorage.getItem(k)); delete p.storySeen; localStorage.setItem(k, JSON.stringify(p)); }); await g.reload(); await g.waitForSelector('#story-skip'); await g.waitForTimeout(500);
  await g.click('#story-skip'); assert.equal(await g.locator('#story-card').count(), 0); await g.reload(); await g.waitForSelector('#home-total'); await g.waitForTimeout(500); assert.equal(await g.locator('#story-card').count(), 0, 'saltato: non torna');
  ok('Avanza da sola, pausa, tocchi, pressione lunga, trascinamento in basso, salto');
  assert.equal(await dump(), before); ok('Nessun dato scritto nel database');
  assert.deepEqual(problems, []); ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); if (problems.length) console.log(problems.slice(0, 5).join('\n')); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log((failed ? 'MESE: FALLITO ' : 'MESE: OK ') + SHOTS);
process.exit(failed ? 1 : 0);
