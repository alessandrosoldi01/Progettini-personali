/* Avvio dell'app: Firebase (Auth + Firestore), repository, store in tempo reale, interfaccia. */
import { onAuthStateChanged } from 'firebase/auth';
import { ctx } from './ctx.js';
import { initFirebase } from './data/firebase.js';
import { createRepo } from './data/repo.js';
import { createStore } from './data/store.js';
import { createActions } from './data/actions.js';
import { Modal, Toast, Theme } from './ui/ui.js';
import { initPress } from './ui/moment.js';
import { Prefs } from './ui/prefs.js';
import { Splash } from './ui/splash.js';
import { SyncBar } from './ui/syncbar.js';
import { App } from './app.js';
import { CardStyle } from './core/card-style.js';
import { registerServiceWorker } from './sw-register.js';

function storage() { try { const s = window.localStorage; s.getItem('x'); return s; } catch (e) { return null; } }

function start() {
  Theme.apply(Prefs.get().lastPerson);
  CardStyle.hints = Prefs.get().importCards;
  let fb;
  try {
    fb = initFirebase();
  } catch (e) {
    Splash.show('Impossibile avviare l’app su questo browser. Prova ad aggiornare iOS o ad aprirla con Safari.');
    return;
  }
  ctx.fb = fb;
  ctx.repo = createRepo(fb.db);
  ctx.store = createStore({ repo: ctx.repo, storage: storage(), today: ctx.today, onlineFn: () => navigator.onLine !== false });
  ctx.actions = createActions({ repo: ctx.repo, store: ctx.store, today: ctx.today, onError: msg => Toast.error(msg) });
  Modal.init();
  initPress();
  App.init();
  ctx.store.onChange(kind => App.onStoreChange(kind));
  window.addEventListener('online', () => SyncBar.update());
  window.addEventListener('offline', () => SyncBar.update());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') App.onVisible(); });
  Splash.text('Accesso…');
  onAuthStateChanged(fb.auth, user => App.onAuth(user), () => App.onAuth(null));
  registerServiceWorker();
  // solo con gli emulatori locali (test automatici): accesso allo stato per le verifiche
  if (fb.emulator) window.__bdcTest = { syncInfo: () => ctx.store.syncInfo(), state: () => ctx.store.state, settings: () => ctx.store.settings, actions: ctx.actions };
}

start();
