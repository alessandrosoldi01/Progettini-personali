/* Parte comune delle prove della grafica Nuova: dati finti negli emulatori, telefoni, screenshot. */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../../scripts/serve.mjs';
import { loadPlaywright } from '../../scripts/pw.mjs';
import * as E from '../helpers/emulators.mjs';
import { Dates } from '../../src/core/dates.js';
import { DEFAULT_CATEGORIES } from '../../src/core/constants.js';

export const SHOTS = path.resolve(process.env.E2E_SHOTS || path.join(os.tmpdir(), 'budget-di-casa-nuova'));
await fs.mkdir(SHOTS, { recursive: true });
export const U = E.testUsers(), today = Dates.today();
export const problems = [];
export const norm = s => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------------- Dati finti ---------------- */
await E.waitForEmulators(); await E.clearFirestore(); await E.clearAuth();
for (const u of [U.ale, U.giu]) await E.createUser(u);
await E.loadRules(await E.rulesWith(U.ale.uid, U.giu.uid));
for (const [p, u] of [['ale', U.ale], ['giu', U.giu]]) {
  await E.adminSet('settings', 'profile-' + u.uid, { uid: u.uid, personId: p });
  await E.adminSet('settings', 'person-' + p, { uid: u.uid });
}
for (const [i, c] of DEFAULT_CATEGORIES.entries()) await E.adminSet('categories', c.id, { name: c.name, icon: c.icon, kind: c.kind, archived: false, order: i });
const card = (id, u, p, o) => E.adminSet('cards', id, Object.assign({ ownerUid: u.uid, ownerId: p, last4: '', initialCents: 0, archived: false, styleSet: true }, o));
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
export const browser = await chromium.launch();
export const srv = await startServer({ port: 0 });
export const old = process.env.OLD_DOCS ? await startServer({ port: 0, root: path.resolve(process.env.OLD_DOCS) }) : null;

export async function phone(server, u, o) {
  const context = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: 'dark', reducedMotion: 'reduce' }, o || {}));
  // le prove partono dalla Classica (com'era prima della 1.5), salvo o.fresh = telefono nuovo
  if (!o || !o.fresh) await context.addInitScript(() => { if (!localStorage.getItem('bdc.prefs.v1')) localStorage.setItem('bdc.prefs.v1', JSON.stringify({ look: 'classica', lookV: 2 })); });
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
export const shot = async (page, name, o) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250); return page.screenshot(Object.assign({ path: path.join(SHOTS, name + '.png') }, o || {})); };
export const facts = page => page.evaluate(() => ({ total: document.querySelector('#home-total').textContent, txs: Array.from(document.querySelectorAll('#home-txs .txrow'), r => r.innerText), sub: document.querySelector('#home-txs-sub').textContent, due: document.querySelectorAll('.due').length }));
export const setLook = async (page, look, skin) => {
  await page.click('#nav-settings');
  await page.click('[data-lookbtn="' + look + '"]');
  if (skin) await page.click('[data-skinbtn="' + skin + '"]');
};
/** Difetti visibili della finestra aperta (o della pagina): sbordi, testi tagliati, tasti piccoli, contrasti bassi. */
export const measure = page => page.evaluate(() => {
  const all = Array.from(document.querySelectorAll('dialog[open]')), d = document.querySelector('#dlg-alert[open]') || all[all.length - 1] || document.getElementById('main'), out = [], W = document.documentElement.clientWidth;
  const box = d.querySelector('.sheet-in, .alert-in, .full-in') || d;
  if (box.scrollWidth > box.clientWidth + 1) out.push('sbordo ' + box.scrollWidth + '>' + box.clientWidth);
  for (const b of d.querySelectorAll('button, .inp, textarea')) { const r = b.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 40)) out.push('piccolo ' + (b.id || b.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); if (r.right > W + 1) out.push('oltre il bordo ' + (b.id || b.className)); if (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 1) out.push('tagliato ' + b.textContent); }
  const t = d.querySelector('h2, h1'); if (t && !t.matches('.sr-only') && t.scrollWidth > t.clientWidth + 1) out.push('titolo tagliato ' + t.textContent);
  const p = d.querySelector('.sheet-btns .btn-primary'); if (p) { const r = p.getBoundingClientRect(); if (r.bottom > innerHeight + 1 || r.top < 0) out.push('pulsante principale fuori schermo ' + p.id); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!p.contains(e)) out.push('pulsante principale coperto ' + p.id); }
  const rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = c => { const f = x => (x /= 255, x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const e = w.currentNode.parentElement; if (!w.currentNode.textContent.trim() || e.closest('.sr-only, option, optgroup, :disabled')) continue;
    let b = e, bgs = null; while (b && b !== document.documentElement) { const s = getComputedStyle(b), c = rgb(s.backgroundColor); const g = s.backgroundImage.match(/linear-gradient\((?:1[12]0deg|100deg)[^]*$/); if (g) { bgs = (g[0].match(/rgb\([^)]+\)/g) || []).map(rgb); break; } if (c.length >= 3 && (c[3] === undefined || c[3] === 1)) { bgs = [c]; break; } b = b.parentElement; }
    const fg = rgb(getComputedStyle(e).color), big = parseFloat(getComputedStyle(e).fontSize) >= 24;
    for (const bg of bgs || []) if (ratio(fg, bg) < (big ? 2.95 : 4.4)) { out.push('contrasto ' + ratio(fg, bg).toFixed(2) + ' ' + (e.className || e.tagName) + ' "' + w.currentNode.textContent.slice(0, 18) + '"'); break; }
  }
  return out;
});
