/* Grafica Nuova: schermata Insight nei tre temi. Ogni numero, testo, filtro ed export deve coincidere con la Classica. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, today, problems, norm, browser, srv, old, phone, shot, setLook } from './nuova-setup.mjs';
import { Dates } from '../../src/core/dates.js';
const ok = t => console.log('  ✓ ' + t);
let failed = false, n = 0;
const add = (u, p, days, cents, cardId, categoryId, note) => { n += 1; return E.adminSet('transactions', 'i' + n, { type: 'expense', amountCents: cents, cardId, categoryId, note: note || '', date: Dates.addDays(today, -days), createdBy: u.uid, authorId: p, createdAt: 1690000000000 + n }); };
// mesi passati, contanti spesi, budget per categoria (uno superato, uno vicino al limite)
for (const [k, tot] of [[1, 98000], [2, 121000], [3, 86500], [4, 143000], [5, 104000]]) {
  await add(U.ale, 'ale', k * 30 + 4, Math.round(tot * 0.45), 'conto', 'alimentari', 'Spesa grande');
  await add(U.giu, 'giu', k * 30 + 5, Math.round(tot * 0.35), 'gconto', 'casa', 'Per la casa');
  await add(U.ale, 'ale', k * 30 + 6, Math.round(tot * 0.2), 'quot', 'auto', 'Benzina');
}
// stipendi passati, così i saldi restano realistici
for (const [id, u, p, card, c] of [['s1', U.ale, 'ale', 'conto', 310000], ['s2', U.giu, 'giu', 'gconto', 215000], ['s3', U.ale, 'ale', 'quot', 125000]]) await E.adminSet('transactions', id, { type: 'income', amountCents: c, cardId: card, categoryId: 'stipendio', note: '', date: Dates.addDays(today, -150), createdBy: u.uid, authorId: p, createdAt: 1680000000000 });
await add(U.ale, 'ale', 1, 2500, 'contanti-casa', 'alimentari', 'Mercato');
await E.adminSet('budget', 'cat_ristoranti', { amountCents: 3000, categoryId: 'ristoranti' });
await E.adminSet('budget', 'cat_bollette', { amountCents: 7000, categoryId: 'bollette' });

const V = '.view-insight';
/** Tutti i contenuti della schermata, senza l'ordine dei blocchi. */
const facts = page => page.evaluate(sel => {
  const v = document.querySelector(sel), t = s => Array.from(v.querySelectorAll(s), e => e.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());
  const cat = v.querySelector('#chart-cat svg[role=img]');
  const cats = cat ? Array.from(cat.querySelectorAll('title'), e => e.textContent) : Array.from(v.querySelectorAll('.cbar'), e => e.querySelector('.cb-n').textContent + ': ' + e.querySelector('.cb-v').firstChild.textContent + ' (' + e.querySelector('.cb-p').textContent + ')');
  return { cats: cats.map(x => x.replace(/\u00a0/g, ' ')), hero: t('.hero'), tiles: t('.tile'), month: t('.monthnav, .mn-today'), budget: t('#budget-box'), bars: Array.from(v.querySelectorAll('[role=progressbar]'), e => e.getAttribute('aria-valuetext')), cash: t('#cash-box'),
    heads: t('h1, h2, h3'), months: t('#chart-months'), monthsAria: Array.from(v.querySelectorAll('#chart-months svg'), e => e.getAttribute('aria-label')), split: t('#chart-split'), cards: t('.glist, .group .hint'), chips: t('.chip'), active: t('#ins-active'), sum: t('#ins-summary'), list: t('#ins-list > *'),
    buttons: Array.from(v.querySelectorAll('button:not(#story-replay):not(#year-open)'), b => (b.id || '') + '|' + (b.getAttribute('aria-label') || b.textContent) + '|' + b.disabled).sort() };
}, V).then(f => { f.heads.sort(); return f; });

async function walk(page, name) {
  const out = {};
  await page.click('#nav-insight'); await page.waitForSelector(V); await page.waitForTimeout(900);
  out.mese = await facts(page);
  if (name) await shot(page, 'insight-' + name, { fullPage: true });
  if (name) { await shot(page, 'insight-' + name + '-alto'); }
  await page.click('#chips-person [data-person="giu"]'); out.giulia = await facts(page); await page.click('#chips-person [data-person="all"]');
  await page.click('#chips-period [data-period="all"]'); out.tutto = await facts(page);
  await page.fill('#ins-search', 'benzina'); await page.waitForTimeout(250); out.cerca = await facts(page);
  await page.fill('#ins-search', 'zzz'); await page.waitForTimeout(250); out.vuoto = await facts(page); assert.doesNotMatch(await page.innerText('#ins-list'), /null/); if (name) await shot(page, 'insight-' + name + '-vuoto'); await page.click('#btn-reset-filters'); out.azzera = await facts(page);
  // dopo "Azzera filtri" pulsanti e ricerca devono filtrare subito
  await page.click('#chips-person [data-person="giu"]'); const gi = await facts(page); assert.ok(gi.list.length < out.azzera.list.length && gi.sum[0] !== out.azzera.sum[0], 'persona dopo Azzera filtri');
  await page.click('#chips-person [data-person="all"]'); await page.fill('#ins-search', 'benzina'); await page.waitForTimeout(250); assert.match((await facts(page)).sum[0], /^5 movimenti/); await page.fill('#ins-search', ''); await page.waitForTimeout(250);
  await page.click('#btn-filters'); await page.selectOption('#f-cat', 'bollette'); await page.selectOption('#f-card', 'conto'); if (name) await shot(page, 'filtri-' + name); await page.click('#f-apply'); await page.waitForTimeout(100); out.filtri = await facts(page);
  await page.click('#btn-csv'); out.csv = await page.inputValue('#csv-text'); if (name) await shot(page, 'csv-' + name); await page.evaluate(() => document.getElementById('dlg-sheet').close('cancel'));
  await page.click('#btn-filters'); await page.click('#f-clear'); await page.click('#chips-period [data-period="month"]');
  await page.click('#mn-prev'); await page.waitForTimeout(400); out.prima = await facts(page); if (name) await shot(page, 'insight-' + name + '-prima', { fullPage: true });
  await page.click('#mn-today'); await page.click('#mn-next'); await page.waitForTimeout(400); out.dopo = await facts(page); if (name) await shot(page, 'insight-' + name + '-dopo', { fullPage: true });
  await page.click('#mn-today');
  for (const [sel, title] of [['#mn-edit', /inizio|mese/i], ['#btn-edit-budget', /budget/i], ['[data-fk="ins-card:conto"]', /carta/i], ['[data-fk="ins-card:gconto"]', /./], ['[data-fk="ins-card:contanti-casa"]', /contanti/i], ['[data-fk="itx:t1"]', /spesa/i]]) {
    await page.click(sel); await page.waitForSelector('dialog[open] h2');
    const t = norm(await page.locator('dialog[open] h2').first().textContent()); assert.match(t, title, sel); out['apre ' + sel] = t;
    await page.evaluate(() => document.querySelector('dialog[open]').close('cancel')); await page.waitForTimeout(60);
  }
  return out;
}
const measure = page => page.evaluate(sel => {
  const out = [], v = document.querySelector(sel), de = document.documentElement, W = de.clientWidth;
  if (de.scrollWidth > W + 1) out.push('sbordo ' + de.scrollWidth);
  for (const b of v.querySelectorAll('button, input')) { const r = b.getBoundingClientRect(); if (r.width && r.height < 43.5) out.push('piccolo ' + (b.id || b.className) + ' ' + Math.round(r.height)); }
  for (const e of v.querySelectorAll('#spent-month, .tile-v, .hero-v, .cb-v, .cb-n, .gv, .txa, .mn-label b, .box-h .num, .bcat-h .num, .cash-row b, .tile-s, .tile-l, .lv, .split div')) { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), p = (e.closest('.isum, .chart, .box, .hero, .gitem, .txline, .monthnav') || de).getBoundingClientRect(); if (r.right > p.right + 1 || r.left < p.left - 4) out.push('fuori ' + (e.id || e.className) + ' ' + e.textContent); }
  const two = v.querySelector('.hero'); if (two.children[0].getBoundingClientRect().right > two.children[1].getBoundingClientRect().left + 1) out.push('saldo sovrapposto');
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
try {
  const page = await phone(srv, U.ale);
  const before = JSON.stringify([await E.adminList('transactions'), await E.adminList('cards'), await E.adminList('budget'), await E.adminList('settings')]);
  if (old) {
    const prev = await phone(old, U.ale);
    for (const p of [prev, page]) { await p.click('#nav-insight'); await p.waitForTimeout(900); }
    for (const step of [null, '#mn-prev', '#mn-today', '#mn-next']) {
      if (step) for (const p of [prev, page]) { await p.click(step); await p.waitForTimeout(800); }
      // la 1.3.0 scriveva "null" sotto un elenco vuoto: corretto, quindi si toglie dal confronto
      await prev.evaluate(() => { for (const n of Array.from(document.querySelector('#ins-list').childNodes)) if (n.nodeType === 3) n.remove(); });
      await page.evaluate(() => document.querySelectorAll('#main .px').forEach(e => e.remove())); // novità volute della 1.5
      const a = await shot(prev, 'classica-prima', { fullPage: true }), b = await shot(page, 'classica-dopo', { fullPage: true });
      assert.ok(a.equals(b), 'Insight Classica cambiato ' + step);
    }
    await page.click('#mn-today'); await prev.context().close();
    ok('Classica identica pixel per pixel (mese in corso, passato, prossimo)');
  }
  const base = await walk(page, null);
  ok('Classica: contenuti di riferimento, ' + base.tutto.list.length + ' righe di movimenti');
  for (const skin of ['wallet', 'minimal', 'notte']) {
    await setLook(page, 'nuova', skin);
    const now = await walk(page, skin);
    for (const k of Object.keys(base)) assert.deepEqual(now[k], base[k], skin + ': ' + k + ' diverso dalla Classica');
    const bad = [];
    for (const [w, hh] of [[320, 568], [375, 667], [430, 932], [390, 844]]) { await page.setViewportSize({ width: w, height: hh }); await page.waitForTimeout(150); for (const b of await measure(page)) bad.push(w + ' ' + b); if (w === 320) await shot(page, 'insight-' + skin + '-320', { fullPage: true }); }
    assert.equal(bad.join('\n'), '', skin + ': ' + bad.join('; '));
    ok('Tema ' + skin + ': stessi numeri, testi, filtri, ricerca, export e finestre; misure e contrasti');
  }
  assert.equal(JSON.stringify([await E.adminList('transactions'), await E.adminList('cards'), await E.adminList('budget'), await E.adminList('settings')]), before);
  assert.deepEqual(problems, []);
  ok('Nessun dato scritto, console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log((failed ? 'INSIGHT: FALLITO ' : 'INSIGHT: OK ') + SHOTS);
process.exit(failed ? 1 : 0);
