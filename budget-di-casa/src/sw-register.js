/* Service worker: l'app si apre anche senza rete e si aggiorna da sola.
   - Il service worker nuovo prende subito il controllo (skipWaiting + clients.claim);
   - la pagina già aperta mostra "Nuova versione disponibile" e si ricarica da sola quando torna
     in primo piano (se non c'è niente di aperto o in sospeso), così nessuno resta con il codice vecchio. */
import { h } from './ui/dom.js';
import { ctx } from './ctx.js';

let updateReady = false;

function safeToReload() {
  if (document.querySelector('dialog[open]')) return false;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return false;
  if (ctx.store) { const i = ctx.store.syncInfo(); if (i.pending > 0 || i.hasPendingWrites) return false; }
  return true;
}

function showBanner() {
  if (document.getElementById('updbar')) return;
  document.body.append(h('div', { class: 'updbar', id: 'updbar', role: 'status' },
    h('span', null, 'È disponibile una nuova versione dell’app.'),
    h('button', { class: 'btn', type: 'button', id: 'upd-reload', onclick: () => window.location.reload() }, 'Aggiorna')));
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (location.protocol !== 'https:' && !local) return;
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // prima installazione (la pagina non era ancora controllata): è già la versione aggiornata
    if (!hadController) { hadController = true; return; }
    if (updateReady) return;
    updateReady = true;
    showBanner();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && updateReady && safeToReload()) window.location.reload();
  });
  navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).then(reg => {
    const check = () => { reg.update().catch(() => { /* offline: si riprova più tardi */ }); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch(() => { /* senza service worker l'app funziona lo stesso, solo non offline */ });
}
