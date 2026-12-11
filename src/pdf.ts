import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { WeeklyReport } from './report';

const A4: [number, number] = [595, 842];
const M = 48; // margen
const W = A4[0] - 2 * M;
const DARK = rgb(0.13, 0.13, 0.13);
const GREY = rgb(0.45, 0.45, 0.45);
const ACCENT = rgb(0.16, 0.42, 0.85);
const LIGHT = rgb(0.75, 0.82, 0.93);
const PR = rgb(0.85, 0.45, 0.05);

const kg = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 });
const pct = (n: number | null) => (n === null ? 'sin semana anterior' : `${n > 0 ? '+' : ''}${kg(n)}%`);
const mark = (m: { weightKg: number; reps: number }) => `${kg(m.weightKg)} kg x ${m.reps}`;

function day(date: string, withYear = false): string {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    ...(withYear && { year: 'numeric' }),
  }).format(new Date(`${date}T00:00:00Z`));
}

// Las fuentes estándar solo codifican WinAnsi (incluye tildes y ñ); el resto se reemplaza.
const safe = (s: string) => s.replace(/[\u00A0\u202F]/g, ' ').replace(/[^\x20-\x7E\u00A1-\u00FF]/g, '?');

export async function renderReportPdf(r: WeeklyReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Reporte semanal ${r.weekStart}`);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - M;

  const ensure = (h: number) => {
    if (y - h < M) {
      page = doc.addPage(A4);
      y = A4[1] - M;
    }
  };

  const text = (s: string, x: number, size: number, font: PDFFont = regular, color = DARK, maxWidth = W - (x - M)) => {
    let t = safe(s);
    // Recorta textos largos para que no se monten sobre la siguiente columna.
    if (font.widthOfTextAtSize(t, size) > maxWidth) {
      while (t.length > 1 && font.widthOfTextAtSize(`${t}.`, size) > maxWidth) t = t.slice(0, -1);
      t = `${t}.`;
    }
    page.drawText(t, { x, y, size, font, color });
  };

  const heading = (s: string) => {
    ensure(40);
    y -= 14;
    text(s, M, 14, bold);
    y -= 8;
    page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.5, color: GREY });
    y -= 18;
  };

  // Encabezado
  text('Reporte semanal', M, 22, bold);
  y -= 22;
  text(`${day(r.weekStart)} - ${day(r.weekEnd, true)}`, M, 11, regular, GREY);
  y -= 26;
  const t = r.totals;
  text(`Series: ${t.sets}  (semana anterior: ${t.previousSets})`, M, 11);
  y -= 16;
  text(`Volumen: ${kg(t.volume)} kg  (semana anterior: ${kg(t.previousVolume)} kg, ${pct(t.volumeChangePct)})`, M, 11);
  y -= 6;

  // Volumen por músculo: barra oscura = esta semana, clara = anterior.
  heading('Volumen por músculo');
  if (r.volumeByMuscle.length === 0) {
    text('Sin series esta semana.', M, 10, regular, GREY);
    y -= 16;
  } else {
    const max = Math.max(...r.volumeByMuscle.flatMap((m) => [m.current, m.previous]), 1);
    const labelW = 95;
    const valueW = 150;
    const barW = W - labelW - valueW - 10;
    for (const m of r.volumeByMuscle) {
      ensure(30);
      text(m.name, M, 10, bold, DARK, labelW - 5);
      page.drawRectangle({ x: M + labelW, y: y - 1, width: Math.max((m.current / max) * barW, 1), height: 9, color: ACCENT });
      text(`${kg(m.current)} kg`, M + labelW + barW + 10, 9);
      y -= 12;
      page.drawRectangle({ x: M + labelW, y: y - 1, width: Math.max((m.previous / max) * barW, 1), height: 7, color: LIGHT });
      text(`${kg(m.previous)} kg  ${pct(m.changePct)}`, M + labelW + barW + 10, 8, regular, GREY);
      y -= 18;
    }
    ensure(16);
    page.drawRectangle({ x: M, y: y - 1, width: 9, height: 8, color: ACCENT });
    text('esta semana', M + 13, 8, regular, GREY);
    page.drawRectangle({ x: M + 80, y: y - 1, width: 9, height: 8, color: LIGHT });
    text('semana anterior', M + 93, 8, regular, GREY);
    y -= 10;
  }

  // PRs
  heading(`PRs de la semana (${r.prs.length})`);
  if (r.prs.length === 0) {
    text('Sin PRs esta semana.', M, 10, regular, GREY);
    y -= 16;
  }
  for (const p of r.prs) {
    ensure(30);
    text(`${p.exerciseName} - ${p.machineName}`, M, 10, bold, PR);
    y -= 13;
    text(`${mark(p.mark)}   (antes ${mark(p.previous)})   ${day(p.date)}`, M + 10, 9);
    y -= 16;
  }

  // Sesiones
  heading('Sesiones');
  if (r.days.length === 0) {
    text('Sin sesiones esta semana.', M, 10, regular, GREY);
    y -= 16;
  }
  for (const d of r.days) {
    ensure(34);
    text(day(d.date), M, 11, bold);
    y -= 15;
    for (const s of d.sets) {
      ensure(14);
      const segs = s.segments.map(mark).join('  >  ');
      text(s.time, M + 10, 9, regular, GREY);
      text(`${s.exerciseName} - ${s.machineName}`, M + 45, 9, regular, DARK, 190);
      text(s.type, M + 240, 9, regular, GREY);
      text(segs, M + 315, 9, regular, DARK, W - 315 - (s.isPR ? 25 : 0));
      if (s.isPR) text('PR', M + W - 15, 9, bold, PR);
      y -= 13;
    }
    y -= 8;
  }

  return doc.save();
}
