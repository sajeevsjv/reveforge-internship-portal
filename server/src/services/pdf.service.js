import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';
import { ROUNDS, ROUND_LABELS, maxTotal } from '../utils/scoring.js';
import { callText } from './call.service.js';

// Reveforge brand, taken from the logo.
const BRAND = '#7846fb'; // mark purple
const BRAND_DARK = '#5429c2';
const BRAND_SOFT = '#f3efff';
const INK = '#171766'; // wordmark navy
const MUTED = '#6b7280';
const LINE = '#e5e7eb';
const LAVENDER = '#856ff6';
const SKY = '#94acff';
const PINK = '#f47aa2';

// Logo files are optional: without them the header falls back to the organisation name.
const readAsset = (name) => {
  try {
    return fs.readFileSync(new URL(`../../assets/${name}`, import.meta.url));
  } catch {
    return null;
  }
};
const LOGO = readAsset('reveforge-logo.png');
const MARK = readAsset('reveforge-mark.png');
const LOGO_WHITE = readAsset('reveforge-logo-white.png');

/** Brand gradient (purple → blue → pink) across a box. */
const brandGradient = (doc, x, y, w) =>
  doc.linearGradient(x, y, x + w, y).stop(0, BRAND).stop(0.45, LAVENDER).stop(0.75, SKY).stop(1, PINK);
const TZ = process.env.ORG_TIMEZONE || 'Asia/Kolkata';

// PDF standard fonts only cover Latin-1 / WinAnsi: swap symbols that would print as garbage.
const safe = (v) =>
  v === undefined || v === null || v === ''
    ? '-'
    : String(v).replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

export const fileSlug = (s) => String(s || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'report';
const dayLabel = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-';
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function createDoc(res, filename, { landscape = false, margins = { top: 40, bottom: 50, left: 40, right: 40 } } = {}) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: landscape ? 'landscape' : 'portrait',
    margins,
    bufferPages: true,
    info: { Title: filename.replace(/\.pdf$/, ''), Author: env.org.name },
  });
  // Build the whole PDF in memory and send it at the end. If anything throws while drawing,
  // nothing has been sent yet, so the error handler can still reply with a clean error.
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.end(Buffer.concat(chunks));
  });
  return doc;
}

/** Renders a PDF in memory instead of sending it: `draw(sink)` gets a stand-in for `res`. */
export function pdfToBuffer(draw) {
  return new Promise((resolve, reject) => {
    const sink = { setHeader() {}, end: resolve };
    try {
      draw(sink);
    } catch (err) {
      reject(err);
    }
  });
}

const usableWidth = (doc) => doc.page.width - doc.page.margins.left - doc.page.margins.right;

function banner(doc, title, subtitle) {
  const { width, margins: m } = doc.page;
  const w = width - m.left - m.right;
  const top = 26;
  if (LOGO) {
    doc.image(LOGO, m.left, top, { height: 34 });
  } else {
    doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text(env.org.name.toLowerCase(), m.left, top + 4, { lineBreak: false });
  }
  doc.font('Helvetica-Bold').fontSize(15).fillColor(INK).text(safe(title), m.left + w * 0.35, top + 1, { width: w * 0.65, align: 'right', lineBreak: false });
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('ONE DAY INTERNSHIP PROGRAM', m.left + w * 0.35, top + 21, { width: w * 0.65, align: 'right', lineBreak: false, characterSpacing: 1 });
  const contact = [env.org.website, env.org.email, env.org.phone].filter(Boolean).join('  ·  ');
  if (contact) {
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(contact, m.left, top + 40, { width: w * 0.5, lineBreak: false });
  }
  if (subtitle) {
    doc.font('Helvetica').fontSize(9).fillColor(BRAND_DARK).text(safe(subtitle), m.left + w * 0.5, top + 33, { width: w * 0.5, align: 'right', height: 12, ellipsis: true });
  }
  doc.rect(m.left, top + 52, w, 2).fill(brandGradient(doc, m.left, 0, w));
  doc.fillColor(INK);
  doc.x = m.left;
  doc.y = top + 68;
}

function footers(doc) {
  const range = doc.bufferedPageRange();
  const stamp = new Date().toLocaleString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const { width, height, margins: m } = doc.page;
    const bottom = m.bottom;
    m.bottom = 0; // allow writing inside the bottom margin without starting a new page
    const y = height - 32;
    doc.rect(0, 0, width, 5).fill(brandGradient(doc, 0, 0, width)); // brand strip on every page
    doc.moveTo(m.left, y - 8).lineTo(width - m.right, y - 8).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5);
    doc.fillColor(LAVENDER).text('LEARN. ', m.left, y, { continued: true, lineBreak: false, characterSpacing: 1.2 })
      .fillColor(SKY).text('BUILD. ', { continued: true, characterSpacing: 1.2 })
      .fillColor(PINK).text('LAUNCH.', { lineBreak: false, characterSpacing: 1.2 });
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
    doc.text([env.org.website, `Generated ${stamp}`].filter(Boolean).join('  ·  '), m.left, y, { width: width - m.left - m.right, align: 'center', lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, m.left, y, { width: width - m.left - m.right, align: 'right', lineBreak: false });
    m.bottom = bottom;
  }
}

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
    doc.y = doc.page.margins.top;
  }
}

function sectionTitle(doc, text) {
  ensureSpace(doc, 40);
  doc.moveDown(0.6);
  const y = doc.y;
  const x = doc.page.margins.left;
  doc.roundedRect(x, y, 3.5, 12, 1.5).fill(brandGradient(doc, x, y, 3.5));
  doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(text.toUpperCase(), x + 10, y + 1.5, { characterSpacing: 0.8 });
  doc.moveTo(x, doc.y + 3).lineTo(x + usableWidth(doc), doc.y + 3).lineWidth(0.6).strokeColor(LINE).stroke();
  doc.y += 9;
  doc.fillColor(INK);
}

/** Label/value pairs laid out in a grid. */
function keyValues(doc, pairs, cols = 3) {
  const m = doc.page.margins;
  const colW = usableWidth(doc) / cols;
  const rowH = 30;
  pairs.forEach(([label, value], i) => {
    const col = i % cols;
    if (col === 0 && i > 0) doc.y += rowH;
    if (col === 0) ensureSpace(doc, rowH);
    const x = m.left + col * colW;
    const y = doc.y;
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(label.toUpperCase(), x, y, { width: colW - 10, lineBreak: false, characterSpacing: 0.3 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(safe(value), x, y + 10, { width: colW - 10, height: 13, ellipsis: true });
    doc.y = y;
  });
  doc.y += rowH;
  doc.x = m.left;
}

/** Simple paginated table. Column widths are relative and scaled to the page. */
function table(doc, columns, rows, { fontSize = 8.5, pad = 5 } = {}) {
  const m = doc.page.margins;
  const usable = usableWidth(doc);
  const scale = usable / columns.reduce((s, c) => s + c.width, 0);
  const cols = columns.map((c) => ({ ...c, w: c.width * scale }));
  const rowH = fontSize + pad * 2 + 1;

  const drawHeader = () => {
    const y = doc.y;
    doc.roundedRect(m.left, y, usable, rowH, 3).fill(INK);
    doc.font('Helvetica-Bold').fontSize(fontSize - 0.5).fillColor('#ffffff');
    let x = m.left;
    for (const c of cols) {
      doc.text(safe(c.header), x + 4, y + pad, { width: c.w - 8, align: c.align || 'left', height: fontSize + 2, ellipsis: true });
      x += c.w;
    }
    doc.y = y + rowH;
  };

  ensureSpace(doc, rowH * 2);
  drawHeader();
  const lineH = fontSize * 1.25;
  rows.forEach((row, i) => {
    const values = cols.map((c) => safe(c.get(row, i)));
    // Columns marked `wrap` may use up to 3 lines; the row grows to fit.
    let lines = 1;
    cols.forEach((c, k) => {
      if (!c.wrap) return;
      doc.font(c.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
      lines = Math.max(lines, Math.min(3, Math.ceil(doc.heightOfString(values[k], { width: c.w - 8 }) / lineH - 0.01)));
    });
    const h = rowH + (lines - 1) * lineH;
    if (doc.y + h > doc.page.height - m.bottom) {
      doc.addPage();
      doc.y = m.top;
      drawHeader();
    }
    const y = doc.y;
    if (i % 2) doc.rect(m.left, y, usable, h).fill('#faf8ff');
    let x = m.left;
    cols.forEach((c, k) => {
      doc.font(c.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize).fillColor(c.color?.(row) || INK);
      doc.text(values[k], x + 4, y + pad, { width: c.w - 8, align: c.align || 'left', height: (c.wrap ? lines : 1) * lineH, ellipsis: true, lineGap: 0 });
      x += c.w;
    });
    doc.moveTo(m.left, y + h).lineTo(m.left + usable, y + h).lineWidth(0.4).strokeColor(LINE).stroke();
    doc.y = y + h;
  });
  if (!rows.length) {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No records', m.left + 4, doc.y + 6);
    doc.y += 14;
  }
  doc.x = m.left;
}

/** Row of small stat boxes. */
function statBoxes(doc, stats) {
  const m = doc.page.margins;
  const gap = 8;
  const w = (usableWidth(doc) - gap * (stats.length - 1)) / stats.length;
  const y = doc.y;
  stats.forEach(([label, value], i) => {
    const x = m.left + i * (w + gap);
    doc.roundedRect(x, y, w, 44, 6).fill(BRAND_SOFT);
    doc.rect(x, y + 8, 2, 28).fill(i % 3 === 0 ? BRAND : i % 3 === 1 ? SKY : PINK);
    doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(label.toUpperCase(), x + 10, y + 8, { width: w - 16, height: 10, ellipsis: true, characterSpacing: 0.3 });
    doc.font('Helvetica-Bold').fontSize(14).fillColor(INK).text(safe(value), x + 10, y + 21, { width: w - 16, lineBreak: false });
  });
  doc.y = y + 54;
  doc.x = m.left;
}

const marksOf = (s, r) => s.internship?.[r]?.marks;
// Skip the department when the course name already contains it ("B.Sc Computer Science" + "Computer Science").
const courseText = (s) => {
  if (!s.course) return s.department || '';
  return s.department && !String(s.course).toLowerCase().includes(s.department.toLowerCase()) ? `${s.course} / ${s.department}` : s.course;
};
const pctText = (v) => (v == null ? '' : `${v}%`);

// ------------------------------------------------------------------ student scorecard

// Scorecard colours (white template).
const SC_INK = '#1b1a5c'; // navy text
const SC_ACCENT = '#5b3bd9'; // big percentage
const SC_HEAD = '#a3286a'; // card titles
const SC_CARD = '#f5f5fb'; // card background
const SC_TRACK = '#e4e4f1'; // empty part of a bar
const SC_MUTED = '#6b6b80';
const SC_RULE = '#dcdce6';
const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const fmtPct = (ratio) => `${Math.round(ratio * 1000) / 10}%`;

export function scorecardPdf(res, student) {
  const i = student.internship;
  const day = i?.day;
  const doc = createDoc(res, `scorecard-${fileSlug(student.name)}.pdf`, { margins: { top: 34, bottom: 52, left: 34, right: 34 } });
  const m = doc.page.margins;
  const W = usableWidth(doc);
  const right = m.left + W;

  // ---- header: logo + contact | title + programme and date
  const top = 30;
  if (LOGO) doc.image(LOGO, m.left, top, { height: 36 });
  else doc.font('Helvetica-Bold').fontSize(20).fillColor(SC_INK).text(env.org.name.toLowerCase(), m.left, top + 6, { lineBreak: false });
  const contact = [env.org.website, env.org.email, env.org.phone].filter(Boolean).join(' · ');
  if (contact) doc.font('Helvetica').fontSize(8).fillColor(SC_MUTED).text(contact, m.left, top + 44, { width: W * 0.55, lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(16).fillColor(SC_INK).text('Assessment Scorecard', m.left + W * 0.4, top + 8, { width: W * 0.6, align: 'right', lineBreak: false });
  const sub = ['One Day Internship Program', day ? shortDate(day.date) : ''].filter(Boolean).join(' · ');
  doc.font('Helvetica').fontSize(9.5).fillColor(SC_MUTED).text(sub, m.left + W * 0.4, top + 29, { width: W * 0.6, align: 'right', lineBreak: false });
  doc.moveTo(m.left, top + 62).lineTo(right, top + 62).lineWidth(0.6).strokeColor(SC_RULE).stroke();

  // ---- name | percentage
  const present = i && i.attendance === 'present';
  const nameY = top + 84;
  doc.font('Helvetica-Bold').fontSize(28).fillColor(SC_INK).text(safe(student.name), m.left, nameY, { width: W * 0.66, height: 34, ellipsis: true, lineBreak: false });
  doc.font('Helvetica').fontSize(9.5).fillColor(SC_MUTED)
    .text([student.course, student.department, student.college?.name].filter(Boolean).join(' · ') || ' ', m.left, nameY + 38, { width: W * 0.66, height: 12, ellipsis: true, lineBreak: false });
  if (present) {
    doc.font('Helvetica-Bold').fontSize(44).fillColor(SC_ACCENT)
      .text(i.percentage != null ? `${i.percentage}%` : '-', m.left + W * 0.6, nameY - 8, { width: W * 0.4, align: 'right', lineBreak: false });
    doc.font('Helvetica').fontSize(9.5).fillColor(SC_MUTED)
      .text(i.percentage != null ? `${i.total ?? '-'} / ${maxTotal(day)} total` : 'Marks incomplete', m.left + W * 0.6, nameY + 42, { width: W * 0.4, align: 'right', lineBreak: false });
  }
  doc.y = nameY + 70;

  const pad = 16;
  const card = (title, bodyH, draw) => {
    const h = pad + 18 + bodyH + pad - 4;
    if (doc.y + h > doc.page.height - m.bottom) { doc.addPage(); doc.y = m.top; }
    const y = doc.y;
    doc.roundedRect(m.left, y, W, h, 10).fill(SC_CARD);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(SC_HEAD).text(title, m.left + pad, y + pad, { lineBreak: false });
    draw(m.left + pad, y + pad + 22, W - pad * 2);
    doc.y = y + h + 12;
    doc.x = m.left;
  };
  // `cols` is a number of equal columns or a list of relative widths.
  const grid = (pairs, cols, x0, y0, w, rowH) => {
    const weights = Array.isArray(cols) ? cols : Array(cols).fill(1);
    const total = weights.reduce((a, b) => a + b, 0);
    const lefts = weights.map((_, k) => x0 + (w * weights.slice(0, k).reduce((a, b) => a + b, 0)) / total);
    const n = weights.length;
    pairs.forEach(([label, value], k) => {
      const colW = (w * weights[k % n]) / total;
      const x = lefts[k % n];
      const y = y0 + Math.floor(k / n) * rowH;
      doc.font('Helvetica').fontSize(8).fillColor(SC_MUTED).text(label, x, y, { width: colW - 8, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(10).fillColor(SC_INK).text(safe(value), x, y + 11, { width: colW - 8, height: 13, ellipsis: true, lineBreak: false });
    });
  };

  // ---- assessment
  if (present) {
    const rowH = 32;
    card('Assessment', ROUNDS.length * rowH - 6, (x, y, w) => {
      ROUNDS.forEach((r, k) => {
        const ry = y + k * rowH;
        const marks = marksOf(student, r);
        const max = day.maxMarks[r];
        const ratio = marks == null ? 0 : Math.max(0, Math.min(1, marks / max));
        doc.font('Helvetica').fontSize(10).fillColor(SC_INK).text(ROUND_LABELS[r], x, ry, { width: w * 0.6, lineBreak: false });
        // "20 / 20 · 100%": marks bold, percentage regular, right-aligned together.
        const bold = marks == null ? 'Not marked' : `${marks} / ${max}`;
        const rest = marks == null ? '' : ` · ${fmtPct(ratio)}`;
        doc.font('Helvetica').fontSize(10);
        const restW = rest ? doc.widthOfString(rest) : 0;
        doc.font('Helvetica-Bold').fontSize(10);
        const boldW = doc.widthOfString(bold);
        doc.fillColor(SC_INK).text(bold, x + w - restW - boldW, ry, { lineBreak: false });
        if (rest) doc.font('Helvetica').fillColor(SC_INK).text(rest, x + w - restW, ry, { lineBreak: false });
        doc.roundedRect(x, ry + 16, w, 7, 3.5).fill(SC_TRACK);
        // The gradient runs across the filled part, so every bar ends in pink like the template.
        const fillW = Math.max(7, w * ratio);
        if (ratio > 0) doc.roundedRect(x, ry + 16, fillW, 7, 3.5).fill(brandGradient(doc, x, 0, fillW));
      });
    });
  } else {
    card('Assessment', 14, (x, y, w) => {
      doc.font('Helvetica').fontSize(10).fillColor(SC_MUTED)
        .text(i ? `No assessment: the student's attendance is "${i.attendance}".` : 'This student has not attended an internship yet.', x, y, { width: w });
    });
  }

  // ---- student details
  const details = [
    ['Phone', student.phone],
    ['Email', student.email],
    ['Place', student.place],
    ['College', student.college?.name],
    ['Course', student.course],
    ['Department / Branch', student.department],
    ['Year of study', student.year ? `${student.year}` : ''],
    ['Year of passing', student.yearOfPassing],
    ['Interested in', student.interestedIn],
  ];
  card('Student details', 3 * 30 - 6, (x, y, w) => grid(details, 3, x, y, w, 30));

  // ---- internship
  card('Internship', 24, (x, y, w) => grid([
    ['Internship', day?.title || 'Not yet attended'],
    ['Date', day ? dayLabel(day.date) : ''],
    ['Venue', env.org.venue],
    ['Attendance', i ? cap(i.attendance) : ''],
  ], [1.3, 1.1, 1.1, 0.8], x, y, w, 30));

  // ---- remarks: a card like the others. Two paragraphs are labelled "Performance" and "Next steps".
  const paragraphs = present && i.overallRemarks ? safe(i.overallRemarks).split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean) : [];
  const blocks = paragraphs.length === 2
    ? [{ label: 'Performance', text: paragraphs[0] }, { label: 'Next steps', text: paragraphs[1] }]
    : paragraphs.length ? [{ text: paragraphs.join('\n') }] : [];
  if (present && day?.commonRemarks) blocks.push({ label: 'For all participants', text: safe(day.commonRemarks), muted: true });
  const evaluators = present ? [...new Set(ROUNDS.map((r) => i[r]?.evaluatedBy?.name).filter(Boolean))] : [];
  if (blocks.length || evaluators.length) {
    const tw = W - pad * 2;
    const LABEL_H = 13;
    const EVAL_H = evaluators.length ? 18 : 0;
    const bodyH = (size, gap, blockGap) => blocks.reduce((h, b, k) => h + (k ? blockGap : 0) + (b.label ? LABEL_H : 0)
      + doc.font('Helvetica').fontSize(b.muted ? size - 0.5 : size).heightOfString(b.text, { width: tw, lineGap: gap, paragraphGap: 4 }), 0) + EVAL_H;
    // Long remarks get slightly smaller text so the scorecard stays on one page.
    const room = doc.page.height - m.bottom - doc.y - (pad + 18 + pad - 4);
    const sizes = [[10, 3.5, 10], [9.5, 3, 9], [9, 2.5, 8], [8.5, 2, 7], [8, 1.5, 6]];
    const fit = sizes.find(([s, g, bg]) => bodyH(s, g, bg) <= room);
    // Too long even at the smallest size: let the text flow onto the next page instead.
    const [size, gap, BLOCK_GAP] = fit || sizes[sizes.length - 1];
    const flow = !fit;
    if (flow) {
      doc.y += 4;
      ensureSpace(doc, 60);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(SC_HEAD).text('Remarks', m.left, doc.y);
      doc.y += 6;
      blocks.forEach((b, k) => {
        if (k) doc.y += BLOCK_GAP;
        if (b.label) {
          ensureSpace(doc, 30);
          doc.font('Helvetica-Bold').fontSize(8).fillColor(b.muted ? SC_MUTED : SC_ACCENT).text(b.label.toUpperCase(), m.left, doc.y, { characterSpacing: 0.8 });
          doc.y += 2;
        }
        doc.font('Helvetica').fontSize(b.muted ? size - 0.5 : size).fillColor(SC_INK).text(b.text, m.left, doc.y, { width: W, lineGap: gap, paragraphGap: 4 });
      });
      if (evaluators.length) doc.font('Helvetica').fontSize(8.5).fillColor(SC_MUTED).text(`Evaluated by: ${evaluators.join(', ')}`, m.left, doc.y + 6, { width: W });
    } else card('Remarks', bodyH(size, gap, BLOCK_GAP), (x, y, w) => {
      let cy = y;
      blocks.forEach((b, k) => {
        if (k) cy += BLOCK_GAP;
        if (b.label) {
          doc.font('Helvetica-Bold').fontSize(8).fillColor(b.muted ? SC_MUTED : SC_ACCENT)
            .text(b.label.toUpperCase(), x, cy, { lineBreak: false, characterSpacing: 0.8 });
          cy += LABEL_H;
        }
        doc.font('Helvetica').fontSize(b.muted ? size - 0.5 : size).fillColor(SC_INK)
          .text(b.text, x, cy, { width: w, lineGap: gap, paragraphGap: 4 });
        cy = doc.y;
      });
      if (evaluators.length) {
        doc.font('Helvetica').fontSize(8.5).fillColor(SC_MUTED).text(`Evaluated by: ${evaluators.join(', ')}`, x, cy + 6, { width: w, lineBreak: false });
      }
    });
  }

  // ---- footer on every page: generated time | signature (signature on the last page)
  const stamp = new Date().toLocaleString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const range = doc.bufferedPageRange();
  for (let p = range.start; p < range.start + range.count; p += 1) {
    doc.switchToPage(p);
    const { height, margins } = doc.page;
    const bottom = margins.bottom;
    margins.bottom = 0;
    const fy = height - 38;
    doc.font('Helvetica').fontSize(8.5).fillColor(SC_MUTED).text(`Generated ${stamp}`, m.left, fy, { lineBreak: false });
    if (range.count > 1) doc.text(`Page ${p + 1} of ${range.count}`, m.left, fy, { width: W, align: 'center', lineBreak: false });
    if (p === range.start + range.count - 1) {
      doc.moveTo(right - 170, fy - 9).lineTo(right, fy - 9).lineWidth(0.6).strokeColor(SC_MUTED).stroke();
      doc.font('Helvetica').fontSize(8.5).fillColor(SC_MUTED).text(`Authorised signatory, ${env.org.name}`, right - 170, fy, { width: 170, align: 'center', lineBreak: false });
    }
    margins.bottom = bottom;
  }
  doc.end();
}

// ------------------------------------------------------------------ day result sheet

export function dayResultPdf(res, day, students, summary) {
  const doc = createDoc(res, `result-sheet-${fileSlug(day.title)}.pdf`, { landscape: true });
  banner(doc, 'Assessment Result Sheet', `${day.title} · ${dayLabel(day.date)} · ${env.org.venue}`);
  const m = doc.page.margins;

  const evaluators = (day.evaluators || []).map((e) => e.name).filter(Boolean);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text(`Max marks: Aptitude & Logical ${day.maxMarks.aptitude}, Group Discussion ${day.maxMarks.gd}, HR Interview ${day.maxMarks.hr} (total ${maxTotal(day)})`
      + (evaluators.length ? `   ·   Evaluators: ${evaluators.join(', ')}` : ''), m.left, doc.y);
  doc.moveDown(0.6);

  statBoxes(doc, [
    ['Assigned', summary.total],
    ['Present', summary.present],
    ['Absent', summary.absent],
    ['Assessed', summary.scored],
    ['Avg score', pctText(summary.avgPercentage) || '-'],
    ['Avg aptitude', summary.avgAptitude ?? '-'],
    ['Avg GD', summary.avgGd ?? '-'],
    ['Avg HR', summary.avgHr ?? '-'],
  ]);

  if (day.commonRemarks) {
    sectionTitle(doc, 'Common remarks');
    doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(safe(day.commonRemarks), m.left, doc.y, { width: usableWidth(doc) });
  }

  const present = students.filter((s) => s.internship.attendance === 'present');
  const others = students.filter((s) => s.internship.attendance !== 'present');

  sectionTitle(doc, `Present (${present.length})`);
  table(doc, [
    { header: '#', width: 3, get: (_s, i) => i + 1 },
    { header: 'Name', width: 16, bold: true, get: (s) => s.name },
    { header: 'Phone', width: 9, get: (s) => s.phone },
    { header: 'College', width: 18, wrap: true, get: (s) => s.college?.name },
    { header: 'Course', width: 11, wrap: true, get: courseText },
    { header: `Apt /${day.maxMarks.aptitude}`, width: 6, align: 'right', get: (s) => marksOf(s, 'aptitude') },
    { header: `GD /${day.maxMarks.gd}`, width: 6, align: 'right', get: (s) => marksOf(s, 'gd') },
    { header: `HR /${day.maxMarks.hr}`, width: 6, align: 'right', get: (s) => marksOf(s, 'hr') },
    { header: `Total /${maxTotal(day)}`, width: 7, align: 'right', bold: true, get: (s) => s.internship.total },
    { header: '%', width: 6, align: 'right', bold: true, get: (s) => pctText(s.internship.percentage), color: () => BRAND_DARK },
    { header: 'Remarks', width: 16, wrap: true, get: (s) => s.internship.overallRemarks },
  ], present);

  if (others.length) {
    sectionTitle(doc, `Did not attend (${others.length})`);
    table(doc, [
      { header: '#', width: 3, get: (_s, i) => i + 1 },
      { header: 'Name', width: 22, bold: true, get: (s) => s.name },
      { header: 'Phone', width: 12, get: (s) => s.phone },
      { header: 'College', width: 30, get: (s) => s.college?.name },
      { header: 'Course', width: 18, get: (s) => s.course },
      { header: 'Attendance', width: 10, get: (s) => cap(s.internship.attendance) },
    ], others);
  }

  footers(doc);
  doc.end();
}

// ------------------------------------------------------------------ search report

export function studentListPdf(res, students, { filtersText, summary, total, truncated, fields }) {
  // `fields`: the PDF columns chosen in the download dialog (keys from PDF_FIELDS).
  const show = new Set(fields.map((f) => f.key));
  const calls = show.has('call');
  const doc = createDoc(res, `student-assessment-report.pdf`, { landscape: true });
  banner(doc, 'Student Assessment Report', filtersText);
  const m = doc.page.margins;

  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`Filters: ${safe(filtersText)}`, m.left, doc.y, { width: usableWidth(doc) });
  doc.moveDown(0.6);
  statBoxes(doc, [
    ['Students', summary.students],
    ['Assessed', summary.assessed],
    ['Avg score', pctText(summary.avgPercentage) || '-'],
    ['Highest', pctText(summary.maxPercentage) || '-'],
    ['Lowest', pctText(summary.minPercentage) || '-'],
    ['Avg aptitude', summary.avgAptitude ?? '-'],
    ['Avg GD', summary.avgGd ?? '-'],
    ['Avg HR', summary.avgHr ?? '-'],
  ]);
  if (truncated) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#b45309')
      .text(`Showing the first ${students.length} of ${total} students. Narrow the filters or use the Excel export for the full list.`, m.left, doc.y);
    doc.moveDown(0.4);
  }

  const callShort = (s) => {
    if (!s.call) return 'Not called';
    const when = s.call.day?.date ? ` · ${new Date(s.call.day.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : '';
    return `${callText(s.call).result}${when}`;
  };
  const columns = [
    { key: '#', header: '#', width: 3, get: (_s, i) => i + 1 },
    { key: 'name', header: 'Name', width: 14, bold: true, get: (s) => s.name },
    { key: 'phone', header: 'Phone', width: 8.5, get: (s) => s.phone },
    { key: 'college', header: 'College', width: calls ? 12 : 15, wrap: true, get: (s) => s.college?.name },
    { key: 'course', header: 'Course', width: calls ? 8 : 10, wrap: true, get: courseText },
    { key: 'call', header: 'Last call', width: 11, wrap: true, get: callShort },
    { key: 'year', header: 'Year', width: 4, align: 'center', get: (s) => s.year },
    { key: 'internship', header: 'Internship', width: 10, get: (s) => (s.internship?.day ? dayLabel(s.internship.day.date) : cap(s.internshipStatus)) },
    { key: 'aptitude', header: 'Apt', width: 5, align: 'right', get: (s) => (s.internship?.day ? `${marksOf(s, 'aptitude') ?? '-'}/${s.internship.day.maxMarks.aptitude}` : '') },
    { key: 'gd', header: 'GD', width: 5, align: 'right', get: (s) => (s.internship?.day ? `${marksOf(s, 'gd') ?? '-'}/${s.internship.day.maxMarks.gd}` : '') },
    { key: 'hr', header: 'HR', width: 5, align: 'right', get: (s) => (s.internship?.day ? `${marksOf(s, 'hr') ?? '-'}/${s.internship.day.maxMarks.hr}` : '') },
    { key: 'total', header: 'Total', width: 6, align: 'right', bold: true, get: (s) => (s.internship?.total != null ? `${s.internship.total}/${maxTotal(s.internship.day)}` : '') },
    { key: 'percentage', header: '%', width: 5.5, align: 'right', bold: true, get: (s) => pctText(s.internship?.percentage), color: () => BRAND_DARK },
  ];
  table(doc, columns.filter((c) => c.key === '#' || show.has(c.key)), students, { fontSize: 8 });

  footers(doc);
  doc.end();
}

// ------------------------------------------------------------------ certificate

const DEEP = '#0b0b2e'; // dark navy of the brand artwork
const DEEP_2 = '#1f1858';

/** Stable, readable certificate number: RF-<yyyymmdd>-<last 6 of the student id>. */
export const certificateNo = (student) => {
  const d = student.internship?.day?.date ? new Date(student.internship.day.date) : new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  return `RF-${ymd}-${String(student._id).slice(-6).toUpperCase()}`;
};

/**
 * Certificate of participation for the one-day internship & assessment.
 * Only for students who attended. `showScore` adds the round marks and overall percentage.
 */
export function certificatePdf(res, student, { showScore = true } = {}) {
  const i = student.internship;
  const day = i.day;
  const doc = new PDFDocument({
    size: 'A4', layout: 'landscape', margin: 0, bufferPages: true,
    info: { Title: `Certificate - ${student.name}`, Author: env.org.name },
  });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="certificate-${fileSlug(student.name)}.pdf"`);
    res.end(Buffer.concat(chunks));
  });

  const W = doc.page.width; // 841.89
  const H = doc.page.height; // 595.28
  const PANEL = 232;

  // Left brand panel: deep navy gradient, faint mark, white logo.
  doc.rect(0, 0, PANEL, H).fill(doc.linearGradient(0, 0, 0, H).stop(0, DEEP).stop(0.6, DEEP).stop(1, DEEP_2));
  if (MARK) doc.save().rect(0, 0, PANEL, H).clip().opacity(0.12).image(MARK, -70, H - 330, { width: 380 }).restore();
  if (LOGO_WHITE) doc.image(LOGO_WHITE, 34, 52, { width: PANEL - 68 });
  else doc.font('Helvetica-Bold').fontSize(24).fillColor('#ffffff').text(env.org.name.toLowerCase(), 34, 56);
  doc.rect(34, 120, 36, 3).fill(brandGradient(doc, 34, 0, 36));
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#c9c3ff')
    .text('ONE DAY INTERNSHIP', 34, 136, { characterSpacing: 1.6 })
    .text('& SKILL ASSESSMENT', 34, 150, { characterSpacing: 1.6 });
  doc.font('Helvetica').fontSize(8).fillColor('#9a95c9')
    .text(safe(env.org.tagline), 34, H - 92, { width: PANEL - 60 })
    .text(env.org.website, 34, H - 62, { width: PANEL - 60 });

  // Thin gradient frame around the white area.
  doc.rect(PANEL, 0, W - PANEL, 4).fill(brandGradient(doc, PANEL, 0, W - PANEL));
  doc.rect(PANEL, H - 4, W - PANEL, 4).fill(brandGradient(doc, PANEL, 0, W - PANEL));
  doc.roundedRect(PANEL + 16, 16, W - PANEL - 32, H - 32, 6).lineWidth(0.6).strokeColor('#e4defc').stroke();

  const x = PANEL + 52;
  const w = W - x - 52;

  // Certificate number (top right)
  doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
    .text(`CERTIFICATE NO.  ${certificateNo(student)}`, x, 38, { width: w, align: 'right', characterSpacing: 0.6 });

  // Title
  doc.font('Helvetica-Bold').fontSize(11).fillColor(BRAND).text('CERTIFICATE', x, 70, { characterSpacing: 6 });
  doc.font('Helvetica-Bold').fontSize(30).fillColor(INK).text('of Participation', x, 86);
  doc.rect(x, 128, 64, 3).fill(brandGradient(doc, x, 0, 64));

  // Recipient
  doc.font('Times-Italic').fontSize(14).fillColor(MUTED).text('This is to certify that', x, 152);
  doc.font('Helvetica-Bold').fontSize(32).fillColor(BRAND_DARK).text(safe(student.name), x, 172, { width: w, height: 40, ellipsis: true });
  doc.moveTo(x, 216).lineTo(x + w, 216).lineWidth(0.6).strokeColor(LINE).stroke();
  const who = [courseText(student), student.college?.name].filter(Boolean).join(', ');
  doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(safe(who), x, 224, { width: w, height: 28, ellipsis: true });

  // Statement
  const when = day?.date ? new Date(day.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  doc.font('Helvetica').fontSize(11.5).fillColor('#374151').text(
    `has successfully participated in the One Day Internship & Skill Assessment Program conducted by ${env.org.name} `
    + `at ${env.org.venue} on ${when}, and was assessed in Aptitude & Logical Reasoning, Group Discussion and HR Interview.`,
    x, 256, { width: w, lineGap: 3 },
  );

  // Optional score strip
  if (showScore && i.percentage != null) {
    const y = 330;
    const cells = [
      ...ROUNDS.map((r) => [ROUND_LABELS[r], `${marksOf(student, r) ?? '-'} / ${day.maxMarks[r]}`]),
      ['Overall', `${i.percentage}%`],
    ];
    const gap = 8;
    const cw = (w - gap * (cells.length - 1)) / cells.length;
    cells.forEach(([label, value], k) => {
      const cx = x + k * (cw + gap);
      const last = k === cells.length - 1;
      if (last) doc.roundedRect(cx, y, cw, 46, 8).fill(brandGradient(doc, cx, 0, cw));
      else doc.roundedRect(cx, y, cw, 46, 8).fill(BRAND_SOFT);
      doc.font('Helvetica').fontSize(7).fillColor(last ? '#ffffff' : MUTED)
        .text(label.toUpperCase(), cx + 10, y + 9, { width: cw - 20, height: 9, ellipsis: true, characterSpacing: 0.4 });
      doc.font('Helvetica-Bold').fontSize(14).fillColor(last ? '#ffffff' : INK).text(value, cx + 10, y + 22, { width: cw - 20, lineBreak: false });
    });
  }

  // Seal + signatures
  const sy = H - 112;
  const signatory = process.env.ORG_SIGNATORY_NAME ?? 'Rahul Narayanan';
  const signTitle = process.env.ORG_SIGNATORY_TITLE ?? `Founder & CEO, ${env.org.name}`;
  const sigW = 170;
  const line = (lx, name, title) => {
    doc.moveTo(lx, sy + 30).lineTo(lx + sigW, sy + 30).lineWidth(0.7).strokeColor('#9ca3af').stroke();
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(safe(name), lx, sy + 37, { width: sigW, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(safe(title), lx, sy + 51, { width: sigW, align: 'center' });
  };
  line(x, signatory, signTitle);
  line(x + w - sigW, 'Program Coordinator', `One Day Internship, ${env.org.name}`);

  const cx = x + w / 2;
  const cy = sy + 30;
  doc.circle(cx, cy, 38).fill(brandGradient(doc, cx - 38, 0, 76));
  doc.circle(cx, cy, 33).lineWidth(1).strokeColor('#ffffff').stroke();
  if (MARK) {
    doc.circle(cx, cy, 26).fill('#ffffff');
    doc.image(MARK, cx - 20, cy - 20, { width: 40 });
  }
  doc.font('Helvetica').fontSize(7).fillColor(MUTED)
    .text(`Issued ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ })}`, cx - 60, cy + 44, { width: 120, align: 'center' });

  doc.end();
}
