/* Model: conversione tra documenti Firestore e oggetti dell'app.
   Tutti i dati letti sono trattati come NON fidati: tipi, lunghezze e valori vengono controllati,
   e un documento malformato viene scartato (o normalizzato) invece di rompere l'app.
   Funzioni pure: nessuna dipendenza da Firebase. */
import { CASH_CARD_ID, CASH_CARD, MAX_CENTS, PERSON_IDS, CAT_ICON_CHOICES, TX_TYPES, SETTINGS_DOCS, DEFAULT_CYCLE_START, RECURRING_HANDLED_KEEP } from './constants.js';
import { Dates } from './dates.js';
import { normalizeStart, cleanOverrides } from './cycle.js';
import { CardStyle } from './card-style.js';

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const Model = {
  /** Timestamp Firestore (o numero) -> millisecondi; 0 se assente. */
  millis(v) {
    if (v && typeof v.toMillis === 'function') { try { return v.toMillis(); } catch (e) { return 0; } }
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  },
  str(v, max) {
    if (typeof v !== 'string') return '';
    // niente caratteri di controllo: il testo finisce solo in textContent, ma resta pulito anche nel CSV
    return v.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
  },
  isId(v) { return typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/'); },
  cents(v) { return Number.isSafeInteger(v) && Math.abs(v) <= MAX_CENTS ? v : null; },
  positiveCents(v) { return Number.isSafeInteger(v) && v > 0 && v <= MAX_CENTS ? v : null; },
  personId(v) { return PERSON_IDS.includes(v) ? v : null; },
  personOf(profiles, uid) { return profiles && typeof uid === 'string' && hasOwn(profiles, uid) ? profiles[uid] : null; },

  /* ---------------- Lettura ---------------- */
  card(id, d, profiles) {
    if (!Model.isId(id) || !d || !Model.isId(d.ownerUid)) return null;
    const name = Model.str(d.name, 40);
    if (!name) return null;
    const last4 = typeof d.last4 === 'string' && /^\d{4}$/.test(d.last4) ? d.last4 : '';
    // la carta Contanti condivisa vale solo con il suo id fisso: un flag "shared" altrove si ignora
    const shared = id === CASH_CARD_ID && d.shared === true;
    const rawStyle = CardStyle.valid(d.style) ? d.style : 'aurora', styleSet = d.styleSet === true;
    return {
      id, ownerUid: d.ownerUid, shared,
      ownerId: shared ? null : (Model.personOf(profiles, d.ownerUid) || Model.personId(d.ownerId)),
      name, last4,
      // stile mostrato (MPS e Buddybank si riconoscono da soli) e stile salvato; styleSet = scelto a mano
      style: shared ? rawStyle : CardStyle.effective(id, name, rawStyle, styleSet), rawStyle, styleSet,
      initialCents: Model.cents(d.initialCents) ?? 0,
      archived: d.archived === true,
      order: Number.isFinite(d.order) ? d.order : null,
      createdAt: Model.millis(d.createdAt)
    };
  },
  /** Ordine di visualizzazione delle carte: prima quelle ordinate a mano (0, 1, 2…), poi le altre per data di creazione. */
  cardCompare(a, b) {
    const key = c => (Number.isFinite(c.order) ? c.order : (c.createdAt || Number.MAX_SAFE_INTEGER));
    return (key(a) - key(b)) || ((a.createdAt || 0) - (b.createdAt || 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  },

  tx(id, d, profiles) {
    if (!Model.isId(id) || !d || !TX_TYPES.includes(d.type)) return null;
    const amountCents = Model.positiveCents(d.amountCents);
    if (amountCents === null || !Dates.isValid(d.date)) return null;
    const t = {
      id, type: d.type, amountCents, date: d.date,
      note: Model.str(d.note, 80),
      createdBy: Model.isId(d.createdBy) ? d.createdBy : '',
      authorId: Model.personOf(profiles, d.createdBy) || Model.personId(d.authorId),
      createdAt: Model.millis(d.createdAt), updatedAt: Model.millis(d.updatedAt),
      recurringId: Model.isId(d.recurringId) ? d.recurringId : null
    };
    if (d.type === 'transfer') {
      if (!Model.isId(d.fromCardId) || !Model.isId(d.toCardId)) return null;
      t.fromCardId = d.fromCardId; t.toCardId = d.toCardId;
    } else {
      if (!Model.isId(d.cardId)) return null;
      t.cardId = d.cardId; t.categoryId = Model.isId(d.categoryId) ? d.categoryId : null;
      if (d.type === 'expense') t.splitCents = Model.splitOf(d.splitCents, amountCents);
    }
    if (d.type === 'transfer' && d.settles && typeof d.settles === 'object') {
      const m = {};
      for (const k of Object.keys(d.settles).slice(0, 500)) if (Model.isId(k) && Model.positiveCents(d.settles[k]) !== null) m[k] = d.settles[k];
      if (Object.keys(m).length) t.settles = m;
    }
    return t;
  },

  /** Quota dell'altra persona in una spesa condivisa: 0 = non condivisa, mai più dell'importo. */
  splitOf(v, amountCents) { return Math.min(Model.positiveCents(v) || 0, amountCents); },
  category(id, d) {
    if (!Model.isId(id) || !d) return null;
    const name = Model.str(d.name, 30);
    if (!name || (d.kind !== 'expense' && d.kind !== 'income')) return null;
    return {
      id, name, kind: d.kind,
      icon: CAT_ICON_CHOICES.includes(d.icon) ? d.icon : 'tag',
      archived: d.archived === true,
      order: Number.isFinite(d.order) ? d.order : 1000,
      createdAt: Model.millis(d.createdAt)
    };
  },

  /** Documenti `budget`: "total" e "cat_<categoryId>", un documento per elemento. */
  budget(docs) {
    const out = { totalCents: 0, byCategory: {} };
    for (const { id, data } of docs) {
      if (!data) continue;
      const v = Model.cents(data.amountCents);
      if (v === null || v <= 0) continue;
      if (id === 'total') out.totalCents = v;
      else if (id.startsWith('cat_') && Model.isId(data.categoryId) && id === 'cat_' + data.categoryId) out.byCategory[data.categoryId] = v;
    }
    return out;
  },
  budgetDocId(categoryId) { return categoryId ? 'cat_' + categoryId : 'total'; },

  recurring(id, d) {
    if (!Model.isId(id) || !d) return null;
    const description = Model.str(d.description, 30);
    const amountCents = Model.positiveCents(d.amountCents);
    const day = Number.isInteger(d.day) && d.day >= 1 && d.day <= 31 ? d.day : null;
    if (!description || amountCents === null || day === null || !Model.isId(d.cardId)) return null;
    const handled = {};
    if (d.handled && typeof d.handled === 'object') {
      for (const k of Object.keys(d.handled)) {
        const h = d.handled[k];
        if (!/^\d{4}-\d{2}$/.test(k) || !h || (h.s !== 'confirmed' && h.s !== 'skipped')) continue;
        handled[k] = { s: h.s, tx: Model.isId(h.tx) ? h.tx : null };
      }
    }
    return {
      id, description, amountCents, day, cardId: d.cardId, splitCents: Model.splitOf(d.splitCents, amountCents),
      categoryId: Model.isId(d.categoryId) ? d.categoryId : null,
      active: d.active !== false, handled,
      createdAt: Model.millis(d.createdAt)
    };
  },

  /** Raccoglie i documenti di `settings`: profili, prenotazioni delle persone, mese di budget, versione dello storico. */
  settings(docs) {
    const out = { profiles: {}, claims: {}, cycleStart: DEFAULT_CYCLE_START, cycleSet: false, cycleOverrides: {}, ledgerVersion: 0, trips: [] };
    for (const { id, data } of docs) {
      if (!data) continue;
      if (id.startsWith(SETTINGS_DOCS.profilePrefix)) {
        const uid = id.slice(SETTINGS_DOCS.profilePrefix.length);
        if (Model.isId(uid) && data.uid === uid && Model.personId(data.personId)) out.profiles[uid] = data.personId;
      } else if (id.startsWith(SETTINGS_DOCS.personPrefix)) {
        const pid = Model.personId(id.slice(SETTINGS_DOCS.personPrefix.length));
        if (pid && Model.isId(data.uid)) out.claims[pid] = data.uid;
      } else if (id === SETTINGS_DOCS.cycle) {
        out.cycleStart = normalizeStart(data.startDay);
        out.cycleSet = true;
        // mesi con inizio personalizzato { "YYYY-MM": "YYYY-MM-DD" }: si tengono solo chiavi e date valide
        // (la coerenza tra mesi vicini la controlla createCycle, che ignora gli inizi che si sovrappongono)
        for (const o of cleanOverrides(data.overrides)) out.cycleOverrides[o.key] = o.date;
      } else if (id.startsWith(SETTINGS_DOCS.tripPrefix)) {
        const t = Model.trip(id.slice(SETTINGS_DOCS.tripPrefix.length), data);
        if (t) out.trips.push(t);
      } else if (id === SETTINGS_DOCS.ledger) {
        out.ledgerVersion = Number.isSafeInteger(data.version) ? data.version : 0;
      }
    }
    out.trips.sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : a.id < b.id ? -1 : 1));
    return out;
  },
  /** Viaggio o evento: { name, from, to, auto, tx: { idSpesa: true|false } }. I movimenti non vengono mai modificati. */
  trip(id, d) {
    if (!Model.isId(id) || !d) return null;
    const name = Model.str(d.name, 40);
    if (!name || !Dates.isValid(d.from) || !Dates.isValid(d.to) || d.to < d.from) return null;
    const tx = {};
    if (d.tx && typeof d.tx === 'object') for (const k of Object.keys(d.tx).slice(0, 3000)) if (Model.isId(k) && typeof d.tx[k] === 'boolean') tx[k] = d.tx[k];
    return { id, name, from: d.from, to: d.to, auto: d.auto !== false, tx };
  },

  /** Persona già associata a un altro account? (profili + prenotazioni) */
  personTakenBy(settings, personId, myUid) {
    if (settings.claims[personId] && settings.claims[personId] !== myUid) return settings.claims[personId];
    for (const uid of Object.keys(settings.profiles)) if (uid !== myUid && settings.profiles[uid] === personId) return uid;
    return null;
  },

  /* ---------------- Scrittura (i timestamp li aggiunge il repository) ---------------- */
  /** Campi di una transazione nuova. `createdBy` è sempre l'utente collegato (regole Firestore). */
  txDoc(draft, uid, personId) {
    const d = { type: draft.type, amountCents: draft.amountCents, date: draft.date, note: Model.str(draft.note, 80), createdBy: uid, authorId: personId };
    if (draft.type === 'transfer') { d.fromCardId = draft.fromCardId; d.toCardId = draft.toCardId; }
    else { d.cardId = draft.cardId; d.categoryId = draft.categoryId; }
    if (draft.type === 'expense' && draft.splitCents) d.splitCents = draft.splitCents;
    if (draft.type === 'transfer' && draft.settles) d.settles = draft.settles;
    if (draft.recurringId) d.recurringId = draft.recurringId;
    return d;
  },
  /** Solo i campi modificabili di una transazione esistente (il tipo e l'autore non cambiano). */
  txPatch(original, draft) {
    const keys = original.type === 'transfer' ? ['amountCents', 'date', 'note', 'fromCardId', 'toCardId'] : ['amountCents', 'date', 'note', 'cardId', 'categoryId', 'splitCents'];
    const next = Object.assign({}, draft, { note: Model.str(draft.note, 80) });
    return Model.changed(original, next, keys);
  },
  cardDoc(card, uid, personId) {
    return { ownerUid: uid, ownerId: personId, name: Model.str(card.name, 40), style: card.style, last4: card.last4 || '', initialCents: card.initialCents, archived: !!card.archived, ...(card.styleSet ? { styleSet: true } : {}), ...(Number.isFinite(card.order) ? { order: card.order } : {}) };
  },
  /** Carta Contanti condivisa (creata una volta sola, vedi repo.ensureCashCard). ownerUid = chi la crea (regole). */
  cashCardDoc(uid) {
    return { shared: true, ownerUid: uid, name: CASH_CARD.name, style: CASH_CARD.style, last4: '', initialCents: 0, archived: false };
  },
  categoryDoc(cat) {
    return { name: Model.str(cat.name, 30), icon: cat.icon, kind: cat.kind, archived: !!cat.archived, order: Number.isFinite(cat.order) ? cat.order : 1000 };
  },
  recurringDoc(rec) {
    return { description: Model.str(rec.description, 30), cardId: rec.cardId, categoryId: rec.categoryId, amountCents: rec.amountCents, day: rec.day, active: rec.active !== false, splitCents: rec.splitCents || 0 };
  },
  /** Chiavi da rimuovere dallo storico "gestito" per tenerne al massimo RECURRING_HANDLED_KEEP (le più recenti). */
  handledToPrune(handled, addingKey) {
    const keys = Object.keys(handled || {}).filter(k => k !== addingKey).sort().reverse();
    return keys.slice(RECURRING_HANDLED_KEEP - 1);
  },
  /** Oggetto con i soli campi cambiati (confronto per valore). */
  changed(before, after, keys) {
    const out = {};
    for (const k of keys) {
      const a = before ? before[k] : undefined, b = after[k];
      if (b === undefined) continue;
      if (a !== b) out[k] = b;
    }
    return out;
  }
};
