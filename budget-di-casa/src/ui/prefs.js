/* Preferenze di QUESTO telefono (non condivise): grafica (Classica o Nuova) e suo tema, tema chiaro/scuro
   della Classica, onboarding rimandato,
   carta scelta l'ultima volta per ogni formato di screenshot importato. */
const KEY = 'bdc.prefs.v1';
let cache = null;

function storage() { try { return window.localStorage; } catch (e) { return null; } }
function importCards(v) {
  const out = {};
  if (v && typeof v === 'object') for (const k of ['mps', 'buddy', 'generic']) if (typeof v[k] === 'string' && v[k].length <= 128) out[k] = v[k];
  return out;
}

export const Prefs = {
  get() {
    if (cache) return cache;
    let p = {};
    try { const s = storage(); p = JSON.parse((s && s.getItem(KEY)) || '{}') || {}; } catch (e) { p = {}; }
    cache = {
      mode: p.mode === 'light' ? 'light' : 'dark',
      // grafica: 'nuova' (predefinita, tema Wallet) o 'classica'. Dalla 1.5 la prima apertura passa a Wallet una volta
      // sola (lookV); da lì in poi vale la scelta fatta in Impostazioni
      look: p.lookV === 2 && p.look === 'classica' ? 'classica' : 'nuova', lookV: 2,
      skin: ['wallet', 'minimal', 'notte', 'auto'].includes(p.skin) ? p.skin : 'wallet',
      // "Il nostro mese": ultimo mese già visto o saltato su questo telefono ("YYYY-MM")
      storySeen: typeof p.storySeen === 'string' && /^\d{4}-\d{2}$/.test(p.storySeen) ? p.storySeen : null,
      onboardingLater: p.onboardingLater && typeof p.onboardingLater === 'object' ? p.onboardingLater : {},
      // ultima persona che ha usato l'app su questo telefono: serve solo a colorare l'avvio con il suo tema
      lastPerson: p.lastPerson === 'ale' || p.lastPerson === 'giu' ? p.lastPerson : null,
      // posizione dei Contanti tra le proprie carte in Home (quante carte prima); null = in fondo
      cashPos: Number.isInteger(p.cashPos) && p.cashPos >= 0 && p.cashPos < 1000 ? p.cashPos : null,
      // importazione da screenshot: { mps|buddy|generic: id della carta }
      importCards: importCards(p.importCards)
    };
    return cache;
  },
  set(patch) {
    cache = Object.assign({}, Prefs.get(), patch);
    try { const s = storage(); if (s) s.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* memoria non disponibile */ }
    return cache;
  },
  laterFor(uid) { return !!Prefs.get().onboardingLater[uid]; },
  setLater(uid, v) {
    const m = Object.assign({}, Prefs.get().onboardingLater);
    if (v) m[uid] = true; else delete m[uid];
    Prefs.set({ onboardingLater: m });
  }
};
