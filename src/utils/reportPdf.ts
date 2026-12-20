import { jsPDF } from 'jspdf';
import { CurrencyCode, SchoolSettings } from '../types';
import { formatLongDate, fromMinorUnits, getTodayISO, toMinorUnits } from './format';

export interface ReportPdfMetric {
  label: string;
  value: string;
}

export interface ReportPdfOptions {
  title: string;
  subtitle: string;
  filterSummary: string;
  settings: SchoolSettings;
  metrics: ReportPdfMetric[];
  headers: string[];
  rows: (string | number)[][];
  /** Column indices aligned right (e.g. monetary / numeric columns) */
  rightAlignCols?: number[];
  totalsRow?: (string | number)[];
  footnote?: string;
  filename: string;
}

/**
 * ASCII-safe currency formatter for built-in PDF Helvetica font
 * (prevents garbled glyphs for Naira ₦ / Cedi ₵).
 */
export function formatPdfCurrency(amount: number, currency: CurrencyCode): string {
  const minor = toMinorUnits(amount);
  const normalized = Math.abs(fromMinorUnits(minor));
  const formatted = normalized.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return minor < 0 ? `-${currency} ${formatted}` : `${currency} ${formatted}`;
}

export function downloadFinancialReportPdf(options: ReportPdfOptions): void {
  const orientation = options.headers.length >= 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = orientation === 'landscape' ? 297 : 210;
  const pageHeight = orientation === 'landscape' ? 210 : 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const rightAlign = new Set(options.rightAlignCols ?? []);
  const colCount = Math.max(1, options.headers.length);

  // Proportional column widths: give first column slightly more space for names/labels
  const weights = options.headers.map((_, idx) => (idx === 0 ? 1.65 : idx === 1 && colCount >= 5 ? 1.35 : 1));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const colWidths = weights.map((w) => (w / weightSum) * contentWidth);

  let y = 14;

  // Top accent strip
  doc.setFillColor(23, 75, 135);
  doc.rect(0, 0, pageWidth, 4.5, 'F');

  // School header
  doc.setTextColor(23, 75, 135);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(options.settings.schoolName || 'AcademyHub School', marginX, y);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Generated: ${formatLongDate(getTodayISO())}`, pageWidth - marginX, y, {
    align: 'right',
  });
  y += 5.5;

  const schoolContact = [
    options.settings.schoolAddress,
    options.settings.schoolPhone,
    options.settings.schoolEmail,
  ]
    .filter(Boolean)
    .join('  |  ');
  if (schoolContact) {
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(doc.splitTextToSize(schoolContact, contentWidth).slice(0, 1), marginX, y);
    y += 5;
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // Report title & filter line
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(options.title, marginX, y);
  y += 5;

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(options.subtitle, marginX, y);
  y += 4.5;

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(7.8);
  doc.text(`Filters: ${options.filterSummary}`, marginX, y);
  y += 7;

  // Summary metric cards strip
  if (options.metrics.length > 0) {
    const gap = 3;
    const cardW = (contentWidth - gap * (options.metrics.length - 1)) / options.metrics.length;
    options.metrics.forEach((m, idx) => {
      const cx = marginX + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cx, y, cardW, 14, 1.5, 1.5, 'FD');

      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.text(m.label, cx + 3, y + 4.8);

      doc.setTextColor(15, 23, 42);
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.8);
      const valText = doc.splitTextToSize(m.value, cardW - 6) as string[];
      doc.text(valText[0] || '', cx + 3, y + 10.6);
    });
    y += 20;
  }

  const drawTableHeader = () => {
    doc.setFillColor(23, 75, 135);
    doc.rect(marginX, y, contentWidth, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    let cx = marginX;
    options.headers.forEach((header, idx) => {
      const cw = colWidths[idx];
      if (rightAlign.has(idx)) {
        doc.text(header, cx + cw - 2.2, y + 5.2, { align: 'right' });
      } else {
        doc.text(header, cx + 2.2, y + 5.2);
      }
      cx += cw;
    });
    y += 8;
  };

  drawTableHeader();

  const rowHeight = 7.2;
  const bottomLimit = pageHeight - 18;

  if (options.rows.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.text('No records match the selected filters.', marginX + 2.5, y + 6);
    y += 10;
  } else {
    options.rows.forEach((row, rowIdx) => {
      if (y + rowHeight > bottomLimit) {
        doc.addPage();
        y = 14;
        drawTableHeader();
      }
      if (rowIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(241, 245, 249);
      doc.line(marginX, y + rowHeight, pageWidth - marginX, y + rowHeight);

      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      let cx = marginX;
      row.forEach((cell, idx) => {
        const cw = colWidths[idx];
        const raw = String(cell ?? '');
        const clipped = (doc.splitTextToSize(raw, Math.max(8, cw - 4.4)) as string[])[0] || '';
        if (rightAlign.has(idx)) {
          doc.setFont('courier', 'normal');
          doc.text(clipped, cx + cw - 2.2, y + 4.8, { align: 'right' });
          doc.setFont('helvetica', 'normal');
        } else {
          doc.text(clipped, cx + 2.2, y + 4.8);
        }
        cx += cw;
      });
      y += rowHeight;
    });
  }

  // Optional Totals Row
  if (options.totalsRow) {
    if (y + 8 > bottomLimit) {
      doc.addPage();
      y = 14;
      drawTableHeader();
    }
    doc.setFillColor(239, 246, 255);
    doc.rect(marginX, y, contentWidth, 8, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.line(marginX, y, pageWidth - marginX, y);
    doc.line(marginX, y + 8, pageWidth - marginX, y + 8);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);

    let cx = marginX;
    options.totalsRow.forEach((cell, idx) => {
      const cw = colWidths[idx];
      const raw = String(cell ?? '');
      const clipped = (doc.splitTextToSize(raw, Math.max(8, cw - 4.4)) as string[])[0] || '';
      if (rightAlign.has(idx)) {
        doc.setFont('courier', 'bold');
        doc.text(clipped, cx + cw - 2.2, y + 5.3, { align: 'right' });
        doc.setFont('helvetica', 'bold');
      } else {
        doc.text(clipped, cx + 2.2, y + 5.3);
      }
      cx += cw;
    });
    y += 12;
  }

  if (options.footnote) {
    if (y + 8 > bottomLimit) {
      doc.addPage();
      y = 16;
    }
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.4);
    doc.text(doc.splitTextToSize(options.footnote, contentWidth).slice(0, 2), marginX, y + 2);
  }

  // Stamp footer page numbers on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(
      `AcademyHub Financial Report  |  ${options.settings.schoolName || 'School'}  |  Reversed payments excluded from valid totals`,
      marginX,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 8, { align: 'right' });
  }

  const safeName = options.filename.replace(/[^a-zA-Z0-9._-]+/g, '_');
  doc.save(safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`);
}
