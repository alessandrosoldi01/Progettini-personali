/* Importazione da screenshot: lettura del testo OCR (core/ocr-parse.js), controllo prima del salvataggio
   (core/import-review.js) e scrittura in blocchi (core/batch.js).
   Tutti i testi sono INVENTATI: riproducono solo la forma e gli errori tipici dell'OCR sugli elenchi reali. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAmount, parseLines, classifyLine, parseDayHeader, findNumericDate, monthOf, deduceYear,
  linesFromWords, wordsFromTsv, mergeRows, descSim, cleanDesc, stripNoise, methodLabel, detectFormat, parsePage
} from '../../src/core/ocr-parse.js';
import { ImportReview, composeNote, safeText, tokensOf } from '../../src/core/import-review.js';
import { planBatches } from '../../src/core/batch.js';
import { Calc } from '../../src/core/calc.js';
import { baseState, E, I, T, UID_A, UID_G } from './fixtures.mjs';

const TODAY = '2026-12-12';
const amount = s => { const a = parseAmount(s); return a ? a.sign * a.cents : null; };
const rowsOf = (text, today) => parseLines(text.split('\n'), { today: today || TODAY });

/* ---------------- Importi ---------------- */
test('importi: formati puliti, segni diversi, migliaia', () => {
  assert.equal(amount('Disposizione Impartita Tra... -250,00 €'), -25000);
  assert.equal(amount('Pagam. Mastercard/Maestro -42,10 €'), -4210);
  assert.equal(amount('Bonifico a vostro favore +1.000,00 €'), 100000);
  assert.equal(amount('Rimborso −9,99 €'), -999, 'meno tipografico');
  assert.equal(amount('Ricarica – 15,00 €'), -1500, 'trattino medio staccato');
  assert.equal(amount('Pagamento —12,30 €'), -1230, 'lineetta');
  assert.equal(amount('Spesa -12,50 EUR'), -1250);
  assert.equal(amount('Spesa -12,50€ >'), -1250, 'freccia dopo l’importo');
  assert.equal(parseAmount('Prelievo 250,00').cents, 25000, 'senza segno né valuta ma con la virgola');
  assert.equal(parseAmount('Prelievo 250,00').sign, 0, 'segno assente: lo decide chi legge la riga');
});

test('importi: errori tipici dell’OCR (virgola persa o letta come spazio/o, meno come _, 0 come o)', () => {
  // centesimi piccoli staccati da uno spazio
  assert.equal(amount('Libreria* Q7tWx2kz4 Mil... -18 45€'), -1845);
  const a = parseAmount('Libreria* Q7tWx2kz4 Mil... -18 45€');
  assert.ok(a.flags.spaceSep && !a.flags.letters);
  // meno letto come "_" e attaccato ai puntini della descrizione troncata
  const b = parseAmount('Forno Santa Rita Torin..._4 50 €');
  assert.equal(b.sign * b.cents, -450);
  assert.equal('Forno Santa Rita Torin..._4 50 €'.slice(0, b.start), 'Forno Santa Rita Torin...');
  // virgola letta come "o": 6,85 (da controllare)
  const c = parseAmount('Bimbi Felici Pisa Ita12345ita -6o85€');
  assert.equal(c.sign * c.cents, -685);
  assert.ok(c.flags.oddSep);
  // 0 letto come O, 1 letto come l
  assert.equal(amount('Pizzeria -1O,00 €'), -1000);
  assert.ok(parseAmount('Pizzeria -1O,00 €').flags.letters);
  assert.equal(amount('Bar -l2,00 €'), -1200);
  assert.equal(parseAmount('Trattoria 12,5O').cents, 1250);
  // separatore del tutto assente: le ultime due cifre sono i centesimi (da controllare)
  const d = parseAmount('Edicola -799€');
  assert.equal(d.sign * d.cents, -799);
  assert.ok(d.flags.noSep);
  // € letto come "=" o come "E"
  assert.equal(amount('Gelateria -3 50 ='), -350);
  assert.equal(amount('Gelateria -3,50E'), -350);
});

test('importi: niente falsi positivi (orari, date, percentuali, numeri nella descrizione)', () => {
  assert.equal(parseAmount('10:41'), null);
  assert.equal(parseAmount('11/12/2026'), null);
  assert.equal(parseAmount('Cashback 2,00%'), null);
  assert.equal(parseAmount('11 Dicembre'), null);
  assert.equal(parseAmount('Apple Pay - Pagamento Nfc'), null);
  assert.equal(parseAmount('Via Roma 15'), null, 'un numero senza virgola né valuta non è un importo');
  // il trattino dentro un codice non è un segno; l'importo resta quello in fondo
  const v = parseAmount('Volo AZ-1234 12,50');
  assert.equal(v.cents, 1250);
  assert.equal(v.sign, 0);
  assert.equal('Volo AZ-1234 12,50'.slice(0, v.start).trim(), 'Volo AZ-1234');
  // un numero nella descrizione non entra nell'importo
  const r = parseAmount('Rata 2 di 12 -45 00 €');
  assert.equal(r.sign * r.cents, -4500);
  assert.equal('Rata 2 di 12 -45 00 €'.slice(0, r.start).trim(), 'Rata 2 di 12');
  assert.equal(parseAmount('Totale -1.234.567,00 €'), null, 'oltre il massimo consentito');
});

/* ---------------- Date ---------------- */
test('date: gg/mm/aaaa con lettere al posto delle cifre, mesi abbreviati o letti male', () => {
  assert.equal(findNumericDate('11/12/2026').iso, '2026-12-11');
  assert.equal(findNumericDate('O9/12/2O26').iso, '2026-12-09');
  assert.equal(findNumericDate('l1.12.26').iso, '2026-12-11');
  assert.equal(findNumericDate('31/02/2026'), null);
  assert.equal(monthOf('Dicembre'), 12);
  assert.equal(monthOf('dic'), 12);
  assert.equal(monthOf('Dicernbre'), 12, '"rn" letto al posto di "m"');
  assert.equal(monthOf('Gennalo'), 1);
  assert.equal(monthOf('sett'), 9);
  assert.equal(monthOf('mar'), 3);
  assert.equal(monthOf('ok'), 0);
});

test('date: intestazioni dei giorni senza anno, oggi/ieri, giorno della settimana', () => {
  assert.deepEqual(parseDayHeader('11 Dicembre', TODAY), { date: '2026-12-11', explicitYear: false });
  assert.equal(parseDayHeader('Giovedì 10 dic', TODAY).date, '2026-12-10');
  assert.equal(parseDayHeader('Oggi', TODAY).date, TODAY);
  assert.equal(parseDayHeader('Ieri', TODAY).date, '2026-12-11');
  assert.equal(parseDayHeader('3 marzo 2025', TODAY).date, '2025-03-03');
  assert.equal(parseDayHeader('13 Dicembre', TODAY).date, '2025-12-13', 'mai nel futuro: anno prima');
  assert.equal(parseDayHeader('Amazon 12', TODAY), null);
  assert.equal(deduceYear(29, 2, '2027-03-01'), '2024-02-29', '29 febbraio: l’ultimo anno bisestile');
});

test('anno dedotto a cavallo di capodanno (e date in ordine dal più recente)', () => {
  const r = rowsOf(['2 Gennaio', 'Panificio Centrale -3 20€', 'Apple Pay - Pagamento Nfc', '31 Dicembre', 'Enoteca Vino Buono -24 90€', 'Pagamento E-Commerce', '29 Dicembre', 'Cartoleria Arcobaleno -6 50€'].join('\n'), '2027-01-03');
  assert.equal(r.format, 'buddy');
  assert.deepEqual(r.rows.map(x => x.date), ['2027-01-02', '2026-12-31', '2026-12-29']);
  assert.ok(r.rows.every(x => !x.dateCheck));
});

/* ---------------- Righe e movimenti ---------------- */
const BUDDY_NOISY = [
  '12 Dicembre',
  'o Libreria* Q7tWx2kz4 Mil... -18 45€',
  'oo Pagamento E-Commerce',
  '11 Dicembre',
  '@î Forno Santa Rita Torin..._4 50 €',
  'Apple Pay - Pagamento Nfc',
  'Da contabilizzare',
  '= Bimbi Felici Pisa Ita12345ita -6o85€',
  'cio Apple Pay - Pagamento Nfc'
].join('\n');

test('Buddybank: intestazioni, importi senza virgola, rumore delle icone, tipo di pagamento come nota', () => {
  const r = rowsOf(BUDDY_NOISY);
  assert.equal(r.format, 'buddy');
  assert.equal(r.pending, 1);
  assert.deepEqual(r.rows.map(x => [x.date, x.desc, x.signed, x.method]), [
    ['2026-12-12', 'Libreria* Q7tWx2kz4 Mil…', -1845, 'Online'],
    ['2026-12-11', 'Forno Santa Rita Torin…', -450, 'Apple Pay'],
    ['2026-12-11', 'Bimbi Felici Pisa Ita12345ita', -685, 'Apple Pay']
  ]);
  assert.deepEqual(r.rows.map(x => x.amountCheck), [false, false, true], 'solo la “o” al posto della virgola è da controllare');
  assert.ok(r.rows.every(x => !x.dateCheck && !x.signCheck));
});

test('Buddybank: importo centrato tra nome e tipo di pagamento (letto sulla riga del tipo)', () => {
  const r = rowsOf(['12 Dicembre', 'Panificio Stella Pol...', 'e Apple Pay - Pagamento Nfc -4 80 €', 'Libreria Kappa Onl...', '@ Pagamento E-Commerce -18 45€',
    'Da contabilizzare', '11 Dicembre', 'Edicola Centrale', 'e -2 00€', 'Apple Pay - Pagamento Nfc'].join('\n'));
  assert.deepEqual(r.rows.map(x => [x.date, x.desc, x.signed, x.method]), [
    ['2026-12-12', 'Panificio Stella Pol…', -480, 'Apple Pay'],
    ['2026-12-12', 'Libreria Kappa Onl…', -1845, 'Online'],
    ['2026-12-11', 'Edicola Centrale', -200, 'Apple Pay']
  ]);
  // senza intestazioni dei giorni (MPS) una descrizione come "Pagam. Mastercard" resta quella
  const m = rowsOf(['Ultimi movimenti', 'Pagam. Mastercard/Maestro -35,00 €', '10/12/2026'].join('\n'));
  assert.equal(m.rows[0].desc, 'Pagam. Mastercard/Maestro');
});

test('Buddybank a card: importi senza virgola (sempre due decimali), meno perso o letto come punto, lettere al posto delle cifre', () => {
  const ex = [
    ['Caffè Aurora Rom... -49 19 €', -4919], ['Bar Lumière -796 €', -796], ['Edicola Nord -120 €', -120],
    ['Forno Sole -0O23 €', -23], ['Giochi Online Nld... -1lo98 €', -198], ['Parcheggio Srl -O. 50 €', -50],
    ['Pizzeria Mare Ita... .5 10 €', -510], ['Libri* Zeta... .42 07€', -4207], ['Prelievo Atm n.4821 -100.00 e', -10000],
    ['Paypal *Gamma Moda +42 9% €', 4290]
  ];
  for (const [s, v] of ex) assert.equal(amount(s), v, s);
  assert.equal('Parcheggio Srl -O. 50 €'.slice(0, parseAmount('Parcheggio Srl -O. 50 €').start), 'Parcheggio Srl ', 'il meno resta fuori dalla descrizione');
  // senza segno: solo l'importo, il segno lo decide chi legge la riga
  for (const [s, v] of [['Panino Express 190 €', 190], ['Paypal *Gamma Moda 42 90 €', 4290], ['Distributore Q9 50 00 €', 5000]]) {
    const a = parseAmount(s);
    assert.deepEqual([a.sign, a.cents], [0, v], s);
  }
  // una "l" da sola tra le cifre resta un 1 (niente separatori inventati)
  assert.equal(amount('Bar -l2,00 €'), -1200);
  assert.equal(amount('Ottica -1l50 €'), -1150);
});

// elenco a card (tema scuro): data gg.mm.aaaa sotto il nome, icona letta come lettere, centesimi piccoli
const BUDDY_CARDS = ['17:11 «all 2 E', 'um ..).).).',
  'ju Caffè Aurora Rom... -49 19 €', 'oo 30.11.2026',
  '= Distributore Q9 Fogg... 50 00 €', '7 30.11.2026',
  '6) Bar Lumière Ita7110... -796 €', '29.11.2026',
  '@î Giochi Online Nld... -1lo98 €', '29.11.2026',
  'D Pizzeria Mare Ita711... .5 10 €', 'A 26.11.2026',
  '6) Parcheggio Centro Srl -O. 50 €', '25.11.2026',
  'E Paypal *Gamma Moda E... +42 9% €', '24.11.2026',
  'Prelievo Atm n.4821 -100.00 e', '27.11.2026'].join('\n');

test('Buddybank a card: data gg.mm.aaaa sotto il nome agganciata alla card giusta, formato riconosciuto', () => {
  const r = rowsOf(BUDDY_CARDS);
  assert.equal(r.format, 'buddy');
  assert.deepEqual(r.rows.map(x => [x.date, x.signed]), [
    ['2026-11-30', -4919], ['2026-11-30', -5000], ['2026-11-29', -796], ['2026-11-29', -198],
    ['2026-11-26', -510], ['2026-11-25', -50], ['2026-11-24', 4290], ['2026-11-27', -10000]
  ]);
  assert.ok(r.rows.every(x => x.dateFrom === 'line' && !x.dateCheck), 'date lette dalla card, non dedotte');
  assert.equal(r.rows[0].desc, 'Caffè Aurora Rom…');
  assert.equal(r.rows[5].desc, 'Parcheggio Centro Srl');
  // senza segno: uscita da controllare; "-796 €" è sicuro (due decimali sempre), "-1lo98" no
  assert.deepEqual(r.rows.map(x => x.reasons.includes('sign')), [false, true, false, false, false, false, false, false]);
  assert.deepEqual(r.rows.map(x => x.amountCheck), [false, false, false, true, false, true, false, false]);
  // l'entrata col "+" resta un'entrata
  assert.equal(r.rows[6].sign, 1);
  // gli stessi testi con le date gg/mm/aaaa restano MPS
  assert.equal(rowsOf('Pagam. Mastercard/Maestro -35,00 €\n10/12/2026\nDisposizione Impartita Tra... -250,00 €\n09/12/2026').format, 'mps');
});

test('card con le fasce dello screenshot: data alla card giusta, importo riletto ingrandito, colore del segno', () => {
  const W = 1170;
  const word = (text, left, top, h) => ({ text, conf: 90, left, top, width: text.length * 22, height: h || 40 });
  // tre card (fasce); l'importo della seconda letto male nella pagina intera, riletto bene ingrandito
  const lines = linesFromWords([
    word('Caffè', 150, 120), word('Aurora', 290, 120), word('-1', 900, 115, 50), word('20', 960, 125, 30), word('€', 1020, 120),
    word('30.11.2026', 150, 180, 30),
    word('Pizzeria', 150, 320), word('Mare', 350, 320), word('5lo1', 900, 315, 50), word('€', 1020, 320),
    word('29.11.2026', 150, 380, 30),
    word('Paypal', 150, 520), word('*Gamma', 300, 520), word('+42', 880, 515, 50), word('90', 960, 525, 30), word('€', 1020, 520),
    word('28.11.2026', 150, 580, 30)
  ]);
  const bands = [
    { top: 90, bottom: 250, left: 30, right: 1140, ink: 0.06, color: 'neutral', reads: [{ text: '-1,20€', conf: 90 }, { text: '-1,20€', conf: 88 }] },
    { top: 290, bottom: 450, left: 30, right: 1140, ink: 0.06, color: 'neutral', reads: [{ text: '-5,10€', conf: 91 }, { text: '-5,10€', conf: 90 }] },
    { top: 490, bottom: 650, left: 30, right: 1140, ink: 0.06, color: 'green', reads: [{ text: '+42,90€', conf: 92 }] }
  ];
  const p = parsePage({ lines, bands, width: W }, { today: TODAY });
  assert.equal(p.format, 'buddy');
  assert.deepEqual(p.rows.map(x => [x.date, x.desc, x.signed, x.amountCheck]), [
    ['2026-11-30', 'Caffè Aurora', -120, false],
    ['2026-11-29', 'Pizzeria Mare', -510, false],
    ['2026-11-28', 'Paypal *Gamma', 4290, false]
  ]);
  assert.deepEqual([p.cards, p.unread, p.cut], [3, 0, 0]);
  // la stessa pagina senza fasce: le date restano alle righe giuste
  assert.deepEqual(parseLines(lines, { today: TODAY }).rows.map(x => x.date), ['2026-11-30', '2026-11-29', '2026-11-28']);
});

test('“Da contabilizzare” (e simili) non sporca descrizione e importo e non crea righe', () => {
  const r = rowsOf(['11 Dicembre', 'Farmacia Del Corso Da contabilizzare -12 40€', 'In attesa', 'Apple Pay - Pagamento Nfc', 'Movimento in lavorazione', 'Ottica Belvedere -80 00€'].join('\n'));
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].desc, 'Farmacia Del Corso');
  assert.equal(r.rows[0].signed, -1240);
  assert.equal(r.rows[0].method, 'Apple Pay');
  assert.equal(r.pending, 2);
  assert.equal(classifyLine('Da contabilizzare', TODAY).kind, 'pending');
  assert.equal(classifyLine('11/12/2026 Da contabilizzare', TODAY).kind, 'date');
});

const MPS = [
  'Disposizione Impartita Tra... -250,00 €',
  '11/12/2026',
  'Pagam. Mastercard/Maestro -42,10 €',
  'Da contabilizzare',
  '10/12/2026',
  'Bonifico A Vostro Favore +120,00 €',
  'O9/12/2O26',
  'Pagam. Mastercard/Maestro -18,60 €'
].join('\n');

test('MPS: data sotto la descrizione, entrate col +, riga tagliata in fondo (data da controllare)', () => {
  const r = rowsOf(MPS);
  assert.equal(r.format, 'mps');
  assert.deepEqual(r.rows.map(x => [x.date, x.desc, x.signed]), [
    ['2026-12-11', 'Disposizione Impartita Tra…', -25000],
    ['2026-12-10', 'Pagam. Mastercard/Maestro', -4210],
    ['2026-12-09', 'Bonifico A Vostro Favore', 12000],
    ['2026-12-09', 'Pagam. Mastercard/Maestro', -1860]
  ]);
  assert.deepEqual(r.rows.map(x => x.dateCheck), [false, false, false, true]);
  assert.ok(r.rows.every(x => !x.amountCheck));
});

test('screenshot intero: barra di stato, saldi e menu non diventano movimenti', () => {
  const r = rowsOf(['10:41', 'Movimenti', 'Saldo disponibile 1.234,56 €', 'Cerca', MPS, 'Home Carte Pagamenti Profilo'].join('\n'));
  assert.equal(r.rows.length, 4);
  assert.equal(r.rows[0].signed, -25000);
});

test('altri elenchi: data prima dei movimenti, segno mancante dedotto (e segnalato)', () => {
  const r = rowsOf(['05/12/2026', 'Supermercato Girasole 23,40 €', 'Rimborso spese condominio 15,00 €', '04/12/2026', 'Libreria Il Faro 9,90 €'].join('\n'));
  assert.equal(r.format, 'mps');
  assert.deepEqual(r.rows.map(x => [x.date, x.signed, x.signCheck]), [['2026-12-05', -2340, true], ['2026-12-05', 1500, false], ['2026-12-04', -990, true]]);
  // il tipo di pagamento sotto conferma il segno
  const b = rowsOf(['11 Dicembre', 'Panetteria Sole 2 40 €', 'Apple Pay - Pagamento Nfc', 'Mario Bianchi 50 00 €', 'Bonifico in entrata'].join('\n'));
  assert.deepEqual(b.rows.map(x => [x.signed, x.signCheck]), [[-240, false], [5000, false]]);
});

test('layout non riconosciuto: nessun movimento', () => {
  assert.equal(rowsOf('Benvenuto\nAccedi con il codice\n10:41').format, null);
  assert.equal(detectFormat([]), null);
});

test('pulizia: rumore delle icone, puntini, etichette brevi del pagamento', () => {
  assert.equal(stripNoise('o Libreria Aurora'), 'Libreria Aurora');
  assert.equal(stripNoise('@î Forno'), 'Forno');
  assert.equal(stripNoise('= Bimbi'), 'Bimbi');
  assert.equal(stripNoise('cio Apple Pay'), 'Apple Pay');
  assert.equal(stripNoise('da Gino Pizzeria'), 'da Gino Pizzeria', 'le preposizioni restano');
  assert.equal(stripNoise('eBay Marketplace'), 'eBay Marketplace');
  assert.equal(stripNoise('Pa Edicola Centrale'), 'Edicola Centrale', 'icona colorata letta come due lettere');
  for (const keep of ['Da Gino Pizzeria', 'Al Duomo Bar', 'Il Forno Antico', 'BP Stazione', 'La Bottega']) assert.equal(stripNoise(keep), keep);
  assert.equal(classifyLine('e -2 00€', TODAY).desc, '', 'una lettera sola è rumore, non una descrizione');
  assert.equal(cleanDesc('Forno Santa Rita Torin... '), 'Forno Santa Rita Torin…');
  assert.equal(methodLabel('Apple Pay - Pagamento Nfc'), 'Apple Pay');
  assert.equal(methodLabel('oo Pagamento E-Commerce'), 'Online');
  assert.equal(methodLabel('Pagamento POS'), 'POS');
});

/* ---------------- Dalle parole dell'OCR alle righe ---------------- */
test('parole con posizione -> righe visive (importo a destra sulla riga della descrizione)', () => {
  const w = (text, left, top, width, height, conf) => ({ text, left, top, width, height, conf: conf === undefined ? 92 : conf });
  const words = [
    w('12', 40, 20, 30, 30), w('Dicembre', 80, 20, 140, 30),
    w('Libreria*', 120, 180, 150, 33), w('Mil...', 280, 180, 80, 33), w('-18', 900, 193, 70, 44), w('45€', 975, 196, 60, 28, 41),
    w('Pagamento', 120, 264, 160, 30), w('E-Commerce', 290, 264, 170, 30),
    w('', 50, 300, 10, 10)
  ];
  const lines = linesFromWords(words);
  assert.deepEqual(lines.map(l => l.text), ['12 Dicembre', 'Libreria* Mil... -18 45€', 'Pagamento E-Commerce']);
  const c = classifyLine(lines[1], TODAY);
  assert.equal(c.kind, 'tx');
  assert.equal(c.conf, 41, 'confidenza delle parole dell’importo');
  const r = parseLines(lines, { today: TODAY });
  assert.ok(r.rows[0].amountCheck, 'confidenza bassa: importo da controllare');
  // centesimi piccoli e "€" allineati in basso alle cifre grandi: l'OCR li stacca, tornano sulla loro riga
  const small = linesFromWords([
    w('@î', 40, 570, 30, 40), w('Forno', 120, 572, 90, 36), w('Santa', 220, 572, 90, 36), w('Rita…_6', 320, 566, 200, 46),
    w('40', 530, 600, 30, 28), w('€', 566, 598, 20, 30),
    w('Apple', 120, 640, 80, 30), w('Pay', 210, 640, 50, 30), w('-', 270, 640, 10, 30), w('Pagamento', 290, 640, 150, 30), w('Nfc', 450, 640, 50, 30),
    w('10/12/2026', 40, 700, 160, 28)
  ]);
  assert.deepEqual(small.map(l => l.text), ['@î Forno Santa Rita…_6 40 €', 'Apple Pay - Pagamento Nfc', '10/12/2026']);
  const sr = parseLines(small, { today: TODAY }).rows[0];
  assert.deepEqual([sr.desc, sr.signed, sr.method], ['Forno Santa Rita…', -640, 'Apple Pay']);
  const tsv = '1\t1\t0\t0\t0\t0\t0\t0\t1170\t999\t-1\t\n5\t1\t1\t1\t1\t1\t40\t20\t30\t30\t95.5\t12\n5\t1\t1\t1\t1\t2\t80\t20\t140\t30\t96\tDicembre\n5\t1\t1\t1\t1\t3\t80\t60\t40\t30\t95\t \n';
  assert.deepEqual(wordsFromTsv(tsv), [{ text: '12', conf: 95.5, left: 40, top: 20, width: 30, height: 30 }, { text: 'Dicembre', conf: 96, left: 80, top: 20, width: 140, height: 30 }]);
});

/* ---------------- Più screenshot ---------------- */
test('più screenshot: la parte in comune conta una volta, due pagamenti uguali nello stesso giorno restano due', () => {
  const p = t => rowsOf(t).rows;
  const first = p(['12 Dicembre', 'Caffè Roma -1 50€', 'Caffè Roma -1 50€', '11 Dicembre', 'Edicola Centrale -2 00€'].join('\n'));
  const second = p(['11 Dicembre', 'Edicola Centrale -2 00€', 'Libreria Il Faro -9 90€', '10 Dicembre', 'Caffè Roma -1 50€'].join('\n'));
  const merged = mergeRows([first, second]);
  assert.deepEqual(merged.map(r => [r.date, r.desc, r.signed]), [
    ['2026-12-12', 'Caffè Roma', -150], ['2026-12-12', 'Caffè Roma', -150],
    ['2026-12-11', 'Edicola Centrale', -200], ['2026-12-11', 'Libreria Il Faro', -990],
    ['2026-12-10', 'Caffè Roma', -150]
  ]);
  // stesso screenshot caricato due volte: nessun doppione; ordine inverso: si riordina per data
  assert.equal(mergeRows([first, first]).length, 3);
  assert.deepEqual(mergeRows([second, first]).map(r => r.date), ['2026-12-12', '2026-12-12', '2026-12-11', '2026-12-11', '2026-12-10']);
  // screenshot aggiunto dopo: si unisce al risultato precedente, le righe già lette restano gli stessi oggetti
  const third = p(['10 Dicembre', 'Caffè Roma -1 50€', 'Ottica Lince -45 00€'].join('\n'));
  const again = mergeRows([merged, third]);
  assert.equal(again.length, 6);
  assert.ok(merged.every(r => again.includes(r)));
  assert.equal(again[5].desc, 'Ottica Lince');
  assert.ok(descSim('Libreria* Q7tWx2kz4 Mil…', 'Libreria* Q7tWx2kz4 Mil...') > 0.9);
  assert.ok(descSim('Supermercato', 'Pagam. Mastercard/Maestro') < 0.3);
});

/* ---------------- Controllo prima del salvataggio ---------------- */
const mpsState = (txs, extra) => baseState(txs, Object.assign({
  cards: [
    { id: 'a-mps', ownerUid: UID_A, ownerId: 'ale', name: 'MPS Conto', style: 'oceano', last4: '', initialCents: 100000, archived: false },
    { id: 'a-buddy', ownerUid: UID_A, ownerId: 'ale', name: 'Buddybank', style: 'notte', last4: '', initialCents: 20000, archived: false },
    { id: 'a-altra', ownerUid: UID_A, ownerId: 'ale', name: 'Prepagata', style: 'aurora', last4: '', initialCents: 0, archived: false },
    { id: 'g-carta', ownerUid: UID_G, ownerId: 'giu', name: 'Carta Giulia', style: 'orchidea', last4: '', initialCents: 0, archived: false }
  ],
  windowStart: '2026-06-01'
}, extra || {}));

test('carta proposta: nome con MPS/Buddy, altrimenti l’ultima scelta; altra carta per i giroconti', () => {
  const s = mpsState([]);
  assert.equal(ImportReview.pickCard(s, 'mps', null), 'a-mps');
  assert.equal(ImportReview.pickCard(s, 'buddy', 'a-altra'), 'a-buddy');
  assert.equal(ImportReview.pickCard(s, 'generic', 'a-altra'), 'a-altra');
  assert.equal(ImportReview.pickCard(s, 'generic', 'g-carta', 'a-buddy'), 'a-buddy', 'mai una carta dell’altra persona');
  assert.equal(ImportReview.peerCard(s, 'a-mps', 'mps'), 'a-buddy');
  assert.equal(ImportReview.peerCard(s, 'a-buddy', 'buddy'), 'a-mps');
  assert.equal(ImportReview.peerCard(s, 'a-altra', 'generic'), null, 'più carte possibili: si sceglie a mano');
  const two = baseState([]);
  assert.equal(ImportReview.peerCard(two, 'a-intesa', 'generic'), 'a-revolut');
});

test('categorie: abitudini (stesso negozio) prima delle parole chiave, poi “Altro”', () => {
  const s = mpsState([E('2026-11-02', 'a-mps', 'casa', 1200, 'Bottega Verdi · POS'), E('2026-11-20', 'a-buddy', 'casa', 800, 'BOTTEGA VERDI')]);
  const idx = ImportReview.categoryIndex(s.transactions);
  assert.equal(ImportReview.suggestCategory(s, idx, 'Bottega Verdi Milano', 'expense'), 'casa');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Farmacia Del Corso', 'expense'), 'salute');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Pizzeria Da Gino', 'expense'), 'ristoranti');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Supermercato Girasole', 'expense'), 'alimentari');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Bimbi Felici Pisa Ita12345ita', 'expense'), 'figli');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Pagam. Mastercard/Maestro', 'expense'), 'altro');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Stipendio novembre', 'income'), 'stipendio');
  assert.equal(ImportReview.suggestCategory(s, idx, 'Bonifico da Mario', 'income'), 'altro-entrate');
  // le abitudini vincono sulle parole chiave
  const s2 = mpsState([E('2026-11-02', 'a-mps', 'regali', 2500, 'Bimbi Felici')]);
  assert.equal(ImportReview.suggestCategory(s2, ImportReview.categoryIndex(s2.transactions), 'Bimbi Felici Pisa', 'expense'), 'regali');
  // categoria archiviata: non si propone
  const s3 = mpsState([]);
  s3.categories = s3.categories.map(c => (c.id === 'salute' ? Object.assign({}, c, { archived: true }) : c));
  assert.equal(ImportReview.suggestCategory(s3, null, 'Farmacia Del Corso', 'expense'), 'altro');
  assert.deepEqual(tokensOf('Pagamento POS Bottega Verdi 1234 srl'), ['bottega', 'verdi']);
});

test('giroconti: “Disposizione Impartita” verso la carta Buddy, da confermare con un tocco (deselezionati)', () => {
  const s = mpsState([]);
  const rows = rowsOf(MPS).rows;
  const items = ImportReview.annotate(ImportReview.build(rows, { state: s, cardId: 'a-mps', format: 'mps', index: null }), { state: s, cardId: 'a-mps', today: TODAY });
  assert.deepEqual(items.map(i => [i.type, i.peerId, i.selected]), [
    ['transfer', 'a-buddy', false], ['expense', null, true], ['income', null, false], ['expense', null, true]
  ]);
  assert.ok(items[0].proposed && !items[0].answered);
  const d0 = ImportReview.toDraft(items[0], 'a-mps');
  assert.deepEqual(d0, { type: 'transfer', amountCents: 25000, date: '2026-12-11', note: 'Disposizione Impartita Tra…', fromCardId: 'a-mps', toCardId: 'a-buddy' });
  // un bonifico in entrata qualsiasi è un'entrata; dall'altra carta (nominata) è un giroconto in entrata
  assert.equal(ImportReview.toDraft(items[2], 'a-mps').categoryId, 'altro-entrate');
  const inRows = rowsOf(['Bonifico Da Buddybank +60,00 €', '10/12/2026'].join('\n')).rows;
  const inc = ImportReview.build(inRows, { state: s, cardId: 'a-mps', format: 'mps', index: null })[0];
  const d2 = ImportReview.toDraft(inc, 'a-mps');
  assert.deepEqual([d2.type, d2.fromCardId, d2.toCardId], ['transfer', 'a-buddy', 'a-mps']);
  assert.equal(ImportReview.isTransferLike('Ricarica carta', null, 1, null), true);
  assert.equal(ImportReview.isTransferLike('Ricarica telefonica', null, -1, null), false);
  // declassato a spesa: categoria suggerita già pronta
  items[0].type = 'expense';
  assert.equal(ImportReview.toDraft(items[0], 'a-mps').categoryId, 'altro');
  for (const it of items) assert.deepEqual(Calc.validateTx(s, ImportReview.toDraft(it, 'a-mps'), TODAY, { uid: UID_A }), []);
  // nessuna altra carta riconoscibile: giroconto da completare, non selezionato
  const lone = mpsState([], { cards: [{ id: 'x', ownerUid: UID_A, ownerId: 'ale', name: 'Conto', style: 'aurora', initialCents: 0, archived: false }, { id: 'y', ownerUid: UID_A, ownerId: 'ale', name: 'Altro conto', style: 'aurora', initialCents: 0, archived: false }, { id: 'z', ownerUid: UID_A, ownerId: 'ale', name: 'Terzo', style: 'aurora', initialCents: 0, archived: false }] });
  const li = ImportReview.annotate(ImportReview.build(rows.slice(0, 1), { state: lone, cardId: 'x', format: 'mps', index: null }), { state: lone, cardId: 'x', today: TODAY });
  assert.equal(li[0].type, 'transfer');
  assert.equal(li[0].peerId, null);
  assert.equal(li[0].selected, false);
});

test('già inserite: stessa carta, data, importo e descrizione simile; confronto per molteplicità', () => {
  const existing = [
    E('2026-12-12', 'a-buddy', 'altro', 150, 'Caffè Roma · Apple Pay'),
    E('2026-12-11', 'a-buddy', 'alimentari', 200, 'Giornali'),
    E('2026-12-08', 'a-buddy', 'svago', 990, 'Libri'),
    E('2026-12-11', 'a-mps', 'alimentari', 2000, 'Altra carta')
  ];
  const s = mpsState(existing);
  const rows = rowsOf(['12 Dicembre', 'Caffè Roma -1 50€', 'Caffè Roma -1 50€', '11 Dicembre', 'Edicola Centrale -2 00€', 'Libreria Il Faro -9 90€', 'Gelateria Polo -20 00€'].join('\n')).rows;
  const ctx = { state: s, cardId: 'a-buddy', today: TODAY };
  const items = ImportReview.annotate(ImportReview.build(rows, Object.assign({ format: 'buddy', index: null }, ctx)), ctx);
  assert.deepEqual(items.map(i => [i.status, i.selected]), [['dup', false], [null, true], ['maybe', false], ['maybe', false], [null, true]]);
  assert.equal(items[0].statusMsg, 'Già inserita');
  assert.equal(items[2].statusMsg, 'Forse già inserita: «Giornali»');
  assert.equal(items[3].statusMsg, 'Forse già inserita: «Libri» del 8 dic');
  // riattivabile a mano: la scelta resta anche ricalcolando
  items[0].selected = true; items[0].touched = true;
  ImportReview.annotate(items, ctx);
  assert.equal(items[0].selected, true);
  assert.equal(items[0].status, 'dup');
  // cambiando importo non è più un doppione
  items[2].cents = 210;
  ImportReview.annotate(items, ctx);
  assert.equal(items[2].status, null);
  assert.equal(items[2].selected, true);
});

test('già inserita con l’importo corretto a mano: stesso giorno e negozio, da controllare', () => {
  const s = mpsState([E('2026-12-11', 'a-buddy', 'alimentari', 495, 'Panificio Stella Pol… · Apple Pay'), E('2026-12-11', 'a-buddy', 'svago', 1200, 'Cinema Odeon')]);
  const rows = rowsOf(['11 Dicembre', 'Panificio Stella Pol... -4 80€', 'Apple Pay - Pagamento Nfc', 'Cinema Lux -9 00€'].join('\n')).rows;
  const ctx = { state: s, cardId: 'a-buddy', today: TODAY };
  const items = ImportReview.annotate(ImportReview.build(rows, Object.assign({ format: 'buddy', index: null }, ctx)), ctx);
  assert.deepEqual(items.map(i => [i.status, i.selected]), [['maybe', false], [null, true]]);
  assert.equal(items[0].statusMsg.replace(/\u00a0/g, ' '), 'Forse già inserita con un altro importo (4,95 €): «Panificio Stella Pol…»');
});

test('giroconti registrati dall’altra parte: niente doppio conteggio', () => {
  // 1) MPS importato prima: il giroconto MPS -> Buddy c'è già; l'entrata su Buddy risulta già registrata
  const s1 = mpsState([T('2026-12-11', 'a-mps', 'a-buddy', 25000, 'Disposizione Impartita Tra…')]);
  const rows = rowsOf(['11 Dicembre', 'Bonifico Da Mps Conto +250 00€', 'Bonifico in entrata', 'Pizzeria Da Gino -32 00€'].join('\n')).rows;
  const ctx1 = { state: s1, cardId: 'a-buddy', today: TODAY };
  const it1 = ImportReview.annotate(ImportReview.build(rows, Object.assign({ format: 'buddy', index: null }, ctx1)), ctx1);
  assert.equal(it1[0].type, 'transfer');
  assert.equal(it1[0].status, 'dup');
  assert.equal(it1[0].statusMsg, 'Già registrato come giroconto');
  assert.equal(it1[0].selected, false);
  assert.equal(it1[1].selected, true);
  // 2) entrata già registrata su Buddy come ricarica: il giroconto da MPS viene segnalato, non tolto
  const s2 = mpsState([I('2026-12-10', 'a-buddy', 'altro-entrate', 25000, 'Bonifico')]);
  const mrows = rowsOf(MPS).rows.slice(0, 1);
  const ctx2 = { state: s2, cardId: 'a-mps', today: TODAY };
  const it2 = ImportReview.annotate(ImportReview.build(mrows, Object.assign({ format: 'mps', index: null }, ctx2)), ctx2);
  assert.equal(it2[0].selected, false);
  assert.match(it2[0].pairMsg, /^Su Buddybank c’è già una ricarica di questo importo \(10 dic\)/);
});

test('date vecchie fuori dalla finestra: avviso (non si può controllare il doppione)', () => {
  const s = mpsState([], { windowStart: '2026-06-01', history: null });
  const rows = rowsOf(['20/05/2026', 'Pagam. Mastercard/Maestro -10,00 €'].join('\n')).rows;
  const ctx = { state: s, cardId: 'a-mps', today: TODAY };
  const items = ImportReview.annotate(ImportReview.build(rows, Object.assign({ format: 'mps', index: null }, ctx)), ctx);
  assert.equal(items[0].old, true);
  s.history = [];
  ImportReview.annotate(items, ctx);
  assert.equal(items[0].old, false);
});

test('nota salvata: descrizione · metodo, massimo 80 caratteri, mai numeri di carta o IBAN', () => {
  assert.equal(composeNote('Forno Santa Rita Torin…', 'Apple Pay'), 'Forno Santa Rita Torin… · Apple Pay');
  assert.equal(composeNote('Pagamento Apple Pay Negozio', 'Apple Pay'), 'Pagamento Apple Pay Negozio');
  const long = composeNote('Descrizione molto lunga di un negozio con un nome che non finisce più davvero mai', 'Contactless');
  assert.ok(long.length <= 80 && long.endsWith('… · Contactless'), long);
  const masked = composeNote('Bonifico IT60X0542811101000000123456 affitto', '');
  assert.ok(!Calc.looksSensitive(masked), masked);
  assert.ok(masked.includes('Bonifico') && masked.includes('affitto'));
  assert.equal(safeText('Carta 4111 1111 1111 1111').includes('4111'), false);
  assert.equal(safeText('Libreria Il Faro'), 'Libreria Il Faro');
});

test('riepilogo: selezionati e totale come effetto sul saldo della carta', () => {
  const s = mpsState([]);
  const rows = rowsOf(MPS).rows;
  const ctx = { state: s, cardId: 'a-mps', today: TODAY };
  const items = ImportReview.annotate(ImportReview.build(rows, Object.assign({ format: 'mps', index: null }, ctx)), ctx);
  assert.deepEqual(ImportReview.summary(items), { n: 2, total: 4, net: -4210 - 1860, transfers: 0 });
  items[0].selected = true; items[2].selected = true;
  assert.deepEqual(ImportReview.summary(items), { n: 4, total: 4, net: -25000 - 4210 + 12000 - 1860, transfers: 1 });
});

/* ---------------- Scrittura in blocchi ---------------- */
test('batch: al massimo 500 scritture (ledger compreso), ledger solo dove serve', () => {
  const items = Array.from({ length: 1200 }, (_, i) => ({ date: i === 1100 ? '2025-01-10' : '2026-12-01' }));
  const plan = planBatches(items, chunk => Calc.needsLedgerBump(chunk.map(x => x.date), TODAY));
  assert.deepEqual(plan.map(b => [b.items.length, b.bump]), [[499, false], [499, false], [202, true]]);
  assert.ok(plan.every(b => b.items.length + (b.bump ? 1 : 0) <= 500));
  assert.deepEqual(planBatches([], () => true), []);
  assert.deepEqual(planBatches([1, 2, 3], null, 3).map(b => b.items), [[1, 2], [3]]);
});
