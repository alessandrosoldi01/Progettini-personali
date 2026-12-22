/* Grafica Nuova: accesso, "Chi sei?", primo avvio e importazione da screenshot nei tre temi (aspetto e leggibilità).
   Il comportamento lo prova run.mjs con E2E_SKIN=wallet|minimal|notte. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, today, problems, browser, srv, old, shot, measure } from './nuova-setup.mjs';
import { makeFakeScreens } from './fake-screens.mjs';
const ok = t => console.log('  ✓ ' + t);
let failed = false;
const SK = ['wallet', 'minimal', 'notte'], bad = [];
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: 'dark', reducedMotion: 'reduce' });
await context.addInitScript(() => { if (!localStorage.getItem('bdc.prefs.v1')) localStorage.setItem('bdc.prefs.v1', JSON.stringify({ look: 'nuova', skin: 'wallet' })); });
const page = await context.newPage();
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
page.on('pageerror', e => problems.push('pageerror ' + e.message));
/** La stessa schermata nei tre temi: cambia solo il foglio di stile, come fa il selettore. */
async function see(name, full) {
  for (const k of SK) {
    await page.evaluate(s => { const r = document.documentElement; r.dataset.look = 'nuova'; r.dataset.skin = s; r.dataset.mode = s === 'minimal' ? 'light' : 'dark'; }, k);
    await shot(page, 'a-' + k + '-' + name, full ? { fullPage: true } : {});
    for (const w of [390, 320]) {
      await page.setViewportSize({ width: w, height: w === 320 ? 568 : 844 }); await page.waitForTimeout(200);
      for (const b of await measure(page)) bad.push(k + ' ' + name + ' ' + w + ' ' + b);
      if (w === 320) await shot(page, 'a-' + k + '-' + name + '-320');
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(60);
  }
}
try {
  const fake = await makeFakeScreens(browser, SHOTS, today);
  await E.adminDelete('settings', 'profile-' + U.ale.uid); await E.adminDelete('settings', 'person-ale');
  for (const c of ['conto', 'quot']) await E.adminDelete('cards', c);
  await page.goto(srv.appUrl + '?emulator=1');
  await page.waitForSelector('#login-email'); await page.waitForFunction(() => { const s = document.getElementById('splash'); return !s || s.classList.contains('hide'); });
  await page.waitForTimeout(400);
  await see('accesso');
  await page.click('#login-submit'); await see('accesso-errore');
  await page.fill('#login-email', U.ale.email); await page.fill('#login-password', U.ale.password); await page.click('#login-submit');
  await page.waitForSelector('.pcard[data-person="ale"]'); await see('chi-sei');
  await page.locator('.pcard[data-person="giu"]').click({ force: true }); await page.waitForFunction(() => document.querySelector('#profile-err').textContent);
  await page.click('.pcard[data-person="ale"]'); await page.click('#dlg-alert .btn-primary'); await page.waitForSelector('#onb-add-card'); await page.waitForTimeout(600);
  await page.click('#onb-start'); await see('avvio', true);
  for (const [n, s] of [['Buddybank', 'notte'], ['MPS Conto', 'oceano']]) { await page.click('#onb-add-card'); await page.fill('#ce-name', n); await page.fill('#ce-init', '100'); await page.click('#dlg-sheet [data-style="' + s + '"]'); await page.click('#ce-save'); await page.waitForSelector('#dlg-sheet[open]', { state: 'detached' }); }
  await page.waitForTimeout(500); await see('avvio-carte', true);
  await page.click('#onb-start'); await page.waitForSelector('#btn-import'); ok('Accesso, scelta della persona e primo avvio');
  await page.click('#btn-import'); await page.waitForSelector('#dlg-import[open]'); await page.waitForTimeout(300); await see('importa');
  await page.setInputFiles('#imp-file', fake.files.buddy1); await page.waitForSelector('#imp-progress'); await shot(page, 'a-lettura');
  await page.waitForSelector('#imp-list .imp-row', { timeout: 60000 }); await page.waitForTimeout(400); await see('movimenti');
  await page.click('#imp-list .imp-row:first-child .imp-editbtn'); await page.fill('#imp-list .imp-row:first-child .imp-amtin', ''); await page.locator('#imp-list .imp-row:first-child .imp-amtin').blur(); await see('modifica');
  await page.click('#imp-list .imp-row:first-child .imp-editbtn'); await page.click('#imp-addrow'); await see('riga-nuova');
  await page.click('#imp-close'); await see('chiudi');
  ok('Importazione: scelta, lettura, elenco, modifica, riga nuova, chiusura');
  assert.equal(bad.join('\n'), '', bad.join('\n')); ok('Misure e contrasti nei tre temi, a 390 e 320 punti');
  assert.deepEqual(problems, []); ok('Console pulita');
} catch (e) { failed = true; await page.screenshot({ path: SHOTS + '/ERRORE.png' }); console.log('  ✗ ' + (e && e.stack || e)); if (problems.length) console.log(problems.slice(0, 5).join('\n')); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log((failed ? 'ACCESSO: FALLITO ' : 'ACCESSO: OK ') + SHOTS);
process.exit(failed ? 1 : 0);
