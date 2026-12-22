/* Icone SVG (tratti). Il markup viene solo da queste costanti, mai da dati utente. */
import { SVGNS } from './dom.js';

const ICONS = {
  cart: '<path d="M3 4h2l2.2 10h10.3l2-7.5H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  home: '<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  car: '<path d="M5 17H3.5v-4.5L5.6 7a2 2 0 0 1 1.9-1.4h9a2 2 0 0 1 1.9 1.4l2.1 5.5V17H19"/><path d="M3.5 12.5h17"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
  heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>',
  ticket: '<path d="M4 7h16v3.2a1.8 1.8 0 0 0 0 3.6V17H4v-3.2a1.8 1.8 0 0 0 0-3.6z"/><path d="M14.5 7.5v2M14.5 11v2M14.5 14.5v2"/>',
  fork: '<path d="M7 3v7M4 3v5a3 3 0 0 0 6 0V3M7 10v11M17 3c-2.5 1.5-3 5-3 8h3v10"/>',
  shirt: '<path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>',
  kids: '<circle cx="9" cy="7" r="3"/><circle cx="17.5" cy="10.5" r="2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0M14 20a3.5 3.5 0 0 1 7 0"/>',
  gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13"/><path d="M12 7C10.5 4 7 3.6 7 5.8 7 7 9 7 12 7zm0 0c1.5-3 5-3.4 5-1.2C17 7 15 7 12 7z"/>',
  tag: '<path d="M3 12V4h8l10 10-7 7z"/><circle cx="7.5" cy="8" r="1.4"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  equal: '<path d="M5 9h14M5 15h14"/>',
  plusc: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>',
  reorder: '<path d="M8 5v14M4 15l4 4 4-4M16 19V5M12 9l4-4 4 4"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  chevr: '<path d="M9 6l6 6-6 6"/>',
  chevl: '<path d="M15 6l-6 6 6 6"/>',
  del: '<path d="M21 5H9l-6 7 6 7h12z"/><path d="M13 9l4 6M17 9l-4 6"/>',
  navHome: '<path d="M4 11 12 4l8 7v9H4z"/>',
  navInsight: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  navSettings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  warn: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.2v.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.3"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  plane: '<path d="M10.5 13.5 3.5 11l1.4-1.4 7 .4 4.3-4.6c1-1 2.8-1.5 3.6-.8.7.8.2 2.6-.8 3.6L14.400 12.500l.4 7-1.400 1.400-2.500-7-3.300 3.200.2 2.300-1 1-1.400-3-3-1.400 1-1 2.300.2z"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7V6a2 2 0 0 1 2-2h10v3M16 13.5h.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  cloud: '<path d="M7 19h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.3 9.6 4.7 4.7 0 0 0 7 19z"/><path d="M9.5 14l2 2 3.5-3.5"/>',
  cloudOff: '<path d="M6.3 9.6A4.7 4.7 0 0 0 7 19h10.5c.5 0 1-.1 1.4-.3M20.8 15.3A4 4 0 0 0 18.1 11a6 6 0 0 0-8.6-4.7"/><path d="M3 3l18 18"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 20v-4h-4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A16.6 16.6 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  scan: '<path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"/><path d="M8 9.5h8M8 12.5h8M8 15.5h5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="M21 15.5l-5-5L6 20"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/>'
};
export const ICON_NAMES = {
  cart: 'Carrello', home: 'Casa', bolt: 'Fulmine', car: 'Auto', heart: 'Cuore', ticket: 'Biglietto', fork: 'Posate',
  shirt: 'Maglietta', kids: 'Famiglia', gift: 'Regalo', tag: 'Etichetta', up: 'Freccia in su', plusc: 'Più', card: 'Carta',
  calendar: 'Calendario', repeat: 'Ripetizione', wallet: 'Portafoglio', pencil: 'Matita'
};

/* Le forme delle icone (costanti qui sopra) diventano elementi SVG con createElementNS: niente innerHTML. */
const SHAPES = {};
function shapes(name) {
  if (!SHAPES[name]) {
    SHAPES[name] = Array.from(ICONS[name].matchAll(/<(path|circle|rect)\s([^>]*?)\/>/g), m =>
      [m[1], Array.from(m[2].matchAll(/([a-z-]+)="([^"]*)"/g), a => [a[1], a[2]])]);
  }
  return SHAPES[name];
}

export function icon(name, size, sw) {
  const s = document.createElementNS(SVGNS, 'svg');
  const n = String(size || 20);
  s.setAttribute('width', n); s.setAttribute('height', n); s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', String(sw || 1.8));
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
  for (const [tag, attrs] of shapes(Object.prototype.hasOwnProperty.call(ICONS, name) ? name : 'tag')) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of attrs) el.setAttribute(k, v);
    s.appendChild(el);
  }
  return s;
}
