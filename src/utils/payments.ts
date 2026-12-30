import { Invoice, Payment } from '../types';
import { computeQuoteTotals } from './quotes';

export interface InvoiceBalance {
  totalTtc: number;
  paidAmount: number;
  remainingAmount: number;
  isFullyPaid: boolean;
  isPartial: boolean;
  progressPercent: number;
}

export function getInvoicePaidAmount(invoiceId: string, payments: Payment[]): number {
  const sum = payments
    .filter((p) => p.invoiceId === invoiceId)
    .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  return Math.round(sum * 100) / 100;
}

export function getInvoiceBalance(invoice: Invoice, payments: Payment[]): InvoiceBalance {
  const totalTtc = computeQuoteTotals(invoice).totalTtc;
  const recordedPaid = getInvoicePaidAmount(invoice.id, payments);

  // If invoice was manually marked "Payée" before any payment rows existed, treat as settled
  const hasAnyPaymentRow = payments.some((p) => p.invoiceId === invoice.id);
  const paidAmount =
    invoice.status === 'Payée' && !hasAnyPaymentRow ? totalTtc : recordedPaid;

  const remainingAmount = Math.max(0, Math.round((totalTtc - paidAmount) * 100) / 100);
  const isFullyPaid = totalTtc > 0 && remainingAmount <= 0.01;
  const isPartial = paidAmount > 0 && remainingAmount > 0.01;
  const progressPercent =
    totalTtc > 0 ? Math.min(100, Math.round((paidAmount / totalTtc) * 100)) : 0;

  return {
    totalTtc,
    paidAmount,
    remainingAmount,
    isFullyPaid,
    isPartial,
    progressPercent,
  };
}

export function reconcileInvoiceFromPayments(
  invoice: Invoice,
  allPayments: Payment[]
): Invoice {
  const invoicePayments = allPayments.filter((p) => p.invoiceId === invoice.id);
  const paidAmount = invoicePayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const totalTtc = computeQuoteTotals(invoice).totalTtc;
  const remaining = Math.round((totalTtc - paidAmount) * 100) / 100;

  if (invoice.status === 'Annulée') return invoice;

  if (totalTtc > 0 && remaining <= 0.01) {
    const latestDate = [...invoicePayments]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]?.date;
    return {
      ...invoice,
      status: 'Payée',
      paidDate: latestDate || invoice.paidDate,
    };
  }

  if (invoicePayments.length > 0 && remaining > 0.01) {
    return {
      ...invoice,
      status: invoice.status === 'Brouillon' || invoice.status === 'Payée' ? 'Émise' : invoice.status,
      paidDate: '',
    };
  }

  if (invoicePayments.length === 0 && invoice.status === 'Payée') {
    return {
      ...invoice,
      status: 'Émise',
      paidDate: '',
    };
  }

  return invoice;
}
