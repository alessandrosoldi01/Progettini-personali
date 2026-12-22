/* Grafica Nuova: Impostazioni nei tre temi. Stesse voci, stessi valori e stesse finestre della Classica. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, old, phone, shot, setLook } from './nuova-setup.mjs';
const ok = t => console.log('  ✓ ' + t);
let failed = false;
const V = '.view-settings', SH = '#dlg-sheet';
await E.adminSet('cards', 'vecchia', { ownerUid: U.ale.uid, ownerId: 'ale', name: 'Vecchia carta', last4: '0001', style: 'oceano', initialCents: 1000, archived: true, order: 5 });
await E.adminSet('budget', 'cat_ristoranti', { amountCents: 3000, categoryId: 'ristoranti' });
const facts = page => page.evaluate(sel => { const v = document.querySelector(sel), t = s => Array.from(v.querySelectorAll(s), e => e.textContent.replace(/\u00a0/g, ' ').trim());
  // "Aspetto" e la riga del tema cambiano per forza: il resto deve essere uguale
  return { heads: t('h1, h2, h3'), items: t('.gitem').map(x => x.replace(/Tema \S+|Grafica Nuova/, '*')), hints: t('.hint:not(.skin-h), .note, .version'), start: v.querySelector('#cycle-start').value, ids: Array.from(v.querySelectorAll('button[id], [data-fk]'), b => b.id || b.dataset.fk).filter(x => !/^(mode|skin):/.test(x)) }; }, V);
const measure = page => page.evaluate(sel => {
  const out = [], v = document.querySelector(sel), de = document.documentElement, W = de.clientWidth;
  if (de.scrollWidth > W + 1) out.push('sbordo ' + de.scrollWidth);
  for (const b of v.querySelectorAll('button, input')) { const r = b.getBoundingClientRect(); if (r.width && r.height < 43.5) out.push('piccolo ' + (b.id || b.className) + ' ' + Math.round(r.height)); }
  for (const e of v.querySelectorAll('.gt, .gs, .gv, .seg button, .skin-l, .hint, .note span, .seg-l')) { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), p = (e.closest('.gitem, .seg button, .skin, .group') || de).getBoundingClientRect(); if (r.right > p.right + 1 || r.left < p.left - 4) out.push('fuori ' + (e.id || e.className) + ' ' + e.textContent); }
  // contrasto reale dei testi sullo sfondo pieno più vicino
  const rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = c => { const f = x => (x /= 255, x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const base = getComputedStyle(de).getPropertyValue('--bg-solid').trim(), hex = base.slice(1).match(/../g).map(x => parseInt(x, 16));
  const w = document.createTreeWalker(v, NodeFilter.SHOW_TEXT); const seen = new Set();
  while (w.nextNode()) {
    const e = w.currentNode.parentElement; if (!w.currentNode.textContent.trim() || e.closest('.sr-only, title, :disabled')) continue;
    let b = e, bg = null; while (b && b !== de) { const s = getComputedStyle(b); const c = rgb(s.backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] === 1)) { bg = c; break; } if (s.backgroundImage.includes('gradient')) { bg = [53, 80, 140]; break; } b = b.parentElement; }
    if (!b || b.id === 'main' || b === document.body) bg = hex; bg = bg || hex;
    const cs = getComputedStyle(e), fg = rgb(e.closest('svg') ? cs.fill : cs.color), a = lum(fg), c = lum(bg), k = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
    if (k < 4.45) { const m = 'contrasto ' + k.toFixed(2) + ' ' + (e.className.baseVal || e.className || e.tagName) + ' "' + w.currentNode.textContent.slice(0, 20) + '"'; if (!seen.has(m)) { seen.add(m); out.push(m); } }
  }
  return out;
}, V);

const close = async page => { await page.evaluate(() => document.querySelector('dialog[open]').close('cancel')); await page.waitForTimeout(60); };
async function walk(page, name) {
  const out = {};
  await page.click('#nav-settings'); await page.waitForSelector(V); await page.waitForTimeout(400); await page.evaluate(() => window.scrollTo(0, 0));
  out.voci = await facts(page);
  if (name) { await page.waitForFunction(() => !document.querySelector('.toast.show'), null, { timeout: 8000 }); await page.waitForTimeout(300); await shot(page, 'imp-' + name + '-alto'); await shot(page, 'imp-' + name, { fullPage: true }); }
  for (const sel of ['#btn-logout', '[data-fk="set-card:conto"]', '[data-fk="set-card:gconto"]', '[data-fk="set-card:contanti-casa"]', '[data-fk="set-card:vecchia"]', '#btn-new-card', '[data-fk="set-cat:alimentari"]', '#btn-new-cat', '#btn-budget', '[data-fk="set-rec:r1"]', '#btn-new-rec']) {
    await page.click(sel); await page.waitForSelector('dialog[open] h2'); await page.waitForTimeout(60);
    out['apre ' + sel] = norm(await page.locator('dialog[open]').first().innerText()).replace(/\n/g, ' ');
    if (name) await shot(page, 'finestra-' + name + '-' + sel.replace(/[^a-z0-9]+/gi, ''));
    await close(page);
  }
  // giorno di inizio: cambia, avvisa, e torna com'era
  await page.selectOption('#cycle-start', '1'); await page.waitForTimeout(500); out.dal1 = await facts(page); out.avviso = norm(await page.locator('.toast').first().innerText());
  await page.selectOption('#cycle-start', '27'); await page.waitForTimeout(500); out.dal27 = await facts(page);
  assert.deepEqual(out.dal27, out.voci);
  return out;
}
try {
  const page = await phone(srv, U.ale);
  await page.click('#nav-settings'); await page.selectOption('#cycle-start', '27'); await page.waitForTimeout(600);
  const keep = async () => JSON.stringify([await E.adminList('transactions'), await E.adminList('cards'), await E.adminList('budget'), await E.adminList('categories'), await E.adminList('recurring')]);
  const before = await keep();
  const base = await walk(page, null);
  ok('Classica: ' + base.voci.items.length + ' voci e 11 finestre di riferimento');
  for (const skin of ['wallet', 'minimal', 'notte']) {
    await setLook(page, 'nuova', skin);
    const now = await walk(page, skin);
    for (const k of Object.keys(base)) assert.deepEqual(now[k], base[k], skin + ': ' + k + ' diverso dalla Classica');
    const bad = [];
    for (const [w, hh] of [[320, 568], [375, 667], [430, 932], [390, 844]]) { await page.setViewportSize({ width: w, height: hh }); await page.waitForTimeout(150); for (const b of await measure(page)) bad.push(w + ' ' + b); if (w === 320) await shot(page, 'imp-' + skin + '-320', { fullPage: true }); }
    assert.equal(bad.join('\n'), '', skin + ': ' + bad.join('; '));
    ok('Tema ' + skin + ': stesse voci, valori e finestre; misure e contrasti');
  }
  await setLook(page, 'nuova', 'auto'); assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), 'notte');
  await page.click('[data-lookbtn="classica"]'); await page.waitForSelector('[data-modebtn="light"]'); await page.click('[data-modebtn="light"]'); await page.click('[data-modebtn="dark"]');
  assert.deepEqual(await facts(page), base.voci, 'ritorno alla Classica');
  assert.equal(await keep(), before); assert.deepEqual(problems, []);
  ok('Ritorno alla Classica, nessun altro dato scritto, console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log((failed ? 'IMPOSTAZIONI: FALLITO ' : 'IMPOSTAZIONI: OK ') + SHOTS);
process.exit(failed ? 1 : 0);
