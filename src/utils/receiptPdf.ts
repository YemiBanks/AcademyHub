import { jsPDF } from 'jspdf';
import { CurrencyCode, PaymentRecord, ReceiptRecord, SchoolSettings, Student } from '../types';
import { formatLongDate, fromMinorUnits, subtractMoney, toMinorUnits } from './format';

export interface ResolvedReceiptData {
  schoolName: string;
  schoolMotto: string;
  schoolAddress: string;
  schoolPhone: string;
  schoolEmail: string;
  schoolWebsite: string;
  logoUrl: string | null;
  currency: CurrencyCode;
  receiptTitle: string;
  receiptSignatory: string;
  footerNote: string;
  receiptNumber: string;
  paymentReference: string;
  paymentDate: string;
  studentName: string;
  studentCode: string;
  className: string;
  sessionName: string;
  termName: string;
  totalFee: number;
  previousPayments: number;
  previousBalance: number;
  amountPaid: number;
  balanceAfter: number;
  paymentMethod: string;
  transactionReference: string;
  notes: string;
  recordedBy: string;
  issuedAt: string;
  isReversed: boolean;
  reversedAt: string | null;
  reversedByName: string;
  reversalReason: string;
}

/**
 * Single source of truth for displaying and exporting a receipt.
 * Always prefers immutable columns captured in `public.receipts`.
 */
export function resolveReceiptData(params: {
  receipt?: ReceiptRecord | null;
  payment: PaymentRecord;
  student?: Student;
  className: string;
  sessionName: string;
  termName: string;
  settings: SchoolSettings;
}): ResolvedReceiptData {
  const { receipt, payment, student, className, sessionName, termName, settings } = params;

  const totalFee = receipt?.totalFeeSnapshot ?? payment.totalFeeAtPayment;
  const previousPayments = receipt?.previousPaymentsSnapshot ?? payment.previousPaymentsAtPayment;
  const previousBalance =
    receipt?.previousBalanceSnapshot !== undefined
      ? receipt.previousBalanceSnapshot
      : Math.max(0, subtractMoney(totalFee, previousPayments));
  const amountPaid = receipt?.amountPaidSnapshot ?? payment.amountPaid;
  const balanceAfter =
    receipt?.balanceAfterSnapshot !== undefined
      ? receipt.balanceAfterSnapshot
      : Math.max(0, payment.balanceAfterPayment);

  const fallbackStudentName = student
    ? [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ')
    : 'Student Record';

  return {
    schoolName: receipt?.schoolNameSnapshot || settings.schoolName || 'AcademyHub School',
    schoolMotto: receipt?.schoolMottoSnapshot ?? settings.schoolMotto ?? '',
    schoolAddress: receipt?.schoolAddressSnapshot ?? settings.schoolAddress ?? '',
    schoolPhone: receipt?.schoolPhoneSnapshot ?? settings.schoolPhone ?? '',
    schoolEmail: receipt?.schoolEmailSnapshot ?? settings.schoolEmail ?? '',
    schoolWebsite: receipt?.schoolWebsiteSnapshot ?? settings.schoolWebsite ?? '',
    logoUrl: receipt ? receipt.schoolLogoSnapshot : settings.logoUrl,
    currency: receipt?.currencySnapshot || settings.currency || 'NGN',
    receiptTitle:
      receipt?.receiptTitleSnapshot || settings.receiptTitle || 'School Fee Payment Receipt',
    receiptSignatory:
      receipt?.receiptSignatorySnapshot || settings.receiptSignatory || 'Authorised Bursar / Admin',
    footerNote:
      receipt?.footerNoteSnapshot ||
      settings.receiptFooterNote ||
      'Thank you for your payment. Please keep this receipt for your financial records.',
    receiptNumber: receipt?.receiptNumber || payment.receiptNumber,
    paymentReference:
      (receipt?.paymentReferenceSnapshot && receipt.paymentReferenceSnapshot.trim()) ||
      payment.paymentReference ||
      payment.receiptNumber,
    paymentDate: receipt?.paymentDateSnapshot || payment.paymentDate,
    studentName: receipt?.studentNameSnapshot || fallbackStudentName,
    studentCode: receipt?.studentCodeSnapshot || student?.studentCode || '—',
    className: receipt?.classNameSnapshot || className || '—',
    sessionName: receipt?.sessionNameSnapshot || sessionName || '—',
    termName: receipt?.termNameSnapshot || termName || '—',
    totalFee,
    previousPayments,
    previousBalance,
    amountPaid,
    balanceAfter,
    paymentMethod: receipt?.paymentMethodSnapshot || payment.paymentMethod,
    transactionReference: receipt?.transactionReference ?? payment.transactionReference ?? '',
    notes: receipt?.notes ?? payment.notes ?? '',
    recordedBy: receipt?.recordedByName || payment.recordedBy || '—',
    issuedAt: receipt?.issuedAt || payment.createdAt || '',
    isReversed: payment.status === 'Reversed',
    reversedAt: payment.reversedAt,
    reversedByName: payment.reversedByName,
    reversalReason: payment.reversalReason,
  };
}

/**
 * ASCII-safe currency formatting for standard PDF Helvetica font
 * (avoids garbled glyphs for symbols like Naira ₦ or Cedi ₵).
 */
function formatPdfMoney(amount: number, currency: CurrencyCode): string {
  const minor = toMinorUnits(amount);
  const normalized = Math.abs(fromMinorUnits(minor));
  const formatted = normalized.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return minor < 0 ? `-${currency} ${formatted}` : `${currency} ${formatted}`;
}

function getLogoInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'AH'
  );
}

async function loadImageAsDataUrl(
  url: string
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const response = await fetch(parsed.href, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;

    // Convert any supported image (including WebP) to PNG via canvas for jsPDF compatibility
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = objectUrl;
      });
      const canvas = document.createElement('canvas');
      const maxDim = 240;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
      canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL('image/png'), format: 'PNG' };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

export async function downloadReceiptPdf(data: ResolvedReceiptData): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  let y = 14;

  // Outer receipt border frame
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX - 2, y, contentWidth + 4, 246, 2.5, 2.5, 'S');

  // Top navy accent strip
  doc.setFillColor(23, 75, 135);
  doc.rect(marginX - 2, y, contentWidth + 4, 4, 'F');
  y += 10;

  // Header band background
  doc.setFillColor(248, 250, 252);
  doc.rect(marginX - 1.8, y - 5.8, contentWidth + 3.6, 36, 'F');

  // School logo or initials crest
  const logoSize = 18;
  const logoAsset = data.logoUrl ? await loadImageAsDataUrl(data.logoUrl) : null;
  if (logoAsset) {
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(marginX, y, logoSize, logoSize, 2, 2, 'FD');
    doc.addImage(logoAsset.dataUrl, logoAsset.format, marginX + 1, y + 1, logoSize - 2, logoSize - 2);
  } else {
    doc.setFillColor(23, 75, 135);
    doc.roundedRect(marginX, y, logoSize, logoSize, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(getLogoInitials(data.schoolName), marginX + logoSize / 2, y + logoSize / 2 + 1.5, {
      align: 'center',
    });
  }

  // School identity block
  const schoolTextX = marginX + logoSize + 5;
  const schoolMaxW = 96;
  doc.setTextColor(23, 75, 135);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const nameLines = doc.splitTextToSize(data.schoolName, schoolMaxW) as string[];
  doc.text(nameLines.slice(0, 2), schoolTextX, y + 4.5);

  let infoY = y + 4.5 + Math.min(nameLines.length, 2) * 5;
  if (data.schoolMotto) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(doc.splitTextToSize(data.schoolMotto, schoolMaxW).slice(0, 1), schoolTextX, infoY);
    infoY += 4;
  }
  if (data.schoolAddress) {
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const addrLines = doc.splitTextToSize(data.schoolAddress, schoolMaxW) as string[];
    doc.text(addrLines.slice(0, 2), schoolTextX, infoY);
    infoY += Math.min(addrLines.length, 2) * 3.8;
  }
  const contactParts = [data.schoolPhone, data.schoolEmail, data.schoolWebsite].filter(Boolean);
  if (contactParts.length > 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const contactLines = doc.splitTextToSize(contactParts.join('  |  '), schoolMaxW) as string[];
    doc.text(contactLines.slice(0, 2), schoolTextX, infoY);
  }

  // Right-aligned receipt identifiers
  const rightX = marginX + contentWidth;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('OFFICIAL RECEIPT', rightX, y + 3, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(data.receiptNumber, rightX, y + 8.5, { align: 'right' });

  doc.setTextColor(71, 85, 105);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.8);
  doc.text(`Ref: ${data.paymentReference}`, rightX, y + 13.5, { align: 'right' });

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(formatLongDate(data.paymentDate), rightX, y + 18.5, { align: 'right' });

  y += 30;

  // Horizontal divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(marginX - 1.8, y, rightX + 1.8, y);
  y += 7;

  // Title & Status row
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(data.receiptTitle, marginX, y);

  if (data.isReversed) {
    doc.setTextColor(185, 28, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('STATUS: REVERSED', rightX, y, { align: 'right' });
  } else if (toMinorUnits(data.balanceAfter) === 0) {
    doc.setTextColor(21, 128, 61);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('STATUS: FULLY PAID', rightX, y, { align: 'right' });
  } else {
    doc.setTextColor(21, 128, 61);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('STATUS: PAYMENT VERIFIED', rightX, y, { align: 'right' });
  }
  y += 5;

  // Optional Reversed notice box
  if (data.isReversed) {
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(252, 165, 165);
    doc.roundedRect(marginX, y, contentWidth, 14, 1.5, 1.5, 'FD');
    doc.setTextColor(153, 27, 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Payment Reversed — Original Snapshot Preserved for Audit', marginX + 3.5, y + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const revDetails = [
      data.reversedAt ? `Date: ${formatLongDate(data.reversedAt)}` : '',
      data.reversedByName ? `By: ${data.reversedByName}` : '',
      data.reversalReason ? `Reason: ${data.reversalReason}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    doc.text(doc.splitTextToSize(revDetails, contentWidth - 7).slice(0, 1), marginX + 3.5, y + 10.2);
    y += 19;
  }

  doc.setDrawColor(241, 245, 249);
  doc.line(marginX, y, rightX, y);
  y += 6;

  // Two-column metadata grid
  const colGap = 10;
  const colW = (contentWidth - colGap) / 2;
  const leftFields: Array<[string, string, boolean?]> = [
    ['Student name', data.studentName],
    ['Admission number', data.studentCode, true],
    ['Class / Group', data.className],
    ['Academic session', data.sessionName],
    ['Term / Period', data.termName],
  ];
  const rightFields: Array<[string, string, boolean?]> = [
    ['Payment date', formatLongDate(data.paymentDate)],
    ['Payment method', data.paymentMethod],
    ['Payment reference', data.paymentReference, true],
    ...(data.transactionReference ? ([['Transaction ref.', data.transactionReference, true]] as Array<[string, string, boolean?]>) : []),
    ['Recorded by', data.recordedBy],
  ];

  const rowCount = Math.max(leftFields.length, rightFields.length);
  for (let i = 0; i < rowCount; i++) {
    const lf = leftFields[i];
    const rf = rightFields[i];
    const rowY = y + i * 9.5;

    if (lf) {
      drawDetailCell(doc, marginX, rowY, colW, lf[0], lf[1], Boolean(lf[2]));
    }
    if (rf) {
      drawDetailCell(doc, marginX + colW + colGap, rowY, colW, rf[0], rf[1], Boolean(rf[2]));
    }
  }
  y += rowCount * 9.5 + 8;

  // Section header: Payment Breakdown
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('PAYMENT BREAKDOWN', marginX, y);
  y += 4;

  // Breakdown table rows
  const breakdownRows: Array<{
    label: string;
    value: string;
    fill?: [number, number, number];
    labelColor?: [number, number, number];
    valueColor?: [number, number, number];
    bold?: boolean;
    size?: number;
  }> = [
    {
      label: 'Total school fees',
      value: formatPdfMoney(data.totalFee, data.currency),
    },
    {
      label: 'Previous payments',
      value: formatPdfMoney(data.previousPayments, data.currency),
    },
    {
      label: 'Previous balance (before this payment)',
      value: formatPdfMoney(data.previousBalance, data.currency),
    },
    {
      label: 'Amount paid now',
      value: formatPdfMoney(data.amountPaid, data.currency),
      fill: [239, 246, 255],
      labelColor: [15, 23, 42],
      valueColor: [23, 75, 135],
      bold: true,
      size: 11,
    },
    {
      label: 'Remaining balance',
      value: formatPdfMoney(data.balanceAfter, data.currency),
      fill: toMinorUnits(data.balanceAfter) === 0 ? [240, 253, 244] : [255, 251, 235],
      labelColor: [15, 23, 42],
      valueColor: toMinorUnits(data.balanceAfter) === 0 ? [21, 128, 61] : [180, 83, 9],
      bold: true,
      size: 10,
    },
  ];

  breakdownRows.forEach((row) => {
    const rowH = row.bold ? 12 : 10;
    if (row.fill) {
      doc.setFillColor(row.fill[0], row.fill[1], row.fill[2]);
      doc.rect(marginX, y, contentWidth, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, y + rowH, rightX, y + rowH);

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.bold ? 9.5 : 9);
    const lc = row.labelColor ?? [71, 85, 105];
    doc.setTextColor(lc[0], lc[1], lc[2]);
    doc.text(row.label, marginX + 3, y + rowH / 2 + 1.2);

    doc.setFont('courier', 'bold');
    doc.setFontSize(row.size ?? 9.5);
    const vc = row.valueColor ?? [15, 23, 42];
    doc.setTextColor(vc[0], vc[1], vc[2]);
    doc.text(row.value, rightX - 3, y + rowH / 2 + 1.2, { align: 'right' });

    y += rowH;
  });

  // Notes section
  if (data.notes) {
    y += 8;
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('PAYMENT NOTES', marginX, y);
    y += 4.5;
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const noteLines = doc.splitTextToSize(data.notes, contentWidth) as string[];
    doc.text(noteLines.slice(0, 4), marginX, y);
    y += Math.min(noteLines.length, 4) * 4.2;
  }

  // Footer & signatory area near bottom of receipt card
  const footerTopY = 222;
  doc.setFillColor(248, 250, 252);
  doc.rect(marginX - 1.8, footerTopY, contentWidth + 3.6, 36, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.line(marginX - 1.8, footerTopY, rightX + 1.8, footerTopY);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const footerLines = doc.splitTextToSize(data.footerNote, 108) as string[];
  doc.text(footerLines.slice(0, 3), marginX, footerTopY + 10);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(7.2);
  doc.text(`Issued electronically by AcademyHub  |  ${data.schoolName}`, marginX, footerTopY + 28);

  // Signature block
  const sigXStart = rightX - 56;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(sigXStart, footerTopY + 18, rightX, footerTopY + 18);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(data.recordedBy || 'School Administrator', rightX, footerTopY + 23, { align: 'right' });

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(data.receiptSignatory, rightX, footerTopY + 27.5, { align: 'right' });

  // Subtle diagonal REVERSED watermark if payment was reversed
  if (data.isReversed) {
    doc.saveGraphicsState();
    doc.setTextColor(220, 38, 38);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(52);
    // Low opacity via GState when supported by jsPDF
    try {
      const gState = new (doc as unknown as { GState: new (opts: { opacity: number }) => unknown }).GState({
        opacity: 0.08,
      });
      (doc as unknown as { setGState: (gs: unknown) => void }).setGState(gState);
    } catch {
      doc.setTextColor(254, 226, 226);
    }
    doc.text('REVERSED', 105, 150, { align: 'center', angle: 32 });
    doc.restoreGraphicsState();
  }

  const safeFilename = `${data.receiptNumber.replace(/[^a-zA-Z0-9_-]+/g, '_')}_Receipt.pdf`;
  doc.save(safeFilename);
}

function drawDetailCell(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
  mono: boolean
): void {
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(label, x, y);

  doc.setTextColor(15, 23, 42);
  doc.setFont(mono ? 'courier' : 'helvetica', mono ? 'bold' : 'bold');
  doc.setFontSize(mono ? 8.3 : 8.8);
  const clipped = doc.splitTextToSize(value || '—', width * 0.62) as string[];
  doc.text(clipped[0] || '—', x + width, y, { align: 'right' });

  doc.setDrawColor(241, 245, 249);
  doc.setLineWidth(0.2);
  doc.line(x, y + 2.8, x + width, y + 2.8);
}
