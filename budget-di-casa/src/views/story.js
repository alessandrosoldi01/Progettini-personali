/* "Il nostro mese": sequenza a schermo intero in stile storie (solo grafica Nuova). Si apre dalla Home a mese
   finito e da Insight per ogni mese passato. Tocco a destra avanti, a sinistra indietro, tieni premuto per
   fermare. Con "Riduci movimento" non avanza da sola. Non scrive nulla: ricorda solo sul telefono che è stata vista. */
import { $, h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { Anim, Look, Modal, Toast } from '../ui/ui.js';
import { Prefs } from '../ui/prefs.js';
import { Money } from '../core/money.js';
import { Dates } from '../core/dates.js';
import { StoryData } from '../core/story.js';
import { shareYear } from '../ui/share.js';
import { ctx } from '../ctx.js';
import { App } from '../app.js';

const SLIDE_MS = 6000;
const dlg = () => $('#dlg-story');
let S = null; // { slides, i, paused, hold, left, t0, timer, anim }

const size = text => ({ '--n': String(Math.max(4, String(text).length)) });
const big = (text, id) => h('p', { class: 'st-big num', style: size(text), id: id || null }, text);
const line = (text, cls) => h('p', { class: 'st-t ' + (cls || '') }, text);
const row = (ic, name, value) => h('li', null, h('span', { class: 'st-ic', 'data-ic': ic, 'aria-hidden': 'true' }, icon(ic, 22, 2)), h('span', { class: 'st-n' }, name), h('span', { class: 'st-v num' }, value));

const DRAW = {
  cover: d => (d.whole ? [h('p', { class: 'st-k' }, 'Il nostro anno'), big(String(d.year)), line(d.period + '.'), d.open ? line('L’anno non è ancora finito: questo è il racconto fin qui.', 'st-m') : null] : [h('p', { class: 'st-k' }, 'Il nostro mese'), big(d.month), line(d.year + ', ' + d.period)]),
  total: d => {
    const t = Money.format(d.cents), el = big(t, 'story-total');
    delete Anim.shown.story;
    if (S.anim) Anim.money(el, 'story', d.cents, { fromZero: true });
    if (d.whole) return [h('p', { class: 'st-k' }, 'Nel ' + d.year + ' abbiamo speso'), el, line(d.count === 1 ? 'in una sola spesa.' : 'in ' + d.count + ' spese.'), d.perMonth ? line('In media ' + Money.format(d.perMonth) + ' al mese.', 'st-m') : null];
    return [h('p', { class: 'st-k' }, 'A ' + d.month.toLowerCase() + ' abbiamo speso'), el,
      line(d.count === 1 ? 'in una sola spesa.' : 'in ' + d.count + ' spese.'),
      line('In media ' + Money.format(d.perDay) + ' al giorno.', 'st-m')];
  },
  months: d => { const max = d.top.cents; return [h('p', { class: 'st-k' }, 'Il mese più ricco'), big(Dates.cap(d.top.name)), line(Money.format(d.top.cents) + '.'), d.low && d.low.m !== d.top.m ? line('Il più leggero: ' + d.low.name + ', ' + Money.format(d.low.cents) + '.', 'st-m') : null,
    h('div', { class: 'st-year', role: 'img', 'aria-label': d.months.filter(m => m.cents).map(m => m.name + ' ' + Money.format(m.cents)).join(', ') }, d.months.map(m => h('span', { class: m.m === d.top.m ? 'on' : '' }, h('i', { style: { height: (m.cents ? Math.max(4, (m.cents / max) * 100) : 1.5).toFixed(1) + '%' } }), h('em', null, m.name[0].toUpperCase()))))]; },
  trips: d => [h('p', { class: 'st-k' }, 'Insieme siamo stati'), big(d.trips[0].name.length > 14 ? 'In giro' : d.trips[0].name), d.trips.length === 1 && d.trips[0].name.length <= 14 ? line('Per ' + Money.format(d.trips[0].cents) + '.') : h('ul', { class: 'st-list' }, d.trips.map(t => row('plane', t.name, Money.format(t.cents)))), d.more ? line('e altri ' + d.more + '.', 'st-m') : null],
  yend: d => [h('p', { class: 'st-k' }, 'Il nostro ' + d.year), big(d.open ? 'Fin qui' : 'Bravi noi'), line(d.open ? 'Il racconto si aggiorna da solo fino a fine anno.' : 'Un anno intero, insieme.'),
    h('div', { class: 'st-end' }, h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'story-share', onclick: e => shareYear(d.share, e.currentTarget) }, icon('share', 20, 2), 'Condividi l’immagine'), h('p', { class: 'st-m' }, 'Nell’immagine non ci sono importi in euro.'),
      h('button', { class: 'btn btn-lg btn-block', type: 'button', id: 'story-done', onclick: () => Story.close() }, 'Torna all’app'))],
  category: d => [h('p', { class: 'st-k' }, d.whole ? 'La categoria dell’anno' : 'La categoria del mese'),
    h('span', { class: 'st-hero', 'data-ic': d.icon, 'aria-hidden': 'true' }, icon(d.icon, 84, 1.6)),
    big(d.name), line(Money.format(d.cents) + ' (' + d.share + ' delle spese)'), d.quip ? line(d.quip, 'st-m') : null,
    d.next.length ? h('div', { class: 'st-next' }, h('p', { class: 'st-m' }, 'Subito dopo'), h('ul', { class: 'st-list' }, d.next.map(x => row(x.icon, x.name, Money.format(x.cents))))) : null],
  compare: d => {
    const max = Math.max(d.current, d.previous);
    const bar = (name, cents, cls) => h('div', { class: 'st-bar ' + cls }, h('div', { class: 'st-bh' }, h('span', null, name), h('span', { class: 'num' }, Money.format(cents))),
      h('div', { class: 'st-track', 'aria-hidden': 'true' }, h('i', { style: { width: Math.max(2, (cents / max) * 100).toFixed(1) + '%' } })));
    const same = d.direction === 'same';
    return [h('p', { class: 'st-k' }, 'Rispetto a ' + d.prevMonth.toLowerCase()), big(same ? 'Uguale' : Money.format(Math.abs(d.diff))),
      line(same ? 'Stessa cifra, al centesimo.' : d.direction === 'down' ? 'in meno.' : 'in più. Ogni mese ha la sua storia.'),
      h('div', { class: 'st-bars' }, bar(d.prevMonth, d.previous, 'prev'), bar(d.month, d.current, 'cur'))];
  },
  goals: d => {
    const many = d.goals.length > 1, more = d.goals.length - 5;
    return [h('p', { class: 'st-k' }, many ? 'Obiettivi raggiunti' : 'Obiettivo raggiunto'), big(many ? String(d.goals.length) : 'Fatto!'),
      line(many ? 'budget rispettati, insieme.' : 'Siamo rimasti dentro il budget.'),
      h('ul', { class: 'st-list st-goals' }, d.goals.slice(0, 5).map(g => row(g.icon, g.name, 'avanzati ' + Money.format(g.left)))),
      more > 0 ? line(more === 1 ? 'e un altro.' : 'e altri ' + more + '.', 'st-m') : null];
  },
  end: d => [h('p', { class: 'st-k' }, 'Il nostro mese'), big('Bravi noi'),
    line(d.month + ' è finito. Lo ritrovate in Insight, quando volete.'),
    h('div', { class: 'st-end' },
      h('button', { class: 'btn btn-xl btn-primary btn-block', type: 'button', id: 'story-done', onclick: () => Story.close() }, 'Torna all’app'),
      h('button', { class: 'btn btn-lg btn-block', type: 'button', id: 'story-again', onclick: () => Story.go(0) }, icon('restore', 18, 2), 'Rivedi dall’inizio'))]
};

export const Story = {
  key: m => m.y + '-' + String(m.m).padStart(2, '0'),

  /** Invito in Home: solo per il mese appena finito, finché non lo si guarda o si salta (su questo telefono). */
  homeCard() {
    const s = App.state, today = App.today(), cy = App.cy(), m = StoryData.lastClosed(today, cy);
    if ((Prefs.get().storySeen || '') >= Story.key(m) || !StoryData.available(s, m, today, cy)) return null;
    const name = Dates.cap(cy.monthName(m.m));
    return h('section', { class: 'stcard', id: 'story-card', 'aria-label': 'Il nostro mese' },
      h('button', { class: 'stcard-b', type: 'button', id: 'story-open', 'data-fk': 'story-open', onclick: e => Story.open(m, e.currentTarget) },
        h('span', { class: 'stcard-p', 'aria-hidden': 'true' }, icon('play', 20, 2.2)),
        h('span', null, h('b', null, name + ' è finito'), h('span', null, 'Guarda il nostro mese'))),
      h('button', { class: 'stcard-x', type: 'button', id: 'story-skip', 'aria-label': 'Salta il riepilogo di ' + name, onclick: () => { Story.seen(m); App.render({ keep: true }); } }, icon('x', 20, 2.2)));
  },
  /** Pulsante in Insight per rivedere un mese passato. */
  insightButton(sel) {
    if (!StoryData.available(App.state, sel, App.today(), App.cy())) return null;
    return h('button', { class: 'btn btn-lg st-open', type: 'button', id: 'story-replay', 'data-fk': 'story-replay', onclick: e => Story.open(sel, e.currentTarget) }, icon('play', 18, 2.2), 'Guarda il nostro mese');
  },
  seen(m) { const k = Story.key(m); if ((Prefs.get().storySeen || '') < k) Prefs.set({ storySeen: k }); },

  /** "Il nostro anno" in Insight: l'anno del mese scelto. */
  yearButton(sel) {
    const s = App.state, y = sel.y, today = App.today(), cy = App.cy();
    const needs = !s.history && cy.range(y, 1).from < s.windowStart;
    if (!StoryData.yearAvailable(s, y, today, cy) && !needs) return null;
    const busy = Story.wait === y;
    return h('button', { class: 'px px-year', type: 'button', id: 'year-open', 'data-fk': 'year-open', 'aria-busy': busy ? 'true' : null, onclick: e => Story.openYear(y, e.currentTarget) },
      h('span', { class: 'px-yt' }, h('b', null, 'Il nostro anno'), h('span', null, busy ? 'Carico i mesi precedenti…' : cy.range(y, 12).to >= today ? 'Il ' + y + ' fin qui' : 'Il ' + y + ' in un minuto')), h('span', { class: 'px-yn', 'aria-hidden': 'true' }, String(y)), icon('play', 22, 2.2));
  },
  wait: null,
  openYear(y, trigger) {
    const s = App.state, cy = App.cy();
    if (!s.history && cy.range(y, 1).from < s.windowStart) {
      if (Story.wait) return;
      Story.wait = y; ctx.store.loadHistory(); App.render({ keep: true });
      const t0 = Date.now(), again = () => {
        const n = App.state;
        if (n.history && n.historyStatus !== 'loading') { Story.wait = null; App.render({ keep: true }); if (App.tab === 'insight' && !Modal.anyOpen()) Story.openYear(y, $('#year-open')); return; }
        if (n.historyStatus === 'error' || Date.now() - t0 > 20000) { Story.wait = null; App.render({ keep: true }); Toast.error('Non riesco a caricare i mesi precedenti: riprova quando sei online.'); return; }
        setTimeout(again, 200);
      };
      setTimeout(again, 200);
      return;
    }
    const slides = StoryData.yearSlides(s, y, App.today(), cy);
    if (!slides.length) { Toast.show('Nel ' + y + ' non ci sono ancora spese da raccontare.', { icon: 'info' }); return; }
    Story.play(slides, 'Il nostro anno: ' + y, trigger, null);
  },
  open(m, trigger) {
    Story.play(StoryData.slides(App.state, m, App.today(), App.cy()), 'Il nostro mese: ' + App.cy().name(m.y, m.m), trigger, m);
  },
  play(slides, title, trigger, m) {
    if (!Look.isNew()) return;
    if (!slides.length) return;
    S = { slides, i: 0, paused: Anim.reduced(), anim: !Anim.reduced(), hold: false, left: SLIDE_MS, t0: 0, timer: null };
    const d = dlg();
    d.replaceChildren(h('div', { class: 'full-in story' },
      h('h2', { class: 'sr-only', id: 'story-title' }, title),
      h('div', { class: 'st-segs', 'aria-hidden': 'true' }, slides.map(() => h('span', null, h('i')))),
      h('div', { class: 'st-top' },
        h('button', { class: 'st-btn', type: 'button', id: 'story-pause', onclick: () => Story.pause(!S.paused) }),
        h('span', { class: 'sr-only', id: 'story-pos', role: 'status' }),
        h('button', { class: 'st-btn', type: 'button', id: 'story-close', 'aria-label': 'Chiudi', onclick: () => Story.close() }, icon('x', 24, 2.2))),
      h('div', { class: 'st-body', id: 'story-body', tabindex: '-1' }),
      h('div', { class: 'st-nav' },
        h('button', { class: 'st-btn', type: 'button', id: 'story-prev', 'aria-label': 'Indietro', onclick: () => Story.go(S.i - 1) }, icon('chevl', 26, 2.2)),
        h('button', { class: 'st-btn st-fwd', type: 'button', id: 'story-next', onclick: () => Story.go(S.i + 1) }, 'Avanti', icon('chevr', 22, 2.4)))));
    Story.touch(d.firstChild);
    const key = e => { if (e.key === 'ArrowRight') Story.go(S.i + 1); else if (e.key === 'ArrowLeft') Story.go(S.i - 1); };
    const vis = () => { if (document.hidden) Story.stop(); else Story.run(); };
    d.addEventListener('keydown', key); document.addEventListener('visibilitychange', vis);
    Modal.open(d, trigger);
    d._onClose = () => {
      clearTimeout(S.timer); S = null;
      d.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', vis);
      d.replaceChildren();
      if (m) Story.seen(m);
      if (App.tab === 'home') App.render({ keep: true });
    };
    Story.go(0);
    $('#story-next').focus({ preventScroll: true });
  },
  close() { Modal.close(dlg()); },

  go(i) {
    if (!S || i < 0) return;
    if (i >= S.slides.length) { Story.close(); return; }
    S.i = i;
    const d = S.slides[i], root = dlg().firstChild, last = i === S.slides.length - 1;
    root.dataset.kind = d.kind;
    const slide = h('div', { class: 'st-slide', 'data-ic': d.kind === 'category' ? d.icon : null }, DRAW[d.kind](d));
    // in Notte la categoria del mese colora tutto lo schermo
    if (d.kind === 'category') root.dataset.ic = d.icon; else delete root.dataset.ic;
    $('#story-body').replaceChildren(slide);
    $('#story-body').scrollTop = 0;
    const old = root.querySelector('.st-conf'); if (old) old.remove();
    if (d.kind === 'goals' && S.anim) root.append(h('div', { class: 'st-conf', 'aria-hidden': 'true' }, Array.from({ length: 24 }, () => h('i'))));
    root.querySelectorAll('.st-segs span').forEach((el, k) => { el.className = k < i ? 'full' : k === i ? 'now' : ''; });
    $('#story-pos').textContent = 'Schermata ' + (i + 1) + ' di ' + S.slides.length;
    $('#story-prev').disabled = i === 0;
    root.querySelector('.st-nav').hidden = last;
    $('#story-pause').hidden = last;
    if (last) $('#story-done').focus({ preventScroll: true });
    else if (!root.contains(document.activeElement) || document.activeElement === document.body) $('#story-next').focus({ preventScroll: true });
    S.left = SLIDE_MS;
    Story.pause(S.paused);
  },
  pause(v) {
    S.paused = v;
    $('#story-pause').setAttribute('aria-label', v ? 'Riprendi' : 'Pausa');
    $('#story-pause').replaceChildren(icon(v ? 'play' : 'pause', 22, 2.2));
    if (v) Story.stop(); else Story.run();
  },
  stop() { if (!S) return; if (S.timer) { S.left -= performance.now() - S.t0; clearTimeout(S.timer); S.timer = null; } dlg().firstChild.classList.add('held'); },
  run() {
    if (!S || S.paused || S.hold) return;
    clearTimeout(S.timer);
    dlg().firstChild.classList.remove('held');
    if (S.i === S.slides.length - 1) { S.timer = null; return; }
    S.t0 = performance.now();
    S.timer = setTimeout(() => { S.timer = null; Story.go(S.i + 1); }, Math.max(300, S.left));
  },
  /** Tocchi sul contenuto: destra avanti, sinistra indietro, pressione lunga = pausa, trascinamento in basso = chiudi. */
  touch(root) {
    const body = root.querySelector('.st-body');
    let p = null;
    body.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      p = { x: e.clientX, y: e.clientY, t: performance.now(), top: body.scrollTop };
      S.hold = true; Story.stop();
    });
    const end = e => {
      if (!p || !S) return;
      const q = p; p = null; S.hold = false;
      const dx = e.clientX - q.x, dy = e.clientY - q.y, still = Math.abs(dx) < 12 && Math.abs(dy) < 12;
      if (e.type === 'pointerup' && dy > 90 && Math.abs(dx) < 60 && q.top <= 0) { Story.close(); return; }
      if (e.type === 'pointerup' && still && performance.now() - q.t < 350) {
        const r = body.getBoundingClientRect(), back = e.clientX - r.left < r.width * 0.3;
        if (back) Story.go(Math.max(0, S.i - 1)); else if (S.i < S.slides.length - 1) Story.go(S.i + 1);
        return;
      }
      Story.run();
    };
    body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
  }
};
