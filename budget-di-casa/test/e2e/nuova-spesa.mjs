/* Grafica Nuova: finestra Nuova spesa / ricarica / giroconto / prelievo / modifica nei tre temi.
   Gli stessi tocchi in Classica e in ogni tema devono salvare lo stesso identico movimento. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, old, phone, shot, setLook } from './nuova-setup.mjs';
const ok = t => console.log('  ✓ ' + t);
let failed = false;
const D = '#dlg-entry';
const keys = async (p, t) => { for (const k of t) await p.click(D + ' .key[data-k="' + k + '"]'); };
const clear = async p => { for (let i = 0; i < 10; i++) await p.click(D + ' .key[data-k="back"]'); };
const closed = p => p.waitForSelector(D + '[open]', { state: 'detached' });
const txs = async () => (await E.adminList('transactions')).map(d => Object.assign({ id: d.id }, d.data));
const waitTxs = async test => { for (let i = 0; i < 60; i++) { const l = await txs(); if (test(l)) return l; await new Promise(r => setTimeout(r, 100)); } throw new Error('movimento non arrivato'); };
const strip = t => { const o = Object.assign({}, t); for (const k of ['id', 'createdAt', 'updatedAt']) delete o[k]; return JSON.stringify(Object.fromEntries(Object.entries(o).sort())); };
const measure = (page, label) => page.evaluate(() => {
  const out = [], d = document.querySelector('#dlg-entry'), W = document.documentElement.clientWidth;
  if (d.scrollWidth > d.clientWidth + 1) out.push('sbordo ' + d.scrollWidth);
  for (const b of d.querySelectorAll('button, .datechip, .notein')) { const r = b.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 43.5)) out.push('piccolo ' + (b.id || b.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
  const a = d.querySelector('.amount'), g = document.createRange(); g.selectNodeContents(a); const r = g.getBoundingClientRect();
  if (r.left < 10 || r.right > W - 12) out.push('importo oltre il bordo ' + Math.round(r.left) + '-' + Math.round(r.right));
  for (const e of d.querySelectorAll('.seg button, .btn, .cat')) if (e.scrollWidth > e.clientWidth + 1) out.push('tagliato ' + e.textContent);
  return out;
}).then(bad => assert.equal(bad.join('; '), '', label + ': ' + bad.join('; ')));

/** Stessi tocchi in ogni grafica: spesa, ricarica, giroconto, prelievo; poi modifica ed eliminazione. */
async function run(page, name, look) {
  await page.click('#nav-home');
  const made = [];
  const known = new Set((await txs()).map(t => t.id));
  const save = async () => { await page.click('#entry-save'); await closed(page); const l = await waitTxs(x => x.filter(t => !known.has(t.id)).length === 1); const t = l.find(x => !known.has(x.id)); known.add(t.id); made.push(t); };
  // errori: senza importo, poi senza categoria
  await page.click('#btn-add-expense'); await page.waitForSelector(D + '[open]');
  await page.click('#entry-save');
  const e1 = norm(await page.textContent('#entry-err'));
  if (look) await shot(page, 'spesa-' + name + '-vuota');
  await keys(page, '32,5');
  await page.click('#entry-save');
  const e2 = norm(await page.textContent('#entry-err'));
  if (look) {
    await shot(page, 'spesa-' + name + '-errore');
    // schermi veri: [larghezza, altezza, area sicura sopra, sotto]; tastierino ed errore mai coperti dal pulsante
    for (const [w, hh, t, b] of [[320, 568, 20, 0], [375, 667, 20, 0], [375, 812, 50, 34], [393, 852, 59, 34], [430, 932, 59, 34], [390, 844, 47, 34]]) {
      await page.evaluate(([x, y]) => { const r = document.documentElement; r.style.setProperty('--sat', x + 'px'); r.style.setProperty('--sab', y + 'px'); }, [t, b]);
      await page.setViewportSize({ width: w, height: hh }); await page.waitForTimeout(120);
      await measure(page, name + ' ' + w + 'x' + hh);
      const gap = await page.evaluate(() => { const y = s => document.querySelector('#dlg-entry ' + s).getBoundingClientRect(); return { keys: Math.round(y('#entry-save').top - y('.keypad').bottom), err: Math.round(y('#entry-save').top - y('#entry-err').bottom), errH: y('#entry-err').height }; });
      assert.ok(gap.err >= 0 && gap.errH > 10, name + ' errore coperto a ' + w + 'x' + hh);
      if (hh > 600) assert.ok(await page.evaluate(() => { const k = document.querySelector('#dlg-entry .keypad'); return k.scrollHeight <= k.clientHeight + 1; }), name + ' tastierino schiacciato a ' + w + 'x' + hh);
      if (hh > 600) assert.ok(gap.keys >= 0, name + ' tasti coperti a ' + w + 'x' + hh + ': ' + JSON.stringify(gap));
      if (hh === 667 || hh === 812) await shot(page, 'spesa-' + name + '-' + hh);
    }
  }
  await page.click(D + ' [data-cat="alimentari"]'); await page.fill('#entry-note', 'Supermercato');
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(300);
  if (look) { await shot(page, 'spesa-' + name); await measure(page, name + ' spesa'); }
  // carta scelta dall'elenco
  await page.click('#chip-card'); await page.waitForSelector('#dlg-sheet2[open]'); if (look) await shot(page, 'spesa-' + name + '-carte');
  await page.click('#dlg-sheet2 [data-card="quot"]'); await page.waitForSelector('#dlg-sheet2[open]', { state: 'detached' });
  assert.equal(await page.getAttribute(D + ' [data-cat="alimentari"]', 'aria-pressed'), 'true');
  await save();
  await page.click('#btn-add-income'); await page.waitForSelector(D + '[open]'); await keys(page, '100'); await page.click(D + ' [data-cat="stipendio"]'); await page.waitForTimeout(250);
  if (look) { await shot(page, 'ricarica-' + name); await measure(page, name + ' ricarica'); }
  await save();
  await page.click('#btn-add-expense'); await page.waitForSelector(D + '[open]'); await page.click(D + ' [data-mode="transfer"]'); await keys(page, '1250,75'); await page.waitForTimeout(250);
  if (look) { await shot(page, 'giroconto-' + name); await measure(page, name + ' giroconto'); }
  await save();
  await page.click('#btn-withdraw'); await page.waitForSelector(D + '[open]'); await keys(page, '50'); await page.waitForTimeout(250);
  if (look) { await shot(page, 'prelievo-' + name); await measure(page, name + ' prelievo'); }
  await save();
  // modifica: categoria lontana, importo massimo, poi elimina
  const spesa = made[0];
  await page.waitForSelector('#home-txs [data-tx="' + spesa.id + '"]');
  await page.click('#home-txs [data-tx="' + spesa.id + '"]'); await page.waitForSelector('#entry-delete');
  assert.equal(await page.inputValue('#entry-note'), 'Supermercato');
  await clear(page); await keys(page, '999999,99'); await page.click(D + ' [data-cat="abbigliamento"]'); await page.waitForTimeout(300);
  if (look) {
    await shot(page, 'modifica-' + name);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const v of ['1', '12,3', '123,45', '1234,56', '12345,67']) { await clear(page); await keys(page, v); await measure(page, name + ' importo ' + v); }
    await clear(page); await keys(page, '999999,99');
  }
  await page.click('#entry-save'); await closed(page);
  const mod = (await waitTxs(l => l.some(t => t.id === spesa.id && t.amountCents === 99999999))).find(t => t.id === spesa.id);
  await page.click('#home-txs [data-tx="' + spesa.id + '"]'); await page.click('#entry-delete'); await page.waitForSelector('#dlg-alert[open]'); if (look) await shot(page, 'elimina-' + name);
  await page.click('#dlg-alert .btn-dangerfill'); await closed(page);
  await waitTxs(l => !l.some(t => t.id === spesa.id));
  for (const t of made.slice(1)) await E.adminDelete('transactions', t.id);
  await page.waitForTimeout(400);
  return { e1, e2, made: made.map(strip), mod: strip(mod) };
}
try {
  const page = await phone(srv, U.ale);
  // aree sicure dell'iPhone (l'emulatore non le ha): 47 px sopra, 34 sotto
  const base = await run(page, 'classica', false);
  ok('Classica: ' + base.made.length + ' movimenti di riferimento, modifica ed eliminazione');
  await page.evaluate(() => { const r = document.documentElement; r.style.setProperty('--sat', '47px'); r.style.setProperty('--sab', '34px'); });
  for (const skin of ['wallet', 'minimal', 'notte']) {
    await setLook(page, 'nuova', skin);
    assert.deepEqual(await run(page, skin, true), base, skin + ': movimenti diversi dalla Classica');
    ok('Tema ' + skin + ': stessi movimenti salvati, stessi errori, misure a 320/375/390/430');
  }
  assert.deepEqual(problems, []); ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + e.stack); if (problems.length) console.log(problems.slice(0, 8).join('\n')); }
await browser.close(); await srv.close(); if (old) await old.close();
console.log(failed ? 'NUOVA SPESA: FALLITO' : 'NUOVA SPESA: OK', SHOTS);
process.exit(failed ? 1 : 0);
