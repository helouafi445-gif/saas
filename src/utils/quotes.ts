import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CompanySettings, CurrencyCode, Quote, QuoteLineItem } from '../types';
import { formatDateFr } from './format';

export interface QuoteTotals {
  subtotalHt: number;
  discountAmount: number;
  totalHtNet: number;
  taxAmount: number;
  totalTtc: number;
}

export function computeLineTotal(item: Pick<QuoteLineItem, 'quantity' | 'unitPrice'>): number {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const price = Math.max(0, Number(item.unitPrice) || 0);
  return Math.round(qty * price * 100) / 100;
}

export function computeQuoteTotals(
  quote: Pick<Quote, 'items' | 'discountRate' | 'taxRate'>
): QuoteTotals {
  const subtotalHt = quote.items.reduce((sum, item) => sum + computeLineTotal(item), 0);
  const discountRate = Math.min(100, Math.max(0, Number(quote.discountRate) || 0));
  const discountAmount = Math.round(subtotalHt * (discountRate / 100) * 100) / 100;
  const totalHtNet = Math.max(0, Math.round((subtotalHt - discountAmount) * 100) / 100);
  const taxRate = Math.max(0, Number(quote.taxRate) || 0);
  const taxAmount = Math.round(totalHtNet * (taxRate / 100) * 100) / 100;
  const totalTtc = Math.round((totalHtNet + taxAmount) * 100) / 100;

  return {
    subtotalHt,
    discountAmount,
    totalHtNet,
    taxAmount,
    totalTtc,
  };
}

export function generateNextQuoteNumber(existingQuotes: Quote[]): string {
  const year = new Date().getFullYear();
  const prefix = `DEV-${year}-`;
  let maxSeq = 0;

  for (const q of existingQuotes) {
    if (q.number && q.number.startsWith(prefix)) {
      const numPart = Number.parseInt(q.number.slice(prefix.length), 10);
      if (Number.isFinite(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
  const d = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function pdfMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formattedNumber = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(safe)
    .replace(/[\u202F\u00A0]/g, ' ');

  if (currency === 'MAD') return `${formattedNumber} DH`;
  if (currency === 'USD') return `${formattedNumber} $`;
  return `${formattedNumber} EUR`;
}

function pdfDate(iso: string): string {
  return formatDateFr(iso).replace(/[\u202F\u00A0]/g, ' ');
}

export function exportQuoteToPdf(quote: Quote, settings: CompanySettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const totals = computeQuoteTotals(quote);

  // Top Header Band
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 38, 'F');

  // Cobalt accent stripe at very bottom of header
  doc.setFillColor(29, 78, 216); // blue-700
  doc.rect(0, 38, pageWidth, 1.5, 'F');

  // Monogram mark
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(margin, 10, 12, 12, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('ED', margin + 6, 17.5, { align: 'center' });

  // Company Name & Tagline
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.companyName || 'Expert Digital', margin + 16, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(settings.tagline || 'Agence digitale — Social, Web, SEO & SEA', margin + 16, 22);

  // Right Side Header: DEVIS + Number
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('DEVIS', pageWidth - margin, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(191, 219, 254);
  doc.text(`N° ${quote.number}`, pageWidth - margin, 23, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Statut : ${quote.status}`, pageWidth - margin, 29, { align: 'right' });

  // Meta Dates Row
  let cursorY = 48;
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date d'émission : ${pdfDate(quote.issueDate)}`, margin, cursorY);
  doc.text(
    `Valable jusqu'au : ${quote.validUntil ? pdfDate(quote.validUntil) : '—'}`,
    pageWidth - margin,
    cursorY,
    { align: 'right' }
  );

  cursorY += 6;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);

  // Two Columns: Émetteur & Client
  cursorY += 9;
  const colWidth = (pageWidth - margin * 2 - 12) / 2;

  // Émetteur
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('ÉMETTEUR', margin, cursorY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.companyName || 'Expert Digital', margin, cursorY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  const issuerLines = [
    settings.address,
    settings.email,
    settings.phone,
    settings.website,
  ].filter(Boolean);
  let issuerY = cursorY + 11;
  for (const line of issuerLines) {
    const wrapped = doc.splitTextToSize(line, colWidth);
    doc.text(wrapped, margin, issuerY);
    issuerY += wrapped.length * 4.5;
  }

  // Client Box
  const rightX = margin + colWidth + 12;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  const clientLines = [
    quote.clientContact ? `Attn. : ${quote.clientContact}` : '',
    quote.clientEmail,
    quote.clientAddress,
  ].filter(Boolean);
  const clientBoxHeight = Math.max(28, 16 + clientLines.length * 5);
  doc.roundedRect(rightX - 4, cursorY - 4, colWidth + 4, clientBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('CLIENT', rightX, cursorY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(quote.clientName || 'Client', rightX, cursorY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  let clientY = cursorY + 11;
  for (const line of clientLines) {
    const wrapped = doc.splitTextToSize(line, colWidth - 4);
    doc.text(wrapped, rightX, clientY);
    clientY += wrapped.length * 4.5;
  }

  const tableStartY = Math.max(issuerY, cursorY - 4 + clientBoxHeight) + 10;

  // Line Items Table
  const tableRows = quote.items.map((item) => {
    const fullDesc = item.details?.trim()
      ? `${item.description}\n${item.details.trim()}`
      : item.description;
    return [
      fullDesc,
      String(item.quantity),
      pdfMoney(item.unitPrice, settings.currency),
      pdfMoney(computeLineTotal(item), settings.currency),
    ];
  });

  autoTable(doc, {
    startY: tableStartY,
    head: [['Description de la prestation', 'Qté', 'Prix unitaire HT', 'Total HT']],
    body: tableRows,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
      cellPadding: 3.8,
    },
    bodyStyles: {
      fontSize: 8.8,
      textColor: [30, 41, 59],
      cellPadding: 3.6,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { halign: 'center', cellWidth: 18 },
      2: { halign: 'right', cellWidth: 36 },
      3: { halign: 'right', cellWidth: 36 },
    },
    didParseCell(data) {
      if (data.section === 'head' && (data.column.index === 1)) {
        data.cell.styles.halign = 'center';
      }
      if (data.section === 'head' && (data.column.index === 2 || data.column.index === 3)) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  // Retrieve Y after table
  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  let afterTableY = (docWithTable.lastAutoTable?.finalY ?? tableStartY + 20) + 10;

  // Guard page break for totals + signature
  if (afterTableY > pageHeight - 75) {
    doc.addPage();
    afterTableY = 22;
  }

  // Totals Summary Box (Right-aligned)
  const summaryWidth = 76;
  const summaryX = pageWidth - margin - summaryWidth;
  let sumY = afterTableY;

  const drawTotalRow = (label: string, value: string, bold = false, color?: [number, number, number]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8.8);
    doc.setTextColor(...(color ?? (bold ? [15, 23, 42] : [71, 85, 105])));
    doc.text(label, summaryX + 3, sumY);
    doc.text(value, summaryX + summaryWidth - 3, sumY, { align: 'right' });
    sumY += 6;
  };

  drawTotalRow('Sous-total HT', pdfMoney(totals.subtotalHt, settings.currency));

  if (quote.discountRate > 0) {
    drawTotalRow(
      `Remise (${quote.discountRate}%)`,
      `- ${pdfMoney(totals.discountAmount, settings.currency)}`,
      false,
      [180, 83, 9]
    );
    drawTotalRow('Total HT net', pdfMoney(totals.totalHtNet, settings.currency), true);
  }

  drawTotalRow(
    `TVA (${quote.taxRate}%)`,
    pdfMoney(totals.taxAmount, settings.currency)
  );

  // Total TTC Banner
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(summaryX, sumY - 1, summaryWidth, 10, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL TTC', summaryX + 3.5, sumY + 5.6);
  doc.text(pdfMoney(totals.totalTtc, settings.currency), summaryX + summaryWidth - 3.5, sumY + 5.6, {
    align: 'right',
  });

  // Notes / Conditions (Left side beside totals)
  if (quote.notes?.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text('CONDITIONS ET MODALITÉS', margin, afterTableY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const wrappedNotes = doc.splitTextToSize(quote.notes.trim(), pageWidth - margin * 2 - summaryWidth - 10);
    doc.text(wrappedNotes, margin, afterTableY + 5.5);
  }

  // Signature Box
  const sigY = Math.max(sumY + 20, pageHeight - 48);
  if (sigY < pageHeight - 20) {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(pageWidth - margin - summaryWidth, sigY, summaryWidth, 24, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text('BON POUR ACCORD', pageWidth - margin - summaryWidth + 4, sigY + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Date, cachet et signature du client :',
      pageWidth - margin - summaryWidth + 4,
      sigY + 10.5
    );
  }

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${settings.companyName || 'Expert Digital'} · ${settings.email || ''} ${settings.phone ? `· ${settings.phone}` : ''}`.trim(),
      margin,
      pageHeight - 9
    );
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
  }

  const safeFilename = `Devis-${quote.number.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
  doc.save(safeFilename);
}
