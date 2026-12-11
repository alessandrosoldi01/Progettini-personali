/* Inizializzazione di Firebase (solo Auth email+password e Firestore, nient'altro).
   - Auth con persistenza locale (IndexedDB, poi localStorage): si accede una volta sola per telefono.
     Nessun popup/redirect: così non vengono caricati iframe o script di terze parti.
   - Firestore con cache persistente e gestione di più schede: funziona offline e
     sincronizza da solo quando torna la rete. */
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator } from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, connectFirestoreEmulator
} from 'firebase/firestore';
import { firebaseConfig } from '../firebase-config.js';

const EMU_FLAG = 'bdc.emulator';

function storageOrNull() {
  try { const s = window.localStorage; s.getItem('x'); return s; } catch (e) { return null; }
}

/**
 * Emulatori Firebase SOLO per i test automatici: la pagina deve essere servita da localhost/127.0.0.1
 * e aperta con ?emulator=1 (il server di sviluppo inoltra le chiamate agli emulatori sulla stessa origine).
 * Su GitHub Pages questa funzione restituisce sempre null.
 */
export function emulatorTarget(loc, storage) {
  const l = loc || window.location;
  const st = storage === undefined ? storageOrNull() : storage;
  if (l.hostname !== 'localhost' && l.hostname !== '127.0.0.1') return null;
  const q = new URLSearchParams(l.search).get('emulator');
  if (st) {
    if (q === '1') st.setItem(EMU_FLAG, '1');
    else if (q === '0') st.removeItem(EMU_FLAG);
  }
  const on = q === '1' || (st && st.getItem(EMU_FLAG) === '1');
  if (!on) return null;
  return { host: l.hostname, port: Number(l.port) || (l.protocol === 'https:' ? 443 : 80), origin: l.origin };
}

/** Progetto fittizio usato con gli emulatori: i test non possono raggiungere il progetto reale. */
export const EMULATOR_PROJECT_ID = 'demo-budget-di-casa';

export function initFirebase() {
  const emu = emulatorTarget();
  const config = emu
    ? Object.assign({}, firebaseConfig, { apiKey: 'demo-api-key', projectId: EMULATOR_PROJECT_ID, authDomain: EMULATOR_PROJECT_ID + '.firebaseapp.com' })
    : firebaseConfig;
  const app = initializeApp(config);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  auth.languageCode = 'it';
  let db;
  let persistent = true;
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true
    });
  } catch (e) {
    persistent = false;
    db = initializeFirestore(app, { localCache: memoryLocalCache(), ignoreUndefinedProperties: true });
  }
  if (emu) {
    connectAuthEmulator(auth, emu.origin, { disableWarnings: true });
    connectFirestoreEmulator(db, emu.host, emu.port);
  }
  return { app, auth, db, persistent, emulator: !!emu, projectId: config.projectId };
}
