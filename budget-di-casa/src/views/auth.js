/* Schermate di accesso: login email+password, "Chi sei?" al primo accesso, account non autorizzato. */
import { signInWithEmailAndPassword } from 'firebase/auth';
import { ctx } from '../ctx.js';
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Dialog, Toast } from '../ui/ui.js';
import { PEOPLE } from '../core/constants.js';
import { Model } from '../core/model.js';
import { errorMessage } from '../data/actions.js';
import { App } from '../app.js';

function authError(err) {
  const code = (err && err.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login-credentials|missing-password/.test(code)) return 'Email o password non corrette.';
  if (code === 'auth/invalid-email') return 'L’indirizzo email non è valido.';
  if (code === 'auth/too-many-requests') return 'Troppi tentativi. Attendi qualche minuto e riprova.';
  if (code === 'auth/network-request-failed') return 'Nessuna connessione a internet. Controlla la rete e riprova.';
  if (code === 'auth/user-disabled') return 'Questo account è stato disattivato.';
  return 'Accesso non riuscito. Riprova tra poco.';
}

function brand() {
  return h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', alt: '', width: '52', height: '52' }), h('span', null, 'Budget di Casa'));
}

export const Login = {
  render() {
    const email = h('input', { class: 'inp', id: 'login-email', type: 'email', name: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', required: true, 'aria-describedby': 'login-err' });
    const pw = h('input', { class: 'inp', id: 'login-password', type: 'password', name: 'password', autocomplete: 'current-password', required: true, 'aria-describedby': 'login-err' });
    const toggle = h('button', { class: 'pw-toggle', type: 'button', 'aria-label': 'Mostra la password', 'aria-pressed': 'false', id: 'login-toggle',
      onclick: () => {
        const show = pw.type === 'password';
        pw.type = show ? 'text' : 'password';
        toggle.setAttribute('aria-pressed', String(show));
        toggle.setAttribute('aria-label', show ? 'Nascondi la password' : 'Mostra la password');
        toggle.replaceChildren(icon(show ? 'eyeOff' : 'eye', 22, 1.9));
      } }, icon('eye', 22, 1.9));
    const err = h('div', { class: 'form-err', id: 'login-err', role: 'alert', 'aria-live': 'assertive' });
    const submit = h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'submit', id: 'login-submit' }, 'Accedi');
    const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); Login.submit(email, pw, err, submit); } },
      h('div', { class: 'field' }, h('label', { class: 'flabel', for: 'login-email' }, 'Email'), email),
      h('div', { class: 'field' }, h('label', { class: 'flabel', for: 'login-password' }, 'Password'), h('div', { class: 'pw' }, pw, toggle)),
      err, submit);
    $('#nav').hidden = true;
    $('#main').replaceChildren(h('div', { class: 'auth' },
      brand(),
      h('h1', { tabindex: '-1' }, 'Accedi'),
      h('p', { class: 'lead' }, 'Usa l’email e la password del tuo account. Su questo telefono te lo chiederemo una volta sola.'),
      form,
      h('p', { class: 'auth-note' }, 'Spese, carte e budget sono condivisi tra Alessandro e Giulia e si aggiornano sui due telefoni in pochi secondi.')));
    window.scrollTo(0, 0);
    email.focus({ preventScroll: true });
  },
  async submit(email, pw, err, btn) {
    const e = email.value.trim(), p = pw.value;
    email.removeAttribute('aria-invalid'); pw.removeAttribute('aria-invalid');
    if (!e) { err.textContent = 'Scrivi la tua email.'; email.setAttribute('aria-invalid', 'true'); email.focus(); return; }
    if (!p) { err.textContent = 'Scrivi la password.'; pw.setAttribute('aria-invalid', 'true'); pw.focus(); return; }
    err.textContent = '';
    btn.disabled = true;
    btn.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Accesso in corso…');
    try {
      await signInWithEmailAndPassword(ctx.fb.auth, e, p);
      // il resto lo fa onAuthStateChanged (App.onAuth)
    } catch (ex) {
      err.textContent = authError(ex);
      pw.value = '';
      pw.setAttribute('aria-invalid', 'true');
      btn.disabled = false;
      btn.replaceChildren('Accedi');
      pw.focus();
    }
  }
};

/* ---------------- "Chi sei?" (solo al primo accesso di un account) ---------------- */
export const Profile = {
  busy: false,
  render(keep) {
    const settings = ctx.store.settings;
    const uid = App.uid;
    const err = h('div', { class: 'form-err', id: 'profile-err', role: 'alert' });
    const card = p => {
      const taken = !!Model.personTakenBy(settings, p.id, uid);
      return h('button', { class: 'pcard ' + p.id + ' cs-' + p.theme, type: 'button', 'data-person': p.id, 'data-fk': 'person:' + p.id, 'aria-disabled': taken ? 'true' : null,
        'aria-describedby': taken ? 'taken-' + p.id : null, onclick: e => Profile.choose(p, taken, err, e.currentTarget) },
      h('span', { class: 'pcard-av', 'aria-hidden': 'true' }, p.initial),
      h('span', null, h('span', { class: 'pcard-n' }, p.name),
        h('span', { class: 'pcard-s', id: 'taken-' + p.id }, taken ? 'Già associato all’altro account' : 'Tema ' + p.themeName)));
    };
    $('#nav').hidden = true;
    $('#main').replaceChildren(h('div', { class: 'chooser' + (keep ? '' : ' anim-in') },
      h('h1', { tabindex: '-1' }, 'Chi sei?'),
      h('p', { class: 'lead' }, 'Scegli chi sei. Questo account resterà associato per sempre alla persona scelta: l’app userà il tuo nome e il tuo tema.'),
      h('div', { class: 'pcards' }, PEOPLE.map(card)),
      err,
      h('p', { class: 'foot-note' }, 'Account sbagliato? ', h('button', { class: 'linkbtn sm', type: 'button', id: 'profile-logout', onclick: () => App.logout() }, 'Esci'))));
    if (keep) return;
    window.scrollTo(0, 0);
    const h1 = $('#main h1'); if (h1) h1.focus({ preventScroll: true });
  },
  /** Aggiornamento in tempo reale (es. l'altro telefono ha appena scelto una persona). */
  refresh() {
    if (Profile.busy) return;
    const f = App.captureFocus();
    const msg = ($('#profile-err') || {}).textContent || '';
    Profile.render(true);
    if (msg) $('#profile-err').textContent = msg;
    if (f) App.restoreFocus(f);
  },
  async choose(p, taken, err, btn) {
    if (Profile.busy) return;
    if (taken) {
      err.textContent = p.name + ' è già associato all’altro account: scegli l’altra persona oppure esci.';
      return;
    }
    const ok = await Dialog.confirm({
      title: 'Sei ' + p.name + '?',
      message: 'L’associazione vale per sempre per questo account: per cambiarla servirà la console di Firebase.',
      confirmText: 'Sì, sono ' + p.name
    });
    if (!ok) return;
    Profile.busy = true;
    btn.setAttribute('aria-busy', 'true');
    err.textContent = '';
    try {
      await ctx.actions.claimProfile(p.id);
      Profile.busy = false;
      Toast.show('Ciao ' + p.name + '!');
      // lo snapshot di settings porta il profilo: App passa da sola alla schermata successiva
    } catch (ex) {
      Profile.busy = false;
      btn.removeAttribute('aria-busy');
      err.textContent = (ex && ex.code === 'unavailable') || !navigator.onLine
        ? 'Serve la connessione a internet per completare la configurazione.'
        : errorMessage(ex);
      Profile.render();
      const e2 = $('#profile-err'); if (e2) e2.textContent = err.textContent;
    }
  }
};

/* ---------------- Account non autorizzato (regole Firestore) ---------------- */
export const Denied = {
  render() {
    $('#nav').hidden = true;
    $('#main').replaceChildren(h('div', { class: 'auth' },
      h('div', { class: 'auth-icon', 'aria-hidden': 'true' }, icon('lock', 30, 2)),
      h('h1', { tabindex: '-1' }, 'Account non autorizzato'),
      h('p', { class: 'lead' }, 'Questo account non può usare Budget di Casa. Chiedi a chi ha configurato l’app di abilitarlo, poi accedi di nuovo.'),
      h('div', { class: 'onb-foot' }, h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'denied-logout', onclick: () => App.logout() }, icon('logout', 20, 2), 'Esci'))));
    const h1 = $('#main h1'); if (h1) h1.focus({ preventScroll: true });
  }
};
