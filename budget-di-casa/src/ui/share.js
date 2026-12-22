/* Immagine di "Il nostro anno" da condividere: disegnata sul telefono, senza importi in euro. */
import { Toast } from './ui.js';

export function drawYear(d) {
  const W = 1080, H = 1350, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W; c.height = H;
  const F = 'Barlow, -apple-system, "Helvetica Neue", Arial, sans-serif';
  const text = (t, x, y, size, color, weight, max) => { g.fillStyle = color; g.font = (weight || 600) + ' ' + size + 'px ' + F; g.fillText(t, x, y, max); };
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#2A3F70'); bg.addColorStop(0.55, '#17233F'); bg.addColorStop(1, '#0D1529');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // il segno dell'app: la casa portafoglio
  g.save(); g.translate(84, 84); g.scale(0.115, 0.115); g.translate(-214, -216);
  g.fillStyle = '#F3F6FB'; g.fill(new Path2D('M512 216L794 440Q810 455 810 480V742Q810 800 752 800H272Q214 800 214 742V480Q214 455 230 440Z'));
  g.fillStyle = '#1B2949'; g.fill(new Path2D('M814 548H640a66 66 0 0 0 0 132H814Z')); g.fillStyle = '#4C82FF'; g.beginPath(); g.arc(650, 614, 25, 0, 7); g.fill(); g.restore();
  text('Budget di Casa', 178, 134, 38, '#C6D0E6');
  text('Il nostro', 84, 330, 84, '#F5F7FC');
  text(String(d.year), 76, 552, 268, '#F5F7FC', 700);
  text(d.count === 1 ? 'Una spesa, insieme' : d.count + ' spese, insieme', 84, 640, 48, '#A9C6FF');
  const max = Math.max(1, ...d.months), bw = 58, gap = (W - 168 - 12 * bw) / 11, base = 930;
  d.months.forEach((v, i) => {
    const h = v ? Math.max(14, (v / max) * 200) : 6, x = 84 + i * (bw + gap);
    g.fillStyle = v === max && v ? '#4C82FF' : v ? '#8FA6D8' : '#3A4A74';
    g.fillRect(x, base - h, bw, h);
    g.textAlign = 'center'; text('GFMAMGLASOND'[i], x + bw / 2, base + 42, 28, '#C6D0E6'); g.textAlign = 'left';
  });
  d.cats.forEach((x, i) => { const y = 1070 + i * 84; g.fillStyle = 'rgba(201,214,242,.24)'; if (i) g.fillRect(84, y - 56, W - 168, 2); text(x.name, 84, y, 46, '#F5F7FC', 600, 700); g.textAlign = 'right'; text(x.pct, W - 84, y, 46, '#A9C6FF', 700); g.textAlign = 'left'; });
  return c;
}

export async function shareYear(d, btn) {
  if (btn.getAttribute('aria-busy') === 'true') return;
  btn.setAttribute('aria-busy', 'true');
  try {
    if (document.fonts && document.fonts.load) await Promise.all(['600 40px Barlow', '700 40px Barlow'].map(f => document.fonts.load(f))).catch(() => {});
    const blob = await new Promise((ok, no) => drawYear(d).toBlob(b => (b ? ok(b) : no(new Error('png'))), 'image/png'));
    const name = 'il-nostro-' + d.year + '.png', file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    Toast.show('Immagine salvata');
  } catch (e) { if (!e || e.name !== 'AbortError') Toast.error('Non riesco a preparare l’immagine. Riprova.'); } finally { btn.removeAttribute('aria-busy'); }
}
