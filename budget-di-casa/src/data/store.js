/* Store: tiene gli ultimi snapshot Firestore, costruisce lo "state" per l'interfaccia (via core/model.js)
   e avvisa chi è in ascolto. Gestisce anche:
   - lo stato di sincronizzazione (per l'indicatore "Sincronizzato / Offline / Sincronizzazione in corso");
   - i totali per carta dei movimenti più vecchi della finestra in diretta ("preSums"), messi in cache
     sul telefono e ricalcolati solo quando cambia il mese o quando qualcuno modifica un movimento vecchio
     (settings/ledger), così i saldi restano esatti senza rileggere tutto lo storico a ogni apertura;
   - lo storico completo, caricato solo su richiesta (filtro "Tutto").
   La finestra in diretta copre sempre gli ultimi 6 mesi di budget, anche quando un mese personalizzato
   parte molto prima del solito (Calc.windowStart con il ciclo): se i mesi personalizzati cambiano, la
   finestra si sposta da sola (avanti: totali aggiornati in locale; indietro: totali riletti). */
import { Model } from '../core/model.js';
import { Calc } from '../core/calc.js';
import { createCycle } from '../core/cycle.js';

const PRE_KEY = 'bdc.presums.v1';
const NAMES = ['cards', 'categories', 'budget', 'recurring', 'settings', 'transactions'];

function readJSON(storage, key) { try { const s = storage && storage.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function writeJSON(storage, key, v) { try { if (storage) storage.setItem(key, JSON.stringify(v)); } catch (e) { /* memoria piena o privata: pazienza */ } }

export function createStore({ repo, storage, today, onlineFn }) {
  const subs = new Set();
  const raw = {};
  const loaded = {};
  const meta = {};
  let errors = {};
  let uid = null;
  let sub = null;
  let windowStart = null;
  let listenStart = null; // inizio della finestra dell'ultimo listener aperto sulle transazioni
  let txStart = null;     // inizio della finestra a cui appartengono i movimenti ricevuti (raw.transactions)
  let cycleMemo = { settings: null, cy: null };
  let settings = Model.settings([]);
  let settingsServer = false;
  let pending = 0;
  let state = null;
  let dirty = true;
  let notifyQueued = false;
  let pre = { boundary: null, ledger: null, sums: {}, status: 'idle' };
  let history = { boundary: null, ledger: null, docs: null, status: 'idle' };
  let preFetch = null;
  const isOnline = () => (onlineFn ? onlineFn() : true);

  function reset() {
    for (const n of NAMES) { raw[n] = []; loaded[n] = false; meta[n] = { fromCache: true, hasPendingWrites: false }; }
    errors = {}; settings = Model.settings([]); settingsServer = false; state = null; dirty = true;
    history = { boundary: null, ledger: null, docs: null, status: 'idle' };
  }
  reset();

  let queued = new Set();
  /** Avvisa chi ascolta una sola volta per giro: 'error' > 'data' > 'meta' (solo stato di sincronizzazione). */
  function notify(kind) {
    if (kind !== 'meta') dirty = true;
    queued.add(kind);
    if (notifyQueued) return;
    notifyQueued = true;
    Promise.resolve().then(() => {
      notifyQueued = false;
      const kinds = queued; queued = new Set();
      const k = kinds.has('error') ? 'error' : kinds.has('data') ? 'data' : 'meta';
      for (const fn of subs) { try { fn(k); } catch (e) { /* un errore di UI non deve fermare gli altri */ } }
    });
  }

  /** I movimenti ricevuti coprono tutta la finestra? (dopo uno spostamento indietro, finché arriva il nuovo listener, no) */
  const covered = () => !txStart || txStart <= windowStart;

  function derive() {
    const profiles = settings.profiles;
    const byCreated = (a, b) => (a.createdAt || 0) - (b.createdAt || 0) || (a.id < b.id ? -1 : 1);
    const parseTxs = list => list.map(d => Model.tx(d.id, d.data, profiles)).filter(Boolean);
    const live = parseTxs(raw.transactions).filter(t => !windowStart || t.date >= windowStart);
    const full = covered();
    const hist = full && history.docs && history.boundary === windowStart ? parseTxs(history.docs).filter(t => t.date < windowStart) : null;
    const preOk = full && pre.boundary === windowStart;
    state = {
      uid, me: uid ? (profiles[uid] || null) : null,
      profiles, claims: settings.claims,
      cards: raw.cards.map(d => Model.card(d.id, d.data, profiles)).filter(Boolean).sort(Model.cardCompare),
      categories: raw.categories.map(d => Model.category(d.id, d.data)).filter(Boolean)
        .sort((a, b) => a.order - b.order || byCreated(a, b)),
      transactions: live,
      history: hist,
      historyStatus: history.status,
      budget: Model.budget(raw.budget),
      recurring: raw.recurring.map(d => Model.recurring(d.id, d.data)).filter(Boolean)
        .sort((a, b) => a.day - b.day || byCreated(a, b)),
      cycleStart: settings.cycleStart,
      cycleOverrides: settings.cycleOverrides,
      ledgerVersion: settings.ledgerVersion,
      trips: settings.trips || [],
      // da qui in poi i movimenti sono tutti caricati (i mesi più vecchi servono lo storico)
      windowStart: full ? windowStart : txStart,
      preSums: preOk ? pre.sums : {},
      preStatus: preOk ? pre.status : 'loading'
    };
    dirty = false;
    return state;
  }

  /* ---------------- Totali dei movimenti fuori finestra ---------------- */
  function savePre() { if (pre.status === 'ok') writeJSON(storage, PRE_KEY, { boundary: pre.boundary, ledger: pre.ledger, sums: pre.sums }); }
  function loadPreCache() {
    const c = readJSON(storage, PRE_KEY);
    if (c && typeof c.boundary === 'string' && c.sums && typeof c.sums === 'object') {
      const sums = {};
      for (const k of Object.keys(c.sums)) if (Number.isSafeInteger(c.sums[k])) sums[k] = c.sums[k];
      pre = { boundary: c.boundary, ledger: Number.isSafeInteger(c.ledger) ? c.ledger : null, sums, status: 'cached' };
    }
  }
  /** Ricalcola i totali fuori finestra se mancano o se lo storico è cambiato (ledger). */
  function ensurePre(force) {
    if (!uid || !windowStart) return;
    const ledger = settings.ledgerVersion;
    const matches = pre.boundary === windowStart && pre.ledger === ledger;
    if (!force && matches && (pre.status === 'ok' || pre.status === 'cached')) {
      // la cache del telefono è ancora valida: nessuna lettura
      if (pre.status === 'cached' && settingsServer) { pre.status = 'ok'; notify('data'); }
      return;
    }
    if (!force && !settingsServer && isOnline()) return; // aspetta la versione confermata dal server
    if (preFetch) { preFetch.again = true; return; }
    const job = { again: false, boundary: windowStart, ledger };
    preFetch = job;
    if (pre.boundary !== windowStart) { pre = { boundary: windowStart, ledger: null, sums: {}, status: 'loading' }; notify('data'); }
    repo.fetchTxBefore(job.boundary).then(res => {
      if (!uid || job.boundary !== windowStart) return;
      const txs = res.docs.map(d => Model.tx(d.id, d.data, settings.profiles)).filter(Boolean);
      const st = res.fromCache ? 'approx' : 'ok';
      pre = { boundary: job.boundary, ledger: job.ledger, sums: Calc.preSumsFrom(txs), status: st };
      history = { boundary: job.boundary, ledger: job.ledger, docs: res.docs, status: st };
      savePre();
      notify('data');
    }).catch(() => {
      if (pre.boundary === job.boundary && pre.status === 'loading') pre.status = 'error';
      if (history.status === 'loading') history.status = 'error';
      notify('data');
    }).finally(() => {
      const again = job.again || (uid && (settings.ledgerVersion !== job.ledger || windowStart !== job.boundary));
      preFetch = null;
      if (again && uid) ensurePre();
    });
  }

  /* ---------------- Finestra in diretta ---------------- */
  function cycle() {
    if (cycleMemo.settings !== settings) cycleMemo = { settings, cy: createCycle(settings.cycleStart, settings.cycleOverrides) };
    return cycleMemo.cy;
  }
  /** Inizio della finestra adatto a oggi e ai mesi di budget attuali (con i mesi personalizzati). */
  const wantedWindow = () => Calc.windowStart(today(), undefined, cycle());
  /** Sposta la finestra in diretta (cambio di mese o mesi personalizzati cambiati): nuovo listener sulle transazioni. */
  function moveWindow(next) {
    if (!uid || !sub || !next || next === windowStart) return false;
    if (next > windowStart && covered() && loaded.transactions && pre.boundary === windowStart && (pre.status === 'ok' || pre.status === 'cached')) {
      // avanti: aggiorna i totali in locale con i movimenti che escono dalla finestra (nessuna lettura extra)
      const leaving = raw.transactions.map(d => Model.tx(d.id, d.data, settings.profiles)).filter(t => t && t.date >= windowStart && t.date < next);
      const delta = Calc.preSumsFrom(leaving);
      const sums = Object.assign({}, pre.sums);
      for (const k of Object.keys(delta)) sums[k] = (sums[k] || 0) + delta[k];
      pre = { boundary: next, ledger: pre.ledger, sums, status: pre.status };
      savePre();
    }
    // indietro (o totali non pronti): i totali per il nuovo inizio si rileggono (ensurePre), salvo cache valida
    windowStart = next;
    history = { boundary: null, ledger: null, docs: null, status: 'idle' };
    listenStart = next;
    sub.setWindowStart(next);
    ensurePre();
    notify('data');
    return true;
  }

  function onData(name, docs, m) {
    raw[name] = docs;
    loaded[name] = true;
    meta[name] = m;
    delete errors[name];
    if (name === 'transactions') txStart = listenStart;
    if (name === 'settings') {
      const prevLedger = settings.ledgerVersion;
      settings = Model.settings(docs);
      if (!m.fromCache) settingsServer = true;
      // i mesi personalizzati possono spostare l'inizio dei 6 mesi di budget: la finestra li segue
      // (se si sposta, moveWindow ricontrolla già i totali fuori finestra)
      const moved = moveWindow(wantedWindow());
      if (!moved && (settingsServer || !isOnline())) {
        if (history.docs && settings.ledgerVersion !== history.ledger) history.status = 'stale';
        if (settings.ledgerVersion !== prevLedger || pre.status !== 'ok') ensurePre();
      }
    }
    notify('data');
  }

  const handlers = {
    onData,
    onMeta(name, m) {
      meta[name] = m;
      if (name === 'settings' && !m.fromCache && !settingsServer) { settingsServer = true; ensurePre(); }
      notify('meta');
    },
    onError(name, err) { errors[name] = (err && err.code) || 'unknown'; loaded[name] = true; notify('error'); }
  };

  const api = {
    get state() { return dirty || !state ? derive() : state; },
    get uid() { return uid; },
    get settings() { return settings; },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    isLoaded(name) { return loaded[name]; },
    isServerConfirmed(name) { return loaded[name] && !meta[name].fromCache; },
    get ready() { return loaded.cards && loaded.categories && loaded.settings && loaded.transactions; },
    get settingsFromServer() { return settingsServer; },
    get errors() { return errors; },
    /** Ciclo dei mesi di budget (giorno di inizio + mesi personalizzati), ricreato solo quando cambiano le impostazioni. */
    cycle,

    start(userUid) {
      api.stop();
      uid = userUid;
      reset();
      windowStart = wantedWindow();
      listenStart = windowStart;
      txStart = null;
      loadPreCache();
      sub = repo.subscribe(handlers, windowStart);
      notify('data');
    },
    /** Un listener chiuso da un errore (es. limite giornaliero) non riparte da solo: lo si riapre qui. */
    retryErrored() {
      if (!uid || !sub || !Object.keys(errors).length) return false;
      sub.unsubscribe();
      errors = {};
      listenStart = windowStart;
      sub = repo.subscribe(handlers, windowStart);
      notify('data');
      return true;
    },
    stop() {
      if (sub) sub.unsubscribe();
      sub = null; uid = null; preFetch = null; listenStart = null; txStart = null;
      reset();
    },
    /** Da chiamare all'avvio, al ritorno in primo piano e a mezzanotte: sposta la finestra se è cambiato il mese. */
    checkWindow() {
      if (!uid || !sub) return;
      moveWindow(wantedWindow());
    },
    /** Carica lo storico completo (movimenti più vecchi della finestra) per il filtro "Tutto". */
    loadHistory() {
      if (!uid) return;
      if (history.docs && history.boundary === windowStart && history.status === 'ok' && history.ledger === settings.ledgerVersion) return;
      history.status = 'loading';
      notify('data');
      ensurePre(true);
    },
    retryPre() { if (pre.status !== 'ok') ensurePre(true); },

    /* ---------------- Stato di sincronizzazione ---------------- */
    trackWrite(promise) {
      pending += 1;
      notify('meta');
      const done = () => { pending = Math.max(0, pending - 1); notify('meta'); };
      promise.then(done, done);
      return promise;
    },
    get pendingWrites() { return pending; },
    syncInfo() {
      const names = NAMES.filter(n => loaded[n]);
      return {
        pending,
        hasPendingWrites: names.some(n => meta[n].hasPendingWrites),
        fromCache: names.length === 0 || names.some(n => meta[n].fromCache),
        loadedAll: NAMES.every(n => loaded[n])
      };
    }
  };
  return api;
}

/** Cancella la cache locale dei totali (uscita dall'account). */
export function clearStoreCache(storage) { try { if (storage) storage.removeItem(PRE_KEY); } catch (e) { /* ignora */ } }
