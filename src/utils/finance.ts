import { FinancialTransaction, Payment, PaymentMethod, TransactionType } from '../types';
import { FRENCH_MONTHS } from './format';

export const REVENUE_CATEGORIES = [
  'Prestations & Packs',
  'Acomptes & Projets',
  'Conseil & Audit',
  'Commissions & Affiliation',
  'Autres revenus',
] as const;

export const EXPENSE_CATEGORIES = [
  'Salaires & Freelances',
  'Logiciels & SaaS',
  'Publicité & Acquisition',
  'Loyer & Charges',
  'Matériel & Équipement',
  'Marketing & Communication',
  'Impôts & Taxes',
  'Autres dépenses',
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  // Revenues
  'Paiements clients': '#1D4ED8',
  'Prestations & Packs': '#0F766E',
  'Acomptes & Projets': '#0369A1',
  'Conseil & Audit': '#4338CA',
  'Commissions & Affiliation': '#059669',
  'Autres revenus': '#64748B',
  // Expenses
  'Salaires & Freelances': '#1E293B',
  'Logiciels & SaaS': '#4338CA',
  'Publicité & Acquisition': '#0369A1',
  'Loyer & Charges': '#D97706',
  'Matériel & Équipement': '#0F766E',
  'Marketing & Communication': '#2563EB',
  'Impôts & Taxes': '#DC2626',
  'Autres dépenses': '#64748B',
};

export type LedgerSource = 'manual' | 'payment';

export interface LedgerEntry {
  id: string;
  source: LedgerSource;
  type: TransactionType;
  title: string;
  category: string;
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  rawTransaction?: FinancialTransaction;
  rawPayment?: Payment;
}

export type FinancePeriod = 'month' | 'quarter' | 'year' | 'all';

export function buildLedgerEntries(
  transactions: FinancialTransaction[],
  payments: Payment[],
  includePayments: boolean
): LedgerEntry[] {
  const manualRows: LedgerEntry[] = transactions.map((tx) => ({
    id: tx.id,
    source: 'manual',
    type: tx.type,
    title: tx.title,
    category: tx.category,
    amount: Number(tx.amount) || 0,
    date: tx.date,
    paymentMethod: tx.paymentMethod,
    reference: tx.reference,
    notes: tx.notes,
    rawTransaction: tx,
  }));

  if (!includePayments) return manualRows;

  const paymentRows: LedgerEntry[] = payments.map((p) => ({
    id: `pay-sync-${p.id}`,
    source: 'payment',
    type: 'Revenu',
    title: `${p.invoiceNumber} — ${p.clientName}`,
    category: 'Paiements clients',
    amount: Number(p.amount) || 0,
    date: p.date,
    paymentMethod: p.method,
    reference: p.reference,
    notes: p.notes || 'Encaissement client synchronisé depuis le module Paiements.',
    rawPayment: p,
  }));

  return [...manualRows, ...paymentRows];
}

export function isDateInPeriod(isoDate: string, period: FinancePeriod): boolean {
  if (period === 'all') return true;
  if (!isoDate) return false;
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;

  const now = new Date();
  if (period === 'month') {
    return (
      parsed.getFullYear() === now.getFullYear() &&
      parsed.getMonth() === now.getMonth()
    );
  }
  if (period === 'quarter') {
    const cutoff = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return parsed >= cutoff && parsed <= endOfMonth;
  }
  // year = last 12 calendar months including current month
  const cutoff = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  return parsed >= cutoff && parsed <= endOfMonth;
}

export interface MonthlyFinancePoint {
  monthKey: string;
  label: string;
  revenues: number;
  expenses: number;
  profit: number;
}

export function buildMonthlyFinanceSeries(
  entries: LedgerEntry[],
  monthsCount: 6 | 12
): MonthlyFinancePoint[] {
  const now = new Date();
  const buckets: MonthlyFinancePoint[] = [];
  const indexByKey = new Map<string, number>();

  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const key = `${year}-${month}`;
    const shortYear = String(year).slice(-2);
    const label = monthsCount === 12 ? `${FRENCH_MONTHS[d.getMonth()]} ${shortYear}` : FRENCH_MONTHS[d.getMonth()];
    indexByKey.set(key, buckets.length);
    buckets.push({
      monthKey: key,
      label,
      revenues: 0,
      expenses: 0,
      profit: 0,
    });
  }

  for (const entry of entries) {
    if (!entry.date || entry.date.length < 7) continue;
    const key = entry.date.slice(0, 7);
    const idx = indexByKey.get(key);
    if (idx === undefined) continue;
    if (entry.type === 'Revenu') {
      buckets[idx].revenues += entry.amount;
    } else {
      buckets[idx].expenses += entry.amount;
    }
  }

  return buckets.map((b) => ({
    ...b,
    revenues: Math.round(b.revenues * 100) / 100,
    expenses: Math.round(b.expenses * 100) / 100,
    profit: Math.round((b.revenues - b.expenses) * 100) / 100,
  }));
}

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  count: number;
  percent: number;
  color: string;
}

export function buildCategoryBreakdown(
  entries: LedgerEntry[],
  type: TransactionType
): CategoryBreakdownItem[] {
  const map = new Map<string, { amount: number; count: number }>();
  let total = 0;

  for (const entry of entries) {
    if (entry.type !== type) continue;
    total += entry.amount;
    const prev = map.get(entry.category) ?? { amount: 0, count: 0 };
    map.set(entry.category, {
      amount: prev.amount + entry.amount,
      count: prev.count + 1,
    });
  }

  return Array.from(map.entries())
    .map(([category, data]) => ({
      category,
      amount: Math.round(data.amount * 100) / 100,
      count: data.count,
      percent: total > 0 ? Math.round((data.amount / total) * 1000) / 10 : 0,
      color: CATEGORY_COLORS[category] ?? '#64748B',
    }))
    .sort((a, b) => b.amount - a.amount);
}
