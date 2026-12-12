/* Screenshot FINTI per i test dell'importazione: pagine HTML con negozi e importi inventati che imitano solo
   la forma degli elenchi movimenti, fotografate con Chromium come un telefono (larghezza 390, densità 3):
   - tema chiaro: giorni senza anno, centesimi piccoli e tipo di pagamento sotto (Buddybank di prima);
     descrizione e importo con la data gg/mm/aaaa sotto (MPS);
   - tema scuro (Buddybank nuovo): card con icona, nome e sotto la data gg.mm.aaaa in grigio, importo a
     destra con i centesimi piccoli, entrate in verde con il "+"; due screenshot dello stesso elenco a
     scorrimento diverso, con card tagliate dal fondo dello schermo e dall'intestazione;
   - tema scuro "in attesa": niente icona, sottotitolo grigio ("Pagamento Cless Con Device"), data e ora
     in basso a destra ("10 Dic - 19:12", senza anno), etichetta "DA CONTABILIZZARE".
   Le date dipendono da "oggi", così i test valgono in qualsiasi giorno. */
import path from 'node:path';
import { Dates } from '../../src/core/dates.js';
import { MESI, MESI_BREVI } from '../../src/core/constants.js';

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
  // elenco nuovo (tema scuro): due caffè uguali restano due, stesso nome con importi diversi, un'entrata
  const cards = [
    { name: 'Caffè Lumière Rom...', cents: -120, date: d(0), ic: 'C' },
    { name: 'Caffè Lumière Rom...', cents: -120, date: d(0), ic: 'C' },
    { name: 'Pizzeria Sole Mar...', cents: -510, date: d(1), ic: 'P' },
    { name: 'Pizzeria Sole Mar...', cents: -290, date: d(1), ic: 'P' },
    { name: 'Paypal *Gamma Moda E...', cents: 4290, date: d(2), ic: 'G' },
    { name: 'Libri Online* Zeta Lux...', cents: -3398, date: d(2), ic: 'L' },
    { name: 'Libri Online* Zeta Lux...', cents: -3399, date: d(2), ic: 'L' },
    { name: 'Distributore Q9 Fogg...', cents: -5000, date: d(3), ic: 'D' },
    { name: 'Prelievo Atm n.4821', cents: -10000, date: d(3), ic: 'A' },
    { name: 'Farmacia Del Corso', cents: -23, date: d(4), ic: 'F' }
  ];
  // "in attesa": data e ora senza anno sotto l'importo
  const pending = [
    { name: 'Bar Centrale Sas', cents: -250, sub: 'Pagamento Cless Con Device', date: d(0), time: '09:41' },
    { name: 'Amazon Marketplace', cents: -2690, sub: 'Pagamento Ecommerce T', date: d(1), time: '19:12' },
    { name: 'Supermercato Giglio', cents: -4835, sub: 'Pagamento Cless Con Device', date: d(2), time: '08:05' }
  ];
  return { buddy1, buddy2, mps, cards, pending };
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

// tema scuro: card dello stesso colore dello sfondo, con il bordo chiaro sottile (come nell'app)
const DARK_HEAD = '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><style>' +
  'body{margin:0;background:#121212;color:#F2F2F7;font-family:"DejaVu Sans","Liberation Sans",Arial,sans-serif}' +
  '.hdr{position:sticky;top:0;z-index:2;background:#121212;border-bottom:1px solid #4A4A4E}' +
  '.sb{display:flex;justify-content:space-between;padding:14px 28px 4px;font-size:15px}.sig i{display:inline-block;width:4px;height:10px;margin-left:2px;background:#F2F2F7}' +
  'h1{margin:8px 20px 12px;font-size:26px}' +
  '.list{padding:14px 0 420px}' +
  '.amt{white-space:nowrap;font-weight:700;color:#F2F2F7}.amt.in{color:#30D158}.i{font-size:19px}.d{font-size:12px}.e{font-size:15px;margin-left:3px}';
/** "-1,20 €" con i centesimi piccoli: <b>-1</b><small>,20</small> € */
const darkAmount = cents => {
  const a = euroParts(cents);
  return '<span class="amt' + (cents > 0 ? ' in' : '') + '"><span class="i">' + esc(a.int) + '</span><span class="d">,' + a.dec + '</span><span class="e">€</span></span>';
};

function cardsHtml(cards) {
  const dot = iso => { const p = Dates.parts(iso); return String(p.d).padStart(2, '0') + '.' + String(p.m).padStart(2, '0') + '.' + p.y; };
  const rows = cards.map((c, i) => '<div class="card" id="c' + i + '"><div class="ic">' + esc(c.ic) + '</div><div class="main"><div class="top"><span class="name">' + esc(c.name) +
    '</span>' + darkAmount(c.cents) + '</div><div class="date">' + dot(c.date) + '</div></div></div>').join('');
  return DARK_HEAD +
    '.card{display:flex;align-items:center;gap:14px;margin:0 12px 10px;padding:16px 14px;border:1px solid #C2CDDD;border-left:3px solid #E548A5;border-radius:14px}' +
    '.ic{width:44px;height:44px;border-radius:22px;background:#2C2C2E;color:#AEAEB2;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;flex:none}' +
    '.main{flex:1;min-width:0}.top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}' +
    '.name{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden}.date{font-size:13px;color:#8E8E93;margin-top:6px}' +
    '</style></head><body><div class="hdr">' + STATUS + '<h1>Movimenti</h1></div><div class="list">' + rows + '</div></body></html>';
}

function pendingHtml(rows) {
  const when = (iso, time) => { const p = Dates.parts(iso); return p.d + ' ' + Dates.cap(MESI_BREVI[p.m - 1]) + ' - ' + time; };
  const r = rows.map(x => '<div class="card"><div class="top"><span class="name">' + esc(x.name) + '</span>' + darkAmount(x.cents) + '</div>' +
    '<div class="sub">' + esc(x.sub) + '</div><div class="bot"><span class="badge">DA CONTABILIZZARE</span><span class="when">' + esc(when(x.date, x.time)) + '</span></div></div>').join('');
  return DARK_HEAD +
    '.sec{margin:6px 20px 12px;font-size:15px;font-weight:700;color:#AEAEB2}body{background:#222222}.hdr{background:#222222}' +
    '.card{margin:0 12px 12px;padding:16px 16px 14px;border:1px solid #C6C9DA;border-radius:14px}' +
    '.top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.name{font-size:16px;font-weight:600;white-space:nowrap}' +
    '.sub{font-size:13px;color:#8E8E93;margin-top:6px}.bot{display:flex;justify-content:space-between;align-items:center;margin-top:12px}' +
    '.badge{font-size:11px;font-weight:700;letter-spacing:.4px;color:#FFB340;background:#3A2A10;border-radius:6px;padding:3px 7px}.when{font-size:13px;color:#8E8E93}' +
    '</style></head><body><div class="hdr">' + STATUS + '<h1>Movimenti</h1></div><div class="list"><div class="sec">In attesa</div>' + r + '</div></body></html>';
}

/**
 * Crea i PNG nella cartella indicata e restituisce i percorsi { buddy1, buddy2, mps, nuovo1, nuovo2, attesa }
 * e i dati usati. nuovo1: le prime card, l'ultima tagliata dal fondo dello schermo; nuovo2: l'elenco fatto
 * scorrere, con una card tagliata a metà del nome dall'intestazione e una card in comune con nuovo1.
 */
export async function makeFakeScreens(browser, dir, today) {
  const data = fakeData(today);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'light' });
  const page = await ctx.newPage();
  const out = {};
  const pages = { buddy1: buddyHtml(data.buddy1), buddy2: buddyHtml(data.buddy2), mps: mpsHtml(data.mps), attesa: pendingHtml(data.pending) };
  for (const [name, html] of Object.entries(pages)) {
    await page.setContent(html);
    out[name] = path.join(dir, 'finto-' + name + '.png');
    await page.screenshot({ path: out[name] });
  }
  // elenco nuovo: posizione di una card (in px CSS della pagina)
  await page.setContent(cardsHtml(data.cards));
  const box = i => page.evaluate(k => { const el = document.querySelector('#c' + k + ' .name').getBoundingClientRect(); return { mid: el.top + window.scrollY + el.height / 2, top: document.querySelector('#c' + k).getBoundingClientRect().top + window.scrollY }; }, i);
  const head = await page.evaluate(() => document.querySelector('.hdr').getBoundingClientRect().height);
  // nuovo1: card 0-5 intere, la 6 tagliata a metà del nome dal fondo dello schermo
  await page.setViewportSize({ width: 390, height: Math.round((await box(6)).mid) });
  out.nuovo1 = path.join(dir, 'finto-nuovo1.png');
  await page.screenshot({ path: out.nuovo1 });
  // nuovo2: l'intestazione copre la card 4 a metà del nome; la 5 è in comune con nuovo1
  await page.setViewportSize({ width: 390, height: 844 });
  const y = (await box(4)).mid - head;
  await page.evaluate(v => window.scrollTo(0, v), y);
  out.nuovo2 = path.join(dir, 'finto-nuovo2.png');
  await page.screenshot({ path: out.nuovo2 });
  await ctx.close();
  return { files: out, data };
}
