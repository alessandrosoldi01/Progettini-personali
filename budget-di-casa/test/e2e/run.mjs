/* Test end-to-end dell'app buildata (docs/budget/) con Playwright e l'Emulator Suite di Firebase.
   - Progetto fittizio "demo-budget-di-casa": il progetto reale non viene mai contattato
     (ogni richiesta verso host diversi da 127.0.0.1 viene bloccata e fa fallire il test).
   - Utenti di prova creati qui con password casuali; regole = firestore.rules del repo con uid di prova.
   - Due "telefoni" (contesti del browser separati, 390x844) per Alessandro e Giulia.
   Uso: npm run test:e2e  (dopo npm run build). Screenshot nella cartella $E2E_SHOTS
   (predefinita: cartella temporanea di sistema / budget-di-casa-e2e). */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../scripts/serve.mjs';
import { loadPlaywright } from '../../scripts/pw.mjs';
import * as E from '../helpers/emulators.mjs';
import { Dates } from '../../src/core/dates.js';
import { createCycle } from '../../src/core/cycle.js';
import { Calc } from '../../src/core/calc.js';
import { Money } from '../../src/core/money.js';
import { makeFakeScreens } from './fake-screens.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const docs = path.resolve(root, '..', 'docs');
const SHOTS = path.resolve(process.env.E2E_SHOTS || path.join(os.tmpdir(), 'budget-di-casa-e2e'));
const VIEWPORT = { width: 390, height: 844 };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s === null || s === undefined ? '' : s).replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ').trim();
const eur = cents => norm(Money.format(cents));

/* ---------------- Console: nessun errore, salvo quelli attesi in fasi precise ---------------- */
const TOLERATED = {
  'login-errato': [/status of 400/],
  'scritture-vietate': [/permission|insufficient/i],
  // senza rete il canale di Firestore (WebChannel) prova a caricare un'immagine di test da google.com:
  // la CSP la blocca (nessuna richiesta esce dal telefono) e il browser lo segnala in console
  offline: [/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_NETWORK_IO_SUSPENDED|Could not reach Cloud Firestore|WebChannel|transport errored|Failed to fetch|net::ERR/i,
    /^Loading the image 'https:\/\/www\.google\.com\/images\/cleardot\.gif\?zx=\w+' violates the following Content Security Policy directive: "img-src 'self' data:"/],
  estraneo: [/permission|insufficient/i],
  // primo prelievo dei due telefoni insieme: la transazione che arriva seconda viene respinta (409) e ripetuta
  // dall'SDK, che la trova già creata e non scrive nulla (è il comportamento voluto, l'SDK lo segnala in console)
  'contanti-insieme': [/status of 409 \(Conflict\)/, /RPC 'Commit' \S+ failed with error:\s+\{"code":"already-exists"/]
};
let phase = 'avvio';
let prevPhase = null;
let phaseAt = 0;
const problems = [];
const tolerated = [];
const external = new Set();     // richieste verso altri host arrivate alla rete (vietate)
const outside = new Map();      // richieste verso altri host viste dal browser -> esito
function setPhase(p) { prevPhase = phase; phase = p; phaseAt = Date.now(); }
function record(who, type, msg) {
  const pats = (TOLERATED[phase] || []).concat(Date.now() - phaseAt < 15000 ? (TOLERATED[prevPhase] || []) : []);
  (pats.some(r => r.test(msg)) ? tolerated : problems).push('[' + phase + '] ' + who + ' ' + type + ': ' + String(msg).slice(0, 400));
}
const isLocal = u => u.protocol === 'data:' || u.protocol === 'blob:' || u.hostname === '127.0.0.1' || u.hostname === 'localhost';

/* ---------------- Passi ---------------- */
const results = [];
const latency = [];
const phones = [];
let failed = false;
// E2E_SKIP (facoltativo, solo per lo sviluppo): espressione regolare dei passi da saltare, es. "^Importa"
// E2E_SKIN=wallet|minimal|notte: gli stessi passi con la grafica Nuova già scelta su ogni telefono.
// Cambiano solo i selettori dei pezzi disegnati in modo diverso (mazzo o elenco delle carte, barre delle categorie).
const SKIN = process.env.E2E_SKIN || '';
const SLIDE = SKIN ? '.view-home :is(.slide, .peek, .crow)[data-card]' : '#wallet .slide[data-card]';
const SKIP = process.env.E2E_SKIP ? new RegExp(process.env.E2E_SKIP) : null;
async function step(name, fn) {
  if (failed) return;
  if (SKIP && SKIP.test(name)) { console.log('  - ' + name + ' (saltato)'); return; }
  const t0 = Date.now();
  try {
    await fn();
    results.push(name);
    console.log('  ✓ ' + name + ' (' + (Date.now() - t0) + ' ms)');
  } catch (e) {
    failed = true;
    console.log('  ✗ ' + name + '\n    ' + String((e && e.stack) || e).split('\n').slice(0, 6).join('\n    '));
    for (const p of phones) {
      if (p.page.isClosed()) continue;
      await p.page.screenshot({ path: path.join(SHOTS, 'ERRORE-' + p.name + '.png') }).catch(() => {});
    }
  }
}

async function waitFor(fn, desc, timeout) {
  const end = Date.now() + (timeout || 15000);
  let last = null;
  for (;;) {
    try { const v = await fn(); if (v) return v; last = null; } catch (e) { last = e; }
    if (Date.now() > end) throw new Error('Tempo scaduto: ' + (typeof desc === 'function' ? desc() : desc) + (last ? ' (' + last.message + ')' : ''));
    await sleep(120);
  }
}
async function textOf(page, sel) {
  const loc = page.locator(sel).first();
  if (!(await loc.count())) return null;
  return norm(await loc.textContent({ timeout: 2000 }));
}
async function expectText(page, sel, expected, timeout) {
  let cur = null;
  await waitFor(async () => {
    cur = await textOf(page, sel);
    if (cur === null) return false;
    return typeof expected === 'string' ? cur === norm(expected) : expected.test(cur);
  }, () => sel + ' deve essere «' + expected + '», ora è «' + cur + '»', timeout);
}
async function expectContains(page, sel, part, yes, timeout) {
  let cur = null;
  await waitFor(async () => {
    cur = (await textOf(page, sel)) || '';
    return cur.includes(norm(part)) === (yes !== false);
  }, () => sel + (yes === false ? ' NON' : '') + ' deve contenere «' + part + '», ora: «' + String(cur).slice(0, 200) + '»', timeout);
}
async function splashGone(page) {
  await page.waitForFunction(() => { const s = document.getElementById('splash'); return !s || s.classList.contains('hide'); }, null, { timeout: 20000 });
  await sleep(450);
}
async function shot(page, name, opts) {
  const o = Object.assign({}, opts || {});
  const quiet = o.quiet; delete o.quiet;
  const full = !!o.fullPage;
  // "quiet": prima aspetta che il toast sparisca
  if (quiet) await page.waitForFunction(() => !document.querySelector('#toast.show'), null, { timeout: 8000 }).catch(() => {});
  // pagina intera: dall'inizio e senza la barra fissa in basso (altrimenti finisce a metà immagine)
  if (full) await page.evaluate(() => { window.scrollTo(0, 0); const n = document.getElementById('nav'); if (n) n.style.setProperty('visibility', 'hidden'); });
  await sleep(900); // animazioni di entrata e conteggio degli importi (800 ms)
  await page.screenshot(Object.assign({ path: path.join(SHOTS, name + '.png') }, o));
  if (full) await page.evaluate(() => { const n = document.getElementById('nav'); if (n) n.style.removeProperty('visibility'); });
}
async function noOverflow(page, label) {
  const r = await page.evaluate(() => {
    const de = document.documentElement;
    const res = { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, body: document.body.scrollWidth, dialogs: [] };
    for (const d of document.querySelectorAll('dialog[open]')) res.dialogs.push({ id: d.id, sw: d.scrollWidth, cw: d.clientWidth });
    return res;
  });
  assert.ok(r.scrollWidth <= r.clientWidth + 1 && r.body <= r.clientWidth + 1, 'overflow orizzontale (' + label + '): ' + JSON.stringify(r));
  for (const d of r.dialogs) assert.ok(d.sw <= d.cw + 1, 'overflow orizzontale nel dialogo ' + d.id + ' (' + label + '): ' + JSON.stringify(d));
}
/** Pulsanti con un nome accessibile, campi con un'etichetta. */
async function a11y(page, label) {
  const bad = await page.evaluate(() => {
    const out = [];
    const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const name = el => (el.getAttribute('aria-label') || el.textContent || '').trim() ||
      (el.getAttribute('aria-labelledby') || '').split(' ').map(id => (document.getElementById(id) || {}).textContent || '').join('').trim();
    const scope = document.querySelector('dialog[open]') ? Array.from(document.querySelectorAll('dialog[open]')) : [document.getElementById('main'), document.getElementById('nav')];
    for (const root of scope) {
      if (!root) continue;
      for (const b of root.querySelectorAll('button')) if (visible(b) && !name(b)) out.push('pulsante senza nome: ' + b.outerHTML.slice(0, 120));
      for (const i of root.querySelectorAll('input, select, textarea')) {
        if (i.type === 'hidden') continue;
        const ok = (i.labels && i.labels.length) || i.getAttribute('aria-label') || i.getAttribute('aria-labelledby');
        if (!ok) out.push('campo senza etichetta: ' + i.outerHTML.slice(0, 120));
      }
    }
    return out;
  });
  assert.deepEqual(bad, [], 'accessibilità (' + label + ')');
}

/* ---------------- Telefoni (contesti del browser) ---------------- */
let browser;
let srv;
async function newPhone(name, server) {
  const context = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: 'it-IT', timezoneId: 'Europe/Rome', colorScheme: 'dark', serviceWorkers: 'allow'
  });
  await context.route(/.*/, route => {
    const u = new URL(route.request().url());
    if (isLocal(u)) return route.continue();
    external.add(u.href);
    return route.abort();
  });
  // il browser segnala anche le richieste fermate dalla CSP: devono risultare tutte bloccate così
  context.on('request', req => { const u = new URL(req.url()); if (!isLocal(u)) outside.set(req, { url: u.href, failure: null }); });
  context.on('requestfailed', req => { const o = outside.get(req); if (o) o.failure = (req.failure() || {}).errorText || '?'; });
  context.on('requestfinished', req => { const o = outside.get(req); if (o) o.failure = 'COMPLETATA'; });
  if (!SKIN) await context.addInitScript(() => { try { const k = 'bdc.prefs.v1'; if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ look: 'classica', lookV: 2 })); } catch (e) { /* pagina senza memoria */ } });
  if (SKIN) await context.addInitScript(skin => {
    try { const k = 'bdc.prefs.v1', p = JSON.parse(localStorage.getItem(k) || '{}'); if (!p.look) localStorage.setItem(k, JSON.stringify(Object.assign(p, { look: 'nuova', skin }))); } catch (e) { /* pagina senza memoria */ }
  }, SKIN);
  const page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') record(name, m.type(), m.text()); });
  page.on('pageerror', e => record(name, 'pageerror', String((e && e.message) || e)));
  const phone = { name, context, page, url: (server || srv).appUrl + '?emulator=1' };
  phones.push(phone);
  return phone;
}
async function login(p, u) {
  await p.page.fill('#login-email', u.email);
  await p.page.fill('#login-password', u.password);
  await p.page.click('#login-submit');
}
async function addCard(page, trigger, c) {
  await page.click(trigger);
  await page.waitForSelector('#dlg-sheet[open] #ce-name');
  await page.fill('#ce-name', c.name);
  if (c.last4) await page.fill('#ce-l4', c.last4);
  if (c.init) await page.fill('#ce-init', c.init);
  if (c.style) await page.click('#dlg-sheet .swatch[data-style="' + c.style + '"]');
  await page.click('#ce-save');
  await page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
}
async function keypad(page, keys) {
  for (const k of keys) await page.click('#dlg-entry .key[data-k="' + k + '"]');
}
/** Nuova spesa dalla Home con il tastierino (importo in euro interi, es. '12'). */
async function addExpense(page, euros, cat, note, date) {
  await page.click('#nav-home');
  await page.click('#btn-add-expense');
  await page.waitForSelector('#dlg-entry[open]');
  await keypad(page, euros.split(''));
  await page.click('#entry-cats .cat[data-cat="' + cat + '"]');
  await page.fill('#entry-note', note);
  await page.fill('#entry-date', date);
  await page.click('#entry-save');
  await page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
}
/** Elimina un movimento dall'elenco di Insight (con conferma). */
async function deleteFromInsight(page, note) {
  await page.locator('#ins-list .txline', { hasText: note }).click();
  await page.waitForSelector('#dlg-entry[open] #entry-delete');
  await page.click('#entry-delete');
  await page.waitForSelector('#dlg-alert[open]');
  await page.click('#dlg-alert .btn-dangerfill');
  await page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
}
/** Scorre i mesi di Insight di k passi (negativo = indietro), controllando il nome a ogni passo. */
async function stepMonths(page, cy, from, k) {
  let m = from;
  for (let i = 0; i < Math.abs(k); i++) {
    m = cy.shift(m.y, m.m, k > 0 ? 1 : -1);
    await page.click(k > 0 ? '#mn-next' : '#mn-prev');
    await expectText(page, '#mn-name', cy.name(m.y, m.m));
  }
  return m;
}
/* Testi delle date come nell'app: "il 18 nov", "del 27 dic", "Novembre" */
const il = iso => Dates.ilDay(Dates.parts(iso).d) + Dates.short(iso);
const del = iso => Dates.delDay(Dates.parts(iso).d) + Dates.short(iso);
const monthOnly = m => Dates.cap(Dates.monthName(m));
const daysOf = r => { const n = Dates.diffDays(r.from, r.to) + 1; return n + (n === 1 ? ' giorno' : ' giorni'); };
const cardsOf = page => page.evaluate(() => window.__bdcTest.state().cards.map(c => ({ id: c.id, name: c.name, ownerId: c.ownerId, order: c.order })));
/** Righe della schermata di controllo dell'importazione da screenshot. */
const importRows = async page => (await page.evaluate(() => Array.from(document.querySelectorAll('#imp-list .imp-row'), li => ({
  key: li.dataset.key,
  desc: li.querySelector('.imp-desc').textContent,
  amount: li.querySelector('.imp-amt').textContent,
  meta: li.querySelector('.imp-meta').textContent,
  info: li.querySelector('.imp-info').textContent,
  selected: li.querySelector('.imp-ckin').checked
})))).map(r => Object.assign(r, { amount: norm(r.amount), meta: norm(r.meta), info: norm(r.info) }));
const rowBy = (rows, start) => { const r = rows.find(x => x.desc.startsWith(start)); assert.ok(r, 'riga «' + start + '» non trovata: ' + rows.map(x => x.desc).join(' | ')); return r; };
/** Apre l'importazione dalla Home e sceglie uno screenshot (lettura vera con l'OCR sul telefono). */
async function importShot(page, file) {
  if (!(await page.locator('#dlg-import[open]').count())) {
    await page.click('#nav-home');
    await page.click('#btn-import');
    await page.waitForSelector('#dlg-import[open] #imp-file', { state: 'attached' });
  }
  await page.setInputFiles('#imp-file', file);
}
const txs = async () => (await E.adminList('transactions')).map(d => Object.assign({ id: d.id }, d.data));

/* ============================================================================================ */
const U = E.testUsers();
const today = Dates.today();
const cy27 = createCycle(27);
const curM = cy27.label(today);
await fs.mkdir(SHOTS, { recursive: true });
console.log('Budget di Casa · E2E (oggi ' + today + ', mese di budget ' + cy27.name(curM.y, curM.m) + ') · screenshot in ' + SHOTS);

let A, G;
let ids = {};
let tmpRoot = null;
let srv2 = null;

try {
  await step('Emulatori pronti: dati puliti, utenti di prova, regole del repo con uid di prova', async () => {
    await E.waitForEmulators();
    await E.clearFirestore();
    await E.clearAuth();
    for (const u of Object.values(U)) await E.createUser(u);
    await E.loadRules(await E.rulesWith(U.ale.uid, U.giu.uid));
    await fs.access(path.join(docs, 'budget', 'index.html'));
  });
  srv = await startServer({ port: 0 });
  const { chromium } = loadPlaywright();
  browser = await chromium.launch();
  A = await newPhone('Alessandro');

  await step('Login: schermata di accesso, errori chiari', async () => {
    await A.page.goto(A.url);
    await A.page.waitForSelector('#login-email');
    await splashGone(A.page);
    await noOverflow(A.page, 'login');
    await a11y(A.page, 'login');
    await shot(A.page, 'login');
    await A.page.click('#login-submit');
    await expectText(A.page, '#login-err', 'Scrivi la tua email.');
    setPhase('login-errato');
    await A.page.fill('#login-email', U.ale.email);
    await A.page.fill('#login-password', 'password-sbagliata');
    await A.page.click('#login-submit');
    await expectText(A.page, '#login-err', 'Email o password non corrette.');
    setPhase('accesso');
  });

  await step('Alessandro: accesso e “Chi sei?” al primo accesso', async () => {
    await login(A, U.ale);
    await A.page.waitForSelector('.pcard[data-person="ale"]', { timeout: 20000 });
    await expectText(A.page, '#main h1', 'Chi sei?');
    await splashGone(A.page);
    await a11y(A.page, 'chi sei');
    await shot(A.page, 'chi-sei');
    await A.page.click('.pcard[data-person="ale"]');
    await A.page.waitForSelector('#dlg-alert[open]');
    await expectText(A.page, '#alert-title', 'Sei Alessandro?');
    await A.page.click('#dlg-alert .btn-primary');
    await A.page.waitForSelector('#onb-add-card', { timeout: 20000 });
    const settings = await E.adminList('settings');
    const prof = settings.find(d => d.id === 'profile-' + U.ale.uid);
    assert.ok(prof && prof.data.personId === 'ale' && prof.data.uid === U.ale.uid, 'settings/profile-<uid> non salvato');
    assert.ok(settings.some(d => d.id === 'person-ale'), 'prenotazione della persona mancante');
    assert.equal(await A.page.evaluate(() => document.documentElement.dataset.theme), 'aurora');
  });

  await step('Alessandro: configurazione iniziale (carte con saldo iniziale, categorie predefinite)', async () => {
    await waitFor(async () => (await E.adminList('categories')).length === 13, '13 categorie predefinite create');
    // se le categorie arrivano proprio ora la pagina si ridisegna e il messaggio si perde: si ritocca
    await waitFor(async () => { await A.page.click('#onb-start'); return /Aggiungi almeno una carta/.test(await A.page.textContent('#onb-err')); }, 'errore senza carte');
    // ultime 4 cifre: un numero completo viene ridotto alle ultime 4 e segnalato
    await A.page.click('#onb-add-card');
    await A.page.waitForSelector('#dlg-sheet[open] #ce-name');
    await A.page.fill('#ce-name', 'Carta Intesa');
    await A.page.fill('#ce-l4', '4111 1111 1111 4821');
    assert.equal(await A.page.inputValue('#ce-l4'), '4821');
    await expectText(A.page, '#ce-l4-err', /ultime 4 cifre/);
    await A.page.fill('#ce-init', '1.250,00');
    await noOverflow(A.page, 'nuova carta');
    await a11y(A.page, 'nuova carta');
    await shot(A.page, 'nuova-carta');
    await A.page.click('#ce-save');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await A.page.waitForSelector('.onb-card');
    await addCard(A.page, '#onb-add-card', { name: 'Revolut', init: '300', style: 'notte' });
    await waitFor(async () => (await A.page.locator('.onb-card').count()) === 2, 'due carte nella configurazione');
    await shot(A.page, 'configurazione', { fullPage: true, quiet: true });
    await A.page.click('#onb-start');
    await A.page.waitForSelector('#home-total');
    await expectText(A.page, '#home-total', eur(155000));
    const cards = await cardsOf(A.page);
    ids.intesa = cards.find(c => c.name === 'Carta Intesa').id;
    ids.revolut = cards.find(c => c.name === 'Revolut').id;
    const stored = (await E.adminList('cards')).find(d => d.id === ids.intesa).data;
    assert.equal(stored.initialCents, 125000);
    assert.equal(stored.last4, '4821');
    assert.equal(stored.ownerUid, U.ale.uid);
  });

  G = await newPhone('Giulia');
  await step('Giulia: accesso, Alessandro già associato, sceglie Giulia, sua carta', async () => {
    await G.page.goto(G.url);
    await G.page.waitForSelector('#login-email');
    await login(G, U.giu);
    await G.page.waitForSelector('.pcard[data-person="giu"]', { timeout: 20000 });
    await waitFor(async () => (await G.page.getAttribute('.pcard[data-person="ale"]', 'aria-disabled')) === 'true', 'Alessandro risulta già associato');
    await G.page.click('.pcard[data-person="ale"]', { force: true }); // aria-disabled: il tocco spiega perché
    await expectText(G.page, '#profile-err', /già associato all’altro account/);
    await G.page.click('.pcard[data-person="giu"]');
    await G.page.click('#dlg-alert .btn-primary');
    await G.page.waitForSelector('#onb-add-card', { timeout: 20000 });
    assert.equal(await G.page.evaluate(() => document.documentElement.dataset.theme), 'orchidea');
    await expectContains(G.page, '#main', 'Alessandro ha già 2 carte');
    await addCard(G.page, '#onb-add-card', { name: 'Carta Giulia', last4: '7305', init: '800' });
    await G.page.waitForSelector('.onb-card');
    await G.page.click('#onb-start');
    await expectText(G.page, '#home-total', eur(80000));
    await splashGone(G.page);
    ids.giulia = (await cardsOf(G.page)).find(c => c.name === 'Carta Giulia').id;
    await G.page.click('#nav-insight');
    await G.page.waitForSelector('#ins-list');
    await expectText(G.page, '#family-total', eur(235000));
  });

  await step('Alessandro riordina le proprie carte con le frecce (Home e database), poi ripristina', async () => {
    const names = async () => {
      const l = await A.page.locator(SLIDE + ' .wcard-name').allTextContents();
      if (SKIN !== 'wallet') return l;
      // nel mazzo la carta scelta sta davanti (ultima): l'ordine si legge dalla finestra e dal database, qui la presenza
      const ord = (await cardsOf(A.page)).filter(c => l.includes(c.name)).sort((a, b) => a.order - b.order).map(c => c.name);
      return ord.length === l.length ? ord : l;
    };
    assert.deepEqual(await names(), ['Carta Intesa', 'Revolut']);
    await A.page.click('#btn-reorder');
    await A.page.waitForSelector('#dlg-sheet[open] #ord-list');
    await noOverflow(A.page, 'riordina carte');
    await a11y(A.page, 'riordina carte');
    await shot(A.page, 'riordina-carte');
    assert.equal(await A.page.locator('#ord-list [data-card="' + ids.intesa + '"] [data-dir="up"]').isDisabled(), true, 'la prima non può salire');
    await A.page.click('#ord-list [data-card="' + ids.revolut + '"] [data-dir="up"]');
    await expectText(A.page, '#ord-live', 'Revolut spostata in posizione 1 di 2');
    assert.deepEqual(await A.page.locator('#ord-list .ordn').allTextContents(), ['Revolut', 'Carta Intesa']);
    await A.page.click('#ord-save');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await expectText(A.page, '#toast span', 'Ordine delle carte aggiornato');
    await waitFor(async () => (await names()).join() === 'Revolut,Carta Intesa', 'Home con Revolut per prima');
    await waitFor(async () => {
      const m = new Map((await E.adminList('cards')).map(d => [d.id, d.data.order]));
      return m.get(ids.revolut) === 0 && m.get(ids.intesa) === 1;
    }, 'ordine salvato su Firestore');
    // ripristina l'ordine originale (i passi successivi partono da Carta Intesa)
    await A.page.click('#btn-reorder');
    await A.page.waitForSelector('#dlg-sheet[open] #ord-list');
    await A.page.click('#ord-list [data-card="' + ids.intesa + '"] [data-dir="up"]');
    await A.page.click('#ord-save');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await waitFor(async () => (await names()).join() === 'Carta Intesa,Revolut', 'ordine originale ripristinato');
    // aprire e chiudere senza cambiare nulla non scrive nulla
    await A.page.click('#btn-reorder');
    await A.page.waitForSelector('#dlg-sheet[open] #ord-list');
    await A.page.click('#ord-save');
    await expectText(A.page, '#toast span', 'Nessuna modifica da salvare');
  });

  await step('Alessandro: spesa di 32,50 € con il tastierino (Giulia la vede in tempo reale)', async () => {
    await A.page.click('#btn-add-expense');
    await A.page.waitForSelector('#dlg-entry[open]');
    await expectText(A.page, '#entry-title', 'Nuova spesa');
    await A.page.click('#entry-save');
    await expectText(A.page, '#entry-err', 'Scrivi un importo maggiore di zero.');
    await keypad(A.page, ['3', '2']);
    await expectText(A.page, '#entry-amount', '32,00 €');
    await keypad(A.page, [',', '5', '0']);
    await expectText(A.page, '#entry-amount', '32,50 €');
    await keypad(A.page, ['9']);
    await expectText(A.page, '#entry-err', 'Dopo la virgola bastano 2 cifre.');
    await A.page.click('#entry-save');
    await expectText(A.page, '#entry-err', 'Scegli una categoria.');
    await A.page.click('#entry-cats .cat[data-cat="alimentari"]');
    await A.page.fill('#entry-note', 'Supermercato');
    await A.page.locator('#entry-note').blur();
    await expectText(A.page, '#entry-err', '');
    await expectContains(A.page, '#chip-card', 'Carta Intesa');
    await noOverflow(A.page, 'aggiungi spesa');
    await a11y(A.page, 'aggiungi spesa');
    await shot(A.page, 'aggiungi-spesa');
    const t0 = Date.now();
    await A.page.click('#entry-save');
    await A.page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
    await expectText(A.page, '#toast span', 'Spesa salvata: -32,50 € su Carta Intesa');
    await expectText(A.page, '#home-total', eur(155000 - 3250));
    await expectContains(A.page, '#home-txs', 'Supermercato');
    await expectContains(G.page, '#ins-list', 'Supermercato', true, 20000);
    latency.push(['nuova spesa (A → G)', Date.now() - t0]);
    await expectContains(G.page, '#ins-list', eur(-3250));
    await expectText(G.page, '#family-total', eur(235000 - 3250));
    const t = (await txs()).find(x => x.note === 'Supermercato');
    assert.ok(t, 'spesa non trovata su Firestore');
    assert.equal(t.amountCents, 3250);
    assert.equal(t.type, 'expense');
    assert.equal(t.cardId, ids.intesa);
    assert.equal(t.categoryId, 'alimentari');
    assert.equal(t.createdBy, U.ale.uid);
    assert.equal(t.date, today);
    ids.spesa = t.id;
  });

  await step('Alessandro modifica la spesa a 40,00 € (Giulia vede la modifica)', async () => {
    await A.page.locator('#home-txs .txrow', { hasText: 'Supermercato' }).click();
    await A.page.waitForSelector('#dlg-entry[open]');
    await expectText(A.page, '#entry-title', 'Modifica spesa');
    await expectText(A.page, '#entry-amount', '32,50 €');
    await A.page.click('#entry-save');
    await expectText(A.page, '#toast span', 'Nessuna modifica da salvare');
    await A.page.locator('#home-txs .txrow', { hasText: 'Supermercato' }).click();
    await A.page.waitForSelector('#dlg-entry[open]');
    await keypad(A.page, ['back', 'back', 'back', 'back', 'back', 'back', '4', '0']);
    await expectText(A.page, '#entry-amount', '40,00 €');
    const t0 = Date.now();
    await A.page.click('#entry-save');
    await expectText(A.page, '#toast span', 'Modifiche salvate');
    await expectContains(G.page, '#ins-list', eur(-4000), true, 20000);
    latency.push(['modifica (A → G)', Date.now() - t0]);
    await expectText(G.page, '#family-total', eur(235000 - 4000));
    await expectText(A.page, '#home-total', eur(155000 - 4000));
    assert.equal((await txs()).find(x => x.id === ids.spesa).amountCents, 4000);
  });

  await step('Giroconto da Carta Intesa (Alessandro) a Carta Giulia', async () => {
    await A.page.click('#btn-transfer');
    await A.page.waitForSelector('#dlg-entry[open]');
    await expectText(A.page, '#entry-title', 'Nuovo giroconto');
    await expectContains(A.page, '#chip-from', 'Carta Intesa');
    await expectContains(A.page, '#chip-to', 'Carta Giulia (Giulia)');
    await A.page.click('#chip-to');
    await A.page.waitForSelector('#dlg-sheet2[open]');
    assert.equal(await A.page.locator('#dlg-sheet2 .pick[data-card="' + ids.intesa + '"]').isDisabled(), true, 'la carta di partenza non deve essere selezionabile come arrivo');
    await expectContains(A.page, '#dlg-sheet2', 'Carte di Giulia');
    await A.page.click('#dlg-sheet2 .pick[data-card="' + ids.giulia + '"]');
    await A.page.waitForSelector('#dlg-sheet2[open]', { state: 'detached' });
    await keypad(A.page, ['1', '0', '0']);
    await A.page.fill('#entry-note', 'Quota affitto');
    await A.page.locator('#entry-note').blur();
    await noOverflow(A.page, 'giroconto');
    await shot(A.page, 'giroconto');
    const t0 = Date.now();
    await A.page.click('#entry-save');
    await expectText(A.page, '#toast span', 'Giroconto salvato: 100,00 € da Carta Intesa a Carta Giulia');
    await expectText(A.page, '#home-total', eur(155000 - 4000 - 10000));
    await expectContains(G.page, '#ins-list', 'Quota affitto', true, 20000);
    latency.push(['giroconto (A → G)', Date.now() - t0]);
    await expectText(G.page, '#family-total', eur(235000 - 4000));
    await G.page.click('#nav-home');
    await expectText(G.page, '#home-total', eur(80000 + 10000));
    await expectContains(G.page, '#home-txs', 'Quota affitto');
    await expectContains(G.page, '#home-txs', '+100,00 €');
    await expectContains(G.page, '#home-txs', 'di Alessandro');
    const t = (await txs()).find(x => x.type === 'transfer');
    assert.equal(t.createdBy, U.ale.uid);
    assert.equal(t.fromCardId, ids.intesa);
    assert.equal(t.toCardId, ids.giulia);
    assert.equal(t.amountCents, 10000);
    ids.giroconto = t.id;
  });

  await step('Giulia apre movimenti e carte di Alessandro: sola lettura', async () => {
    await G.page.locator('#home-txs .txrow', { hasText: 'Quota affitto' }).click();
    await G.page.waitForSelector('#dlg-sheet[open] .dnote');
    await expectContains(G.page, '#dlg-sheet', 'Registrato da Alessandro: solo Alessandro può modificare o eliminare questo giroconto.');
    assert.equal(await G.page.locator('#dlg-entry[open]').count(), 0);
    await G.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await G.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await G.page.click('#nav-insight');
    await G.page.locator('#ins-list .txline', { hasText: 'Supermercato' }).click();
    await G.page.waitForSelector('#dlg-sheet[open] .dnote');
    await expectContains(G.page, '#dlg-sheet', 'Registrata da Alessandro');
    await expectContains(G.page, '#dlg-sheet', '-40,00 €');
    await a11y(G.page, 'dettaglio sola lettura');
    await shot(G.page, 'dettaglio-sola-lettura');
    await G.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await G.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await G.page.click('[data-fk="ins-card:' + ids.intesa + '"]');
    await G.page.waitForSelector('#dlg-sheet[open] #detail-card-txs');
    await expectContains(G.page, '#dlg-sheet', 'Carta di Alessandro');
    assert.equal(await G.page.locator('#dlg-sheet #ce-save').count(), 0);
    await G.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await G.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
  });

  await step('Regole: le scritture vietate vengono respinte dal server (e annullate sul telefono)', async () => {
    setPhase('scritture-vietate');
    // Giulia prova a rinominare la carta di Alessandro, a modificare e a eliminare la sua spesa
    await G.page.evaluate(id => {
      const s = window.__bdcTest.state();
      window.__bdcTest.actions.updateCard(s.cards.find(c => c.id === id), { name: 'Rinominata' });
    }, ids.intesa);
    await expectText(G.page, '#toast span', /^Modifica non consentita/);
    await waitFor(async () => (await cardsOf(G.page)).find(c => c.id === ids.intesa).name === 'Carta Intesa', 'nome della carta ripristinato sul telefono di Giulia');
    await G.page.evaluate(id => {
      const t = window.__bdcTest.state().transactions.find(x => x.id === id);
      window.__bdcTest.actions.updateTx(t, { type: t.type, amountCents: 1, cardId: t.cardId, categoryId: t.categoryId, date: t.date, note: t.note });
      window.__bdcTest.actions.deleteTx(t);
    }, ids.spesa);
    await sleep(2500);
    await expectContains(G.page, '#ins-list', 'Supermercato');
    await expectContains(G.page, '#ins-list', eur(-4000));
    assert.equal((await E.adminList('cards')).find(d => d.id === ids.intesa).data.name, 'Carta Intesa');
    const t = (await txs()).find(x => x.id === ids.spesa);
    assert.ok(t && t.amountCents === 4000, 'la spesa di Alessandro deve restare invariata');
    setPhase('dopo-scritture-vietate');
  });

  await step('Insight: grafici accessibili, filtri, ricerca, export CSV', async () => {
    await A.page.click('#nav-insight');
    await A.page.waitForSelector(SKIN ? '#chart-cat .cbar' : '#chart-cat svg[role="img"]');
    await expectText(A.page, '#spent-month', eur(4000));
    const cat = SKIN ? (await A.page.locator('#chart-cat .cbar').allInnerTexts()).map(norm).join(', ') : norm(await A.page.getAttribute('#chart-cat svg', 'aria-label'));
    assert.ok(cat.includes('Alimentari ' + eur(4000)), cat);
    const months = norm(await A.page.getAttribute('#chart-months svg', 'aria-label'));
    assert.ok(months.includes(eur(4000)) && !months.includes('non caricato'), months);
    const split = norm(await A.page.getAttribute('#chart-split .split', 'aria-label'));
    assert.ok(split.includes('Alessandro 100%'), split);
    // persona
    await A.page.click('#chips-person [data-person="giu"]');
    await expectContains(A.page, '#ins-list', 'Quota affitto');
    await expectContains(A.page, '#ins-list', 'Supermercato', false);
    await A.page.click('#chips-person [data-person="all"]');
    await expectContains(A.page, '#ins-list', 'Supermercato');
    // ricerca
    await A.page.fill('#ins-search', 'super');
    await waitFor(async () => (await A.page.locator('#ins-list .txline').count()) === 1, 'un solo risultato per “super”');
    await expectContains(A.page, '#ins-summary', '1 movimento');
    await A.page.fill('#ins-search', '');
    await A.page.locator('#ins-search').blur();
    await waitFor(async () => (await A.page.locator('#ins-list .txline').count()) === 2, 'due movimenti senza ricerca');
    // carta (foglio Filtri)
    await A.page.click('#btn-filters');
    await A.page.waitForSelector('#dlg-sheet[open] #f-card');
    await A.page.selectOption('#f-card', ids.giulia);
    await A.page.click('#f-apply');
    await expectContains(A.page, '#ins-active', 'Carta: Carta Giulia');
    await expectText(A.page, '#btn-filters .cnt', '1');
    await waitFor(async () => (await A.page.locator('#ins-list .txline').count()) === 1, 'solo il giroconto con la carta di Giulia');
    await A.page.click('#ins-active .pill');
    await waitFor(async () => (await A.page.locator('#ins-list .txline').count()) === 2, 'filtro carta rimosso');
    // categoria
    await A.page.click('#btn-filters');
    await A.page.waitForSelector('#dlg-sheet[open] #f-cat');
    await A.page.selectOption('#f-cat', '__transfer');
    await A.page.click('#f-apply');
    await expectContains(A.page, '#ins-list', 'Supermercato', false);
    await expectContains(A.page, '#ins-list', 'Quota affitto');
    await A.page.click('#btn-filters');
    await A.page.click('#f-clear');
    await waitFor(async () => (await A.page.locator('#ins-list .txline').count()) === 2, 'filtri azzerati');
    // periodo
    await A.page.click('#chips-period [data-period="prev"]');
    await expectContains(A.page, '#ins-list', 'Nessun movimento');
    await A.page.click('#btn-reset-filters');
    await expectContains(A.page, '#ins-list', 'Supermercato');
    assert.equal(await A.page.getAttribute('#chips-period [data-period="all"]', 'aria-pressed'), 'true');
    await A.page.click('#chips-period [data-period="month"]');
    // CSV
    await A.page.click('#btn-csv');
    await A.page.waitForSelector('#dlg-sheet[open] #csv-text');
    const csv = await A.page.inputValue('#csv-text');
    const lines = csv.replace(/^\ufeff/, '').trim().split(/\r?\n/); // la textarea normalizza CRLF in LF
    assert.equal(lines[0], 'Data;Tipo;Persona;Carta;Categoria;Nota;Importo;Da carta;A carta;Mese di budget;Registrata da');
    const mese = cy27.name(curM.y, curM.m);
    assert.ok(lines.some(l => l.includes(';Spesa;Alessandro;Carta Intesa;Alimentari;Supermercato;-40,00;;;' + mese + ';Alessandro')), csv);
    assert.ok(lines.some(l => l.includes(';Giroconto;') && l.includes(';100,00;Carta Intesa;Carta Giulia;' + mese)), csv);
    await a11y(A.page, 'esporta csv');
    await A.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await A.page.evaluate(() => window.scrollTo(0, 0));
    await noOverflow(A.page, 'insight');
    await a11y(A.page, 'insight');
    await shot(A.page, 'insight');
    await shot(A.page, 'insight-completo', { fullPage: true });
  });

  await step('Budget condiviso: avviso oltre l’80% su entrambi i telefoni', async () => {
    await A.page.click('#btn-edit-budget');
    await A.page.waitForSelector('#dlg-sheet[open] #bud-total');
    await A.page.fill('#bud-total', '500');
    await A.page.fill('#bud-alimentari', '45');
    await a11y(A.page, 'budget');
    await A.page.click('#bud-save');
    await expectText(A.page, '#toast span', 'Budget salvato');
    await expectContains(A.page, '#budget-box', 'Attenzione: Alimentari oltre l’80% del budget (88%)');
    await expectContains(A.page, '#budget-box', 'Hai usato il 8% del budget');
    await expectContains(G.page, '#budget-box', 'Attenzione: Alimentari oltre l’80% del budget (88%)', true, 20000);
    const budget = await E.adminList('budget');
    assert.deepEqual(budget.map(d => d.id).sort(), ['cat_alimentari', 'total']);
  });

  await step('Mese di budget: navigazione e giorno di inizio condiviso (anche per Giulia)', async () => {
    const prev = cy27.shift(curM.y, curM.m, -1);
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    await A.page.click('#mn-prev');
    await expectText(A.page, '#mn-name', cy27.name(prev.y, prev.m));
    await expectText(A.page, '#spent-month', eur(0));
    await A.page.click('#mn-today');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    await expectText(A.page, '#spent-month', eur(4000));
    const start = 10;
    const cyN = createCycle(start);
    const lN = cyN.label(today);
    await expectText(G.page, '#mn-name', cy27.name(curM.y, curM.m));
    await A.page.click('#nav-settings');
    await a11y(A.page, 'impostazioni');
    await A.page.selectOption('#cycle-start', String(start));
    await expectText(A.page, '#toast span', 'Il mese di budget ora parte il ' + start + ': vale anche per Giulia.');
    await expectContains(A.page, '#cycle-hint', cyN.name(lN.y, lN.m));
    await expectText(G.page, '#mn-name', cyN.name(lN.y, lN.m), 20000);
    const doc = (await E.adminList('settings')).find(d => d.id === 'budget-cycle');
    assert.equal(doc.data.startDay, start);
    await A.page.selectOption('#cycle-start', '27');
    await expectText(G.page, '#mn-name', cy27.name(curM.y, curM.m), 20000);
    await shot(A.page, 'impostazioni', { quiet: true });
  });

  /* ---------------- Mesi con inizio personalizzato ---------------- */
  const mp = {}; // stato condiviso tra i passi dei mesi personalizzati
  await step('Mese personalizzato: Alessandro anticipa l’inizio del mese, Giulia vede periodo, totali e budget in tempo reale', async () => {
    const P = cy27.shift(curM.y, curM.m, -1), N = cy27.shift(curM.y, curM.m, 1);
    const dM = cy27.startOf(curM.y, curM.m);          // inizio normale del mese in corso (es. 27 nov)
    mp.keyM = cy27.keyOf(curM.y, curM.m);
    mp.newStart = Dates.addDays(dM, -9);              // nuovo inizio (es. 18 nov): come la tredicesima
    const xDate = Dates.addDays(dM, -5);              // spesa che passa dal mese prima a quello in corso
    mp.cyX = createCycle(27, { [mp.keyM]: mp.newStart });
    await G.page.click('#nav-insight');
    mp.family0 = 235000 - 4000; // saldo famiglia a questo punto (spesa di 40,00 €), da ritrovare alla fine
    await expectText(G.page, '#family-total', eur(mp.family0));
    await addExpense(A.page, '12', 'casa', 'Cena di fine mese', xDate);
    await expectText(A.page, '#toast span', 'Spesa salvata: -12,00 € su Carta Intesa');
    await expectText(G.page, '#family-total', eur(mp.family0 - 1200), 20000);
    // di solito la spesa conta nel mese prima
    await A.page.click('#nav-insight');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    await expectText(A.page, '#spent-month', eur(4000));
    await stepMonths(A.page, cy27, curM, -1);
    await expectText(A.page, '#spent-month', eur(1200));
    await A.page.click('#mn-today');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    // foglio "Inizio del mese"
    await A.page.click('#mn-edit');
    await A.page.waitForSelector('#dlg-sheet[open] #ms-date');
    await expectText(A.page, '#sheet-title', 'Inizio del mese');
    await expectText(A.page, '#ms-name', cy27.name(curM.y, curM.m));
    await expectText(A.page, '#ms-cur', 'Ora va ' + cy27.text(curM.y, curM.m) + '.');
    assert.equal(await A.page.getAttribute('#ms-date', 'min'), Dates.addDays(cy27.startOf(P.y, P.m), 1));
    assert.equal(await A.page.getAttribute('#ms-date', 'max'), Dates.addDays(cy27.startOf(N.y, N.m), -1));
    assert.equal(await A.page.locator('#ms-reset').count(), 0, 'niente da ripristinare in un mese normale');
    // data fuori dall'intervallo: messaggio chiaro e niente salvataggio
    const errText = 'Il mese deve partire dopo ' + il(cy27.startOf(P.y, P.m)) + ' e prima ' + del(cy27.startOf(N.y, N.m)) + '.';
    await A.page.fill('#ms-date', cy27.startOf(N.y, N.m));
    await expectText(A.page, '#ms-date-err', errText);
    await A.page.click('#ms-save');
    await expectText(A.page, '#ms-date-err', errText);
    assert.equal(await A.page.locator('#dlg-sheet[open]').count(), 1, 'il foglio resta aperto');
    await A.page.fill('#ms-date', cy27.startOf(P.y, P.m));
    await expectText(A.page, '#ms-date-err', errText);
    const doc0 = (await E.adminList('settings')).find(d => d.id === 'budget-cycle');
    assert.ok(!doc0.data.overrides || !Object.keys(doc0.data.overrides).length, 'nessun mese personalizzato salvato');
    // data valida: anteprima del mese e di quello prima
    await A.page.fill('#ms-date', mp.newStart);
    await expectText(A.page, '#ms-date-err', '');
    const rM = mp.cyX.range(curM.y, curM.m), rP = mp.cyX.range(P.y, P.m);
    await expectContains(A.page, '#ms-preview', monthOnly(curM.m) + ' andrà ' + mp.cyX.text(curM.y, curM.m) + ' (' + daysOf(rM) + ').');
    await expectContains(A.page, '#ms-preview', monthOnly(P.m) + ' andrà ' + mp.cyX.text(P.y, P.m) + ' (' + daysOf(rP) + ').');
    await expectContains(A.page, '#ms-preview', monthOnly(N.m) + ' resta ' + cy27.text(N.y, N.m) + '.');
    await noOverflow(A.page, 'inizio del mese');
    await a11y(A.page, 'inizio del mese');
    await shot(A.page, 'mese-personalizzato-modifica');
    const t0 = Date.now();
    await A.page.click('#ms-save');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await expectText(A.page, '#toast span', cy27.name(curM.y, curM.m) + ' ora parte ' + il(mp.newStart) + ': vale anche per Giulia.');
    await expectText(A.page, '#mn-period', mp.cyX.text(curM.y, curM.m));
    await expectText(A.page, '#mn-custom', 'Mese personalizzato');
    await expectText(A.page, '#spent-month', eur(4000 + 1200));
    await expectContains(A.page, '#budget-box', 'Hai usato il 10% del budget');
    // Giulia, in tempo reale: periodo, totale speso e budget
    await expectText(G.page, '#mn-period', mp.cyX.text(curM.y, curM.m), 20000);
    latency.push(['mese personalizzato (A → G)', Date.now() - t0]);
    await expectText(G.page, '#mn-custom', 'Mese personalizzato');
    await expectText(G.page, '#spent-month', eur(4000 + 1200));
    await expectContains(G.page, '#budget-box', 'Hai usato il 10% del budget');
    await expectText(G.page, '#family-total', eur(mp.family0 - 1200));
    // su Firestore: solo la chiave del mese, il giorno normale resta 27
    const doc = (await E.adminList('settings')).find(d => d.id === 'budget-cycle');
    assert.deepEqual(doc.data.overrides, { [mp.keyM]: mp.newStart });
    assert.equal(doc.data.startDay, 27);
    // il mese prima si è accorciato da solo e la spesa non c'è più
    await stepMonths(A.page, cy27, curM, -1);
    await expectText(A.page, '#mn-period', mp.cyX.text(P.y, P.m));
    assert.equal(await A.page.locator('#mn-custom').count(), 0, 'il mese prima non è personalizzato');
    await expectText(A.page, '#spent-month', eur(0));
    await A.page.click('#mn-today');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    // CSV: colonna "Mese di budget" con i confini effettivi
    await A.page.click('#btn-csv');
    await A.page.waitForSelector('#dlg-sheet[open] #csv-text');
    const csv = await A.page.inputValue('#csv-text');
    assert.ok(csv.split(/\r?\n/).some(l => l.startsWith(Dates.ddmmyyyy(xDate) + ';Spesa;Alessandro;Carta Intesa;Casa;Cena di fine mese;-12,00;;;' + cy27.name(curM.y, curM.m) + ';')), csv);
    await A.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await A.page.evaluate(() => window.scrollTo(0, 0));
    await noOverflow(A.page, 'insight mese personalizzato');
    await a11y(A.page, 'insight mese personalizzato');
    await shot(A.page, 'insight-mese-personalizzato', { quiet: true });
  });

  await step('Mese personalizzato: mese passato al bordo della finestra, mese prossimo, Impostazioni, ricaricamento e ripristino', async () => {
    const old = cy27.shift(curM.y, curM.m, -5);       // il più vecchio dei 6 mesi in diretta
    const before = cy27.shift(old.y, old.m, -1);
    const N = cy27.shift(curM.y, curM.m, 1);
    const keyOld = cy27.keyOf(old.y, old.m);
    const oldStart = Dates.addDays(cy27.startOf(before.y, before.m), 1); // il primo giorno possibile
    const cyBoth = createCycle(27, { [mp.keyM]: mp.newStart, [keyOld]: oldStart });
    const cyOld = createCycle(27, { [keyOld]: oldStart });
    const ws = Calc.windowStart(today), wsNew = Calc.windowStart(today, undefined, cyBoth);
    const extends_ = wsNew < ws; // con oggi a metà mese il mese parte prima della finestra normale: la finestra va indietro
    // una spesa nel primo giorno del nuovo periodo (di solito conta nel mese prima, spesso fuori dalla finestra in diretta)
    await addExpense(A.page, '9', 'casa', 'Spesa al bordo', oldStart);
    await expectText(A.page, '#toast span', 'Spesa salvata: -9,00 € su Carta Intesa');
    const famCents = mp.family0 - 1200; // con la spesa del passo prima
    await expectText(G.page, '#family-total', eur(famCents - 900), 20000);
    await A.page.click('#nav-insight');
    await stepMonths(A.page, cy27, curM, -5);
    await expectText(A.page, '#spent-month', eur(0));
    await A.page.click('#mn-edit');
    await A.page.waitForSelector('#dlg-sheet[open] #ms-date');
    await A.page.fill('#ms-date', oldStart);
    await expectContains(A.page, '#ms-preview', monthOnly(before.m) + ' andrà ' + cyBoth.text(before.y, before.m));
    await A.page.click('#ms-save');
    await expectText(A.page, '#toast span', cy27.name(old.y, old.m) + ' ora parte ' + il(oldStart) + ': vale anche per Giulia.');
    await expectText(A.page, '#mn-period', cyBoth.text(old.y, old.m));
    await expectText(A.page, '#spent-month', eur(900), 20000);
    await expectContains(A.page, '#ins-list', 'Spesa al bordo', true, 20000);
    const st = await A.page.evaluate(() => { const s = window.__bdcTest.state(); return { ws: s.windowStart, pre: s.preStatus }; });
    if (extends_) assert.equal(st.ws, wsNew, 'finestra in diretta estesa fino all’inizio del mese personalizzato');
    // saldi esatti dopo lo spostamento della finestra, su entrambi
    await expectText(A.page, '#family-total', eur(famCents - 900), 20000);
    await expectText(G.page, '#family-total', eur(famCents - 900), 20000);
    // Giulia: elenco dei mesi personalizzati in Impostazioni (in tempo reale)
    await G.page.click('#nav-settings');
    await expectText(G.page, '#cycle-custom [data-month="' + mp.keyM + '"] .gt', cyBoth.name(curM.y, curM.m), 20000);
    await expectText(G.page, '#cycle-custom [data-month="' + mp.keyM + '"] .gs', cyBoth.text(curM.y, curM.m));
    await expectText(G.page, '#cycle-custom [data-month="' + keyOld + '"] .gt', cyBoth.name(old.y, old.m));
    await expectText(G.page, '#cycle-custom [data-month="' + keyOld + '"] .gs', cyBoth.text(old.y, old.m));
    assert.equal(await G.page.locator('#cycle-custom .gitem').count(), 2);
    await G.page.evaluate(() => document.getElementById('sec-cycle').scrollIntoView({ block: 'start' }));
    await noOverflow(G.page, 'impostazioni mesi personalizzati');
    await a11y(G.page, 'impostazioni mesi personalizzati');
    await shot(G.page, 'impostazioni-mesi-personalizzati', { quiet: true });
    // mese prossimo: si può già aprire e personalizzare (qui solo controllo e chiudo)
    await A.page.click('#mn-today');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    await stepMonths(A.page, cy27, curM, 1);
    await expectText(A.page, '#spent-month', eur(0));
    await expectContains(A.page, '#tile-spent-l + .tile-v + .tile-s', 'Non ancora iniziato');
    assert.equal(await A.page.locator('#mn-next').isDisabled(), true, 'oltre il mese prossimo non si va');
    await A.page.evaluate(() => window.scrollTo(0, 0));
    await noOverflow(A.page, 'insight mese prossimo');
    await shot(A.page, 'insight-mese-prossimo', { quiet: true });
    await A.page.click('#mn-edit');
    await A.page.waitForSelector('#dlg-sheet[open] #ms-date');
    await expectText(A.page, '#ms-name', cy27.name(N.y, N.m));
    assert.equal(await A.page.getAttribute('#ms-date', 'min'), Dates.addDays(mp.newStart, 1), 'dopo l’inizio (personalizzato) del mese in corso');
    await A.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await A.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await A.page.click('#mn-today');
    // Giulia ripristina il mese in corso dalle Impostazioni
    await G.page.click('#cycle-custom [data-month="' + mp.keyM + '"]');
    await G.page.waitForSelector('#dlg-sheet[open] #ms-reset');
    await expectText(G.page, '#ms-reset', 'Ripristina il 27');
    await expectText(G.page, '#ms-cur', 'Ora va ' + mp.cyX.text(curM.y, curM.m) + '.');
    assert.equal(await G.page.isVisible('#ms-badge'), true, 'etichetta “Mese personalizzato” nel foglio');
    await noOverflow(G.page, 'ripristino mese');
    await a11y(G.page, 'ripristino mese');
    await shot(G.page, 'mese-personalizzato-ripristino');
    await G.page.click('#ms-reset');
    await expectText(G.page, '#toast span', cy27.name(curM.y, curM.m) + ' torna a partire ' + il(cy27.startOf(curM.y, curM.m)) + ': vale anche per Alessandro.');
    await expectText(A.page, '#mn-period', cy27.text(curM.y, curM.m), 20000);
    assert.equal(await A.page.locator('#mn-custom').count(), 0);
    await expectText(A.page, '#spent-month', eur(4000));
    let doc = (await E.adminList('settings')).find(d => d.id === 'budget-cycle');
    assert.deepEqual(doc.data.overrides, { [keyOld]: oldStart });
    // dopo il ricaricamento Giulia ritrova lo stesso stato (e saldi giusti)
    await G.page.reload();
    await splashGone(G.page);
    await G.page.click('#nav-settings');
    await expectText(G.page, '#cycle-custom [data-month="' + keyOld + '"] .gs', cyOld.text(old.y, old.m));
    assert.equal(await G.page.locator('#cycle-custom [data-month="' + mp.keyM + '"]').count(), 0);
    await G.page.click('#nav-insight');
    await expectText(G.page, '#family-total', eur(famCents - 900), 20000);
    await expectText(G.page, '#mn-period', cy27.text(curM.y, curM.m));
    // pulizia: Alessandro elimina le due spese di prova e ripristina il mese passato
    await stepMonths(A.page, cyOld, curM, -5);
    await deleteFromInsight(A.page, 'Spesa al bordo');
    await expectText(A.page, '#spent-month', eur(0), 20000);
    await A.page.click('#mn-edit');
    await A.page.waitForSelector('#dlg-sheet[open] #ms-reset');
    await A.page.click('#ms-reset');
    await expectText(A.page, '#toast span', cy27.name(old.y, old.m) + ' torna a partire ' + il(cy27.startOf(old.y, old.m)) + ': vale anche per Giulia.');
    await expectText(A.page, '#mn-period', cy27.text(old.y, old.m));
    await A.page.click('#mn-today');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    await stepMonths(A.page, cy27, curM, -1); // la cena è tornata nel mese prima
    await expectText(A.page, '#spent-month', eur(1200));
    await deleteFromInsight(A.page, 'Cena di fine mese');
    await expectText(A.page, '#spent-month', eur(0), 20000);
    await A.page.click('#mn-today');
    await expectText(A.page, '#spent-month', eur(4000));
    await expectText(G.page, '#family-total', eur(mp.family0), 20000);
    await expectText(A.page, '#family-total', eur(mp.family0), 20000);
    doc = (await E.adminList('settings')).find(d => d.id === 'budget-cycle');
    assert.deepEqual(doc.data.overrides, {});
    await G.page.click('#nav-settings');
    await expectContains(G.page, '#cycle-custom-empty', 'Nessun mese personalizzato', true, 20000);
    await G.page.click('#nav-insight');
    await expectText(G.page, '#mn-name', cy27.name(curM.y, curM.m));
  });

  await step('Dati incoerenti (due telefoni quasi insieme su due mesi vicini): si ignora un inizio in modo deterministico e l’app funziona', async () => {
    const P = cy27.shift(curM.y, curM.m, -1), Q = cy27.shift(curM.y, curM.m, -2);
    const keyP = cy27.keyOf(P.y, P.m), keyQ = cy27.keyOf(Q.y, Q.m);
    const dQ = cy27.startOf(Q.y, Q.m);
    // da sole sono coerenti (Q parte 12 giorni dopo il solito, P 20 giorni prima), insieme si sovrappongono
    const ov = { [keyQ]: Dates.addDays(dQ, 12), [keyP]: Dates.addDays(dQ, 10) };
    assert.ok(createCycle(27, { [keyQ]: ov[keyQ] }).isCustom(Q.y, Q.m) && createCycle(27, { [keyP]: ov[keyP] }).isCustom(P.y, P.m));
    const cyBad = createCycle(27, ov);
    assert.ok(cyBad.isIgnored(P.y, P.m) && cyBad.isCustom(Q.y, Q.m), 'si ignora il mese più recente');
    await E.adminSet('settings', 'budget-cycle', { startDay: 27, overrides: ov });
    // su entrambi i telefoni: stesso risultato, nessun errore
    await G.page.click('#nav-settings');
    await expectContains(G.page, '#cycle-custom [data-month="' + keyP + '"] .gs', 'Non applicato: la data salvata (' + Dates.short(ov[keyP]) + ')', true, 20000);
    await expectText(G.page, '#cycle-custom [data-month="' + keyQ + '"] .gs', cyBad.text(Q.y, Q.m));
    assert.equal(await G.page.locator('#cycle-custom [data-month="' + keyP + '"] .warnv').count(), 1);
    await G.page.evaluate(() => document.getElementById('sec-cycle').scrollIntoView({ block: 'start' }));
    await noOverflow(G.page, 'impostazioni mese non applicato');
    await a11y(G.page, 'impostazioni mese non applicato');
    await shot(G.page, 'impostazioni-mese-non-applicato', { quiet: true });
    await A.page.click('#nav-insight');
    await expectText(A.page, '#mn-name', cy27.name(curM.y, curM.m));
    await expectText(A.page, '#mn-period', cy27.text(curM.y, curM.m));
    await stepMonths(A.page, cy27, curM, -1);
    await expectText(A.page, '#mn-period', cyBad.text(P.y, P.m), 20000);
    assert.equal(await A.page.locator('#mn-custom').count(), 0, 'il mese ignorato non risulta personalizzato');
    await stepMonths(A.page, cy27, P, -1);
    await expectText(A.page, '#mn-period', cyBad.text(Q.y, Q.m));
    await expectText(A.page, '#mn-custom', 'Mese personalizzato');
    await expectText(A.page, '#spent-month', eur(0));
    await A.page.click('#mn-today');
    await expectText(A.page, '#spent-month', eur(4000));
    // Giulia apre il mese ignorato: avviso chiaro e ripristino sempre possibile
    await G.page.click('#cycle-custom [data-month="' + keyP + '"]');
    await G.page.waitForSelector('#dlg-sheet[open] #ms-reset');
    await expectContains(G.page, '#ms-warn', 'non si può usare perché si sovrappone a un mese vicino');
    await expectContains(G.page, '#ms-preview', 'i periodi non cambiano');
    assert.equal(await G.page.isVisible('#ms-badge'), false);
    await noOverflow(G.page, 'mese non applicato');
    await a11y(G.page, 'mese non applicato');
    await shot(G.page, 'mese-non-applicato');
    await G.page.click('#ms-reset');
    await expectText(G.page, '#toast span', cy27.name(P.y, P.m) + ' torna a partire ' + il(cy27.startOf(P.y, P.m)) + ': vale anche per Alessandro.');
    await waitFor(async () => { const d = (await E.adminList('settings')).find(x => x.id === 'budget-cycle'); return JSON.stringify(d.data.overrides) === JSON.stringify({ [keyQ]: ov[keyQ] }); }, 'resta solo il mese applicato');
    await G.page.click('#cycle-custom [data-month="' + keyQ + '"]');
    await G.page.waitForSelector('#dlg-sheet[open] #ms-reset');
    await G.page.click('#ms-reset');
    await expectContains(G.page, '#cycle-custom-empty', 'Nessun mese personalizzato', true, 20000);
    const doc = (await E.adminList('settings')).find(d => d.id === 'budget-cycle');
    assert.deepEqual(doc.data.overrides, {});
    await G.page.click('#nav-insight');
    await expectText(G.page, '#mn-name', cy27.name(curM.y, curM.m));
    await expectText(G.page, '#family-total', eur(235000 - 4000));
  });

  await step('Eliminazione con conferma (Annulla, poi Elimina): sparisce anche da Giulia', async () => {
    await A.page.click('#nav-home');
    await A.page.locator('#home-txs .txrow', { hasText: 'Supermercato' }).click();
    await A.page.waitForSelector('#dlg-entry[open] #entry-delete');
    await A.page.click('#entry-delete');
    await A.page.waitForSelector('#dlg-alert[open]');
    await expectText(A.page, '#alert-title', 'Eliminare questa spesa?');
    await expectContains(A.page, '#dlg-alert', 'Il saldo verrà ricalcolato su tutti e due i telefoni');
    await shot(A.page, 'conferma-eliminazione');
    await A.page.click('#dlg-alert .alert-btns .btn:not(.btn-dangerfill)');
    await A.page.waitForSelector('#dlg-alert[open]', { state: 'detached' });
    assert.equal(await A.page.locator('#dlg-entry[open]').count(), 1, 'annullando resta aperta la modifica');
    assert.ok((await txs()).some(x => x.id === ids.spesa));
    await A.page.click('#entry-delete');
    await A.page.waitForSelector('#dlg-alert[open]');
    const t0 = Date.now();
    await A.page.click('#dlg-alert .btn-dangerfill');
    await expectText(A.page, '#toast span', 'Spesa eliminata');
    await expectContains(A.page, '#home-txs', 'Supermercato', false);
    await expectContains(G.page, '#ins-list', 'Supermercato', false, 20000);
    latency.push(['eliminazione (A → G)', Date.now() - t0]);
    await expectText(A.page, '#home-total', eur(155000 - 10000));
    await expectText(G.page, '#family-total', eur(235000));
    assert.ok(!(await txs()).some(x => x.id === ids.spesa));
  });

  await step('Spesa ricorrente: “Da confermare” solo nella Home del titolare, conferma con importo corretto', async () => {
    await A.page.click('#nav-settings');
    await A.page.click('#btn-new-rec');
    await A.page.waitForSelector('#dlg-sheet[open] #re-desc');
    await A.page.fill('#re-desc', 'Abbonamento palestra');
    await A.page.selectOption('#re-card', ids.intesa);
    await A.page.selectOption('#re-cat', 'svago');
    await A.page.fill('#re-amt', '29,90');
    await A.page.selectOption('#re-day', '1');
    await a11y(A.page, 'ricorrente');
    await A.page.click('#re-save');
    await expectText(A.page, '#toast span', 'Spesa ricorrente creata');
    await A.page.click('#nav-home');
    const due = A.page.locator('.due', { hasText: 'Abbonamento palestra' });
    await due.waitFor({ timeout: 15000 });
    await G.page.click('#nav-home');
    await sleep(1500);
    assert.equal(await G.page.locator('.due').count(), 0, 'la ricorrente sulla carta di Alessandro non va proposta a Giulia');
    await A.page.evaluate(() => window.scrollTo(0, 0));
    await noOverflow(A.page, 'home con ricorrente');
    await a11y(A.page, 'home');
    await shot(A.page, 'home-alessandro-da-confermare', { fullPage: true, quiet: true });
    await due.locator('input').fill('31,50');
    await due.locator('[data-fk^="due-ok:"]').click();
    await expectText(A.page, '#toast span', 'Abbonamento palestra registrata: -31,50 €');
    await waitFor(async () => (await A.page.locator('.due').count()) === 0, 'ricorrente confermata');
    await expectContains(A.page, '#home-txs', 'Abbonamento palestra');
    await expectText(A.page, '#home-total', eur(145000 - 3150));
    const rec = (await E.adminList('recurring'))[0].data;
    assert.equal(rec.amountCents, 3150);
    assert.ok(Object.values(rec.handled).some(h => h.s === 'confirmed'), JSON.stringify(rec.handled));
  });

  await step('Movimento con data vecchia (prima della finestra in diretta): saldi giusti su entrambi', async () => {
    const ws = Calc.windowStart(today);
    const oldDate = Dates.addDays(ws, -20);
    await G.page.click('#nav-insight');
    await expectText(G.page, '#family-total', eur(235000 - 3150));
    await A.page.click('#btn-add-expense');
    await A.page.waitForSelector('#dlg-entry[open]');
    await keypad(A.page, ['5', '0']);
    await A.page.click('#entry-cats .cat[data-cat="casa"]');
    await A.page.fill('#entry-note', 'Spesa di primavera');
    await A.page.fill('#entry-date', oldDate);
    await expectText(A.page, '#entry-date-text', Dates.rel(oldDate, today));
    const t0 = Date.now();
    await A.page.click('#entry-save');
    await expectText(A.page, '#toast span', 'Spesa salvata: -50,00 € su Carta Intesa');
    await expectText(A.page, '#home-total', eur(145000 - 3150 - 5000), 20000);
    await expectText(G.page, '#family-total', eur(235000 - 3150 - 5000), 20000);
    latency.push(['movimento vecchio (saldi su G)', Date.now() - t0]);
    const ledger = (await E.adminList('settings')).find(d => d.id === 'ledger');
    assert.ok(ledger && ledger.data.version >= 1, 'settings/ledger non aggiornato');
    // lo storico più vecchio si vede su richiesta (periodo “Tutto”)
    await G.page.click('#chips-period [data-period="all"]');
    const more = G.page.locator('#btn-history');
    if (await more.count()) await more.click({ timeout: 3000 }).catch(() => {});
    await expectContains(G.page, '#ins-list', 'Spesa di primavera', true, 20000);
    await G.page.click('#chips-period [data-period="month"]');
  });

  await step('Offline (Giulia): indicatore, spesa in coda, invio automatico alla riconnessione', async () => {
    await A.page.click('#nav-insight');
    await G.page.click('#nav-home');
    await expectText(G.page, '[data-sync]', 'Sincronizzato');
    setPhase('offline');
    await G.context.setOffline(true);
    await expectText(G.page, '[data-sync]', 'Offline: le modifiche si invieranno alla riconnessione');
    await G.page.click('#btn-add-expense');
    await G.page.waitForSelector('#dlg-entry[open]');
    await keypad(G.page, ['1', '2']);
    await G.page.click('#entry-cats .cat[data-cat="ristoranti"]');
    await G.page.fill('#entry-note', 'Pizza');
    await G.page.locator('#entry-note').blur();
    await G.page.click('#entry-save');
    await expectText(G.page, '#toast span', 'Spesa salvata: -12,00 € su Carta Giulia');
    await expectText(G.page, '#home-total', eur(90000 - 1200));
    await expectText(G.page, '[data-sync]', 'Offline: le modifiche si invieranno alla riconnessione (1 in attesa)');
    await noOverflow(G.page, 'offline');
    await shot(G.page, 'offline-giulia');
    await sleep(1500);
    await expectContains(A.page, '#ins-list', 'Pizza', false);
    const t0 = Date.now();
    await G.context.setOffline(false);
    await expectContains(A.page, '#ins-list', 'Pizza', true, 30000);
    latency.push(['riconnessione (G → A)', Date.now() - t0]);
    await expectText(G.page, '[data-sync]', 'Sincronizzato', 30000);
    await expectText(A.page, '#family-total', eur(235000 - 3150 - 5000 - 1200));
    setPhase('dopo-offline');
  });

  await step('PWA offline (Alessandro): l’app si riapre senza rete con i dati salvati sul telefono', async () => {
    await A.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    setPhase('offline');
    await A.context.setOffline(true);
    await A.page.reload();
    await A.page.waitForSelector('#nav-home', { timeout: 30000 });
    await A.page.click('#nav-home');
    await expectText(A.page, '#home-total', eur(145000 - 3150 - 5000), 20000);
    await expectContains(A.page, '[data-sync]', 'Offline');
    await shot(A.page, 'offline-alessandro');
    await A.context.setOffline(false);
    await expectText(A.page, '[data-sync]', 'Sincronizzato', 30000);
    setPhase('dopo-offline');
  });

  await step('Account non autorizzato (non previsto dalle regole)', async () => {
    setPhase('estraneo');
    const X = await newPhone('Estraneo');
    await X.page.goto(X.url);
    await X.page.waitForSelector('#login-email');
    await login(X, U.intruder);
    await expectText(X.page, '#main h1', 'Account non autorizzato', 20000);
    await splashGone(X.page);
    await shot(X.page, 'non-autorizzato');
    await X.page.click('#denied-logout');
    await X.page.waitForSelector('#login-email', { timeout: 20000 });
    await X.context.close();
    setPhase('dopo-estraneo');
    const settings = await E.adminList('settings');
    assert.ok(!settings.some(d => d.id === 'profile-' + U.intruder.uid));
  });

  await step('Esci (Impostazioni) e nuovo accesso: subito la Home, senza “Chi sei?”', async () => {
    await A.page.click('#nav-settings');
    await A.page.click('#btn-logout');
    await A.page.waitForSelector('#dlg-alert[open]');
    await expectText(A.page, '#alert-title', 'Uscire dall’account?');
    await A.page.click('#dlg-alert .btn-primary');
    await A.page.waitForSelector('#login-email', { timeout: 30000 });
    assert.equal(await A.page.evaluate(() => localStorage.getItem('bdc.presums.v1')), null, 'cache dei saldi non cancellata');
    await login(A, U.ale);
    await A.page.waitForSelector('#home-total', { timeout: 30000 });
    assert.equal(await A.page.locator('.pcard').count(), 0);
    await expectText(A.page, '#home-total', eur(145000 - 3150 - 5000), 20000);
    await splashGone(A.page);
    await A.page.evaluate(() => window.scrollTo(0, 0));
    await noOverflow(A.page, 'home');
    await shot(A.page, 'home-alessandro', { quiet: true });
    await G.page.click('#nav-home');
    await shot(G.page, 'home-giulia', { quiet: true });
  });

  // il tema chiaro e i suoi colori esistono solo nella Classica
  if (!SKIN) await step('Tema chiaro (preferenza del singolo telefono)', async () => {
    const modeOf = p => p.page.evaluate(() => document.documentElement.dataset.mode);
    for (const p of [A, G]) {
      await p.page.click('#nav-settings');
      await p.page.click('[data-modebtn="light"]');
      assert.equal(await modeOf(p), 'light');
      assert.equal(await p.page.getAttribute('[data-modebtn="light"]', 'aria-pressed'), 'true');
      // l'altro telefono non cambia: è una preferenza locale, non condivisa
      if (p === A) { await sleep(1500); assert.equal(await modeOf(G), 'dark', 'il tema di Giulia non deve cambiare'); }
    }
    await A.page.click('#nav-home');
    await noOverflow(A.page, 'home chiara');
    await shot(A.page, 'home-alessandro-chiaro', { quiet: true });
    await G.page.click('#nav-insight');
    await shot(G.page, 'insight-giulia-chiaro', { fullPage: true, quiet: true });
    // torna allo scuro su entrambi per i passi successivi
    for (const p of [A, G]) {
      await p.page.click('#nav-settings');
      await p.page.click('[data-modebtn="dark"]');
      assert.equal(await p.page.evaluate(() => document.documentElement.dataset.mode), 'dark');
    }
  });

  if (!SKIN) await step('Contrasto (AA) dei colori di testo nei 4 temi', async () => {
    const res = await A.page.evaluate(() => {
      const root = document.documentElement;
      const keep = { theme: root.dataset.theme, mode: root.dataset.mode };
      const hex = v => { const m = /^#([0-9a-f]{6})$/i.exec(v.trim()); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255) : null; };
      const lum = c => { const f = x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); const [r, g, b] = c.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const pairs = [['--text', '--bg-solid'], ['--muted', '--bg-solid'], ['--text', '--sheet'], ['--muted', '--sheet'], ['--accent-ink', '--bg-solid'],
        ['--accent-text', '--accent'], ['--toast-text', '--toast-bg'], ['--danger', '--bg-solid'], ['--warn', '--bg-solid'], ['--on-p', '--p-ale'], ['--on-p', '--p-giu']];
      const out = [];
      for (const theme of ['aurora', 'orchidea']) {
        for (const mode of ['dark', 'light']) {
          root.dataset.theme = theme; root.dataset.mode = mode;
          const cs = getComputedStyle(root);
          for (const [fg, bg] of pairs) {
            const a = hex(cs.getPropertyValue(fg)), b = hex(cs.getPropertyValue(bg));
            if (!a || !b) { out.push({ theme, mode, fg, bg, ratio: null }); continue; }
            out.push({ theme, mode, fg, bg, ratio: Math.round(ratio(a, b) * 100) / 100 });
          }
        }
      }
      root.dataset.theme = keep.theme; root.dataset.mode = keep.mode;
      return out;
    });
    const low = res.filter(r => r.ratio !== null && r.ratio < 4.5);
    assert.deepEqual(low, [], 'contrasto insufficiente');
  });

  await step('PWA: percorsi relativi, manifest, icone, service worker con scope /Progettini-personali/budget/', async () => {
    const base = srv.appUrl;
    const html = await (await fetch(base)).text();
    const refs = Array.from(html.matchAll(/\b(?:href|src)="([^"]+)"/g), m => m[1]);
    assert.ok(refs.length > 10);
    for (const r of refs) {
      assert.ok(!r.startsWith('/') && !/^[a-z]+:/i.test(r), 'percorso non relativo in index.html: ' + r);
      const res = await fetch(new URL(r, base));
      assert.ok(res.ok, r + ' -> ' + res.status);
      if (r.endsWith('.png')) {
        const buf = Buffer.from(await res.arrayBuffer());
        assert.equal(buf.subarray(1, 4).toString(), 'PNG', r + ' non è un PNG');
      }
    }
    const manUrl = new URL('manifest.webmanifest', base);
    const man = await (await fetch(manUrl)).json();
    assert.equal(man.name, 'Budget di Casa');
    assert.equal(man.display, 'standalone');
    assert.equal(man.start_url, './');
    assert.equal(man.scope, './');
    assert.equal(man.lang, 'it');
    assert.ok(man.icons.some(i => i.purpose === 'maskable') && man.icons.some(i => i.sizes === '512x512'));
    for (const ic of man.icons) {
      const res = await fetch(new URL(ic.src, manUrl));
      assert.ok(res.ok, ic.src);
      const buf = Buffer.from(await res.arrayBuffer());
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      assert.equal(w + 'x' + h, ic.sizes, 'dimensioni di ' + ic.src);
    }
    const sw = await A.page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return { scope: reg.scope, controlled: !!navigator.serviceWorker.controller, caches: await caches.keys() };
    });
    assert.ok(sw.scope.endsWith('/Progettini-personali/budget/'), sw.scope);
    assert.ok(sw.controlled, 'pagina non controllata dal service worker');
    assert.equal(sw.caches.length, 1);
    assert.match(sw.caches[0], /^bdc-shell-/);
    const cdp = await A.context.newCDPSession(A.page);
    const am = await cdp.send('Page.getAppManifest');
    assert.deepEqual(am.errors, [], 'errori nel manifest');
    const inst = await cdp.send('Page.getInstallabilityErrors').catch(() => ({ installabilityErrors: [] }));
    // i contesti di Playwright sono "in incognito": l'unico errore accettabile è quello
    const instErr = inst.installabilityErrors.filter(e => e.errorId !== 'in-incognito');
    assert.deepEqual(instErr, [], 'app non installabile: ' + JSON.stringify(instErr));
  });

  await step('Service worker: una nuova versione sostituisce la cache e propone “Aggiorna”', async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bdc-sw-'));
    await fs.cp(docs, tmpRoot, { recursive: true });
    srv2 = await startServer({ port: 0, root: tmpRoot });
    const P = await newPhone('Aggiornamento', srv2);
    await P.page.goto(P.url);
    await P.page.waitForSelector('#login-email');
    await P.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    assert.equal(await P.page.locator('#updbar').count(), 0, 'nessun avviso alla prima installazione');
    await P.page.reload(); // riapertura dell'app: pagina già controllata dal service worker
    await P.page.waitForSelector('#login-email');
    assert.ok(await P.page.evaluate(() => !!navigator.serviceWorker.controller));
    const before = await P.page.evaluate(() => caches.keys());
    assert.equal(before.length, 1);
    const swPath = path.join(tmpRoot, 'budget', 'sw.js');
    const src = await fs.readFile(swPath, 'utf8');
    const m = /const VERSION = "([^"]+)";/.exec(src);
    assert.ok(m, 'versione non trovata in sw.js');
    await fs.writeFile(swPath, src.replace(m[0], 'const VERSION = "' + m[1] + '-nuova";'));
    await P.page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
    await P.page.waitForSelector('#updbar', { timeout: 20000 });
    await expectContains(P.page, '#updbar', 'È disponibile una nuova versione dell’app.');
    await waitFor(async () => {
      const k = await P.page.evaluate(() => caches.keys());
      return k.length === 1 && k[0] === 'bdc-shell-' + m[1] + '-nuova';
    }, 'cache della versione precedente rimossa');
    await shot(P.page, 'aggiornamento');
    await P.page.click('#upd-reload');
    await P.page.waitForSelector('#login-email');
    await P.context.close();
  });

  /* ---------------- Importa da screenshot (screenshot finti, lettura vera sul telefono) ---------------- */
  let fake = null;
  const d0 = today, d1 = Dates.addDays(today, -1), d2 = Dates.addDays(today, -2), d3 = Dates.addDays(today, -3);
  await step('Importa da screenshot: carte “MPS Conto” e “Buddybank”, schermata iniziale accessibile', async () => {
    fake = await makeFakeScreens(browser, SHOTS, today);
    await A.page.click('#nav-home');
    await addCard(A.page, '#home-add-card', { name: 'MPS Conto', init: '0', style: 'smeraldo' });
    await addCard(A.page, '#home-add-card', { name: 'Buddybank', init: '0', style: 'notte' });
    let cards = [];
    await waitFor(async () => {
      cards = await cardsOf(A.page);
      return cards.some(c => c.name === 'MPS Conto') && cards.some(c => c.name === 'Buddybank');
    }, 'le due carte nuove sul telefono di Alessandro');
    ids.mps = cards.find(c => c.name === 'MPS Conto').id;
    ids.buddy = cards.find(c => c.name === 'Buddybank').id;
    await A.page.click('#btn-import');
    await A.page.waitForSelector('#dlg-import[open] #imp-file', { state: 'attached' });
    await expectText(A.page, '#imp-title', 'Importa da screenshot');
    await expectContains(A.page, '#dlg-import', 'non vengono inviati né salvati');
    assert.equal(await A.page.getAttribute('#imp-file', 'accept'), 'image/*');
    assert.equal(await A.page.locator('#imp-file[multiple]').count(), 1);
    await noOverflow(A.page, 'importa: inizio');
    await a11y(A.page, 'importa: inizio');
    await shot(A.page, 'importa-inizio');
  });

  await step('Importa da screenshot (Buddybank): lettura sul telefono, due screenshot uniti, correzioni, giroconto e salvataggio', async () => {
    const txBefore = (await txs()).length;
    await importShot(A.page, fake.files.buddy1);
    // indicatore di avanzamento accessibile mentre legge (la prima volta carica anche la lingua)
    await A.page.waitForSelector('#imp-progress[role="progressbar"]', { timeout: 5000 });
    await expectText(A.page, '#imp-status', /^(Preparo il lettore di testo…|Carico i dati della lingua italiana…|Sto leggendo lo screenshot…)$/);
    await expectText(A.page, '#imp-found', 'Ho trovato 5 movimenti', 90000);
    await expectContains(A.page, '#imp-card', 'Buddybank');
    await expectContains(A.page, '#imp-list', 'contabilizzare', false);
    // secondo screenshot, in parte uguale al primo: la parte in comune conta una volta
    await A.page.setInputFiles('#imp-file', fake.files.buddy2);
    await expectText(A.page, '#imp-found', 'Ho trovato 6 movimenti', 60000);
    await expectContains(A.page, '#imp-notes', 'Aggiunto 1 movimento nuovo');
    let rows = await importRows(A.page);
    assert.deepEqual(rows.map(r => [r.desc.split(' ')[0], r.amount, r.selected]), [
      ['Panificio', '-4,80 €', true], ['Libreria', '-18,45 €', true], ['Bonifico', '+250,00 €', false],
      ['Trattoria', '-32,00 €', true], ['Edicola', '-2,00 €', true], ['Ottica', '-45,00 €', true]
    ]);
    assert.ok(rowBy(rows, 'Panificio').meta.includes('Apple Pay'), rowBy(rows, 'Panificio').meta);
    assert.ok(rowBy(rows, 'Libreria').meta.includes('Online'));
    const bon = rowBy(rows, 'Bonifico');
    assert.ok(bon.info.includes('Possibile giroconto') && bon.info.includes('È un giroconto da MPS Conto?'), bon.info);
    await expectText(A.page, '#imp-count', '5 di 6 selezionati · Totale ' + eur(-10225));
    await expectText(A.page, '#imp-pend', '1 possibile giroconto da confermare');
    // correzione di un importo (tastiera con la virgola)
    const pan = rowBy(rows, 'Panificio');
    await A.page.click('#imp-row-' + pan.key + ' .imp-editbtn');
    await A.page.waitForSelector('#imp-a-' + pan.key);
    assert.equal(await A.page.getAttribute('#imp-a-' + pan.key, 'inputmode'), 'decimal');
    assert.equal(await A.page.inputValue('#imp-a-' + pan.key), '4,80');
    await A.page.fill('#imp-a-' + pan.key, '4,90');
    await A.page.locator('#imp-a-' + pan.key).blur();
    await expectContains(A.page, '#imp-row-' + pan.key + ' .imp-amt', eur(-490));
    await noOverflow(A.page, 'importa: modifica riga');
    await a11y(A.page, 'importa: modifica riga');
    await shot(A.page, 'importa-modifica');
    await A.page.click('#imp-row-' + pan.key + ' .imp-done');
    // esclusione di una riga e conferma del giroconto con un tocco
    await A.page.uncheck('#imp-ck-' + rowBy(rows, 'Edicola').key);
    await A.page.click('#imp-row-' + bon.key + ' [data-f="' + bon.key + ':yes"]');
    rows = await importRows(A.page);
    assert.deepEqual(rows.map(r => r.selected), [true, true, true, true, false, true]);
    assert.ok(rowBy(rows, 'Bonifico').meta.includes('Giroconto da MPS Conto'), rowBy(rows, 'Bonifico').meta);
    await expectText(A.page, '#imp-count', '5 di 6 selezionati · Totale ' + norm(Money.format(-490 - 1845 + 25000 - 3200 - 4500, { plus: true })));
    await expectText(A.page, '#imp-pend', '');
    await expectText(A.page, '#imp-save', 'Aggiungi 5 movimenti');
    await noOverflow(A.page, 'importa: controllo');
    await a11y(A.page, 'importa: controllo');
    await shot(A.page, 'importa-controllo');
    const t0 = Date.now();
    await A.page.click('#imp-save');
    await A.page.waitForSelector('#dlg-import[open]', { state: 'detached' });
    await expectText(A.page, '#toast span', '5 movimenti aggiunti su Buddybank');
    // Firestore: movimenti di Alessandro sulla sua carta, categorie suggerite, giroconto MPS -> Buddybank
    let all = [];
    await waitFor(async () => { all = await txs(); return all.length === txBefore + 5; }, 'cinque movimenti nuovi su Firestore');
    const mine = all.filter(t => t.cardId === ids.buddy || t.toCardId === ids.buddy);
    const by = start => { const t = mine.find(x => (x.note || '').startsWith(start)); assert.ok(t, 'movimento «' + start + '» non salvato'); return t; };
    const exp = [['Panificio', 490, d0, 'alimentari'], ['Libreria', 1845, d0, 'svago'], ['Trattoria', 3200, d1, 'ristoranti'], ['Ottica', 4500, d3, 'salute']];
    for (const [start, cents, date, cat] of exp) {
      const t = by(start);
      assert.deepEqual([t.type, t.amountCents, t.date, t.categoryId, t.cardId, t.createdBy], ['expense', cents, date, cat, ids.buddy, U.ale.uid], start);
    }
    assert.match(by('Panificio').note, / · Apple Pay$/);
    const g = mine.find(x => x.type === 'transfer');
    assert.deepEqual([g.amountCents, g.date, g.fromCardId, g.toCardId, g.createdBy], [25000, d1, ids.mps, ids.buddy, U.ale.uid]);
    assert.ok(!all.some(t => (t.note || '').startsWith('Edicola')), 'la riga esclusa non va salvata');
    // Home di Alessandro (carta Buddybank) e Insight di Giulia, in tempo reale
    await expectContains(A.page, '#home-txs-sub', 'Buddybank');
    await expectContains(A.page, '#home-txs', 'Panificio');
    await G.page.click('#nav-insight');
    await expectContains(G.page, '#ins-list', 'Panificio', true, 20000);
    latency.push(['importazione da screenshot (A → G)', Date.now() - t0]);
  });

  await step('Importa da screenshot (MPS): giroconto già registrato da Buddybank, “Disposizione” declassata a spesa, entrata da confermare', async () => {
    const txBefore = (await txs()).length;
    await importShot(A.page, fake.files.mps);
    await expectText(A.page, '#imp-found', 'Ho trovato 5 movimenti', 60000);
    await expectContains(A.page, '#imp-card', 'MPS Conto');
    let rows = await importRows(A.page);
    assert.deepEqual(rows.map(r => [r.desc.split(' ')[0], r.amount, r.selected]), [
      ['Disposizione', '-250,00 €', false], ['Pagam.', '-42,10 €', true], ['Disposizione', '-120,00 €', false],
      ['Bonifico', '+1.500,00 €', false], ['Pagam.', '-18,60 €', true]
    ]);
    assert.ok(rows[0].info.includes('Già registrato come giroconto'), rows[0].info);
    assert.ok(rows[2].info.includes('È un giroconto verso Buddybank?'), rows[2].info);
    assert.ok(rows[3].info.includes('In entrata'), rows[3].info);
    assert.ok(rows[1].meta.startsWith(Dates.rel(d1, today)), rows[1].meta);
    await A.page.click('#imp-row-' + rows[2].key + ' [data-f="' + rows[2].key + ':no"]');
    rows = await importRows(A.page);
    assert.deepEqual(rows.map(r => r.selected), [false, true, true, false, true]);
    await expectText(A.page, '#imp-count', '3 di 5 selezionati · Totale ' + eur(-4210 - 12000 - 1860));
    await noOverflow(A.page, 'importa: MPS');
    await a11y(A.page, 'importa: MPS');
    await shot(A.page, 'importa-mps');
    await A.page.click('#imp-save');
    await A.page.waitForSelector('#dlg-import[open]', { state: 'detached' });
    await expectText(A.page, '#toast span', '3 movimenti aggiunti su MPS Conto');
    let all = [];
    await waitFor(async () => { all = await txs(); return all.length === txBefore + 3; }, 'tre movimenti nuovi su Firestore');
    const disp = all.find(t => t.cardId === ids.mps && t.amountCents === 12000);
    assert.ok(disp && disp.type === 'expense' && disp.date === d2 && disp.categoryId === 'altro' && disp.note === 'Disposizione Impartita Tra…', JSON.stringify(disp));
    assert.equal(all.filter(t => t.type === 'transfer' && t.amountCents === 25000).length, 1, 'il giroconto non va contato due volte');
    assert.ok(!all.some(t => t.amountCents === 150000), 'l’entrata non selezionata non va salvata');
    await expectContains(A.page, '#home-txs-sub', 'MPS Conto');
    await expectContains(A.page, '#home-txs', 'Pagam. Mastercard/Maestro');
  });

  await step('Importa da screenshot (Buddybank a card, tema scuro): data gg.mm.aaaa sotto il nome, centesimi piccoli, card tagliate, due screenshot uniti', async () => {
    const txBefore = (await txs()).length;
    await importShot(A.page, fake.files.nuovo1);
    await expectText(A.page, '#imp-found', 'Ho trovato 6 movimenti', 90000);
    await expectContains(A.page, '#imp-card', 'Buddybank');
    await A.page.setInputFiles('#imp-file', fake.files.nuovo2);
    await expectText(A.page, '#imp-found', 'Ho trovato 10 movimenti', 90000);
    const rows = await importRows(A.page);
    // i due caffè uguali dello stesso giorno restano due; la card in comune tra i due screenshot conta una volta
    // il prelievo al bancomat è un "Possibile prelievo", fuori dalla selezione finché non si risponde
    assert.deepEqual(rows.map(r => [r.desc.split(' ')[0], r.amount, r.selected]), fake.data.cards.map(c => [c.name.split(' ')[0], norm(Money.format(c.cents, { plus: c.cents > 0 })), c.cents < 0 && !c.name.startsWith('Prelievo')]));
    const wd = rowBy(rows, 'Prelievo Atm');
    assert.ok(wd.info.includes('Possibile prelievo') && wd.info.includes('Sì, è un prelievo') && wd.info.includes('No, è una spesa'), wd.info);
    await A.page.click('#imp-row-' + wd.key + ' [data-f="' + wd.key + ':yes"]');
    const wd2 = rowBy(await importRows(A.page), 'Prelievo Atm');
    assert.ok(wd2.selected && wd2.meta.includes('Prelievo verso i Contanti di casa') && wd2.info.includes('Prelievo'), JSON.stringify(wd2));
    const d4 = Dates.addDays(today, -4);
    fake.data.cards.forEach((c, i) => assert.ok(rows[i].meta.startsWith(Dates.rel(c.date, today)), c.name + ': ' + rows[i].meta));
    assert.ok(rows[9].meta.startsWith(Dates.rel(d4, today)));
    assert.ok(rows.every(r => !r.info.includes('Controlla la data')), 'date lette dalle card, non dedotte');
    await noOverflow(A.page, 'importa: card tema scuro');
    await shot(A.page, 'importa-card-scure');
    await A.page.click('#imp-close');
    await A.page.waitForSelector('#dlg-alert[open]');
    await A.page.click('#dlg-alert .btn-primary');
    await A.page.waitForSelector('#dlg-import[open]', { state: 'detached' });
    assert.equal((await txs()).length, txBefore, 'nessun movimento salvato');
  });

  await step('Importa di nuovo lo stesso screenshot: “Già inserita” fuori dalla selezione (anche con l’importo corretto a mano)', async () => {
    const txBefore = (await txs()).length;
    await importShot(A.page, fake.files.buddy1);
    await expectText(A.page, '#imp-found', 'Ho trovato 5 movimenti', 60000);
    const rows = await importRows(A.page);
    assert.deepEqual(rows.map(r => [r.desc.split(' ')[0], r.selected]), [['Panificio', false], ['Libreria', false], ['Bonifico', false], ['Trattoria', false], ['Edicola', true]]);
    assert.ok(rowBy(rows, 'Panificio').info.includes('Forse già inserita con un altro importo (' + eur(490) + ')'), rowBy(rows, 'Panificio').info);
    assert.ok(rowBy(rows, 'Libreria').info.includes('Già inserita'));
    assert.ok(rowBy(rows, 'Bonifico').info.includes('Già registrato come giroconto'));
    await expectContains(A.page, '#imp-notes', '3 movimenti risultano già inseriti');
    await expectText(A.page, '#imp-count', '1 di 5 selezionato · Totale ' + eur(-200));
    await shot(A.page, 'importa-gia-inserite');
    // chiudere con movimenti selezionati chiede conferma
    await A.page.click('#imp-close');
    await A.page.waitForSelector('#dlg-alert[open]');
    await expectText(A.page, '#alert-title', 'Uscire senza aggiungere?');
    await A.page.click('#dlg-alert .btn-primary');
    await A.page.waitForSelector('#dlg-import[open]', { state: 'detached' });
    await sleep(800);
    assert.equal((await txs()).length, txBefore, 'nessun movimento salvato');
  });

  await step('Importa da screenshot senza rete: il lettore di testo funziona dalla cache del telefono', async () => {
    const info = await A.page.evaluate(async () => {
      const keys = await caches.keys();
      const ocr = keys.find(k => k.startsWith('bdc-ocr-'));
      const files = ocr ? (await (await caches.open(ocr)).keys()).map(r => r.url.split('/').pop()) : [];
      return { keys, files };
    });
    assert.equal(info.keys.filter(k => /^bdc-shell-/.test(k)).length, 1, JSON.stringify(info));
    for (const f of ['worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'ita.traineddata.gz']) assert.ok(info.files.includes(f), f + ' non in cache: ' + JSON.stringify(info));
    setPhase('offline');
    await A.context.setOffline(true);
    await A.page.reload();
    await A.page.waitForSelector('#home-total', { timeout: 30000 });
    await splashGone(A.page);
    await importShot(A.page, fake.files.buddy2);
    await expectText(A.page, '#imp-found', 'Ho trovato 3 movimenti', 60000);
    const rows = await importRows(A.page);
    assert.deepEqual(rows.map(r => [r.desc.split(' ')[0], r.selected]), [['Trattoria', false], ['Edicola', true], ['Ottica', false]]);
    await A.page.click('#imp-close');
    await A.page.waitForSelector('#dlg-alert[open]');
    await A.page.click('#dlg-alert .btn-primary');
    await A.page.waitForSelector('#dlg-import[open]', { state: 'detached' });
    await A.context.setOffline(false);
    setPhase('dopo-offline-importa');
  });

  /* ---------------- Prelievi e Contanti di casa (carta condivisa) ---------------- */
  const CASH = 'contanti-casa';
  const cashSlide = SLIDE.replace('[data-card]', '[data-card="' + CASH + '"]');
  const cashTxs = async () => (await txs()).filter(t => t.toCardId === CASH || t.fromCardId === CASH || t.cardId === CASH);
  const cashShown = async (p, yes) => {
    await p.page.click('#nav-home');
    await waitFor(async () => (await p.page.locator(cashSlide).count() > 0) === yes, p.name + (yes ? ': Contanti in Home' : ': Contanti NON in Home'), 20000);
  };
  const cashBal = async (p, cents) => expectText(p.page, cashSlide + (SKIN ? ' :is(.wcard-bal, .num)' : ' .wcard-bal'), eur(cents), 20000);
  const insightNow = async p => {
    await p.page.click('#nav-insight');
    await p.page.waitForSelector('#mn-name');
    if (await p.page.locator('#mn-today').count()) await p.page.click('#mn-today');
    await expectText(p.page, '#mn-name', cy27.name(curM.y, curM.m));
  };
  /** Prelievo dalla Home: dalla carta indicata, importo in euro interi. */
  const withdraw = async (p, cardId, euros, note) => {
    await p.page.click('#nav-home');
    await p.page.click('#btn-withdraw');
    await p.page.waitForSelector('#dlg-entry[open]');
    await expectText(p.page, '#entry-title', 'Nuovo prelievo');
    if (!(await textOf(p.page, '#chip-from')).includes((await cardsOf(p.page)).find(c => c.id === cardId).name)) {
      await p.page.click('#chip-from');
      await p.page.waitForSelector('#dlg-sheet2[open]');
      await p.page.click('#dlg-sheet2 .pick[data-card="' + cardId + '"]');
      await p.page.waitForSelector('#dlg-sheet2[open]', { state: 'detached' });
    }
    await keypad(p.page, euros.split(''));
    if (note) await p.page.fill('#entry-note', note);
  };
  const cashExpense = async (p, euros, cat, note) => {
    await p.page.click('#nav-home');
    await p.page.click('#btn-add-expense');
    await p.page.waitForSelector('#dlg-entry[open]');
    await p.page.click('#chip-card');
    await p.page.waitForSelector('#dlg-sheet2[open]');
    await expectContains(p.page, '#dlg-sheet2', 'Di casa (condivisi)');
    await p.page.click('#dlg-sheet2 .pick[data-card="' + CASH + '"]');
    await p.page.waitForSelector('#dlg-sheet2[open]', { state: 'detached' });
    await expectContains(p.page, '#chip-card', 'Contanti di casa');
    await keypad(p.page, euros.split(''));
    await p.page.click('#entry-cats .cat[data-cat="' + cat + '"]');
    await p.page.fill('#entry-note', note);
    await p.page.click('#entry-save');
    await p.page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
  };

  await step('Prelievo: Alessandro preleva 100 € dalla sua carta, la carta Contanti di casa compare a entrambi', async () => {
    setPhase('contanti');
    assert.equal((await E.adminList('cards')).filter(c => c.id === CASH).length, 0);
    await cashShown(A, false);
    await cashShown(G, false);
    await A.page.click('#nav-insight');
    assert.equal(await A.page.locator('#cash-box').count(), 0, 'nessun riquadro Contanti senza prelievi');
    await withdraw(A, ids.intesa, '100', 'Bancomat');
    await expectContains(A.page, '#chip-cash', 'Si crea con questo prelievo');
    await expectContains(A.page, '#wd-hint', 'condivisa con Giulia');
    await noOverflow(A.page, 'prelievo');
    await a11y(A.page, 'prelievo');
    await shot(A.page, 'prelievo');
    const homeBefore = await textOf(A.page, '#home-total');
    const t0 = Date.now();
    await A.page.click('#entry-save');
    await A.page.waitForSelector('#dlg-entry[open]', { state: 'detached', timeout: 20000 });
    await expectText(A.page, '#toast span', 'Prelievo salvato: 100,00 € da Carta Intesa ai Contanti di casa');
    await cashShown(G, true);
    latency.push(['primo prelievo (A → G)', Date.now() - t0]);
    await cashBal(G, 10000);
    await cashShown(A, true);
    await cashBal(A, 10000);
    // il totale personale di Alessandro scende (i contanti sono di casa, non suoi)
    assert.notEqual(await textOf(A.page, '#home-total'), homeBefore);
        
    assert.equal(await G.page.locator(cashSlide + ' .wcard-edit').count(), 0, 'la carta di casa non si modifica dalla Home');
    const cards = (await E.adminList('cards')).filter(c => c.id === CASH);
    assert.equal(cards.length, 1);
    assert.deepEqual([cards[0].data.shared, cards[0].data.ownerUid, cards[0].data.initialCents], [true, U.ale.uid, 0]);
    const [w] = await cashTxs();
    assert.deepEqual([w.type, w.fromCardId, w.toCardId, w.amountCents, w.createdBy], ['transfer', ids.intesa, CASH, 10000, U.ale.uid]);
    ids.prelievo = w.id;
    await G.page.click(SKIN === 'wallet' || SKIN === 'minimal' ? cashSlide + (SKIN === 'minimal' ? ' .crow-b' : '') : '#pager .pdot:nth-last-child(2)');
    await expectContains(G.page, cashSlide, 'con Alessandro');
    assert.equal(await G.page.locator(cashSlide + ' .wcard-edit').count(), 0, 'nemmeno quando è davanti');
    await expectContains(G.page, '#home-txs-sub', 'Contanti');
    await expectContains(G.page, '#home-txs', 'Prelievo da Carta Intesa');
    await noOverflow(G.page, 'home con contanti');
    await a11y(G.page, 'home con contanti');
    await shot(G.page, 'home-contanti');
  });

  let spentBefore = null;
  await step('Giulia spende 30 € in contanti: saldo 70 € su entrambi, Insight con prelevati/spesi/ancora in contanti', async () => {
    await insightNow(G);
    spentBefore = Money.parse((await textOf(G.page, '#spent-month')).replace(/[^\d,.-]/g, '').replace(/\./g, ''));
    await expectText(G.page, '#cash-withdrawn', eur(10000));
    await cashExpense(G, '30', 'ristoranti', 'Pizza in contanti');
    await expectText(G.page, '#toast span', 'Spesa salvata: -30,00 € su Contanti');
    await cashBal(G, 7000);
    await cashShown(A, true);
    await cashBal(A, 7000);
    for (const p of [A, G]) {
      await insightNow(p);
      await expectText(p.page, '#cash-withdrawn', eur(10000));
      await expectText(p.page, '#cash-spent', eur(3000));
      await expectText(p.page, '#cash-spent-giu', eur(3000));
      await expectText(p.page, '#cash-balance', eur(7000));
      // il prelievo non è una spesa, la spesa in contanti sì
      await expectText(p.page, '#spent-month', eur(spentBefore + 3000));
      await expectContains(p.page, '#ins-list', 'Pizza in contanti');
      await expectContains(p.page, '#ins-list', 'Prelievo');
    }
    const ct = (await cashTxs()).find(t => t.type === 'expense');
    assert.deepEqual([ct.cardId, ct.amountCents, ct.createdBy, ct.categoryId], [CASH, 3000, U.giu.uid, 'ristoranti']);
    // Giulia non può modificare il prelievo di Alessandro (sola lettura)
    await G.page.locator('#ins-list .txline', { hasText: 'Bancomat' }).click();
    await G.page.waitForSelector('#dlg-sheet[open] .dnote');
    await expectContains(G.page, '#dlg-sheet', 'Prelievo');
    await expectContains(G.page, '#dlg-sheet', 'solo Alessandro può modificare o eliminare questo prelievo');
    await G.page.click('#dlg-sheet .sheet-hdr .linkbtn');
    await G.page.waitForSelector('#dlg-sheet[open]', { state: 'detached' });
    await noOverflow(G.page, 'insight contanti');
    await G.page.locator('#cash-box').scrollIntoViewIfNeeded();
    await shot(G.page, 'insight-contanti');
  });

  await step('Contanti finiti (saldo 0): la carta sparisce dalla Home e dai selettori di entrambi, lo storico resta', async () => {
    await cashExpense(A, '70', 'alimentari', 'Mercato contanti');
    await cashShown(A, false);
    await cashShown(G, false);
    await G.page.click('#btn-add-expense');
    await G.page.waitForSelector('#dlg-entry[open]');
    await G.page.click('#chip-card');
    await G.page.waitForSelector('#dlg-sheet2[open]');
    assert.equal(await G.page.locator('#dlg-sheet2 .pick[data-card="' + CASH + '"]').count(), 0, 'Contanti non proposti a saldo zero');
    await G.page.click('#dlg-sheet2 .sheet-hdr .linkbtn');
    await G.page.waitForSelector('#dlg-sheet2[open]', { state: 'detached' });
    await G.page.click('#entry-cancel');
    await G.page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
    // lo storico resta: riquadro del mese (c'è stato un prelievo) con saldo 0 e movimenti in elenco
    await insightNow(G);
    await expectText(G.page, '#cash-balance', eur(0));
    await expectText(G.page, '#cash-spent', eur(10000));
    await expectText(G.page, '#cash-spent-ale', eur(7000));
    await expectContains(G.page, '#ins-list', 'Mercato contanti');
    // la spesa in contanti di Giulia si modifica ancora (anche a saldo zero) e la carta resta selezionata
    await G.page.locator('#ins-list .txline', { hasText: 'Pizza in contanti' }).click();
    await G.page.waitForSelector('#dlg-entry[open]');
    await expectText(G.page, '#entry-title', 'Modifica spesa');
    await expectContains(G.page, '#chip-card', 'Contanti di casa');
    await G.page.click('#entry-cancel');
    await G.page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
  });

  await step('Nuovo prelievo (Giulia, dalla sua carta): i Contanti ricompaiono a entrambi', async () => {
    await withdraw(G, ids.giulia, '20');
    await expectContains(G.page, '#chip-cash', 'Saldo ' + eur(0));
    await G.page.click('#entry-save');
    await G.page.waitForSelector('#dlg-entry[open]', { state: 'detached' });
    await expectText(G.page, '#toast span', 'Prelievo salvato: 20,00 € da Carta Giulia ai Contanti di casa');
    await cashShown(A, true);
    await cashBal(A, 2000);
    await cashShown(G, true);
    await cashBal(G, 2000);
    assert.equal((await E.adminList('cards')).filter(c => c.id === CASH).length, 1, 'sempre la stessa carta');
    await insightNow(A);
    await expectText(A.page, '#cash-withdrawn', eur(12000));
    await expectText(A.page, '#cash-balance', eur(2000));
  });

  await step('Primo prelievo dei due telefoni nello stesso momento: una sola carta Contanti, nessun errore', async () => {
    setPhase('contanti-insieme');
    for (const t of await cashTxs()) await E.adminDelete('transactions', t.id);
    await E.adminDelete('cards', CASH);
    await cashShown(A, false);
    await cashShown(G, false);
    await withdraw(A, ids.intesa, '60', 'Insieme A');
    await withdraw(G, ids.giulia, '40', 'Insieme G');
    await Promise.all([A.page.click('#entry-save'), G.page.click('#entry-save')]);
    for (const p of [A, G]) await p.page.waitForSelector('#dlg-entry[open]', { state: 'detached', timeout: 20000 });
    const cards = (await E.adminList('cards')).filter(c => c.id === CASH);
    assert.equal(cards.length, 1);
    assert.ok([U.ale.uid, U.giu.uid].includes(cards[0].data.ownerUid));
    let ct = [];
    await waitFor(async () => { ct = await cashTxs(); return ct.length === 2; }, 'due prelievi su Firestore');
    for (const p of [A, G]) { await cashShown(p, true); await cashBal(p, 10000); }
  });

  await step('Console senza errori e nessuna richiesta fuori da 127.0.0.1', async () => {
    assert.deepEqual(problems, [], 'messaggi in console');
    assert.deepEqual(Array.from(external), [], 'richieste esterne arrivate alla rete');
    const notCsp = Array.from(outside.values()).filter(o => !/^csp$|BLOCKED_BY_CSP|blocked:csp/i.test(String(o.failure)));
    assert.deepEqual(notCsp, [], 'richieste esterne non bloccate dalla CSP');
    if (outside.size) console.log('    (richieste verso altri host bloccate dalla CSP: ' + outside.size + ', ' + Array.from(new Set(Array.from(outside.values(), o => new URL(o.url).host))).join(', ') + ')');
  });
} catch (e) {
  failed = true;
  console.log('  ✗ errore imprevisto: ' + ((e && e.stack) || e));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (srv) await srv.close().catch(() => {});
  if (srv2) await srv2.close().catch(() => {});
  if (tmpRoot) await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
}

if (latency.length) console.log('\nTempo reale (dal salvataggio alla comparsa sull’altro telefono):\n' + latency.map(([k, v]) => '  · ' + k + ': ' + v + ' ms').join('\n'));
if (tolerated.length) console.log('\nMessaggi attesi in console (fasi offline / scritture vietate / account estraneo): ' + tolerated.length);
if (problems.length) console.log('\nMessaggi NON attesi in console:\n' + problems.map(p => '  · ' + p).join('\n'));
console.log('\n' + (failed ? 'E2E FALLITO' : 'E2E OK') + ': ' + results.length + ' passi superati. Screenshot: ' + SHOTS);
process.exit(failed ? 1 : 0);
