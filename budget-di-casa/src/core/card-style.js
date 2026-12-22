/* Stile delle carte: quelli pronti, quelli creati con "Crea la tua" e il riconoscimento automatico di MPS e Buddybank.
   Uno stile creato è un testo come "x mt-metallo co-blu di-onde": sono anche i nomi delle classi CSS (plus.css). */
import { CARD_STYLE_IDS } from './constants.js';

export const MATERIALS = [['metallo', 'Metallo'], ['opaco', 'Opaco'], ['olo', 'Olografico']];
export const COLORS = [['grafite', 'Grafite'], ['blu', 'Blu notte'], ['smeraldo', 'Smeraldo'], ['bordeaux', 'Bordeaux'], ['viola', 'Viola'], ['platino', 'Platino'], ['champagne', 'Champagne'], ['rosa', 'Rosa cipria']];
export const DESIGNS = [['liscio', 'Liscio'], ['onde', 'Onde'], ['raggi', 'Raggi'], ['trama', 'Trama']];
const has = (list, id) => list.some(x => x[0] === id);

export const CardStyle = {
  hints: {}, // { mps: id, buddy: id }: carte già abbinate agli screenshot delle due banche su questo telefono
  make(m, c, d) { return 'x mt-' + m + ' co-' + c + ' di-' + d; },
  /** { material, color, design } di uno stile creato, altrimenti null. */
  parse(v) {
    const m = /^x mt-([a-z]+) co-([a-z]+) di-([a-z]+)$/.exec(String(v || ''));
    return m && has(MATERIALS, m[1]) && has(COLORS, m[2]) && has(DESIGNS, m[3]) ? { material: m[1], color: m[2], design: m[3] } : null;
  },
  valid(v) { return CARD_STYLE_IDS.includes(v) || !!CardStyle.parse(v); },
  /** Banca della carta: dal nome, poi dagli screenshot importati, poi dall'uso (conto corrente = MPS, spese quotidiane = Buddybank). */
  bankOf(id, name) {
    const n = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (/buddy/.test(n)) return 'buddy';
    if (/\bmps\b|montepaschi|paschi/.test(n)) return 'mps';
    for (const b of ['mps', 'buddy']) if (id && CardStyle.hints[b] === id) return b;
    if (/quotidian|giornalier/.test(n)) return 'buddy';
    return /conto corrente/.test(n) ? 'mps' : null;
  },
  /** Stile da mostrare: quello scelto a mano vince sempre; altrimenti la carta della banca riconosciuta. */
  effective(id, name, raw, chosen) {
    if (chosen || raw === 'mps' || raw === 'buddy') return raw;
    return CardStyle.bankOf(id, name) || raw;
  }
};
