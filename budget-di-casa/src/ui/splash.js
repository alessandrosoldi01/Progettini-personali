/* Schermata di avvio (già presente in index.html, così compare subito, anche prima del JavaScript). */
const el = () => document.getElementById('splash');

export const Splash = {
  show(text) {
    const s = el(); if (!s) return;
    s.classList.remove('hide');
    s.removeAttribute('aria-hidden');
    const sub = document.getElementById('splash-sub');
    if (sub && typeof text === 'string' && sub.textContent !== text) sub.textContent = text;
  },
  text(text) {
    const sub = document.getElementById('splash-sub');
    if (sub && sub.textContent !== text) sub.textContent = text;
  },
  hide() {
    const s = el(); if (!s || s.classList.contains('hide')) return;
    s.classList.add('hide');
    s.setAttribute('aria-hidden', 'true');
  },
  get visible() { const s = el(); return !!s && !s.classList.contains('hide'); }
};
