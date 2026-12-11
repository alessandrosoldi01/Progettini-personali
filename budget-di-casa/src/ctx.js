/* Servizi condivisi (impostati una volta da main.js). Evita dipendenze circolari tra i moduli. */
import { Dates } from './core/dates.js';

export const ctx = {
  fb: null,       // { app, auth, db, persistent, emulator }
  repo: null,     // data/repo.js
  store: null,    // data/store.js
  actions: null,  // data/actions.js
  today: () => Dates.today()
};
