/* Insight: "Avete speso X% dei vostri incassi mensili", in tutte le grafiche, coi movimenti che arrivano dall'altro telefono. */
import assert from 'node:assert/strict';
import * as E from '../helpers/emulators.mjs';
import { SHOTS, U, problems, norm, browser, srv, phone, shot, setLook, today } from './nuova-setup.mjs';
import { createCycle } from '../../src/core/cycle.js';
import { Dates } from '../../src/core/dates.js';
const look = process.env.LOOKS || 'wallet', bad = []; let failed = false;
const check = async (p, name) => { for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(120); await p.evaluate(() => document.querySelector('#ins-income').scrollIntoView({ block: 'center' })); await shot(p, name + (w === 320 ? '-320' : ''));
  const o = await p.evaluate(() => { const e = document.querySelector('#ins-income'), r = e.getBoundingClientRect(); return [e.scrollWidth - e.clientWidth, r.left, document.documentElement.clientWidth - r.right]; }); if (o[0] > 1 || o[1] < 8 || o[2] < 8) bad.push(name + ' ' + w + ': ' + o); } };
const inc = (id, date, amountCents) => E.adminSet('transactions', id, { type: 'income', amountCents, date, cardId: 'gconto', categoryId: 'altro-entrate', note: 'Stipendio', createdBy: U.giu.uid, authorId: 'giu', createdAt: 1700000001000 });
const wait = (p, re) => p.waitForFunction(([s]) => { const e = document.querySelector('#ins-income'); return e && new RegExp(s).test(e.textContent.replace(/\s+/g, ' ')); }, [re]);
const num = t => Number(t.replace(/[^\d]/g, ''));
try {
  const p = await phone(srv, U.ale, { fresh: true }); await setLook(p, look === 'classica' ? 'classica' : 'nuova', look === 'classica' ? null : look); await p.click('#nav-insight');
  const spent = num(await p.textContent('#spent-month'));
  await inc('t6', today, 200000); await wait(p, 'su 2.000,00');
  const t = norm(await p.textContent('#ins-income')), pct = Math.max(1, Math.round(spent / 2000));
  assert.ok(t.startsWith('Avete speso ' + pct + '% dei vostri incassi mensili'), t); assert.match(t, /di ricariche\. Restano /); await check(p, look + '-incassi');
  await inc('t6', today, 1000); await wait(p, 'in più di quanto è entrato'); await check(p, look + '-oltre');
  const cy = createCycle(27), cur = cy.label(today), prev = cy.shift(cur.y, cur.m, -1);
  await inc('t6', Dates.addDays(cy.range(cur.y, cur.m).from, -3), 200000); await wait(p, 'Nessun incasso questo mese'); await check(p, look + '-nessuno');
  await p.click('#mn-prev'); await wait(p, 'degli incassi di ' + cy.monthName(prev.m)); await check(p, look + '-passato');
  assert.deepEqual(bad, []); assert.deepEqual(problems.filter(x => !/cleardot|502|transport errored/.test(x)), []);
} catch (e) { failed = true; console.log('  ✗ ' + (e && e.stack || e)); for (const c of browser.contexts()) for (const q of c.pages()) await q.screenshot({ path: SHOTS + '/errore.png' }).catch(() => {}); }
await browser.close(); await srv.close(); console.log((failed ? 'INCASSI: FALLITO ' : 'INCASSI: OK ') + SHOTS); process.exit(failed ? 1 : 0);
