/* Verifica finale: le stesse azioni sulla versione 1.3.0 (OLD_DOCS), sulla Classica e sui tre temi, con molti movimenti finti
   (anche più vecchi di 6 mesi). Totali, saldi, mesi, CSV, messaggi e dati salvati devono coincidere tutti. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, today, problems, norm, browser, srv, old, phone, shot, setLook } from './nuova-setup.mjs';
import os from 'node:os';
import path from 'node:path';
import { makeFakeScreens } from './fake-screens.mjs';
import { Dates } from '../../src/core/dates.js';
const ok = t => console.log('  ✓ ' + t);
let failed = false;
/* 420 movimenti in 11 mesi, sempre gli stessi */
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const cats = ['alimentari', 'casa', 'bollette', 'auto', 'salute', 'svago', 'ristoranti', 'abbigliamento', 'figli', 'regali', 'altro'], jobs = [];
await E.adminSet('settings', 'app', Object.assign({}, ((await E.adminList('settings')).find(x => x.id === 'app') || { data: {} }).data));
for (let i = 0; i < 420; i++) {
  const g = rnd(3) === 0, u = g ? U.giu : U.ale, p = g ? 'giu' : 'ale', card = g ? 'gconto' : rnd(2) ? 'conto' : 'quot', k = rnd(20);
  const base = { date: Dates.addDays(today, -rnd(330)), createdBy: u.uid, authorId: p, createdAt: 1600000000000 + i, note: 'n' + i };
  jobs.push(['f' + i, k < 16 ? { ...base, type: 'expense', amountCents: 1 + rnd(20000), cardId: k === 15 ? 'contanti-casa' : card, categoryId: cats[rnd(11)] }
    : k < 18 ? { ...base, type: 'income', amountCents: 1 + rnd(150000), cardId: card, categoryId: 'stipendio' }
      : { ...base, type: 'transfer', amountCents: 1 + rnd(30000), fromCardId: card, toCardId: k === 18 ? 'contanti-casa' : card === 'conto' ? 'quot' : 'conto' }]);
}
for (let i = 0; i < jobs.length; i += 30) await Promise.all(jobs.slice(i, i + 30).map(([id, d]) => E.adminSet('transactions', id, d)));
await E.adminSet('cards', 'vecchia', { ownerUid: U.ale.uid, ownerId: 'ale', name: 'Carta vecchia', style: 'tramonto', last4: '', initialCents: 5000, archived: true, order: 5 });
await E.adminSet('budget', 'cat_casa', { amountCents: 30000, categoryId: 'casa' });
const PRE = 'bdc.presums.v1';
const fake = await makeFakeScreens(browser, await fs.mkdtemp(path.join(os.tmpdir(), 'bdc-')), today);
const COLS = ['cards', 'categories', 'budget', 'recurring', 'transactions', 'settings'];
const dump = async () => { const o = {}; await Promise.all(COLS.map(async c => { o[c] = (await E.adminList(c)).map(d => [d.id, d.data]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); })); return o; };
const plain = o => JSON.stringify(COLS.map(c => o[c].map(([id, v]) => [id, Object.fromEntries(Object.entries(v).filter(([k]) => !/At$/.test(k)).sort())])));
const T = (p, s) => p.evaluate(x => Array.from(document.querySelectorAll(x), e => e.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()), s);

/** Totali e saldi: si leggono dallo schermo di ogni persona. */
async function numbers(p, look) {
  const o = {};
  await p.click('#nav-home'); await p.waitForTimeout(300);
  o.totale = await T(p, '#home-total'); o.nota = await T(p, '#bal-note');
  await p.click('#nav-settings'); o.imp = (await T(p, '.view-settings .gitem .gl')).filter(x => !/Grafica|Accesso come/.test(x));
  await p.click('#nav-insight'); await p.waitForSelector('#family-total');
  await p.waitForTimeout(300);
  const mese = () => p.evaluate(() => { const n = e => e ? e.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim() : null, q = s => n(document.querySelector(s));
    const old = document.querySelector('#chart-cat svg[role=img]'), months = document.querySelector('#chart-months svg').getAttribute('aria-label'), sp = document.querySelector('#chart-split .split');
    return { nome: q('#mn-name'), periodo: q('#mn-period'), speso: q('#spent-month'), confronto: q('#tile-compare'), budget: q('#budget-box'), famiglia: q('#family-total'), contanti: q('#cash-box'), mesi: months.replace(/\u00a0/g, ' '), persone: sp && sp.getAttribute('aria-label').replace(/\u00a0/g, ' '),
      categorie: old ? old.getAttribute('aria-label').replace(/\u00a0/g, ' ').replace('Spese per categoria: ', '') : Array.from(document.querySelectorAll('.cbar'), e => n(e.querySelector('.cb-n')) + ' ' + e.querySelector('.cb-v').firstChild.textContent.replace(/\u00a0/g, ' ')).join(', ') }; });
  o.mesi = [await mese()];
  for (let i = 0; i < 5; i++) { if (await p.isDisabled('#mn-prev')) break; await p.click('#mn-prev'); o.mesi.push(await mese()); }
  // storico oltre i 6 mesi, poi fino in fondo
  const hist = p.locator('.mn-today button', { hasText: 'Mesi precedenti' });
  while (!(await p.isDisabled('#mn-prev'))) { await p.click('#mn-prev'); o.mesi.push(await mese()); }
  if (await hist.count()) { await hist.click(); await p.waitForFunction(() => !document.querySelector('#mn-prev').disabled, null, { timeout: 15000 }); }
  for (let i = 0; i < 9 && !(await p.isDisabled('#mn-prev')); i++) { await p.click('#mn-prev'); o.mesi.push(await mese()); }
  await p.click('#mn-today');
  // tutti i movimenti: riepilogo, "Mostra altri", CSV completo
  await p.click('#chips-period [data-period="all"]').catch(() => p.locator('.chip', { hasText: 'Tutto' }).click());
  await p.waitForTimeout(300); o.riepilogo = await T(p, '#ins-summary'); o.righe60 = await p.locator('#ins-list .txline').count();
  await p.click('#btn-more'); o.righe120 = await p.locator('#ins-list .txline').count();
  await p.click('#btn-csv'); await p.waitForSelector('#csv-text'); o.csv = await p.inputValue('#csv-text'); await p.click('#dlg-sheet .linkbtn'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
  await p.locator('#chips-period button').first().click();
  return o;
}
/** Funzioni dell'inventario senza un'altra prova in tutti i temi. */
async function actions(p, shareLog) {
  const o = {}, shut = id => p.waitForSelector(id + '[open]', { state: 'detached' });
  // B1: tocco sulla scheda attiva = in cima
  await p.click('#nav-insight'); await p.evaluate(() => window.scrollTo(0, 600)); await p.click('#nav-insight'); await p.waitForFunction(() => window.scrollY === 0); o.B1 = true;
  // B6: Esc e tocco fuori chiudono, il fuoco torna al pulsante
  await p.click('#btn-csv'); await p.keyboard.press('Escape'); await shut('#dlg-sheet'); await p.waitForTimeout(80); o.B6esc = await p.evaluate(() => document.activeElement.id);
  await p.click('#btn-filters'); await p.mouse.click(195, 8); await shut('#dlg-sheet'); await p.waitForTimeout(80); o.B6fuori = await p.evaluate(() => document.activeElement.id);
  // E17: condivisione del CSV
  await p.click('#btn-csv'); await p.click('#csv-share'); await p.waitForTimeout(100); await p.click('#csv-copy'); await p.waitForTimeout(150); o.E17 = [await p.evaluate(() => window.__share), await T(p, '#dlg-sheet .sheet-btns button')]; await p.keyboard.press('Escape'); await shut('#dlg-sheet');
  // C15: vedi tutti
  await p.click('#nav-home'); await p.click('#home-see-all'); await p.waitForSelector('#ins-active .pill'); o.C15 = [await T(p, '#ins-active .pill'), await T(p, '#ins-summary')]; await p.click('#ins-active .pill');
  // E13: solo prelievi
  await p.click('#nav-insight'); await p.click('#btn-filters'); await p.waitForSelector('#dlg-sheet select'); const sel = p.locator('#dlg-sheet select', { has: p.locator('option[value="__withdrawal"]') });
  await sel.selectOption('__withdrawal'); await p.click('#f-apply'); await shut('#dlg-sheet'); await p.waitForTimeout(150); assert.ok(await p.locator('#ins-active .pill').count()); o.E13 = [await T(p, '#ins-active .pill'), await T(p, '#ins-summary')]; for (let n = await p.locator('#ins-active .pill').count(); n > 0; n--) await p.locator('#ins-active .pill').first().click();
  // G7: dettaglio della carta di Giulia, "Vedi i movimenti"
  await p.click('#nav-settings'); await p.click('[data-fk="set-card:gconto"]'); await p.locator('#dlg-sheet button', { hasText: 'Vedi i movimenti' }).click(); await shut('#dlg-sheet'); await p.waitForSelector('#ins-active .pill'); o.G7 = [await T(p, '#ins-active .pill'), await T(p, '#ins-summary')]; for (let n = await p.locator('#ins-active .pill').count(); n > 0; n--) await p.locator('#ins-active .pill').first().click();
  // G6: ricorrente nuova, modificata, eliminata
  await p.click('#nav-settings'); await p.locator('.view-settings button', { hasText: 'ricorrente' }).first().click(); await p.fill('#re-desc', 'Prova'); await p.selectOption('#re-card', 'conto'); await p.selectOption('#re-cat', 'casa'); await p.fill('#re-amt', '10,50'); await p.click('#re-save'); await shut('#dlg-sheet');
  const rec = p.locator('[data-fk^="set-rec:"]', { hasText: 'Prova' }); await rec.click(); await p.fill('#re-amt', '11,00'); await p.click('#re-save'); await shut('#dlg-sheet'); await p.waitForFunction(() => Array.from(document.querySelectorAll('[data-fk^="set-rec:"]')).some(e => /Prova.*11,00/.test(e.textContent))); o.G6 = (await rec.allTextContents()).map(norm);
  await rec.click(); await p.click('#re-delete'); await p.locator('#dlg-alert[open] .alert-btns .btn:last-child').click(); await shut('#dlg-sheet'); await p.waitForFunction(() => !Array.from(document.querySelectorAll('[data-fk^="set-rec:"]')).some(e => /Prova/.test(e.textContent)));
  // H7, H8: altri screenshot, poi uno di un'altra app (niente viene salvato)
  await p.click('#nav-home'); await p.click('#btn-import'); await p.waitForSelector('#imp-file', { state: 'attached' }); await p.setInputFiles('#imp-file', fake.files.buddy1); await p.waitForSelector('#imp-list .imp-row', { timeout: 60000 }); o.H8 = [await p.locator('#imp-list .imp-row').count()];
  const more = async f => { await p.locator('#dlg-import input[type=file]').last().setInputFiles(f); await p.waitForSelector('#imp-progress', { timeout: 5000 }).catch(() => {}); await p.waitForSelector('#imp-list .imp-row, #imp-err-title', { timeout: 60000 }); await p.waitForTimeout(300); };
  await more(fake.files.buddy2); o.H8.push(await p.locator('#imp-list .imp-row').count()); await more(fake.files.mps); o.H7 = [await p.locator('#imp-list .imp-row').count(), (await T(p, '#dlg-import')).join(' ').match(/[^.:]*altra app[^.]*\./g)];
  if (await p.locator('#imp-back').count()) await p.click('#imp-back'); await p.click('#imp-close'); await p.waitForTimeout(200); { const a2 = p.locator('#dlg-alert[open] .alert-btns .btn:last-child'); if (await a2.count()) await a2.click(); } await shut('#dlg-import');
  // D2, D7, D8: tastiera fisica, limiti, data nel futuro, dati sensibili nella nota
  await p.click('#nav-home'); await p.click('#btn-add-expense'); await p.waitForTimeout(250); const amt = async () => norm(await p.textContent('#dlg-entry .amount'));
  for (const k of '12,345') await p.keyboard.press(k); o.D2 = [await amt()]; await p.keyboard.press('Backspace'); o.D2.push(await amt());
  for (let i = 0; i < 6; i++) await p.keyboard.press('Backspace'); for (let i = 0; i < 9; i++) await p.keyboard.press('9'); o.D2.push(await amt());
  await p.click('#dlg-entry .cat:first-child'); await p.fill('#entry-note', '4111 1111 1111 1111'); await p.click('#entry-save'); o.D8 = await T(p, '#entry-err'); await p.fill('#entry-note', 'IT60X0542811101000000123456'); await p.click('#entry-save'); o.D8b = await T(p, '#entry-err');
  await p.fill('#entry-note', ''); o.D7 = await p.getAttribute('#entry-date', 'max'); await p.evaluate(d => { const e = document.querySelector('#entry-date'); e.value = d; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, Dates.addDays(today, 3)); await p.click('#entry-save'); await p.waitForTimeout(150); o.D7b = [await T(p, '#entry-err'), await p.locator('#dlg-entry[open]').count()];
  if (o.D7b[1]) { await p.click('#dlg-entry .linkbtn'); await p.waitForTimeout(150); const al = p.locator('#dlg-alert[open] .alert-btns .btn:last-child'); if (await al.count()) await al.click(); await shut('#dlg-entry'); }
  // C13: salta la ricorrente
  await p.click('#nav-home'); await p.click('[data-fk="due-skip:r1"]'); await p.waitForTimeout(300); const al = p.locator('#dlg-alert[open] .alert-btns .btn:last-child'); if (await al.count()) await al.click(); await p.waitForFunction(() => !document.querySelector('.due')); o.C13 = true;
  // G1, G3: ripristina una carta archiviata, archivia e ripristina una categoria
  await p.click('#nav-settings'); await p.click('[data-fk="set-card:vecchia"]'); await p.click('#ce-archive'); await p.waitForTimeout(150); if (await al.count()) await al.click(); await shut('#dlg-sheet');
  for (let i = 0; i < 2; i++) { const was = (await T(p, '[data-fk="set-cat:figli"]'))[0]; await p.click('[data-fk="set-cat:figli"]'); await p.click('#cat-archive'); await p.waitForTimeout(150); if (await al.count()) await al.click(); await shut('#dlg-sheet'); await p.waitForFunction(t => { const e = document.querySelector('[data-fk="set-cat:figli"]'); return e && e.textContent.trim() !== t; }, was); o['G3' + i] = await T(p, '[data-fk="set-cat:figli"]'); }
  await p.click('#nav-home'); await p.waitForTimeout(300); o.G1 = await T(p, '#home-total');
  await p.waitForTimeout(400);
  return o;
}
/** Avvisi rari: saldi provvisori, rete lenta, Contanti negativi, screenshot illeggibile, annulla lettura. */
async function rare(server, look, skin) {
  const o = {};
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'block' });
  if (!look) await context.addInitScript(() => { if (!localStorage.getItem('bdc.prefs.v1')) localStorage.setItem('bdc.prefs.v1', JSON.stringify({ look: 'classica', lookV: 2 })); });
  if (look) await context.addInitScript(s => { if (!localStorage.getItem('bdc.prefs.v1')) localStorage.setItem('bdc.prefs.v1', JSON.stringify({ look: 'nuova', skin: s })); }, skin);
  const p = await context.newPage(); let mode = 'muto';
  await context.route(u => /google\.firestore/i.test(u.href), r => (mode === 'muto' ? new Promise(() => {}) : mode === 'rotto' ? r.abort() : r.continue()).catch(() => {}));
  const foto = async n => { if (look) await p.screenshot({ path: SHOTS + '/finale-' + n + '-' + skin + '.png' }); };
  // A1: il server non risponde, poi torna
  await p.goto(server.appUrl + '?emulator=1'); await p.fill('#login-email', U.ale.email); await p.fill('#login-password', U.ale.password); await p.click('#login-submit');
  const main = () => p.evaluate(() => { const sp = document.querySelector('#splash'); return sp.classList.contains('hide') ? 'schermata: ' + (document.querySelector('#main h1, #main h2') || {}).textContent : document.querySelector('#splash-sub').textContent; });
  await p.waitForTimeout(1500); o.A1 = [await main()]; await foto('avvio'); await p.waitForFunction(t => (document.querySelector('#splash').classList.contains('hide') ? '' : document.querySelector('#splash-sub').textContent) !== t, o.A1[0], { timeout: 20000 }); o.A1.push(await main()); await foto('lenta');
  mode = 'ok'; await p.reload(); await p.waitForSelector('#home-total', { timeout: 30000 }); await p.waitForFunction(() => !document.querySelector('#bal-note'), null, { timeout: 20000 }); o.saldo = await T(p, '#home-total');
  // B4: dati fuori finestra non ancora letti, poi letti
  await p.evaluate(k => localStorage.removeItem(k), PRE); mode = 'rotto'; await p.reload(); await p.waitForSelector('#bal-note', { timeout: 30000 }); o.B4 = await T(p, '#bal-note'); await foto('saldi');
  mode = 'ok'; await p.reload(); await p.waitForFunction(() => document.querySelector('#home-total') && !document.querySelector('#bal-note'), null, { timeout: 30000 }); o.B4b = await T(p, '#home-total'); assert.deepEqual(o.B4b, o.saldo);
  // E16: storico più vecchio caricato dal pulsante in fondo all'elenco
  await p.click('#home-see-all'); await p.waitForSelector('#btn-history, #ins-list .txline'); const hb = p.locator('#btn-history'); o.E16 = [await hb.count(), await T(p, '#ins-summary')]; if (o.E16[0]) { await hb.click(); await p.waitForFunction(() => !document.querySelector('#ins-history'), null, { timeout: 15000 }); o.E16.push(await T(p, '#ins-summary')); } await p.click('#nav-home');
  // H2: file che non è un'immagine, poi annulla
  await p.click('#btn-import'); await p.waitForSelector('#imp-file', { state: 'attached' }); await p.setInputFiles('#imp-file', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('non sono una foto') }); await p.waitForSelector('#imp-err-title', { timeout: 40000 }); o.H2 = await T(p, '#dlg-import .imp-err, #dlg-import .imp-foot button, #dlg-import .imp-foot label'); await foto('errore');
  await p.setInputFiles('#imp-file', { name: 'vuota.png', mimeType: 'image/png', buffer: blank }); await p.waitForSelector('#imp-cancel'); await p.click('#imp-cancel'); await p.waitForTimeout(300); o.H2b = await T(p, '#dlg-import h2, #dlg-import .imp-foot label'); await p.click('#imp-close'); await p.waitForTimeout(200);
  // C4: Contanti negativi
  await E.adminSet('transactions', 'neg', { type: 'expense', amountCents: 9000000, cardId: 'contanti-casa', categoryId: 'casa', createdBy: U.ale.uid, authorId: 'ale', date: today, createdAt: 1700000090000, note: '' });
  await p.waitForSelector('[data-card="contanti-casa"]', { timeout: 15000 });
  await p.waitForTimeout(400); if (skin === 'wallet') await p.click('.peek[data-card="contanti-casa"]'); await p.waitForSelector('#cash-neg'); o.C4 = await T(p, '#cash-neg'); await foto('negativi');
  await E.adminDelete('transactions', 'neg');
  // A5: primo avvio senza carte, "Più tardi"
  const mine = (await E.adminList('cards')).filter(c => c.data.ownerUid === U.ale.uid); for (const c of mine) await E.adminDelete('cards', c.id);
  await p.reload(); await p.waitForSelector('#onb-later', { timeout: 30000 }); await p.click('#onb-later'); await p.waitForSelector('#home-total'); o.A5 = [await T(p, '#home-total'), await p.locator('#btn-withdraw').count()]; await foto('senza-carte');
  for (const c of mine) await E.adminSet('cards', c.id, c.data); await context.close();
  return o;
}
const bp = await browser.newPage({ viewport: { width: 300, height: 500 } }); const blank = await bp.screenshot(); await bp.close();
try {
  assert.ok(old, 'serve OLD_DOCS (cartella docs della versione 1.3.0)');
  const start = await dump(), all = {}, saved = {};
  for (const v of ['1.3.0', ...(process.env.FINALE || 'classica,wallet,minimal,notte').split(',')]) {
    const server = v === '1.3.0' ? old : srv, neu = ['wallet', 'minimal', 'notte'].includes(v), r = {};
    const now = await dump();
    for (const c of COLS) { const k = new Map(start[c]); for (const [id, d] of now[c]) if (!k.has(id)) await E.adminDelete(c, id); else if (JSON.stringify(d) !== JSON.stringify(k.get(id))) await E.adminSet(c, id, k.get(id)); }
    const ph = {}; for (const [k, u] of [['ale', U.ale], ['giu', U.giu]]) { ph[k] = await phone(server, u); await ph[k].evaluate(() => { window.__share = null; Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.__share = d.files.map(f => f.name + ' ' + f.type + ' ' + f.size); }, configurable: true }); }); if (neu) await setLook(ph[k], 'nuova', v); }
    r.ale = await numbers(ph.ale); r.giu = await numbers(ph.giu);
    assert.equal(plain(await dump()), plain(start), v + ': guardare non deve scrivere');
    r.azioni = await actions(ph.ale); saved[v] = plain(await dump());
    await ph.ale.context().close(); await ph.giu.context().close();
    r.rari = await rare(server, neu, v);
    console.log('    ' + v + ' ' + JSON.stringify(r.rari));
    all[v] = r; await fs.writeFile(SHOTS + '/finale-' + v + '.json', JSON.stringify(r, null, 1));
    if (v !== '1.3.0') { assert.deepEqual(r, all['1.3.0'], v + ' diverso dalla 1.3.0'); assert.equal(saved[v], saved['1.3.0'], v + ': dati salvati diversi'); }
    ok(v + ': ' + r.ale.mesi.length + ' mesi, ' + (r.ale.csv.trim().split('\n').length - 1) + ' movimenti nel CSV, totale ' + r.ale.totale + ' / ' + r.giu.totale + (v === '1.3.0' ? '' : ', tutto uguale alla 1.3.0'));
  }
  const real = problems.filter(t => !/ERR_FAILED|WebChannel|Could not reach|cleardot|502|offline|unavailable/i.test(t)); assert.deepEqual(real, []); ok('Console pulita (a parte la rete bloccata apposta)');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); console.log(problems.slice(0, 5).join('\n')); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log((failed ? 'FINALE: FALLITO ' : 'FINALE: OK ') + SHOTS);
process.exit(failed ? 1 : 0);
