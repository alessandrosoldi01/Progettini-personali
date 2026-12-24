/* Funzioni in più (1.5) in tutte le grafiche: oggi, Insight, calendario, viaggi, carta aperta, scontrino, crea la tua, anno. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, phone, shot, setLook, measure, today } from './nuova-setup.mjs';
import { Dates } from '../../src/core/dates.js';
const ok = t => console.log('  ✓ ' + t); let failed = false;
const gone = (p, s) => p.waitForSelector(s + '[open]', { state: 'detached' }), T = async (p, s) => norm(await p.locator(s).first().textContent());
const looks = (process.env.LOOKS || 'wallet notte minimal classica').split(' ');
const bad = [];
const check = async (p, name) => { await shot(p, name); for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(120); const m = await measure(p); if (w === 320) await shot(p, name + '-320'); for (const x of m) if (!/oltre il bordo (wcard-|home-add|btn-add-income|chip|btn-filters)|pdot/.test(x) && !/classica-crea/.test(name)) bad.push(name + ' ' + w + ': ' + x); } };
try {
  await E.adminSet('recurring', 'r2', { description: 'Netflix', amountCents: 1399, day: Dates.parts(Dates.addDays(today, 2)).d, cardId: 'conto', categoryId: 'svago', active: true, createdAt: 1700000000001 });
  // carte senza stile scelto a mano: MPS e Buddybank si riconoscono da sole
  for (const [id, name, style] of [['conto', 'Conto corrente', 'aurora'], ['quot', 'Buddybank', 'notte']]) await E.adminSet('cards', id, { ownerUid: U.ale.uid, ownerId: 'ale', name, style, last4: id === 'conto' ? '4821' : '7730', initialCents: id === 'conto' ? 135000 : 15000, order: id === 'conto' ? 0 : 1, archived: false });
  for (const [i, ago, cents, cat] of [[1, 33, 9000, 'svago'], [2, 38, 41000, 'casa'], [3, 65, 7000, 'svago'], [4, 70, 26000, 'casa'], [5, 100, 34000, 'alimentari']]) await E.adminSet('transactions', 'old' + i, { type: 'expense', date: Dates.addDays(today, -ago), amountCents: cents, cardId: 'quot', categoryId: cat, note: '', createdBy: U.ale.uid, createdAt: 1700000000000 + i });
  const before = JSON.stringify(await E.adminList('transactions'));
  const p = await phone(srv, U.ale, { fresh: true });
  assert.equal(await p.evaluate(() => document.documentElement.dataset.skin), 'wallet', 'telefono nuovo: Wallet');
  assert.ok(await p.locator('.slide .wcard.cs-mps').count() && await p.locator('.peek.cs-buddy').count(), 'MPS e Buddybank da sole'); ok('Telefono nuovo: grafica Wallet, MPS e Buddybank riconosciute senza impostare nulla');
  for (const k of looks) {
    await setLook(p, k === 'classica' ? 'classica' : 'nuova', k === 'classica' ? null : k); await p.click('#nav-home'); await p.waitForTimeout(200);
    await check(p, k + '-home');
    await p.click('#today-card'); await check(p, k + '-oggi'); await p.click('#today-calendar'); await check(p, k + '-calendario'); await p.click('#plus-back'); await p.click('#plus-back'); await gone(p, '#dlg-plus');
    if (k === 'minimal') await p.click('.crow.on .crow-b'); else await p.locator('.slide .wcard-open').first().click();
    await p.waitForSelector('#plus-card'); await check(p, k + '-carta'); await p.click('#plus-back'); await gone(p, '#dlg-plus');
    await p.click('#nav-insight'); await p.waitForTimeout(150); await check(p, k + '-insight'); await p.click('#btn-trips');
    if (k === looks[0]) {
      await check(p, k + '-viaggi-vuoto'); await p.click('#trip-new'); await check(p, k + '-viaggio-nuovo'); await p.click('#tr-save'); assert.match(await T(p, '#tr-name-err'), /Scrivi un nome/);
      await p.fill('#tr-name', 'Weekend a Roma'); await p.fill('#tr-from', Dates.addDays(today, -2)); await p.fill('#tr-to', today); await p.click('#tr-save'); await p.waitForSelector('#trip-total');
      assert.equal(await T(p, '#trip-total'), '214,60 €'); // spese degli ultimi tre giorni, di tutti e due
      await p.click('#trip-pick'); await check(p, k + '-scegli'); await p.click('[data-pick="t3"]'); await p.click('#pick-save'); await p.waitForFunction(() => /156,40/.test(document.querySelector('#trip-total').textContent)); ok('Viaggio: creato, somma da solo, una spesa tolta a mano');
      await p.waitForTimeout(400); const g = await phone(srv, U.giu, { fresh: true }); await g.click('#nav-insight'); assert.match(await T(g, '#btn-trips'), /Weekend a Roma, 156,40 €/); await g.click('#btn-trips'); await g.click('.px-ticket'); await g.click('#trip-pick'); await g.click('[data-pick="t8"]'); await g.click('#pick-save');
      await p.waitForFunction(() => /92,40/.test(document.querySelector('#trip-total').textContent)); await g.context().close(); ok('Viaggio condiviso: la modifica di Giulia arriva ad Alessandro');
      assert.equal(JSON.stringify(await E.adminList('transactions')), before, 'movimenti mai toccati');
    } else { await check(p, k + '-viaggi'); await p.click('.px-ticket'); }
    await check(p, k + '-viaggio'); await p.click('#plus-back'); await p.click('#plus-back'); await gone(p, '#dlg-plus');
    if (k !== 'classica') { await p.click('#year-open'); for (let i = 0; i < 9 && !await p.locator('#story-share').count(); i++) { await p.waitForTimeout(100); await shot(p, k + '-anno-' + i); await p.click('#story-next'); } await check(p, k + '-anno-fine'); await p.click('#story-done'); await gone(p, '#dlg-story'); }
    // crea la tua carta
    await p.click('#nav-settings'); await p.click('[data-fk="set-card:conto"]'); assert.equal(await p.getAttribute('.swatch[data-style="mps"]', 'aria-pressed'), 'true'); await p.click('#ce-make'); await p.click('[data-mk="material:olo"]'); await p.click('[data-mk="color:viola"]'); await p.locator('#ce-maker').scrollIntoViewIfNeeded(); await p.waitForTimeout(100); await check(p, k + '-crea');
    if (k === looks[0]) {
      await p.click('#ce-save'); await gone(p, '#dlg-sheet'); await p.waitForTimeout(400); const c = (await E.adminList('cards')).find(x => x.id === 'conto').data; assert.equal(c.style, 'x mt-olo co-viola di-onde'); assert.equal(c.styleSet, true);
      await p.click('#nav-home'); await shot(p, k + '-home-creata'); await p.click('#nav-settings'); await p.click('[data-fk="set-card:conto"]'); await p.click('.swatch[data-style="mps"]'); await p.click('#ce-save'); await gone(p, '#dlg-sheet'); ok('Crea la tua carta: salvata e poi di nuovo MPS');
      await p.click('#btn-new-card'); await p.fill('#ce-name', 'Carta Buddybank'); assert.equal(await p.getAttribute('.swatch[data-style="buddy"]', 'aria-pressed'), 'true', 'riconosciuta mentre si scrive'); await p.keyboard.press('Escape'); await gone(p, '#dlg-sheet');
    } else { await p.keyboard.press('Escape'); await gone(p, '#dlg-sheet'); }
  }
  await p.click('#nav-insight'); await p.click('#btn-trips'); await p.click('.px-ticket'); await p.click('#trip-edit'); await p.click('#tr-delete'); await p.click('#dlg-alert .alert-btns .btn:last-child'); await p.waitForSelector('#trip-new'); await p.waitForTimeout(400);
  assert.equal((await E.adminList('settings')).filter(d => d.id.startsWith('trip-')).length, 0); assert.equal(JSON.stringify(await E.adminList('transactions')), before); await p.click('#plus-back'); await gone(p, '#dlg-plus'); ok('Viaggio eliminato: spese intatte');
  // immagine dell'anno
  if (looks[0] !== 'classica') { await setLook(p, 'nuova', looks[0]); await p.click('#nav-insight'); await p.click('#year-open'); for (let i = 0; i < 9 && !await p.locator('#story-share').count(); i++) await p.click('#story-next'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#story-share')]); await dl.saveAs(path.join(SHOTS, 'anno-condiviso.png')); await p.click('#story-done'); await gone(p, '#dlg-story'); ok('Immagine dell’anno creata sul telefono'); }
  if (looks[0] === 'wallet') {
    // chi ha già l'app: la Classica mai scelta passa a Wallet una volta sola; le altre scelte restano
    const skinAfter = async v => { await p.evaluate(x => localStorage.setItem('bdc.prefs.v1', JSON.stringify(x)), v); await p.reload(); await p.waitForSelector('#home-total'); return p.evaluate(() => document.documentElement.dataset.look + '/' + (document.documentElement.dataset.skin || '')); };
    assert.equal(await skinAfter({ look: 'classica' }), 'nuova/wallet'); assert.equal(await skinAfter({ look: 'nuova', skin: 'notte' }), 'nuova/notte');
    await setLook(p, 'classica', null); await p.reload(); await p.waitForSelector('#home-total'); assert.notEqual(await p.evaluate(() => document.documentElement.dataset.look), 'nuova', 'la Classica scelta resta'); await setLook(p, 'nuova', 'wallet'); ok('Passaggio a Wallet una volta sola, scelte rispettate');
    // scontrini: dritto, storto e in ombra, scuro e mosso
    const html = (o) => `<body style="margin:0;width:900px;height:1300px;background:#6b5a48;display:flex;align-items:center;justify-content:center"><div style="transform:rotate(${o.r}deg);width:560px;padding:44px 36px;background:#f4f1e8;font:26px/1.5 'DejaVu Sans Mono',monospace;color:#2b2b2b;filter:blur(${o.b}px)"><div style="text-align:center;font-size:34px"><b>${o.shop}</b></div><div style="text-align:center">Via Roma 12<br>P.IVA 01234567890<br>DOCUMENTO COMMERCIALE</div><br>${[['PANE COMUNE', '2,40'], ['LATTE FRESCO', '1,69'], ['POLLO', '8,95'], ['SUBTOTALE', '13,04'], ['<b>TOTALE COMPLESSIVO</b>', '<b>' + o.tot + '</b>'], ['di cui IVA', '0,92'], ['Pagamento elettronico', o.tot]].map(x => `<div style="display:flex;justify-content:space-between"><span>${x[0]}</span><span>${x[1]}</span></div>`).join('')}<br><div>${Dates.ddmmyyyy(today)} 18:42</div></div><div style="position:fixed;inset:0;background:linear-gradient(${o.r * 40 + 60}deg,rgba(0,0,0,${o.d}),transparent 70%)"></div></body>`;
    const cam = await browser.newPage({ viewport: { width: 900, height: 1300 }, deviceScaleFactor: 2.4 }); await p.click('#nav-home');
    for (const [i, o] of [{ r: 0, b: 0, d: 0, shop: 'CONAD CITY', tot: '13,04' }, { r: 2, b: 0.5, d: 0.45, shop: 'FARMACIA VERDI', tot: '27,80' }, { r: -2.5, b: 0.9, d: 0.6, shop: 'ENI STATION', tot: '50,00' }].entries()) {
      await cam.setContent(html(o)); const f = path.join(SHOTS, 'scontrino-' + i + '.jpg'); await cam.screenshot({ path: f, type: 'jpeg', quality: 80 });
      await p.click('#btn-add-expense'); await p.setInputFiles('#entry-receipt-file', f); if (!i) { await p.waitForSelector('#rc-cancel'); await shot(p, 'scontrino-lettura'); }
      await p.waitForFunction(() => /Letto|Forse|Importo non|Non riesco/.test(document.querySelector('#toast').textContent) && document.querySelector('#toast').classList.contains('show') && !document.querySelector('#dlg-sheet2').open, null, { timeout: 60000 });
      const r = [await T(p, '#entry-amount'), await p.inputValue('#entry-note'), await p.inputValue('#entry-date'), await p.locator('#entry-cats [aria-pressed="true"]').allTextContents()]; console.log('    ' + JSON.stringify(r)); await shot(p, 'scontrino-letto-' + i);
      assert.equal(r[0], o.tot + ' €'); assert.equal(r[2], today); assert.equal(r[1].toLowerCase(), o.shop.toLowerCase());
      await p.click('#entry-cancel'); await gone(p, '#dlg-entry'); await p.evaluate(() => { document.querySelector('#toast').classList.remove('show'); });
    }
    await fs.writeFile(path.join(SHOTS, 'x.jpg'), 'non è una foto'); await p.click('#btn-add-expense'); await p.setInputFiles('#entry-receipt-file', path.join(SHOTS, 'x.jpg')); await p.waitForFunction(() => /Non riesco ad aprire questa foto/.test(document.querySelector('#toast').textContent)); await p.click('#entry-cancel'); ok('Scontrini: importo, data e negozio letti da tre foto simulate; file sbagliato gestito'); await cam.close();
    // momento della spesa (con le animazioni attive)
    const q = await phone(srv, U.ale, { fresh: true, reducedMotion: 'no-preference' }); await q.click('#btn-add-expense'); for (const x of ['1', '2', ',', '5']) await q.click('[data-k="' + x + '"]'); await q.click('[data-cat="alimentari"]'); await q.click('#entry-save'); await q.waitForSelector('#moment'); for (const [i, ms] of [250, 450, 500].entries()) { await q.waitForTimeout(ms); await q.screenshot({ path: path.join(SHOTS, 'momento-' + i + '.png') }); } await q.waitForSelector('#moment', { state: 'detached' });
    await q.locator('.slide .wcard-open').click(); await q.waitForTimeout(140); await q.screenshot({ path: path.join(SHOTS, 'apertura.png') }); await q.waitForTimeout(600); assert.match(norm(await q.locator('#dlg-plus').textContent()), /12,50 €/); await q.context().close(); ok('Animazione della spesa sparita da sola; carta aperta con la spesa nuova');
  }
  assert.deepEqual(bad, [], bad.join('\n')); ok('Misure a 390 e 320 punti');
  assert.deepEqual(problems.filter(t => !/cleardot|502|transport errored/.test(t)), []); ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); console.log(bad.join('\n')); console.log(problems.slice(0, 5).join('\n')); }
await browser.close(); await srv.close(); console.log((failed ? 'PLUS: FALLITO ' : 'PLUS: OK ') + SHOTS); process.exit(failed ? 1 : 0);
