import { AppDataState } from '../types';
import { computePackPerformance, computeStaffWorkload } from './analytics';
import { buildCategoryBreakdown, buildLedgerEntries, isDateInPeriod } from './finance';
import { getTodayIso } from './format';
import { getEffectiveInvoiceStatus } from './invoices';
import { getInvoiceBalance } from './payments';
import { computeQuoteTotals } from './quotes';

export interface BusinessSnapshot {
  generatedOn: string;
  company: {
    name: string;
    currency: string;
    monthlyRevenueTarget: number;
  };
  kpis: {
    activeClients: number;
    totalClients: number;
    monthlyRecurringRevenue: number;
    targetAttainmentPercent: number;
    activePayrollMonthly: number;
    revenue12m: number;
    expenses12m: number;
    netProfit12m: number;
    netMarginPercent12m: number;
    totalInvoicedTtc: number;
    totalCollected: number;
    remainingUnpaid: number;
    overdueInvoicesCount: number;
    overdueAmountTtc: number;
  };
  packsPerformance: {
    name: string;
    basePrice: number;
    clientsCount: number;
    activeClientsCount: number;
    monthlyRevenueShare: number;
  }[];
  team: {
    totalMembers: number;
    byStatus: Record<string, number>;
    workload: {
      name: string;
      clientsCount: number;
      activeRevenue: number;
    }[];
  };
  clients: {
    byStatus: Record<string, number>;
    topActiveClients: {
      companyName: string;
      monthlyBudget: number;
      sector: string;
      renewalDate: string;
      packs: string[];
    }[];
    upcomingRenewalsWithin60Days: {
      companyName: string;
      renewalDate: string;
      monthlyBudget: number;
    }[];
  };
  quotes: {
    totalCount: number;
    byStatus: Record<string, number>;
    totalPipelineTtc: number;
    acceptedTtc: number;
  };
  invoices: {
    totalCount: number;
    unpaidOrPartial: {
      number: string;
      clientName: string;
      status: string;
      dueDate: string;
      totalTtc: number;
      paidAmount: number;
      remainingAmount: number;
    }[];
  };
  finances: {
    manualTransactionsCount: number;
    clientPaymentsCount: number;
    topExpenseCategories12m: { category: string; amount: number; percent: number }[];
    topRevenueCategories12m: { category: string; amount: number; percent: number }[];
  };
  operations: {
    upcomingPlannedEvents: number;
    nextEvents: { title: string; type: string; date: string }[];
    storedDocumentsCount: number;
    documentsByCategory: Record<string, number>;
    projectsCount: number;
    activeProjectsCount: number;
    overdueProjectsCount: number;
    averageProjectProgressPercent: number;
    totalProjectsBudget: number;
    totalProjectsSpent: number;
    openTasksCount: number;
    overdueTasksCount: number;
    highPriorityTasksCount: number;
  };
}

export function buildBusinessSnapshot(state: AppDataState): BusinessSnapshot {
  const today = getTodayIso();
  const in60Days = new Date();
  in60Days.setDate(in60Days.getDate() + 60);
  const cutoff60 = in60Days.toISOString().slice(0, 10);

  // Clients & MRR
  const clientStatusMap: Record<string, number> = {};
  for (const c of state.clients) {
    clientStatusMap[c.status] = (clientStatusMap[c.status] ?? 0) + 1;
  }
  const activeClients = state.clients.filter((c) => c.status === 'Actif');
  const mrr = Math.round(
    activeClients.reduce((sum, c) => sum + (Number(c.monthlyBudget) || 0), 0)
  );
  const target = Number(state.settings.monthlyTarget) || 0;
  const targetAttainmentPercent = target > 0 ? Math.round((mrr / target) * 100) : 0;

  const packNameById = new Map(state.packs.map((p) => [p.id, p.shortLabel || p.name]));

  // Packs & Staff
  const packsPerformance = computePackPerformance(state.packs, state.clients).map((p) => ({
    name: p.name,
    basePrice: p.basePrice,
    clientsCount: p.clientsCount,
    activeClientsCount: p.activeClientsCount,
    monthlyRevenueShare: Math.round(p.revenueShare),
  }));

  const staffStatusMap: Record<string, number> = {};
  for (const m of state.staff) {
    staffStatusMap[m.status] = (staffStatusMap[m.status] ?? 0) + 1;
  }
  const activePayrollMonthly = Math.round(
    state.staff
      .filter((m) => m.status !== 'Inactif')
      .reduce((sum, m) => sum + (Number(m.salary) || 0), 0)
  );
  const staffWorkload = computeStaffWorkload(state.staff, state.clients).map((w) => ({
    name: w.name,
    clientsCount: w.clientsCount,
    activeRevenue: Math.round(w.activeRevenue),
  }));

  // Quotes
  const quoteStatusMap: Record<string, number> = {};
  let totalPipelineTtc = 0;
  let acceptedTtc = 0;
  for (const q of state.quotes) {
    quoteStatusMap[q.status] = (quoteStatusMap[q.status] ?? 0) + 1;
    const ttc = computeQuoteTotals(q).totalTtc;
    if (q.status !== 'Refusé') totalPipelineTtc += ttc;
    if (q.status === 'Accepté') acceptedTtc += ttc;
  }

  // Invoices & Payments
  const activeInvoices = state.invoices.filter((inv) => inv.status !== 'Annulée');
  let totalInvoicedTtc = 0;
  let remainingUnpaid = 0;
  let overdueInvoicesCount = 0;
  let overdueAmountTtc = 0;
  const unpaidOrPartial: BusinessSnapshot['invoices']['unpaidOrPartial'] = [];

  for (const inv of activeInvoices) {
    const effStatus = getEffectiveInvoiceStatus(inv);
    const bal = getInvoiceBalance(inv, state.payments);
    totalInvoicedTtc += bal.totalTtc;
    remainingUnpaid += bal.remainingAmount;
    if (effStatus === 'En retard' && bal.remainingAmount > 0.01) {
      overdueInvoicesCount += 1;
      overdueAmountTtc += bal.remainingAmount;
    }
    if (bal.remainingAmount > 0.01) {
      unpaidOrPartial.push({
        number: inv.number,
        clientName: inv.clientName,
        status: effStatus,
        dueDate: inv.dueDate,
        totalTtc: Math.round(bal.totalTtc * 100) / 100,
        paidAmount: Math.round(bal.paidAmount * 100) / 100,
        remainingAmount: Math.round(bal.remainingAmount * 100) / 100,
      });
    }
  }
  const totalCollected = Math.round(
    state.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100
  ) / 100;

  // Finances (last 12 months, including synced client payments)
  const ledger = buildLedgerEntries(state.transactions, state.payments, true);
  const ledger12m = ledger.filter((e) => isDateInPeriod(e.date, 'year'));
  const revenue12m = Math.round(
    ledger12m.filter((e) => e.type === 'Revenu').reduce((s, e) => s + e.amount, 0) * 100
  ) / 100;
  const expenses12m = Math.round(
    ledger12m.filter((e) => e.type === 'Dépense').reduce((s, e) => s + e.amount, 0) * 100
  ) / 100;
  const netProfit12m = Math.round((revenue12m - expenses12m) * 100) / 100;
  const netMarginPercent12m =
    revenue12m > 0 ? Math.round((netProfit12m / revenue12m) * 1000) / 10 : 0;

  const topExpenseCategories12m = buildCategoryBreakdown(ledger12m, 'Dépense')
    .slice(0, 6)
    .map((c) => ({ category: c.category, amount: c.amount, percent: c.percent }));
  const topRevenueCategories12m = buildCategoryBreakdown(ledger12m, 'Revenu')
    .slice(0, 6)
    .map((c) => ({ category: c.category, amount: c.amount, percent: c.percent }));

  // Calendar & Documents
  const upcomingEvents = state.events
    .filter((e) => e.status === 'Planifié' && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));

  const docCatMap: Record<string, number> = {};
  for (const d of state.documents) {
    docCatMap[d.category] = (docCatMap[d.category] ?? 0) + 1;
  }

  return {
    generatedOn: today,
    company: {
      name: state.settings.companyName || 'Expert Digital',
      currency: state.settings.currency,
      monthlyRevenueTarget: target,
    },
    kpis: {
      activeClients: activeClients.length,
      totalClients: state.clients.length,
      monthlyRecurringRevenue: mrr,
      targetAttainmentPercent,
      activePayrollMonthly,
      revenue12m,
      expenses12m,
      netProfit12m,
      netMarginPercent12m,
      totalInvoicedTtc: Math.round(totalInvoicedTtc * 100) / 100,
      totalCollected,
      remainingUnpaid: Math.round(remainingUnpaid * 100) / 100,
      overdueInvoicesCount,
      overdueAmountTtc: Math.round(overdueAmountTtc * 100) / 100,
    },
    packsPerformance,
    team: {
      totalMembers: state.staff.length,
      byStatus: staffStatusMap,
      workload: staffWorkload,
    },
    clients: {
      byStatus: clientStatusMap,
      topActiveClients: [...activeClients]
        .sort((a, b) => (Number(b.monthlyBudget) || 0) - (Number(a.monthlyBudget) || 0))
        .slice(0, 6)
        .map((c) => ({
          companyName: c.companyName,
          monthlyBudget: Number(c.monthlyBudget) || 0,
          sector: c.sector,
          renewalDate: c.renewalDate,
          packs: c.packIds.map((pid) => packNameById.get(pid) ?? pid),
        })),
      upcomingRenewalsWithin60Days: state.clients
        .filter((c) => c.status === 'Actif' && c.renewalDate >= today && c.renewalDate <= cutoff60)
        .map((c) => ({
          companyName: c.companyName,
          renewalDate: c.renewalDate,
          monthlyBudget: Number(c.monthlyBudget) || 0,
        })),
    },
    quotes: {
      totalCount: state.quotes.length,
      byStatus: quoteStatusMap,
      totalPipelineTtc: Math.round(totalPipelineTtc * 100) / 100,
      acceptedTtc: Math.round(acceptedTtc * 100) / 100,
    },
    invoices: {
      totalCount: state.invoices.length,
      unpaidOrPartial,
    },
    finances: {
      manualTransactionsCount: state.transactions.length,
      clientPaymentsCount: state.payments.length,
      topExpenseCategories12m,
      topRevenueCategories12m,
    },
    operations: {
      upcomingPlannedEvents: upcomingEvents.length,
      nextEvents: upcomingEvents.slice(0, 5).map((e) => ({
        title: e.title,
        type: e.type,
        date: e.date,
      })),
      storedDocumentsCount: state.documents.length,
      documentsByCategory: docCatMap,
      projectsCount: state.projects.length,
      activeProjectsCount: state.projects.filter(
        (p) => p.status === 'En cours' || p.status === 'Planifié'
      ).length,
      overdueProjectsCount: state.projects.filter(
        (p) => p.status !== 'Terminé' && Boolean(p.endDate) && p.endDate < today
      ).length,
      averageProjectProgressPercent:
        state.projects.length > 0
          ? Math.round(
              state.projects.reduce((s, p) => s + (Number(p.progress) || 0), 0) /
                state.projects.length
            )
          : 0,
      totalProjectsBudget: Math.round(
        state.projects.reduce((s, p) => s + (Number(p.budget) || 0), 0)
      ),
      totalProjectsSpent: Math.round(
        state.projects.reduce((s, p) => s + (Number(p.spent) || 0), 0)
      ),
      openTasksCount: state.tasks.filter((t) => t.status !== 'Terminée').length,
      overdueTasksCount: state.tasks.filter(
        (t) => t.status !== 'Terminée' && Boolean(t.dueDate) && t.dueDate < today
      ).length,
      highPriorityTasksCount: state.tasks.filter(
        (t) =>
          t.status !== 'Terminée' &&
          (t.priority === 'Haute' || t.priority === 'Urgente')
      ).length,
    },
  };
}
