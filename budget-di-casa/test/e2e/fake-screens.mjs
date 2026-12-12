/* Screenshot FINTI per i test dell'importazione: pagine HTML con negozi e importi inventati che imitano solo
   la forma dei due elenchi movimenti (giorni senza anno, centesimi piccoli e tipo di pagamento sotto;
   descrizione e importo con la data gg/mm/aaaa sotto), fotografate con Chromium come un telefono
   (larghezza 390, densità 3). Le date dipendono da "oggi", così i test valgono in qualsiasi giorno. */
import path from 'node:path';
import { Dates } from '../../src/core/dates.js';
import { MESI } from '../../src/core/constants.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** -1845 -> { int: '-18', dec: '45' } · 150000 -> { int: '+1.500', dec: '00' } */
const euroParts = cents => {
  const a = Math.abs(cents);
  return { int: (cents < 0 ? '-' : '+') + String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'), dec: String(a % 100).padStart(2, '0') };
};

/** Movimenti dei due screenshot "Buddybank" e di quello "MPS" (testi già troncati come nelle app). */
export function fakeData(today) {
  const d = n => Dates.addDays(today, -n);
  const buddy1 = [
    { day: d(0), rows: [
      { name: 'Panificio Stella Pol...', cents: -480, type: 'Apple Pay - Pagamento Nfc' },
      { name: 'Libreria Kappa Onl...', cents: -1845, type: 'Pagamento E-Commerce', pending: true }] },
    { day: d(1), rows: [
      { name: 'Bonifico Da Mps Conto', cents: 25000, type: 'Bonifico in entrata' },
      { name: 'Trattoria Il Ponte Vec...', cents: -3200, type: 'Apple Pay - Pagamento Nfc' },
      { name: 'Edicola Centrale', cents: -200, type: 'Apple Pay - Pagamento Nfc' }] }
  ];
  const buddy2 = [
    { day: d(1), rows: buddy1[1].rows.slice(1) },
    { day: d(3), rows: [{ name: 'Ottica Lince Srl', cents: -4500, type: 'Pagamento Pos' }] }
  ];
  const mps = [
    { date: d(1), desc: 'Disposizione Impartita Tra...', cents: -25000 },
    { date: d(1), desc: 'Pagam. Mastercard/Maestro', cents: -4210 },
    { date: d(2), desc: 'Disposizione Impartita Tra...', cents: -12000 },
    { date: d(3), desc: 'Bonifico A Vostro Favore', cents: 150000 },
    { date: d(4), desc: 'Pagam. Mastercard/Maestro', cents: -1860 }
  ];
  return { buddy1, buddy2, mps };
}

const STATUS = '<div class="sb"><b>9:41</b><span class="sig"><i></i><i></i><i></i><i></i></span></div>';

function buddyHtml(days) {
  const dayTitle = iso => { const p = Dates.parts(iso); return p.d + ' ' + Dates.cap(MESI[p.m - 1]); };
  const rows = days.map(g => '<div class="day">' + esc(dayTitle(g.day)) + '</div>' + g.rows.map(r => {
    const a = euroParts(r.cents);
    return '<div class="row"><div class="ic"><div class="dot"></div></div><div class="main"><div class="top"><span class="name">' + esc(r.name) + '</span>' +
      '<span class="amt' + (r.cents > 0 ? ' in' : '') + '"><span class="i">' + esc(a.int) + '</span><span class="d">' + a.dec + '</span><span class="e">€</span></span></div>' +
      '<div class="type">' + esc(r.type) + '</div>' + (r.pending ? '<div class="pend">Da contabilizzare</div>' : '') + '</div></div>';
  }).join('')).join('');
  return '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><style>' +
    'body{margin:0;background:#F4F6FA;color:#15171C;font-family:"DejaVu Sans","Liberation Sans",Arial,sans-serif}' +
    '.sb{display:flex;justify-content:space-between;padding:14px 28px 4px;font-size:15px}.sig i{display:inline-block;width:4px;height:10px;margin-left:2px;background:#15171C}' +
    'h1{margin:10px 20px 2px;font-size:28px}.bal{margin:0 20px 10px;color:#5A6070;font-size:14px}' +
    '.day{padding:16px 20px 6px;font-size:15px;font-weight:700;color:#3A3F4B}' +
    '.row{display:flex;align-items:flex-start;gap:14px;margin:0 12px 8px;padding:12px;background:#FFFFFF;border-radius:16px}' +
    '.ic{width:40px;height:40px;border-radius:20px;background:#DCE6FF;display:flex;align-items:center;justify-content:center;flex:none}' +
    '.dot{width:14px;height:14px;border-radius:4px;background:#5B7BD5}' +
    '.main{flex:1;min-width:0}.top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}' +
    '.name{font-size:16px;font-weight:700;white-space:nowrap}.type{font-size:13px;color:#5A6070;margin-top:4px}' +
    '.pend{display:inline-block;margin-top:5px;font-size:12px;color:#7A5200;background:#FFF1C9;border-radius:6px;padding:2px 7px}' +
    '.amt{white-space:nowrap;font-weight:700;color:#15171C}.amt.in{color:#0B7A43}.i{font-size:19px}.d{font-size:12px;margin-left:3px}.e{font-size:15px;margin-left:3px}' +
    '</style></head><body>' + STATUS + '<h1>Movimenti</h1><p class="bal">Saldo disponibile 1.234,56 €</p>' + rows + '</body></html>';
}

function mpsHtml(rows) {
  const r = rows.map(x => {
    const a = euroParts(x.cents);
    return '<div class="r"><div class="top"><span class="desc">' + esc(x.desc) + '</span><span class="amt' + (x.cents > 0 ? ' in' : '') + '">' + esc(a.int + ',' + a.dec) + ' €</span></div>' +
      '<div class="date">' + Dates.ddmmyyyy(x.date) + '</div></div>';
  }).join('');
  return '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><style>' +
    'body{margin:0;background:#FFFFFF;color:#1B1B1B;font-family:"Liberation Sans","DejaVu Sans",Arial,sans-serif}' +
    '.sb{display:flex;justify-content:space-between;padding:14px 28px 4px;font-size:15px}.sig i{display:inline-block;width:4px;height:10px;margin-left:2px;background:#1B1B1B}' +
    '.hd{margin:8px 0 0;padding:14px 20px;background:#F1F4F2;border-bottom:1px solid #DDE3DF}.hd h1{margin:0;font-size:22px}.hd p{margin:4px 0 0;font-size:14px;color:#4E5652}' +
    '.r{padding:14px 20px;border-bottom:1px solid #E6E9E7}.top{display:flex;justify-content:space-between;gap:12px}' +
    '.desc{font-size:16px;font-weight:700;white-space:nowrap}.amt{font-size:16px;font-weight:700;white-space:nowrap}.amt.in{color:#0B6B3A}' +
    '.date{font-size:14px;color:#4E5652;margin-top:6px}' +
    '</style></head><body>' + STATUS + '<div class="hd"><h1>Conto corrente</h1><p>Saldo contabile 2.345,67 €</p></div>' + r + '</body></html>';
}

/** Crea i PNG nella cartella indicata e restituisce { buddy1, buddy2, mps } (percorsi) e i dati usati. */
export async function makeFakeScreens(browser, dir, today) {
  const data = fakeData(today);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'light' });
  const page = await ctx.newPage();
  const out = {};
  const pages = { buddy1: buddyHtml(data.buddy1), buddy2: buddyHtml(data.buddy2), mps: mpsHtml(data.mps) };
  for (const [name, html] of Object.entries(pages)) {
    await page.setContent(html);
    out[name] = path.join(dir, 'finto-' + name + '.png');
    await page.screenshot({ path: out[name] });
  }
  await ctx.close();
  return { files: out, data };
}
