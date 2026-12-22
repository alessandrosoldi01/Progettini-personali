/* Prova della grafica Nuova (temi Wallet, Minimal, Notte) sull'app buildata, con gli emulatori e dati finti.
   - Classica: con OLD_DOCS=<cartella docs di una versione precedente> confronta le schermate pixel per pixel.
   - Nuova: stessi importi e stessi pulsanti della Classica, contrasti, misure dei tocchi, niente sbordi, nessun dato scritto.
   Uso: npm run build && npm run test:nuova  (screenshot in $E2E_SHOTS) */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../../scripts/serve.mjs';
import { loadPlaywright } from '../../scripts/pw.mjs';
import * as E from '../helpers/emulators.mjs';
import { Dates } from '../../src/core/dates.js';
import { DEFAULT_CATEGORIES } from '../../src/core/constants.js';

const SHOTS = path.resolve(process.env.E2E_SHOTS || path.join(os.tmpdir(), 'budget-di-casa-nuova'));
await fs.mkdir(SHOTS, { recursive: true });
const U = E.testUsers(), today = Dates.today();
const problems = [];
const norm = s => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------------- Dati finti ---------------- */
await E.waitForEmulators(); await E.clearFirestore(); await E.clearAuth();
for (const u of [U.ale, U.giu]) await E.createUser(u);
await E.loadRules(await E.rulesWith(U.ale.uid, U.giu.uid));
for (const [p, u] of [['ale', U.ale], ['giu', U.giu]]) {
  await E.adminSet('settings', 'profile-' + u.uid, { uid: u.uid, personId: p });
  await E.adminSet('settings', 'person-' + p, { uid: u.uid });
}
for (const [i, c] of DEFAULT_CATEGORIES.entries()) await E.adminSet('categories', c.id, { name: c.name, icon: c.icon, kind: c.kind, archived: false, order: i });
const card = (id, u, p, o) => E.adminSet('cards', id, Object.assign({ ownerUid: u.uid, ownerId: p, last4: '', initialCents: 0, archived: false }, o));
await card('conto', U.ale, 'ale', { name: 'Conto corrente', last4: '4821', style: 'aurora', initialCents: 135000, order: 0 });
await card('quot', U.ale, 'ale', { name: 'Carta quotidiana', last4: '7730', style: 'notte', initialCents: 15000, order: 1 });
await card('gconto', U.giu, 'giu', { name: 'Conto Giulia', last4: '1144', style: 'orchidea', initialCents: 98000, order: 0 });
await card('contanti-casa', U.ale, 'ale', { name: 'Contanti', style: 'smeraldo', shared: true });
let n = 0;
const tx = (u, p, days, o) => { n += 1; return E.adminSet('transactions', 't' + n, Object.assign({ date: Dates.addDays(today, -days), createdBy: u.uid, authorId: p, createdAt: 1700000000000 + n, note: '' }, o)); };
await tx(U.ale, 'ale', 0, { type: 'expense', amountCents: 3250, cardId: 'conto', categoryId: 'alimentari', note: 'Supermercato' });
await tx(U.ale, 'ale', 1, { type: 'expense', amountCents: 4100, cardId: 'conto', categoryId: 'ristoranti', note: 'Pizza con amici' });
await tx(U.ale, 'ale', 2, { type: 'expense', amountCents: 5820, cardId: 'conto', categoryId: 'bollette', note: 'Luce' });
await tx(U.ale, 'ale', 3, { type: 'transfer', amountCents: 15000, fromCardId: 'conto', toCardId: 'quot' });
await tx(U.ale, 'ale', 4, { type: 'transfer', amountCents: 7000, fromCardId: 'conto', toCardId: 'contanti-casa' });
await tx(U.ale, 'ale', 5, { type: 'income', amountCents: 25000, cardId: 'conto', categoryId: 'altro-entrate', note: 'Rimborso' });
await tx(U.ale, 'ale', 2, { type: 'expense', amountCents: 1890, cardId: 'quot', categoryId: 'svago', note: 'Cinema' });
await tx(U.giu, 'giu', 1, { type: 'expense', amountCents: 6400, cardId: 'gconto', categoryId: 'abbigliamento', note: 'Scarpe' });
await E.adminSet('recurring', 'r1', { description: 'Palestra', amountCents: 2990, day: Dates.parts(today).d, cardId: 'quot', categoryId: 'salute', active: true, createdAt: 1700000000000 });
await E.adminSet('budget', 'total', { amountCents: 120000 });

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
const srv = await startServer({ port: 0 });
const old = process.env.OLD_DOCS ? await startServer({ port: 0, root: path.resolve(process.env.OLD_DOCS) }) : null;

async function phone(server, u, o) {
  const context = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: 'dark', reducedMotion: 'reduce' }, o || {}));
  const page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', e => problems.push('pageerror ' + e.message));
  await page.goto(server.appUrl + '?emulator=1');
  await page.fill('#login-email', u.email); await page.fill('#login-password', u.password); await page.click('#login-submit');
  await page.waitForSelector('#home-total', { timeout: 20000 });
  await page.waitForSelector('.syncbar.ok');
  await page.waitForFunction(() => { const s = document.getElementById('splash'); return !s || s.classList.contains('hide'); });
  await page.waitForTimeout(500);
  return page;
}
const shot = async (page, name, o) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250); return page.screenshot(Object.assign({ path: path.join(SHOTS, name + '.png') }, o || {})); };
const facts = page => page.evaluate(() => ({ total: document.querySelector('#home-total').textContent, txs: Array.from(document.querySelectorAll('#home-txs .txrow'), r => r.innerText), sub: document.querySelector('#home-txs-sub').textContent, due: document.querySelectorAll('.due').length }));
const setLook = async (page, look, skin) => {
  await page.click('#nav-settings');
  await page.click('[data-lookbtn="' + look + '"]');
  if (skin) await page.click('[data-skinbtn="' + skin + '"]');
};
const ok = t => console.log('  ✓ ' + t);
let failed = false;
try {
  const page = await phone(srv, U.ale), g = await phone(srv, U.giu);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.look), undefined);
  const before = JSON.stringify([await E.adminList('transactions'), await E.adminList('cards'), await E.adminList('settings')]);
  /* ---- Classica identica a prima ---- */
  if (old) {
    for (const [who, u, now] of [['ale', U.ale, page], ['giu', U.giu, g]]) {
      const prev = await phone(old, u);
      for (const tab of ['home', 'insight']) {
        await prev.click('#nav-' + tab); await now.click('#nav-' + tab);
        const a = await shot(prev, 'classica-prima-' + who + '-' + tab, { fullPage: true }), b = await shot(now, 'classica-dopo-' + who + '-' + tab, { fullPage: true });
        assert.ok(a.equals(b), 'la Classica è cambiata: ' + who + ' ' + tab);
      }
      await prev.click('#nav-home'); await now.click('#nav-home');
      await prev.click('#btn-add-expense'); await now.click('#btn-add-expense');
      assert.ok((await shot(prev, 'classica-prima-' + who + '-spesa')).equals(await shot(now, 'classica-dopo-' + who + '-spesa')), 'la Classica è cambiata: nuova spesa ' + who);
      await now.keyboard.press('Escape'); await prev.context().close();
    }
    ok('Classica identica pixel per pixel (Home, Insight, Nuova spesa; Alessandro e Giulia)');
  }
  await page.click('#nav-home');
  const base = await facts(page);
  const pickC = async () => { await page.click('.pdot:nth-child(2)'); await page.waitForTimeout(600); return facts(page); };
  const base2 = await pickC();
  /* ---- Nuova: ogni tema ---- */
  for (const skin of ['wallet', 'minimal', 'notte']) {
    await setLook(page, 'nuova', skin);
    await shot(page, 'impostazioni-' + skin);
    await page.click('#nav-home');
    const root = await page.evaluate(() => Object.assign({}, document.documentElement.dataset));
    assert.equal(root.look, 'nuova'); assert.equal(root.skin, skin);
    const pick = async id => {
      if (skin === 'notte') await page.click('.pdot:nth-child(' + (id === 'conto' ? 1 : id === 'quot' ? 2 : 3) + ')');
      else if (await page.locator('[data-fk="pick:' + id + '"]').count()) await page.click('[data-fk="pick:' + id + '"]');
      await page.waitForTimeout(600);
    };
    await pick('conto');
    const clean = f => ({ total: norm(f.total), sub: norm(f.sub), due: f.due, txs: f.txs.map(norm) });
    assert.deepEqual(clean(await facts(page)), clean(base), skin + ': dati del conto diversi dalla Classica');
    await shot(page, 'home-' + skin);
    await shot(page, 'home-' + skin + '-intera', { fullPage: true });
    await pick('quot');
    assert.deepEqual(clean(await facts(page)), clean(base2), skin + ': dati della seconda carta diversi dalla Classica');
    await shot(page, 'home-' + skin + '-carta2');
    await pick('contanti-casa');
    await shot(page, 'home-' + skin + '-contanti');
    await pick('conto');
    // pulsanti: ci sono tutti e aprono la stessa finestra
    for (const [id, dlg, title] of [['btn-add-expense', 'dlg-entry', /spesa/i], ['btn-add-income', 'dlg-entry', /ricarica/i], ['btn-transfer', 'dlg-entry', /giroconto/i], ['btn-withdraw', 'dlg-entry', /prelievo/i], ['btn-reorder', 'dlg-sheet', /ordin/i], ['home-add-card', 'dlg-sheet', /carta/i], ['btn-import', 'dlg-import', /import/i]]) {
      if (id === 'home-add-card' && skin === 'notte') { await page.click('.pdot:last-child'); await page.waitForTimeout(600); }
      await page.click('#' + id);
      await page.waitForSelector('#' + dlg + '[open]');
      const t = norm(await page.locator('#' + dlg + ' h2').first().textContent());
      assert.match(t, title, skin + ' ' + id);
      if (id === 'btn-add-expense') await shot(page, 'spesa-' + skin);
      await page.evaluate(d => document.getElementById(d).close('cancel'), dlg);
      await page.waitForTimeout(80);
    }
    await pick('conto');
    await page.click('[data-fk="edit-card:conto"]'); await page.waitForSelector('#dlg-sheet[open] #ce-name'); await page.evaluate(() => document.getElementById('dlg-sheet').close('cancel'));
    await page.click('#home-see-all'); await page.waitForSelector('#movimenti, #ins-list'); await page.evaluate(() => window.scrollTo(0, 0)); await shot(page, 'insight-' + skin, { fullPage: true }); await page.click('#nav-home');
    await page.click('#btn-manage-cards'); await page.waitForSelector('#sec-cards'); await page.click('#nav-home');
    await page.click('#home-avatar'); await page.waitForSelector('#sec-profile'); await page.click('#nav-home');
    // misure: tocchi da almeno 44 px, niente sbordi, testi non tagliati, contrasto
    for (const w of [390, 320, 430]) {
      await page.setViewportSize({ width: w, height: w === 320 ? 568 : 844 });
      await page.waitForTimeout(150);
      const bad = await page.evaluate(() => {
        const out = [], de = document.documentElement;
        if (de.scrollWidth > de.clientWidth + 1) out.push('sbordo orizzontale ' + de.scrollWidth);
        for (const b of document.querySelectorAll('#main button, #nav button')) { const r = b.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 29.5)) out.push('piccolo ' + (b.id || b.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); if (!(b.getAttribute('aria-label') || b.textContent.trim())) out.push('senza nome ' + b.className); }
        for (const e of document.querySelectorAll('.pill, #home-total, .btn, .wcard-bal, .hello, .crow-a, .txa')) if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) out.push('tagliato ' + (e.id || e.className) + ' ' + e.scrollWidth + '>' + e.clientWidth);
        const t = document.querySelector('#home-total'); const g = document.createRange(); g.selectNodeContents(t); if (g.getBoundingClientRect().right > de.clientWidth - 8) out.push('totale oltre il bordo');
        return out;
      });
      assert.deepEqual(bad, [], skin + ' a ' + w + ' px');
      if (w !== 390) await shot(page, 'home-' + skin + '-' + w);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const low = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const hex = v => { const m = /^#([0-9a-f]{6})$/i.exec(v.trim()); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255) : null; };
      const lum = c => { const f = x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      const out = [];
      for (const [a, b] of [['--text', '--bg-solid'], ['--muted', '--bg-solid'], ['--text', '--sheet'], ['--muted', '--sheet'], ['--text', '--row'], ['--muted', '--row'], ['--muted', '--row-strong'], ['--accent-ink', '--bg-solid'], ['--accent-ink', '--row'], ['--accent-ink', '--chip'], ['--accent-text', '--accent'], ['--toast-text', '--toast-bg'], ['--danger', '--bg-solid'], ['--danger', '--row'], ['--warn', '--bg-solid'], ['--warn', '--row'], ['--on-p', '--p-ale'], ['--on-p', '--p-giu'], ['--navoff', '--bar'], ['--navon', '--bar'], ['--sec-text', '--sec']]) {
        const x = hex(cs.getPropertyValue(a)), y = hex(cs.getPropertyValue(b));
        const r = x && y ? (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05) : 0;
        if (r < 4.5) out.push(a + ' su ' + b + ': ' + r.toFixed(2));
      }
      return out;
    });
    assert.deepEqual(low, [], 'contrasto ' + skin);
    ok('Tema ' + skin + ': stessi dati della Classica, tutti i pulsanti, misure e contrasti');
  }
  /* ---- Ricarica della pagina, telefono per telefono, Automatico ---- */
  await page.reload(); await page.waitForSelector('#home-total');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), 'notte');
  assert.equal(await g.evaluate(() => document.documentElement.dataset.look), undefined, 'l’altro telefono non deve cambiare');
  await setLook(page, 'nuova', 'auto'); await page.click('#nav-home');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), 'notte');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.documentElement.dataset.skin === 'minimal' && document.querySelector('.cards-minimal'));
  ok('Scelta ricordata, solo su quel telefono; Automatico segue l’iPhone');
  /* ---- Giulia, ritorno alla Classica ---- */
  await setLook(g, 'nuova', 'wallet'); await g.click('#nav-home'); await shot(g, 'home-wallet-giulia');
  await setLook(page, 'classica'); await page.click('#nav-home');
  assert.deepEqual(await facts(page), base);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.look), undefined);
  assert.equal(JSON.stringify([await E.adminList('transactions'), await E.adminList('cards'), await E.adminList('settings')]), before, 'cambiare grafica non deve scrivere dati');
  ok('Ritorno alla Classica senza perdere nulla; nessun dato scritto');
  assert.deepEqual(problems, []);
  ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + e.stack); if (problems.length) console.log(problems.slice(0, 8).join('\n')); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log(failed ? 'NUOVA: FALLITO' : 'NUOVA: OK', SHOTS);
process.exit(failed ? 1 : 0);
