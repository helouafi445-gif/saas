import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CompanySettings, CurrencyCode, Invoice, InvoiceStatus } from '../types';
import { formatDateFr, getTodayIso } from './format';
import { computeLineTotal, computeQuoteTotals } from './quotes';

export function generateNextInvoiceNumber(existingInvoices: Invoice[]): string {
  const year = new Date().getFullYear();
  const prefix = `FAC-${year}-`;
  let maxSeq = 0;

  for (const inv of existingInvoices) {
    if (inv.number && inv.number.startsWith(prefix)) {
      const numPart = Number.parseInt(inv.number.slice(prefix.length), 10);
      if (Number.isFinite(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function getEffectiveInvoiceStatus(invoice: Invoice): InvoiceStatus {
  if (invoice.status === 'Émise' && invoice.dueDate && invoice.dueDate < getTodayIso()) {
    return 'En retard';
  }
  return invoice.status;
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

export function exportInvoiceToPdf(invoice: Invoice, settings: CompanySettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const totals = computeQuoteTotals(invoice);
  const displayStatus = getEffectiveInvoiceStatus(invoice);

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 40, 'F');

  // Accent stripe
  if (displayStatus === 'Payée') {
    doc.setFillColor(21, 128, 61); // emerald-700
  } else if (displayStatus === 'En retard') {
    doc.setFillColor(185, 28, 28); // red-700
  } else {
    doc.setFillColor(29, 78, 216); // blue-700
  }
  doc.rect(0, 40, pageWidth, 1.5, 'F');

  // Monogram mark
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(margin, 10, 12, 12, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('ED', margin + 6, 17.5, { align: 'center' });

  // Company Identity
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.companyName || 'Expert Digital', margin + 16, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(settings.tagline || 'Agence digitale — Social, Web, SEO & SEA', margin + 16, 22);

  // Right header: FACTURE + number + status
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('FACTURE', pageWidth - margin, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(191, 219, 254);
  doc.text(`N° ${invoice.number}`, pageWidth - margin, 22.5, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Statut : ${displayStatus}`, pageWidth - margin, 28.5, { align: 'right' });
  if (invoice.quoteNumber) {
    doc.text(`Réf. devis : ${invoice.quoteNumber}`, pageWidth - margin, 34, { align: 'right' });
  }

  // Dates strip
  let cursorY = 50;
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date d'émission : ${pdfDate(invoice.issueDate)}`, margin, cursorY);
  doc.text(
    `Échéance : ${invoice.dueDate ? pdfDate(invoice.dueDate) : '—'}`,
    pageWidth / 2,
    cursorY,
    { align: 'center' }
  );
  doc.text(
    displayStatus === 'Payée' && invoice.paidDate
      ? `Payée le : ${pdfDate(invoice.paidDate)}`
      : `Mode : ${invoice.paymentMethod}`,
    pageWidth - margin,
    cursorY,
    { align: 'right' }
  );

  cursorY += 6;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);

  // Two columns: Issuer & Client
  cursorY += 9;
  const colWidth = (pageWidth - margin * 2 - 12) / 2;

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
    invoice.clientContact ? `Attn. : ${invoice.clientContact}` : '',
    invoice.clientEmail,
    invoice.clientAddress,
  ].filter(Boolean);
  const clientBoxHeight = Math.max(28, 16 + clientLines.length * 5);
  doc.roundedRect(rightX - 4, cursorY - 4, colWidth + 4, clientBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('FACTURER À', rightX, cursorY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.clientName || 'Client', rightX, cursorY + 6);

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

  // Table
  const tableRows = invoice.items.map((item) => {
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
    head: [['Désignation', 'Qté', 'Prix unitaire HT', 'Total HT']],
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
      if (data.section === 'head' && data.column.index === 1) {
        data.cell.styles.halign = 'center';
      }
      if (data.section === 'head' && (data.column.index === 2 || data.column.index === 3)) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  let afterTableY = (docWithTable.lastAutoTable?.finalY ?? tableStartY + 20) + 10;

  if (afterTableY > pageHeight - 75) {
    doc.addPage();
    afterTableY = 22;
  }

  // Totals right-aligned
  const summaryWidth = 76;
  const summaryX = pageWidth - margin - summaryWidth;
  let sumY = afterTableY;

  const drawRow = (label: string, value: string, bold = false, color?: [number, number, number]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8.8);
    doc.setTextColor(...(color ?? (bold ? [15, 23, 42] : [71, 85, 105])));
    doc.text(label, summaryX + 3, sumY);
    doc.text(value, summaryX + summaryWidth - 3, sumY, { align: 'right' });
    sumY += 6;
  };

  drawRow('Sous-total HT', pdfMoney(totals.subtotalHt, settings.currency));

  if (invoice.discountRate > 0) {
    drawRow(
      `Remise (${invoice.discountRate}%)`,
      `- ${pdfMoney(totals.discountAmount, settings.currency)}`,
      false,
      [180, 83, 9]
    );
    drawRow('Total HT net', pdfMoney(totals.totalHtNet, settings.currency), true);
  }

  drawRow(`TVA (${invoice.taxRate}%)`, pdfMoney(totals.taxAmount, settings.currency));

  // Total TTC Banner
  if (displayStatus === 'Payée') {
    doc.setFillColor(21, 128, 61);
  } else if (displayStatus === 'En retard') {
    doc.setFillColor(185, 28, 28);
  } else {
    doc.setFillColor(29, 78, 216);
  }
  doc.roundedRect(summaryX, sumY - 1, summaryWidth, 10, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL TTC', summaryX + 3.5, sumY + 5.6);
  doc.text(pdfMoney(totals.totalTtc, settings.currency), summaryX + summaryWidth - 3.5, sumY + 5.6, {
    align: 'right',
  });

  // Payment details & Notes (left side)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text('MODALITÉS DE RÈGLEMENT', margin, afterTableY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const paymentText = [
    `Mode de paiement : ${invoice.paymentMethod}`,
    invoice.paidDate && displayStatus === 'Payée'
      ? `Facture réglée le ${pdfDate(invoice.paidDate)}.`
      : `À régler au plus tard le ${invoice.dueDate ? pdfDate(invoice.dueDate) : '—'}.`,
    invoice.notes?.trim() || '',
  ]
    .filter(Boolean)
    .join('\n');
  const wrappedNotes = doc.splitTextToSize(paymentText, pageWidth - margin * 2 - summaryWidth - 10);
  doc.text(wrappedNotes, margin, afterTableY + 5.5);

  // Subtle PAID stamp box when paid
  if (displayStatus === 'Payée') {
    const stampY = sumY + 18;
    if (stampY < pageHeight - 28) {
      doc.setDrawColor(21, 128, 61);
      doc.setLineWidth(0.7);
      doc.roundedRect(summaryX + 12, stampY, 52, 13, 1.5, 1.5, 'D');
      doc.setTextColor(21, 128, 61);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('FACTURE PAYÉE', summaryX + 38, stampY + 8.3, { align: 'center' });
    }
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

  const safeFilename = `Facture-${invoice.number.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
  doc.save(safeFilename);
}
