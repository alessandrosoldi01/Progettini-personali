/* Indicatore dello stato di sincronizzazione, mostrato sotto l'intestazione di ogni schermata.
   - "Sincronizzato": tutto confermato dal server;
   - "Sincronizzazione in corso": ci sono modifiche in invio o dati non ancora confermati;
   - "Offline: le modifiche si invieranno alla riconnessione": niente rete (o server irraggiungibile). */
import { h } from './dom.js';
import { icon } from './icons.js';
import { Toast } from './ui.js';
import { ctx } from '../ctx.js';

const TEXT = {
  synced: 'Sincronizzato',
  syncing: 'Sincronizzazione in corso',
  offline: 'Offline: le modifiche si invieranno alla riconnessione'
};
const ICON = { synced: 'cloud', syncing: 'sync', offline: 'cloudOff' };
const CLS = { synced: 'ok', syncing: 'busy', offline: 'off' };
const UNREACHABLE_MS = 8000;

let cacheSince = null;
let last = null;
let timer = null;

export const SyncBar = {
  el() {
    const el = h('div', { class: 'syncbar', 'data-sync': '' });
    SyncBar.paint(el, SyncBar.status(), true);
    return el;
  },
  status() {
    if (!ctx.store) return 'syncing';
    const info = ctx.store.syncInfo();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    if (info.fromCache) {
      if (cacheSince === null) cacheSince = Date.now();
      if (Date.now() - cacheSince > UNREACHABLE_MS) return 'offline';
    } else cacheSince = null;
    if (info.pending > 0 || info.hasPendingWrites || info.fromCache) return 'syncing';
    return 'synced';
  },
  paint(el, st, force) {
    if (!force && el.dataset.state === st && el.dataset.pending === String(ctx.store ? ctx.store.pendingWrites : 0)) return;
    const pending = ctx.store ? ctx.store.pendingWrites : 0;
    el.dataset.state = st;
    el.dataset.pending = String(pending);
    el.className = 'syncbar ' + CLS[st];
    const extra = st === 'offline' && pending > 0 ? ' (' + pending + (pending === 1 ? ' in attesa)' : ' in attesa)') : '';
    el.replaceChildren(icon(ICON[st], 16, 2), h('span', null, TEXT[st] + extra));
  },
  update() {
    const st = SyncBar.status();
    document.querySelectorAll('[data-sync]').forEach(el => SyncBar.paint(el, st));
    if (last !== null && last !== st) {
      if (st === 'offline') Toast.show('Sei offline: le modifiche si invieranno alla riconnessione.', { icon: 'cloudOff', ms: 4000 });
      else if (last === 'offline') Toast.show('Di nuovo online: sincronizzazione ripresa.', { icon: 'cloud' });
    }
    last = st;
    // ricontrolla finché i dati non sono confermati dal server (per riconoscere un server irraggiungibile)
    clearTimeout(timer);
    if (st !== 'synced') timer = setTimeout(SyncBar.update, 2000);
  },
  text(st) { return TEXT[st]; }
};
