/* Costanti condivise (nessuna dipendenza dal DOM o da Firebase). */

export const NBSP = '\u00a0';
export const MINUS = '−';
export const MAX_CENTS = 99999999; // 999.999,99 €
export const MAX_INT_DIGITS = 6;
export const TIME_ZONE = 'Europe/Rome';

export const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

/** Le due persone della famiglia. L'associazione persona <-> account vive in settings/profile-<uid>. */
export const PEOPLE = [
  { id: 'ale', name: 'Alessandro', initial: 'A', theme: 'aurora', themeName: 'Aurora' },
  { id: 'giu', name: 'Giulia', initial: 'G', theme: 'orchidea', themeName: 'Orchidea' }
];
export const PERSON_IDS = PEOPLE.map(p => p.id);

export const CARD_STYLES = [
  { id: 'aurora', name: 'Aurora' }, { id: 'orchidea', name: 'Orchidea' }, { id: 'oceano', name: 'Oceano' },
  { id: 'tramonto', name: 'Tramonto' }, { id: 'notte', name: 'Notte' }, { id: 'smeraldo', name: 'Smeraldo' },
  { id: 'mps', name: 'MPS' }, { id: 'buddy', name: 'Buddybank' }
];
export const CARD_STYLE_IDS = CARD_STYLES.map(s => s.id);

export const PERIODS = [
  { id: 'month', label: 'Questo mese' }, { id: 'prev', label: 'Mese scorso' },
  { id: '30d', label: 'Ultimi 30 giorni' }, { id: 'all', label: 'Tutto' }
];

export const TX_TYPES = ['expense', 'income', 'transfer'];
export const TX_LABEL = { expense: 'Spesa', income: 'Ricarica', transfer: 'Giroconto' };
/** Etichetta dei giroconti verso la carta Contanti (prelievi): stesso tipo 'transfer', riconosciuti dal destinatario. */
export const WITHDRAWAL_LABEL = 'Prelievo';

/**
 * Carta "Contanti" di casa: UNA sola, condivisa da Alessandro e Giulia, con id fisso (creata al primo prelievo
 * in una transazione, così due telefoni non creano doppioni). ownerUid è chi l'ha creata, solo per compatibilità
 * con le regole Firestore; l'app la tratta come carta di famiglia (shared: true, nessun titolare).
 */
export const CASH_CARD_ID = 'contanti-casa';
export const CASH_CARD = { name: 'Contanti', style: 'smeraldo' };

/** Icone disponibili per le categorie (nomi validati quando si leggono dal database). */
export const CAT_ICON_CHOICES = ['cart', 'home', 'bolt', 'car', 'heart', 'ticket', 'fork', 'shirt', 'kids', 'gift', 'tag', 'up', 'plusc', 'card', 'calendar', 'wallet', 'repeat', 'pencil'];

/**
 * Categorie predefinite: create in `categories` al primo avvio se la collezione è vuota.
 * Gli id sono deterministici, così due telefoni che partono insieme non creano doppioni.
 */
export const DEFAULT_CATEGORIES = [
  { id: 'alimentari', name: 'Alimentari', icon: 'cart', kind: 'expense' },
  { id: 'casa', name: 'Casa', icon: 'home', kind: 'expense' },
  { id: 'bollette', name: 'Bollette', icon: 'bolt', kind: 'expense' },
  { id: 'auto', name: 'Auto/carburante', icon: 'car', kind: 'expense' },
  { id: 'salute', name: 'Salute', icon: 'heart', kind: 'expense' },
  { id: 'svago', name: 'Svago', icon: 'ticket', kind: 'expense' },
  { id: 'ristoranti', name: 'Ristoranti', icon: 'fork', kind: 'expense' },
  { id: 'abbigliamento', name: 'Abbigliamento', icon: 'shirt', kind: 'expense' },
  { id: 'figli', name: 'Figli', icon: 'kids', kind: 'expense' },
  { id: 'regali', name: 'Regali', icon: 'gift', kind: 'expense' },
  { id: 'altro', name: 'Altro', icon: 'tag', kind: 'expense' },
  { id: 'stipendio', name: 'Stipendio', icon: 'up', kind: 'income' },
  { id: 'altro-entrate', name: 'Altro', icon: 'plusc', kind: 'income' }
];

/** Giorno di inizio del "mese di budget" (27 dic -> 26 gen = "Gennaio"). */
export const DEFAULT_CYCLE_START = 27;

/**
 * Mesi di budget tenuti "in diretta" (listener Firestore). Copre il grafico degli ultimi 6 mesi,
 * il confronto sullo stesso periodo e i filtri. I movimenti più vecchi si caricano su richiesta
 * e i loro totali per carta sono riassunti (vedi core/calc.js -> preSums).
 */
export const LIVE_MONTHS = 6;

/** Nomi dei documenti in `settings`. */
export const SETTINGS_DOCS = {
  cycle: 'budget-cycle',
  ledger: 'ledger',
  tripPrefix: 'trip-',
  profilePrefix: 'profile-',
  personPrefix: 'person-'
};

/** Quante chiavi mensili tenere nello storico "gestito" di una spesa ricorrente. */
export const RECURRING_HANDLED_KEEP = 6;
