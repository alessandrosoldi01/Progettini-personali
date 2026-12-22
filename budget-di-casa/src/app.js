/* App: decide quale schermata mostrare (accesso, "Chi sei?", configurazione iniziale, app vera e propria)
   e ridisegna la vista corrente quando arrivano dati nuovi (anche dall'altro telefono) senza disturbare
   chi sta scrivendo o toccando lo schermo. */
import { signOut } from 'firebase/auth';
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { ctx } from './ctx.js';
import { $, h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { Theme, Look, Toast, Modal, Dialog, Anim } from './ui/ui.js';
import { Prefs } from './ui/prefs.js';
import { Splash } from './ui/splash.js';
import { SyncBar } from './ui/syncbar.js';
import { Calc } from './core/calc.js';
import { clearStoreCache } from './data/store.js';
import { errorMessage } from './data/actions.js';
import { Login, Profile, Denied } from './views/auth.js';
import { Onboarding } from './views/onboarding.js';
import { Home } from './views/home.js';
import { Insight } from './views/insight.js';
import { Settings } from './views/settings.js';
import { Entry } from './views/entry.js';
import { Plus } from './views/plus.js';

const LOAD_SLOW_MS = 10000;

function storage() { try { return window.localStorage; } catch (e) { return null; } }

export const App = {
  uid: null,
  screen: null,           // 'login' | 'loading' | 'denied' | 'profile' | 'onboarding' | 'main'
  tab: 'home',            // 'home' | 'insight' | 'settings'
  sel: null,              // carta selezionata nella Home
  month: null,            // mese di budget scelto in Insight ({y, m}); null = quello in corso
  filters: Calc.defaultFilters(),
  txLimit: 60,
  animateCards: false,
  onboarding: null,       // deciso una volta per sessione
  loadSlow: false,
  loadTimer: null,
  refreshTimer: null,
  pointerDown: false,
  lastScroll: 0,
  seeding: false,
  seedTries: 0,
  shownErrors: new Set(),
  loggingOut: false,
  day: null,

  today() { return ctx.today(); },
  cy() { return ctx.store.cycle(); },
  get state() { return ctx.store.state; },

  init() {
    document.addEventListener('keydown', App.onKey);
    document.addEventListener('pointerdown', () => { App.pointerDown = true; }, { capture: true, passive: true });
    const up = () => { App.pointerDown = false; };
    document.addEventListener('pointerup', up, { capture: true, passive: true });
    document.addEventListener('pointercancel', up, { capture: true, passive: true });
    document.addEventListener('scroll', () => { App.lastScroll = Date.now(); }, { capture: true, passive: true });
    $('#main').addEventListener('focusout', () => { if (App.refreshTimer === null && App.pendingRefresh) App.queueRefresh(); });
    // tema Automatico della grafica Nuova: segue l'iPhone quando passa da chiaro a scuro
    const dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (dark) dark.addEventListener('change', () => {
      if (!Look.isNew() || Prefs.get().skin !== 'auto') return;
      Theme.apply(document.documentElement.dataset.theme === 'orchidea' ? 'giu' : 'ale');
      if (App.screen === 'main') App.queueRefresh();
    });
    App.day = App.today();
    setInterval(App.tick, 30000);
  },

  /** Ogni 30 s e al ritorno in primo piano: cambio di giorno/mese e listener da riaprire. */
  tick() {
    if (!App.uid || App.loggingOut) return;
    const d = App.today();
    if (d !== App.day) {
      App.day = d;
      ctx.store.checkWindow();
      if (App.screen === 'main') App.queueRefresh();
    }
  },
  onVisible() {
    App.tick();
    if (App.uid && !App.isDenied() && ctx.store.retryErrored()) App.shownErrors.clear();
    SyncBar.update();
  },

  /* ---------------- Autenticazione ---------------- */
  onAuth(user) {
    if (App.loggingOut) return;
    if (!user) {
      App.uid = null;
      ctx.store.stop();
      App.resetSession();
      Theme.apply(null);
      Modal.closeAll();
      App.screen = 'login';
      Login.render();
      Splash.hide();
      return;
    }
    if (App.uid === user.uid) return;
    App.uid = user.uid;
    App.resetSession();
    App.screen = 'loading';
    Theme.apply(Prefs.get().lastPerson);
    Splash.show('Caricamento dei dati…');
    ctx.store.start(user.uid);
    clearTimeout(App.loadTimer);
    App.loadTimer = setTimeout(() => { App.loadSlow = true; App.decide(); }, LOAD_SLOW_MS);
  },
  resetSession() {
    App.tab = 'home'; App.sel = null; App.month = null; App.filters = Calc.defaultFilters(); App.txLimit = 60;
    App.onboarding = null; App.loadSlow = false; App.seedTries = 0; App.shownErrors = new Set();
    Anim.shown = {};
  },

  /* ---------------- Dati in arrivo ---------------- */
  onStoreChange(kind) {
    SyncBar.update();
    if (kind === 'meta' && App.screen === 'main') return; // cambia solo lo stato di sincronizzazione
    App.decide();
  },
  isDenied() {
    const e = ctx.store.errors;
    return e.settings === 'permission-denied' || e.cards === 'permission-denied' || e.transactions === 'permission-denied';
  },
  reportErrors() {
    const e = ctx.store.errors;
    for (const name of Object.keys(e)) {
      const key = name + ':' + e[name];
      if (App.shownErrors.has(key)) continue;
      App.shownErrors.add(key);
      Toast.error(errorMessage({ code: e[name] }));
    }
  },
  /** Sceglie la schermata in base allo stato dei dati. Idempotente. */
  decide() {
    if (!App.uid || App.loggingOut) return;
    const store = ctx.store;
    if (App.isDenied()) { App.show('denied'); return; }
    App.reportErrors();
    if (!store.ready) {
      App.show('loading');
      if (App.loadSlow) Splash.text(navigator.onLine ? 'La connessione è lenta: ancora un momento…' : 'Sei offline: per il primo accesso serve la connessione.');
      return;
    }
    const s = store.state;
    if (!s.me) {
      // prima di chiedere "Chi sei?" aspetta la conferma del server (offline o dopo 10 s si procede comunque)
      if (!store.settingsFromServer && navigator.onLine && !App.loadSlow) { App.show('loading'); return; }
      App.show('profile');
      return;
    }
    if (Prefs.get().lastPerson !== s.me) Prefs.set({ lastPerson: s.me });
    if (document.documentElement.dataset.theme !== (s.me === 'giu' ? 'orchidea' : 'aurora')) Theme.apply(s.me);
    App.maybeSeed(s);
    if (App.onboarding === null) {
      const known = store.isServerConfirmed('cards') || !navigator.onLine || App.loadSlow;
      if (!known) { App.show('loading'); return; }
      App.onboarding = Calc.myCards(s, true).length === 0 && !Prefs.laterFor(App.uid);
    }
    App.show(App.onboarding ? 'onboarding' : 'main');
  },
  show(screen) {
    if (screen === App.screen) {
      if (screen === 'main') App.queueRefresh();
      else if (screen === 'profile') Profile.refresh();
      else if (screen === 'onboarding') Onboarding.refresh();
      return;
    }
    const prev = App.screen;
    App.screen = screen;
    if (screen !== 'loading') { clearTimeout(App.loadTimer); Splash.hide(); }
    if (prev === 'main' || screen !== 'main') Modal.closeAll();
    if (screen === 'loading') { Splash.show(); return; }
    if (screen === 'denied') { Denied.render(); return; }
    if (screen === 'profile') { Profile.render(); return; }
    if (screen === 'onboarding') { Onboarding.render(); return; }
    App.animateCards = true;
    App.render({ focus: true, top: true });
    App.animateCards = false;
  },
  /** Fine della configurazione iniziale ("Inizia" o "Più tardi"). */
  finishOnboarding(later) {
    if (later) Prefs.setLater(App.uid, true);
    App.onboarding = false;
    App.sel = null; // la Home parte dalla prima carta

    App.decide();
  },
  maybeSeed(s) {
    if (App.seeding || App.seedTries >= 3 || s.categories.length || !ctx.store.isServerConfirmed('categories') || !navigator.onLine) return;
    App.seeding = true;
    App.seedTries += 1;
    ctx.actions.seedCategories()
      .catch(err => { if (App.seedTries >= 3) Toast.error(errorMessage(err)); })
      .finally(() => { App.seeding = false; });
  },

  /* ---------------- Ridisegno ---------------- */
  pendingRefresh: false,
  queueRefresh() {
    App.pendingRefresh = true;
    if (App.refreshTimer !== null) return;
    App.refreshTimer = setTimeout(App.flushRefresh, 60);
  },
  /** Chi sta scrivendo in un campo della pagina, tenendo il dito sullo schermo o scorrendo non va disturbato. */
  isBusy() {
    const ae = document.activeElement;
    const typing = !!ae && !!ae.closest && !!ae.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
    return typing || App.pointerDown || Date.now() - App.lastScroll < 250;
  },
  flushRefresh() {
    App.refreshTimer = null;
    if (!App.pendingRefresh || App.screen !== 'main') { App.pendingRefresh = false; return; }
    if (App.isBusy()) { App.refreshTimer = setTimeout(App.flushRefresh, 350); return; }
    App.pendingRefresh = false;
    App.render({ keep: true });
  },
  captureFocus() {
    const ae = document.activeElement;
    if (!ae || ae === document.body || !ae.closest || !ae.closest('#main, #nav')) return null;
    let sel = null;
    try { if (typeof ae.selectionStart === 'number') sel = [ae.selectionStart, ae.selectionEnd]; } catch (e) { sel = null; }
    return { id: ae.id || null, fk: (ae.dataset && ae.dataset.fk) || null, sel };
  },
  restoreFocus(f) {
    let el = f.id ? document.getElementById(f.id) : null;
    if (!el && f.fk) el = document.querySelector('[data-fk="' + CSS.escape(f.fk) + '"]');
    if (!el) return;
    try { el.focus({ preventScroll: true }); if (f.sel && el.setSelectionRange) el.setSelectionRange(f.sel[0], f.sel[1]); } catch (e) { /* ignora */ }
  },
  /**
   * Ridisegna la scheda corrente. opts: top (torna in cima), focus (titolo), focusSel, anchor,
   * keep (aggiornamento in tempo reale: mantiene scroll e focus, niente animazioni).
   */
  render(opts) {
    const o = opts || {};
    if (App.screen !== 'main') return;
    App.pendingRefresh = false;
    const main = $('#main');
    const f = o.keep ? App.captureFocus() : null;
    const y = window.scrollY;
    $('#nav').hidden = false;
    Nav.render();
    const view = App.tab === 'insight' ? Insight.render() : App.tab === 'settings' ? Settings.render() : Home.render();
    if (o.top) view.classList.add('view-enter');
    main.replaceChildren(view);
    if (App.tab === 'home') Home.mounted();
    if (App.tab === 'insight') Insight.mounted();
    Plus.refresh();
    Anim.fills(view, !!o.keep);
    if (o.anchor) {
      const a = document.getElementById(o.anchor);
      if (a) { a.scrollIntoView({ block: 'start' }); try { a.focus({ preventScroll: true }); } catch (e) { /* ignora */ } return; }
    }
    window.scrollTo(0, o.top ? 0 : y);
    if (f) { App.restoreFocus(f); return; }
    if (o.focusSel) { const el = $(o.focusSel); if (el) { el.focus({ preventScroll: true }); return; } }
    if (o.focus) { const h1 = $('#main h1'); if (h1) h1.focus({ preventScroll: true }); }
  },
  setTab(tab, opts) {
    App.tab = tab;
    App.render(Object.assign({ focus: true, top: true }, opts || {}));
  },

  /* ---------------- Tastiera (tastierino dell'importo su computer) ---------------- */
  onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const entry = $('#dlg-entry');
    const topOpen = Array.from(document.querySelectorAll('dialog[open]')).pop();
    if (topOpen === entry && !typing) {
      if (/^\d$/.test(e.key)) { Entry.press(e.key); e.preventDefault(); }
      else if (e.key === ',' || e.key === '.') { Entry.press(','); e.preventDefault(); }
      else if (e.key === 'Backspace') { Entry.press('back'); e.preventDefault(); }
    }
  },

  /* ---------------- Uscita ---------------- */
  async logout(opts) {
    const o = opts || {};
    const info = ctx.store.syncInfo();
    if (info.pending > 0 || info.hasPendingWrites) {
      const ok = await Dialog.confirm({
        title: 'Ci sono modifiche non ancora inviate',
        message: 'Sono state fatte senza connessione e non sono ancora arrivate al server. Se esci adesso andranno perse. Conviene attendere di essere online.',
        confirmText: 'Esci comunque', cancelText: 'Resta', danger: true
      });
      if (!ok) return;
    } else if (o.confirm) {
      const ok = await Dialog.confirm({
        title: 'Uscire dall’account?',
        message: 'Per rientrare su questo telefono serviranno di nuovo email e password. I dati restano salvati e condivisi.',
        confirmText: 'Esci'
      });
      if (!ok) return;
    }
    App.loggingOut = true;
    Modal.closeAll();
    Splash.show('Uscita in corso…');
    ctx.store.stop();
    clearStoreCache(storage());
    Prefs.set({ lastPerson: null });
    try { await signOut(ctx.fb.auth); } catch (e) { /* si ricarica comunque */ }
    // cancella anche la copia locale dei dati condivisi: il prossimo account parte pulito
    try { await terminate(ctx.fb.db); await clearIndexedDbPersistence(ctx.fb.db); } catch (e) { /* altra scheda aperta: pazienza */ }
    window.location.reload();
  }
};

/* ---------------- Barra di navigazione ---------------- */
export const Nav = {
  render() {
    const items = [['home', 'Home', 'navHome'], ['insight', 'Insight', 'navInsight'], ['settings', 'Impostazioni', 'navSettings']];
    $('#nav').replaceChildren(...items.map(([id, label, ic]) => h('button', {
      class: 'navb', type: 'button', id: 'nav-' + id, 'aria-current': App.tab === id ? 'page' : null,
      onclick: () => { if (App.tab !== id) App.setTab(id); else window.scrollTo({ top: 0, behavior: Anim.reduced() ? 'auto' : 'smooth' }); }
    }, icon(ic, 24, 1.9), label)));
  }
};

/** Nota sui saldi quando i movimenti più vecchi della finestra non sono (ancora) conteggiati. */
export function balanceNote(s) {
  if (s.preStatus === 'ok' || s.preStatus === 'cached') return null;
  if (s.preStatus === 'approx') return h('p', { class: 'hint balnote', id: 'bal-note' }, 'Saldi calcolati con i dati disponibili offline.');
  if (s.preStatus === 'error') {
    return h('p', { class: 'hint balnote', id: 'bal-note' }, 'Saldi provvisori: non è stato possibile leggere i movimenti più vecchi.',
      h('button', { class: 'linkbtn sm', type: 'button', id: 'bal-retry', onclick: () => ctx.store.retryPre() }, 'Riprova'));
  }
  return h('p', { class: 'hint balnote', id: 'bal-note' }, h('span', { class: 'spinner sm', 'aria-hidden': 'true' }), 'Calcolo dei saldi in corso…');
}
