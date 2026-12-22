/* Grafica Nuova: finestre di modifica, dettagli e conferme nei tre temi.
   Gli stessi tocchi in Classica e in ogni tema devono dare gli stessi testi, gli stessi errori e gli stessi dati salvati. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, today, problems, norm, browser, srv, old, phone, shot, setLook } from './nuova-setup.mjs';
import { Dates } from '../../src/core/dates.js';
const ok = t => console.log('  ✓ ' + t);
let failed = false;
await E.adminSet('transactions', 'gprel', { type: 'transfer', amountCents: 1000, fromCardId: 'gconto', toCardId: 'contanti-casa', note: '', date: Dates.addDays(today, -1), createdBy: U.giu.uid, authorId: 'giu', createdAt: 1700000009000 });
await E.adminSet('budget', 'cat_ristoranti', { amountCents: 3000, categoryId: 'ristoranti' });
const COLS = ['cards', 'categories', 'budget', 'recurring', 'transactions', 'settings'];
const dump = async () => { const o = {}; for (const c of COLS) o[c] = (await E.adminList(c)).map(d => [d.id, d.data]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); return o; };
/** Dati senza orari e senza i nomi casuali dei documenti nuovi. */
const plain = (d, start) => { const names = {}; for (const c of COLS) { const k = new Set(start[c].map(x => x[0])); d[c].filter(x => !k.has(x[0])).forEach((x, i) => { names[x[0]] = 'nuovo-' + c + '-' + i; }); }
  let t = JSON.stringify(COLS.map(c => d[c].map(([id, v]) => [names[id] || id, Object.fromEntries(Object.entries(v).filter(([k]) => !/At$/.test(k)).sort())]).sort((a, b) => (a[0] < b[0] ? -1 : 1)))); for (const k of Object.keys(names)) t = t.split(k).join(names[k]); return t; };
const TOP = 'dialog[open]:not(:has(~ dialog[open]))';
const measure = page => page.evaluate(sel => {
  const all = Array.from(document.querySelectorAll('dialog[open]')), d = document.querySelector('#dlg-alert[open]') || all[all.length - 1], out = [], W = document.documentElement.clientWidth;
  const box = d.querySelector('.sheet-in, .alert-in');
  if (box.scrollWidth > box.clientWidth + 1) out.push('sbordo ' + box.scrollWidth + '>' + box.clientWidth);
  for (const b of d.querySelectorAll('button, .inp, textarea')) { const r = b.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 40)) out.push('piccolo ' + (b.id || b.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); if (r.right > W + 1) out.push('oltre il bordo ' + (b.id || b.className)); if (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 1) out.push('tagliato ' + b.textContent); }
  const t = d.querySelector('h2'); if (t.scrollWidth > t.clientWidth + 1) out.push('titolo tagliato ' + t.textContent);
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
}, TOP);

async function walk(page, name) {
  const out = {}, bad = [];
  const see = async key => {
    await page.waitForTimeout(80);
    out[key] = await page.evaluate(() => { const all = document.querySelectorAll('dialog[open]'), d = document.querySelector('#dlg-alert[open]') || all[all.length - 1]; const vals = Array.from(d.querySelectorAll('input, select, textarea'), i => i.id + '=' + i.value); return [d.textContent.replace(/\u00a0/g, ' '), vals, Array.from(d.querySelectorAll('button'), b => (b.id || b.textContent) + b.disabled)]; });
    if (!name) return;
    await shot(page, 'f-' + name + '-' + key);
    for (const b of await measure(page)) bad.push(key + ' 390 ' + b);
    await page.setViewportSize({ width: 320, height: 568 }); await page.waitForTimeout(60);
    for (const b of await measure(page)) bad.push(key + ' 320 ' + b);
    if (/carta|budget/.test(key)) await shot(page, 'f-' + name + '-' + key + '-320');
    await page.setViewportSize({ width: 390, height: 844 });
  };
  const cancel = async () => { await page.evaluate(() => { const a = document.querySelectorAll('dialog[open]'); a[a.length - 1].close('cancel'); }); await page.waitForTimeout(50); };
  const shut = id => page.waitForSelector(id + '[open]', { state: 'detached' });
  const S = '#dlg-sheet', A = '#dlg-alert';
  await page.click('#nav-settings'); await page.waitForSelector('#btn-new-card');
  // carta: errori, modifica, archiviazione annullata e confermata
  await page.click('[data-fk="set-card:quot"]'); await see('carta');
  await page.fill('#ce-name', ''); await page.click('#ce-save'); await see('carta-errore');
  await page.fill('#ce-name', 'Carta blu'); await page.click('[data-style="oceano"]'); await page.fill('#ce-l4', '1234567890123456'); await page.fill('#ce-init', '200,50'); await see('carta-cambiata'); await page.click('#ce-save'); await shut(S);
  await page.click('[data-fk="set-card:quot"]'); await page.click('#ce-archive'); await see('conferma-archivia'); await page.click(A + ' .alert-btns .btn:first-child'); await shut(A); await cancel();
  await page.click('#btn-new-card'); await see('carta-nuova'); await page.fill('#ce-name', 'Buoni pasto'); await page.click('#ce-save'); await shut(S);
  await page.click('[data-fk="set-card:gconto"]'); await see('dettaglio-carta'); await cancel();
  await page.click('[data-fk="set-card:contanti-casa"]'); await see('dettaglio-contanti'); await cancel();
  // categoria
  await page.click('[data-fk="set-cat:svago"]'); await page.click('[data-icon="gift"]'); await page.fill('#cat-name', 'Casa'); await page.click('#cat-save'); await see('categoria-errore'); await page.fill('#cat-name', 'Tempo libero'); await page.click('#cat-save'); await shut(S);
  await page.click('#btn-new-cat'); await page.click('[data-kind="income"]'); await see('categoria-nuova'); await page.fill('#cat-name', 'Regalo'); await page.click('#cat-save'); await shut(S);
  await page.click('[data-fk="set-cat:figli"]'); await page.click('#cat-archive'); await page.click(A + ' .alert-btns .btn:last-child'); await shut(S);
  // budget
  await page.click('#btn-budget'); await see('budget'); await page.fill('#bud-alimentari', 'abc'); await page.click('#bud-save'); await see('budget-errore'); await page.fill('#bud-alimentari', '450,5'); await page.fill('#bud-ristoranti', ''); await page.fill('#bud-total', '1.500'); await page.click('#bud-save'); await shut(S);
  // ricorrente
  await page.click('#btn-new-rec'); await page.click('#re-save'); await see('ricorrente-errore'); await page.fill('#re-desc', 'Affitto'); await page.fill('#re-amt', '700'); await page.selectOption('#re-day', '5'); await see('ricorrente'); await page.click('#re-save'); await shut(S);
  await page.click('[data-fk="set-rec:r1"]'); await page.click('#re-delete'); await see('conferma-elimina'); await page.click(A + ' .alert-btns .btn:last-child'); await shut(S);
  await page.waitForSelector('.syncbar.ok'); await page.waitForTimeout(400); await page.click('#btn-logout'); await see('conferma-uscita'); await page.click(A + ' .alert-btns .btn:first-child'); await shut(A);
  // mese, filtri, csv, dettaglio movimento altrui
  await page.click('#nav-insight'); await page.waitForSelector('#mn-edit');
  await page.click('#mn-edit'); await see('mese'); const min = await page.getAttribute('#ms-date', 'min'); await page.fill('#ms-date', Dates.addDays(min, 5)); await see('mese-cambiato'); await page.click('#ms-save'); await shut(S);
  await page.click('#mn-edit'); await see('mese-ripristina'); await page.click('#ms-reset'); await shut(S);
  await page.click('#btn-filters'); await see('filtri'); await cancel();
  await page.click('#btn-csv'); await see('csv'); await cancel();
  await page.click('[data-tx="t8"]'); await see('dettaglio-spesa'); await cancel();
  await page.click('[data-tx="gprel"]'); await see('dettaglio-prelievo'); await cancel();
  // riordino dalla Home ed eliminazione di un movimento
  await page.click('#nav-home'); await page.waitForSelector('#btn-reorder'); await page.click('#btn-reorder'); await page.click('#ord-list li:first-child [data-dir="down"]'); await see('riordina'); await page.click('#ord-save'); await shut(S);
  await page.click('#nav-insight'); await page.click('[data-tx="t2"]'); await page.waitForSelector('#dlg-entry[open]'); await page.click('#dlg-entry .linkbtn.danger, #dlg-entry .linkbtn.end'); await see('conferma-movimento'); await page.click(A + ' .alert-btns .btn:last-child'); await shut('#dlg-entry');
  await page.waitForTimeout(500);
  assert.equal(bad.join('\n'), '', name + ': ' + bad.join('\n'));
  return out;
}
try {
  const start = await dump();
  const page = await phone(srv, U.ale);
  const base = await walk(page, null), after = plain(await dump(), start);
  ok('Classica: ' + Object.keys(base).length + ' finestre e dati salvati di riferimento');
  for (const skin of (process.env.SKINS || 'wallet,minimal,notte').split(',')) {
    // stessi dati di partenza
    const now = await dump();
    for (const c of COLS) { const k = new Map(start[c]); for (const [id] of now[c]) if (!k.has(id)) await E.adminDelete(c, id); for (const [id, v] of start[c]) await E.adminSet(c, id, v); }
    await page.reload(); await page.waitForSelector('#home-total'); await page.waitForSelector('.syncbar.ok'); await page.waitForTimeout(500);
    await setLook(page, 'nuova', skin);
    const got = await walk(page, skin);
    for (const k of Object.keys(base)) assert.deepEqual(got[k], base[k], skin + ': finestra ' + k + ' diversa dalla Classica');
    assert.equal(plain(await dump(), start), after, skin + ': dati salvati diversi dalla Classica');
    ok('Tema ' + skin + ': stessi testi, errori e dati salvati; misure, contrasti e pulsante sempre in vista');
  }
  assert.deepEqual(problems, []); ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); if (problems.length) console.log(problems.slice(0, 5).join('\n')); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log((failed ? 'FINESTRE: FALLITO ' : 'FINESTRE: OK ') + SHOTS);
process.exit(failed ? 1 : 0);
