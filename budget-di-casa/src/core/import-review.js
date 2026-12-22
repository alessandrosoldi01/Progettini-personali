/* ImportReview: dai movimenti letti in uno screenshot (core/ocr-parse.js) alle righe da controllare prima
   di salvarle. Funzioni pure sullo "state" dello store (nessun accesso a DOM, rete o Firebase):
   carta proposta, categoria suggerita, possibili giroconti, movimenti già inseriti, bozze da salvare. */
import { Calc } from './calc.js';
import { Dates } from './dates.js';
import { Money } from './money.js';
import { Split } from './split.js';
import { descSim, norm } from './ocr-parse.js';
import { CASH_CARD_ID } from './constants.js';

/* Parole che non dicono nulla sul negozio (metodo di pagamento, forme societarie, località generiche). */
const STOP = new Set(['pagamento', 'pagam', 'pagamenti', 'apple', 'pay', 'google', 'samsung', 'nfc', 'pos', 'carta', 'mastercard', 'maestro',
  'visa', 'ecommerce', 'commerce', 'contactless', 'presso', 'srl', 'srls', 'spa', 'snc', 'sas', 'ita', 'italia', 'www', 'com', 'the',
  'del', 'della', 'dei', 'delle', 'di', 'da', 'il', 'la', 'lo', 'le', 'per', 'con', 'via', 'piazza', 'punto', 'vendita', 'store', 'shop',
  'negozio', 'sede', 'filiale', 'disposizione', 'impartita', 'bonifico', 'addebito', 'sdd', 'sepa', 'online', 'payment', 'paypal', 'tra']);

/* Categorie predefinite riconoscibili dal nome del negozio (solo se la categoria esiste ancora). */
const KEYWORDS = {
  expense: [
    [/\b(?:supermercat\w*|ipermercat\w*|conad|coop|esselunga|carrefour|lidl|eurospin|penny|despar|sigma|crai|famila|tigre|todis|aldi|pam|naturasi|panific\w*|forno|fornaio|macelleri\w*|ortofrutt\w*|frutta|alimentar\w*|market|minimarket|pescheri\w*|salumeri\w*|gastronomi\w*|drogheri\w*)\b/, 'alimentari'],
    [/\b(?:farmaci\w*|parafarmaci\w*|medic\w*|ospedal\w*|dentist\w*|ottic\w*|sanitari\w*|clinic\w*|laborator\w*|analisi|veterinari\w*)\b/, 'salute'],
    [/\b(?:ristorant\w*|pizzeri\w*|trattori\w*|osteri\w*|bar|caffe\w*|caffetteri\w*|pub|sushi|burger\w*|mcdonald\w*|kebab|gelateri\w*|pasticceri\w*|bistrot|paninoteca|rosticceri\w*|piadineri\w*|deliveroo|glovo|justeat)\b/, 'ristoranti'],
    [/\b(?:carburant\w*|benzin\w*|distributor\w*|eni|q8|tamoil|esso|agip|autostrad\w*|telepass|parchegg\w*|officina|gommist\w*|carrozzeri\w*|autolavaggio)\b/, 'auto'],
    [/\b(?:enel|hera|a2a|iren|acea|edison|plenitude|tim|vodafone|windtre|fastweb|iliad|bollett\w*|luce|acquedott\w*)\b/, 'bollette'],
    [/\b(?:abbigliament\w*|zara|primark|ovs|calzedonia|intimissimi|benetton|bershka|stradivarius|scarpe|calzatur\w*|boutique|sartori\w*)\b/, 'abbigliamento'],
    [/\b(?:kids|bimb\w*|bambin\w*|baby|giocattol\w*|toys|prenatal|chicco|asilo|ludotec\w*|cartoleri\w*)\b/, 'figli'],
    [/\b(?:ikea|leroy|brico\w*|ferramenta|arredament\w*|mobili\w*|casalinghi|elettrodomestic\w*|mediaworld|unieuro|euronics|affitto|condomini\w*)\b/, 'casa'],
    [/\b(?:cinema|netflix|spotify|disney|teatro|muse\w*|palestra|piscina|steam|playstation|librer\w*|feltrinelli|mondadori|ticket\w*|concert\w*|viaggi\w*|hotel|albergo|booking)\b/, 'svago'],
    [/\b(?:regal\w*|fiori\w*|fiorai\w*|gioielleri\w*|bomboniere)\b/, 'regali']
  ],
  income: [
    [/\b(?:stipendi\w*|emolument\w*|retribuzion\w*|busta\s+paga|cedolino|salario)\b/, 'stipendio']
  ]
};

const firstPart = note => String(note || '').split(' · ')[0];
let seq = 0;

/** Parole significative di una descrizione (niente codici con cifre né parole generiche). */
export function tokensOf(s) {
  return norm(s).split(/[^a-z0-9]+/).filter(t => t.length >= 3 && !/\d/.test(t) && !STOP.has(t));
}

/** Toglie da un testo numeri di carta e IBAN (non si salvano mai), lasciando il resto. */
export function safeText(text) {
  let s = String(text || '');
  if (!Calc.looksSensitive(s)) return s;
  s = s.replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,8}(?: ?[A-Z0-9]{1,3})?\b/g, '…').replace(/\d[\d .-]{5,}\d/g, '…');
  return Calc.looksSensitive(s) ? s.replace(/\d/g, '') : s;
}

/** Nota salvata: descrizione · nota (max 80 caratteri, la descrizione si accorcia se serve). */
export function composeNote(desc, note) {
  let d = safeText(desc).replace(/\s+/g, ' ').trim();
  let n = safeText(note).replace(/\s+/g, ' ').trim();
  if (n && norm(d).includes(norm(n))) n = '';
  if (!d) return n.slice(0, 80);
  const join = () => (n ? d + ' · ' + n : d);
  if (join().length > 80) {
    if (n.length > 30) n = n.slice(0, 29).trim() + '…';
    const room = 80 - (n ? n.length + 3 : 0);
    if (d.length > room) d = d.slice(0, room - 1).trim() + '…';
  }
  return join().slice(0, 80);
}

export const ImportReview = {
  /** "mps" / "buddy" se il nome della carta lo dice. */
  formatOfCard(name) {
    const n = norm(name);
    if (/\bmps\b|paschi|monte\s+dei/.test(n)) return 'mps';
    if (/buddy/.test(n)) return 'buddy';
    return null;
  },
  /** Carta proposta: quella con "MPS"/"Buddy" nel nome, altrimenti l'ultima scelta per quel formato. */
  pickCard(state, format, remembered, fallbackId) {
    const mine = Calc.myCards(state);
    if (!mine.length) return null;
    const byName = format && mine.find(c => ImportReview.formatOfCard(c.name) === format);
    if (byName) return byName.id;
    if (remembered && mine.some(c => c.id === remembered)) return remembered;
    if (fallbackId && mine.some(c => c.id === fallbackId)) return fallbackId;
    return mine[0].id;
  },
  /** Altra carta dei giroconti: la Buddy per l'MPS e viceversa, o l'unica altra carta propria. */
  peerCard(state, cardId, format) {
    const mine = Calc.myCards(state).filter(c => c.id !== cardId);
    const card = Calc.card(state, cardId);
    const f = (card && ImportReview.formatOfCard(card.name)) || format;
    const want = f === 'mps' ? 'buddy' : f === 'buddy' ? 'mps' : null;
    const named = want && mine.find(c => ImportReview.formatOfCard(c.name) === want);
    if (named) return named.id;
    return mine.length === 1 ? mine[0].id : null;
  },
  /** Parola che identifica una carta nelle descrizioni ("buddy", "mps", altrimenti la più lunga del nome). */
  cardWord(name) {
    const f = ImportReview.formatOfCard(name);
    if (f) return f;
    const toks = tokensOf(name).filter(t => !['conto', 'card', 'carta', 'prepagata'].includes(t)).sort((a, b) => b.length - a.length);
    return toks[0] && toks[0].length >= 4 ? toks[0] : null;
  },
  /**
   * Prelievo al bancomat (uscita): "UniCredit Atm n.1234", "Prelievo Atm", "Prelevamento", "Prelievo contanti",
   * "Bancomat" da solo. "Pagamento Pos Bancomat" / PagoBancomat sono acquisti con la carta, non prelievi.
   */
  isWithdrawalLike(desc, method, sign) {
    if (!(sign < 0)) return false;
    const n = norm(desc + ' ' + (method || ''));
    if (/\batm\b|\bprel(?:ie|e)v|\bcash\s?(?:point|withdrawal)\b|\bcontanti\b/.test(n)) return true;
    return /\bbancomat\b/.test(n) && !/pagament|\bpos\b|acquist|\bnfc\b|apple|google/.test(n);
  },
  isTransferLike(desc, method, sign, peerName) {
    const n = norm(desc + ' ' + (method || ''));
    if (/disposizione\s+impartit|giro\s?conto|trasferiment|giro\s+fondi/.test(n)) return true;
    const w = peerName ? ImportReview.cardWord(peerName) : null;
    if (w && new RegExp('\\b' + w).test(n)) return true;
    // un bonifico in entrata qualsiasi (stipendio...) resta un'entrata; una ricarica della carta no
    return sign > 0 && /\bricaric/.test(n) && !/\btelefon|\bcellular|\bsim\b/.test(n);
  },

  /* ---------------- Categorie ---------------- */
  /** Indice parola -> categorie dai movimenti già registrati (le abitudini contano più delle parole chiave). */
  categoryIndex(txs) {
    const tok = new Map(), first = new Map();
    const bump = (m, k, id) => { let x = m.get(k); if (!x) { x = new Map(); m.set(k, x); } x.set(id, (x.get(id) || 0) + 1); };
    for (const t of txs || []) {
      if (!t || t.type === 'transfer' || !t.categoryId || !t.note) continue;
      const toks = tokensOf(firstPart(t.note));
      if (!toks.length) continue;
      bump(first, toks[0], t.categoryId);
      for (const k of new Set(toks)) bump(tok, k, t.categoryId);
    }
    return { tok, first };
  },
  suggestCategory(state, index, desc, kind) {
    const ok = id => { const c = Calc.category(state, id); return !!c && !c.archived && c.kind === kind; };
    const toks = tokensOf(desc);
    const score = new Map();
    const add = (m, w) => { if (m) for (const [id, n] of m) score.set(id, (score.get(id) || 0) + w * n); };
    if (index && toks.length) {
      add(index.first.get(toks[0]), 3);
      for (const k of new Set(toks)) add(index.tok.get(k), 1);
    }
    let best = null, bestScore = 0;
    for (const [id, sc] of score) if (ok(id) && sc > bestScore) { best = id; bestScore = sc; }
    if (best && bestScore >= 2) return best;
    const n = ' ' + norm(desc).replace(/[^a-z0-9]+/g, ' ') + ' ';
    for (const [re, id] of KEYWORDS[kind] || []) if (re.test(n) && ok(id)) return id;
    if (best) return best;
    const def = kind === 'income' ? 'altro-entrate' : 'altro';
    if (ok(def)) return def;
    const any = state.categories.find(c => c.kind === kind && !c.archived);
    return any ? any.id : null;
  },

  /* ---------------- Righe da controllare ---------------- */
  /** ctx: { state, cardId, format, index } -> righe (oggetti modificabili dalla schermata di controllo). */
  build(rows, ctx) {
    return rows.map((r, i) => ImportReview.item(r, i, ctx));
  },
  item(r, i, ctx) {
    const { state, cardId, format, index } = ctx;
    const peer = ImportReview.peerCard(state, cardId, format);
    const withdrawal = ImportReview.isWithdrawalLike(r.desc, r.methodText || r.method, r.sign);
    const transferLike = withdrawal || ImportReview.isTransferLike(r.desc, r.methodText || r.method, r.sign, peer ? Calc.cardName(state, peer) : null);
    const it = {
      key: 'r' + (++seq), row: r,
      date: r.date, desc: r.desc, note: r.method || '', cents: r.cents, sign: r.sign,
      type: transferLike ? 'transfer' : r.sign < 0 ? 'expense' : 'income',
      peerId: withdrawal ? CASH_CARD_ID : transferLike ? peer : null,
      withdrawal,
      cat: { expense: ImportReview.suggestCategory(state, index, r.desc, 'expense'), income: ImportReview.suggestCategory(state, index, r.desc, 'income') },
      proposed: transferLike, answered: false,
      checks: { amount: !!r.amountCheck, date: !!r.dateCheck, sign: !!r.signCheck },
      selected: true, touched: false, status: null, statusMsg: '', match: null, pairMsg: '', old: false
    };
    return it;
  },
  categoryOf(it) { return it.type === 'transfer' ? null : it.cat[it.type]; },
  /** Effetto della riga sul saldo della carta scelta (negativo = esce). */
  signed(it) { return (it.type === 'expense' ? -1 : it.type === 'income' ? 1 : (it.sign < 0 ? -1 : 1)) * it.cents; },

  /**
   * Movimenti già inseriti e giroconti già registrati dall'altra parte. Si confronta l'effetto sul saldo
   * della carta (stesso importo e verso), una riga per ogni movimento esistente: due pagamenti uguali
   * nello stesso giorno, con uno solo già registrato, lasciano l'altro da importare.
   * ctx: { state, cardId, today }. Le righe non toccate a mano ricevono la selezione proposta.
   */
  annotate(items, ctx) {
    const { state, cardId } = ctx;
    const all = (state.transactions || []).concat(state.history || []);
    const cands = [];
    for (const t of all) { const delta = Calc.txDelta(t, cardId); if (delta) cands.push({ t, delta }); }
    const used = new Set();
    for (const it of items) { it.status = null; it.statusMsg = ''; it.match = null; it.pairMsg = ''; it.old = false; }
    const usable = it => Number.isInteger(it.cents) && it.cents > 0 && Dates.isValid(it.date);
    const near = (it, x) => Math.abs(Dates.diffDays(x.t.date, it.date)) <= 3;
    // un giroconto con lo stesso importo e verso è lo stesso movimento anche se le due banche lo descrivono diversamente;
    // l'ultimo controllo trova le righe già inserite con l'importo corretto a mano (stesso giorno e negozio)
    const same = (s, x) => x.delta === s;
    const passes = [
      ['dup', (it, x, s) => same(s, x) && x.t.date === it.date && (x.t.type === 'transfer' || descSim(firstPart(x.t.note), it.desc) >= 0.5)],
      ['dup', (it, x, s) => same(s, x) && x.t.type === 'transfer' && near(it, x)],
      ['maybe', (it, x, s) => same(s, x) && x.t.date === it.date],
      ['maybe', (it, x, s) => same(s, x) && near(it, x)],
      ['maybe', (it, x, s) => Math.sign(x.delta) === Math.sign(s) && x.t.date === it.date && x.t.type === it.type && descSim(firstPart(x.t.note), it.desc) >= 0.6]
    ];
    for (const [status, test] of passes) {
      for (const it of items) {
        if (it.status || !usable(it)) continue;
        const s = ImportReview.signed(it);
        const x = cands.find(c => !used.has(c.t.id) && test(it, c, s));
        if (!x) continue;
        used.add(x.t.id);
        it.status = status; it.match = x.t;
      }
    }
    for (const it of items) {
      const m = it.match;
      if (m) {
        const what = m.note ? '«' + firstPart(m.note) + '»' : (m.type === 'transfer' ? 'un giroconto' : Calc.categoryName(state, m.categoryId));
        if (it.status === 'dup') it.statusMsg = m.type === 'transfer' ? (Calc.isWithdrawal(m) ? 'Già registrato come prelievo' : 'Già registrato come giroconto') + (m.date !== it.date ? ' il ' + Dates.short(m.date) : '') : 'Già inserita';
        else if (m.amountCents !== it.cents) it.statusMsg = 'Forse già inserita con un altro importo (' + Money.format(m.amountCents) + '): ' + what;
        else it.statusMsg = (m.type === 'transfer' ? 'Forse già registrato come giroconto: ' : 'Forse già inserita: ') + what + (m.date !== it.date ? ' del ' + Dates.short(m.date) : '');
      }
      if (!usable(it)) continue;
      if (it.date < (state.windowStart || '') && !state.history) it.old = true;
      // giroconto registrato separatamente sull'altra carta (es. ricarica già importata da Buddy)
      if (!it.status && it.type === 'transfer' && it.peerId && it.peerId !== CASH_CARD_ID) {
        const out = it.sign < 0;
        const other = all.find(t => t.type === (out ? 'income' : 'expense') && t.cardId === it.peerId && t.amountCents === it.cents && Math.abs(Dates.diffDays(t.date, it.date)) <= 3);
        if (other) {
          it.pairMsg = 'Su ' + Calc.cardName(state, it.peerId) + ' c’è già ' + (out ? 'una ricarica' : 'una spesa') + ' di questo importo (' + Dates.short(other.date) +
            '): se è lo stesso trasferimento, dopo l’importazione eliminala per non contarlo due volte.';
        }
      }
    }
    // bonifico con lo stesso importo di una quota da saldare: si chiede se è quella (mai in automatico)
    const owed = new Set();
    for (const it of items) if (it.settles) Object.keys(it.settles).forEach(k => owed.add(k));
    for (const it of items) {
      it.quota = null;
      if (it.settles || it.status || it.answered || it.withdrawal || !usable(it)) continue;
      it.quota = Split.match(state, cardId, ImportReview.signed(it), it.date, owed);
      if (it.quota) Object.keys(it.quota.settles).forEach(k => owed.add(k));
    }
    for (const it of items) if (!it.touched) it.selected = ImportReview.defaultSelected(it);
    return items;
  },
  /**
   * Proposta: le spese nuove sì; già inserite ed entrate no. I possibili giroconti si includono con un tocco
   * ("Sì, è un giroconto" / "No, è una spesa"): "Disposizione impartita" vale per qualsiasi bonifico.
   * Lo stesso per i possibili prelievi ("Sì, è un prelievo" / "No, è una spesa"): giroconto verso i Contanti di casa.
   */
  defaultSelected(it) {
    if (it.status || it.quota || it.type === 'transfer') return false;
    return ImportReview.signed(it) < 0;
  },

  /** Bozza nel formato di Calc.validateTx / Model.txDoc. */
  toDraft(it, cardId) {
    const note = composeNote(it.desc, it.note);
    if (it.type === 'transfer') {
      const out = it.sign < 0;
      return { type: 'transfer', amountCents: it.cents, date: it.date, note, fromCardId: out ? cardId : it.peerId, toCardId: out ? it.peerId : cardId, ...(it.settles ? { settles: it.settles } : {}) };
    }
    return { type: it.type, amountCents: it.cents, date: it.date, note, cardId, categoryId: ImportReview.categoryOf(it) };
  },
  /** Conteggio e totale (effetto sul saldo della carta) delle righe selezionate. */
  summary(items) {
    let n = 0, net = 0, transfers = 0;
    for (const it of items) if (it.selected) { n += 1; net += ImportReview.signed(it); if (it.type === 'transfer') transfers += 1; }
    return { n, total: items.length, net, transfers };
  }
};
