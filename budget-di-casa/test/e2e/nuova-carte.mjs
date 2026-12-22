/* Carte MPS e Buddybank, Contanti nel riordino, carta scelta che non cambia dopo "Riordina". */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, phone, shot, setLook, measure } from './nuova-setup.mjs';
const ok = t => console.log('  ✓ ' + t); let failed = false;
const C = 'contanti-casa', LOOKS = [['classica', null], ['nuova', 'wallet'], ['nuova', 'minimal'], ['nuova', 'notte']];
try {
  const p = await phone(srv, U.ale); const names = () => p.locator('#ord-list .ordn').allTextContents().then(l => l.map(norm));
  const home = () => p.evaluate(() => { const r = [...document.querySelectorAll('.view-home :is(.slide, .crow)[data-card]')].map(e => e.dataset.card); return r; });
  const sel = () => p.evaluate(() => { const w = document.querySelector('#wallet'); if (!w) { const e = document.querySelector('.stack .slide[data-card], .crow.on'); return [e.dataset.card, e.dataset.card, document.querySelector('#home-txs-sub').textContent]; }
    const s = [...w.children], i = Math.round(w.scrollLeft / (s[1].offsetLeft - s[0].offsetLeft)); return [s[i].dataset.card, null, document.querySelector('#home-txs-sub').textContent]; });
  const move = async (id, dir) => { await p.click('#btn-reorder'); await p.click('#ord-list [data-card="' + id + '"] [data-dir="' + dir + '"]'); await p.click('#ord-save'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' }); };
  const order = async () => (await E.adminList('cards')).filter(c => c.data.ownerUid === U.ale.uid && !c.data.shared).map(c => c.id + ':' + c.data.order).sort().join();
  await p.click('#nav-home'); const cash0 = JSON.stringify((await E.adminList('cards')).find(c => c.id === C));
  // Contanti nel riordino: su e giù, ricordato dopo la ricarica, documento condiviso mai toccato
  await p.click('#btn-reorder'); const list = await names(); assert.equal(list.at(-1), 'Contanti'); const ids = await home(); assert.equal(ids.at(-1), C); await p.keyboard.press('Escape'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
  await move(C, 'up'); await p.waitForFunction(c => document.querySelectorAll('.slide[data-card]')[1].dataset.card === c, C); await move(C, 'up'); await p.waitForFunction(c => document.querySelector('.slide[data-card]').dataset.card === c, C);
  await p.reload(); await p.waitForSelector('#home-total'); await p.waitForSelector('[data-card="' + C + '"]'); assert.equal((await home())[0], C, 'ricordato'); await setLook(p, 'nuova', 'minimal'); await p.click('#nav-home'); assert.equal((await home())[0], C);
  await setLook(p, 'classica'); await p.click('#nav-home'); await p.waitForTimeout(300);
  const g = await phone(srv, U.giu); assert.equal((await g.evaluate(() => [...document.querySelectorAll('.slide[data-card]')].map(e => e.dataset.card))).at(-1), C, 'Giulia non cambia'); await g.context().close();
  await move(C, 'down'); await move(C, 'down'); assert.deepEqual(await home(), ids); assert.equal(JSON.stringify((await E.adminList('cards')).find(c => c.id === C)), cash0, 'documento Contanti invariato'); ok('Contanti nel riordino: su questo telefono, senza toccare i dati di Giulia');
  // la carta scelta resta quella, con telefono lento
  const cdp = await p.context().newCDPSession(p);
  for (const [look, skin] of [LOOKS[0], LOOKS[3]]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await setLook(p, look, skin); await p.click('#nav-home'); await p.waitForTimeout(300); const t0 = Date.now(); let n = 0;
    while (Date.now() - t0 < Number(process.env.GIRI_MS || 22000)) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: [1, 4, 8][n % 3] }); const a = await sel();
      for (const k of [0, 1]) { await p.click('#btn-reorder'); await p.locator('#ord-list [data-dir="up"]').nth(1).click(); await p.click('#ord-save'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' }); if (!k) await p.waitForTimeout((n % 5) * 30); }
      await p.waitForTimeout(450); assert.deepEqual(await sel(), a, look + ' giro ' + n); n++;
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); ok((skin || look) + ': ' + n + ' doppi riordini, la carta scelta non cambia mai');
  }
  // stili MPS e Buddybank scelti dalla finestra della carta
  await setLook(p, 'classica'); await p.click('#nav-settings');
  for (const [id, st] of [['conto', 'mps'], ['quot', 'buddy']]) { await p.click('[data-fk="set-card:' + id + '"]'); await p.click('.swatch[data-style="' + st + '"]'); await shot(p, 'k-classica-modifica-' + st); await p.click('#ce-save'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' }); }
  await p.waitForTimeout(500); const cs = await E.adminList('cards'); assert.equal(cs.find(c => c.id === 'conto').data.style, 'mps'); assert.equal(cs.find(c => c.id === 'quot').data.style, 'buddy');
  for (const [look, skin] of LOOKS) {
    const k = skin || look; await setLook(p, look, skin);
    for (const w of [390, 320]) {
      await p.setViewportSize({ width: w, height: 844 }); await p.click('#nav-home'); await p.waitForTimeout(250);
      for (const id of ['conto', 'quot']) {
        if (k === 'wallet') { const q = p.locator('.peek[data-card="' + id + '"]'); if (await q.count()) await q.click(); } else if (k === 'minimal') await p.click('.crow[data-card="' + id + '"] .crow-b'); else await p.locator('#pager .pdot').nth((await home()).indexOf(id)).click();
        await p.waitForTimeout(350);
        const bad = await p.evaluate(i => { for (const w of document.querySelectorAll(".peek .wcard-name")) if (w.scrollWidth > w.clientWidth + 1 && innerWidth > 350) return ["nome dietro tagliato"]; const c = document.querySelector('.slide[data-card="' + i + '"] .wcard'); if (!c) return []; const b = c.getBoundingClientRect(), o = []; const box = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
          const bal = box(c.querySelector('.wcard-bal')), ed = c.querySelector('.wcard-edit').getBoundingClientRect(); if (bal.right > b.right - 8) o.push('saldo oltre il bordo'); if (bal.right > ed.left && bal.left < ed.right && bal.bottom > ed.top && bal.top < ed.bottom) o.push('saldo sotto la matita'); const n = c.querySelector('.wcard-name'); if (n.scrollWidth > n.clientWidth + 1) o.push('nome tagliato'); return o; }, id);
        assert.deepEqual(bad, [], k + ' ' + id + ' ' + w); await shot(p, 'k-' + k + '-' + id + '-' + w);
      }
    }
    await p.setViewportSize({ width: 390, height: 844 }); await p.click('#nav-settings'); await p.click('[data-fk="set-card:quot"]'); await p.waitForTimeout(300); await shot(p, 'k-' + k + '-stili'); await p.keyboard.press('Escape'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await p.click('#nav-home'); await p.click('#btn-reorder'); await p.waitForTimeout(250); await shot(p, 'k-' + k + '-riordina'); await p.keyboard.press('Escape'); await p.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
  }
  ok('Carte MPS e Buddybank: scelte, salvate e leggibili nelle quattro grafiche, a 390 e 320 punti');
  assert.deepEqual(problems.filter(t => !/cleardot|502/.test(t)), []); ok('Console pulita');
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); console.log(problems.slice(0, 5).join('\n')); }
await browser.close(); await srv.close(); console.log((failed ? 'CARTE: FALLITO ' : 'CARTE: OK ') + SHOTS); process.exit(failed ? 1 : 0);
