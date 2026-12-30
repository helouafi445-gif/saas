import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpDown,
  ArrowUpRight,
  Download,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CompanySettings,
  FinancialTransaction,
  NavSection,
  Payment,
  PaymentMethod,
  StaffMember,
  TransactionType,
} from '../../types';
import {
  EXPENSE_CATEGORIES,
  FinancePeriod,
  LedgerEntry,
  LedgerSource,
  REVENUE_CATEGORIES,
  buildCategoryBreakdown,
  buildLedgerEntries,
  buildMonthlyFinanceSeries,
  isDateInPeriod,
} from '../../utils/finance';
import {
  downloadCsv,
  formatCompactCurrency,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';

interface FinanceViewProps {
  transactions: FinancialTransaction[];
  payments: Payment[];
  staff: StaffMember[];
  settings: CompanySettings;
  onAdd: (transaction: FinancialTransaction) => void;
  onUpdate: (transaction: FinancialTransaction) => void;
  onRequestDelete: (transaction: FinancialTransaction) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Carte bancaire',
  'Chèque',
  'Espèces',
  'Prélèvement',
];

const PERIOD_OPTIONS: { id: FinancePeriod; label: string }[] = [
  { id: 'month', label: 'Ce mois' },
  { id: 'quarter', label: '3 mois' },
  { id: 'year', label: '12 mois' },
  { id: 'all', label: 'Tout' },
];

interface FormState {
  type: TransactionType;
  title: string;
  category: string;
  amount: string;
  date: string;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
}

export function FinanceView({
  transactions,
  payments,
  staff,
  settings,
  onAdd,
  onUpdate,
  onRequestDelete,
  onNavigate,
  onNotify,
}: FinanceViewProps) {
  const formRef = useRef<HTMLFormElement>(null);

  const [period, setPeriod] = useState<FinancePeriod>('year');
  const [chartRange, setChartRange] = useState<6 | 12>(6);
  const [includePayments, setIncludePayments] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<FormState>({
    type: 'Dépense',
    title: '',
    category: EXPENSE_CATEGORIES[0],
    amount: '',
    date: getTodayIso(),
    paymentMethod: 'Virement bancaire',
    reference: '',
    notes: '',
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | LedgerSource>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const isDark = settings.darkMode;
  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const axisTextColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#0F172A' : '#FFFFFF';
  const tooltipBorder = isDark ? '#334155' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  // Active payroll baseline from Staff module
  const activePayroll = useMemo(() => {
    const activeMembers = staff.filter((m) => m.status !== 'Inactif');
    return {
      count: activeMembers.length,
      total: activeMembers.reduce((sum, m) => sum + (Number(m.salary) || 0), 0),
    };
  }, [staff]);

  // Unified ledger (manual transactions + optional synced client payments)
  const allEntries = useMemo(
    () => buildLedgerEntries(transactions, payments, includePayments),
    [transactions, payments, includePayments]
  );

  const periodEntries = useMemo(
    () => allEntries.filter((e) => isDateInPeriod(e.date, period)),
    [allEntries, period]
  );

  // KPI calculations for the active period
  const kpis = useMemo(() => {
    let totalRevenues = 0;
    let clientPaymentsTotal = 0;
    let manualRevenuesTotal = 0;
    let totalExpenses = 0;
    let expenseCount = 0;

    for (const entry of periodEntries) {
      if (entry.type === 'Revenu') {
        totalRevenues += entry.amount;
        if (entry.source === 'payment') clientPaymentsTotal += entry.amount;
        else manualRevenuesTotal += entry.amount;
      } else {
        totalExpenses += entry.amount;
        expenseCount += 1;
      }
    }

    const netProfit = totalRevenues - totalExpenses;
    const netMargin =
      totalRevenues > 0 ? Math.round((netProfit / totalRevenues) * 1000) / 10 : 0;

    return {
      totalRevenues,
      clientPaymentsTotal,
      manualRevenuesTotal,
      totalExpenses,
      expenseCount,
      netProfit,
      netMargin,
    };
  }, [periodEntries]);

  // Animated chart datasets
  const monthlySeries = useMemo(
    () => buildMonthlyFinanceSeries(allEntries, chartRange),
    [allEntries, chartRange]
  );

  const expenseBreakdown = useMemo(
    () => buildCategoryBreakdown(periodEntries, 'Dépense'),
    [periodEntries]
  );

  const revenueBreakdown = useMemo(
    () => buildCategoryBreakdown(periodEntries, 'Revenu'),
    [periodEntries]
  );

  const availableCategoriesForFilter = useMemo(() => {
    const set = new Set<string>();
    periodEntries.forEach((e) => set.add(e.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [periodEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = periodEntries.filter((e) => {
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (sourceFilter !== 'all' && e.source !== sourceFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.reference.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const cmp =
        sortBy === 'amount'
          ? a.amount - b.amount
          : (a.date || '').localeCompare(b.date || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [periodEntries, searchQuery, typeFilter, sourceFilter, categoryFilter, sortBy, sortDir]);

  const filteredSummary = useMemo(() => {
    let rev = 0;
    let exp = 0;
    for (const e of filteredEntries) {
      if (e.type === 'Revenu') rev += e.amount;
      else exp += e.amount;
    }
    return { rev, exp, net: rev - exp };
  }, [filteredEntries]);

  const categoryChoices =
    form.type === 'Revenu' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (nextType: TransactionType) => {
    const defaultCat =
      nextType === 'Revenu' ? REVENUE_CATEGORIES[0] : EXPENSE_CATEGORIES[0];
    setForm((prev) => ({
      ...prev,
      type: nextType,
      category: defaultCat,
    }));
  };

  const handlePrefillPayroll = () => {
    if (activePayroll.total <= 0) {
      onNotify('Aucun salaire actif trouvé dans Personnels Expert Digital.', 'info');
      return;
    }
    const today = getTodayIso();
    const monthLabel = new Intl.DateTimeFormat('fr-FR', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(`${today}T00:00:00`));
    setEditingId(null);
    setFormError('');
    setForm({
      type: 'Dépense',
      title: `Masse salariale — ${monthLabel}`,
      category: 'Salaires & Freelances',
      amount: String(Math.round(activePayroll.total * 100) / 100),
      date: today,
      paymentMethod: 'Virement bancaire',
      reference: `PAIE-${today.slice(0, 7)}`,
      notes: `Importé depuis ${activePayroll.count} collaborateur(s) actif(s) / freelance.`,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onNotify('Masse salariale pré-remplie. Vérifiez puis enregistrez.', 'info');
  };

  const resetForm = (keepType?: TransactionType) => {
    const nextType = keepType ?? form.type;
    setEditingId(null);
    setFormError('');
    setForm({
      type: nextType,
      title: '',
      category: nextType === 'Revenu' ? REVENUE_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
      amount: '',
      date: getTodayIso(),
      paymentMethod: 'Virement bancaire',
      reference: '',
      notes: '',
    });
  };

  const handleEditEntry = (entry: LedgerEntry) => {
    if (!entry.rawTransaction) return;
    const tx = entry.rawTransaction;
    setEditingId(tx.id);
    setFormError('');
    setForm({
      type: tx.type,
      title: tx.title,
      category: tx.category,
      amount: String(tx.amount),
      date: tx.date,
      paymentMethod: tx.paymentMethod,
      reference: tx.reference,
      notes: tx.notes,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      setFormError('Veuillez renseigner un libellé pour cette opération.');
      return;
    }
    const numericAmount = Number(form.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Veuillez saisir un montant strictement supérieur à 0.');
      return;
    }

    const payload: FinancialTransaction = {
      id: editingId ?? generateId('tx'),
      type: form.type,
      title: cleanTitle,
      category: form.category || (form.type === 'Revenu' ? REVENUE_CATEGORIES[0] : EXPENSE_CATEGORIES[0]),
      amount: Math.round(numericAmount * 100) / 100,
      date: form.date || getTodayIso(),
      paymentMethod: form.paymentMethod,
      reference: form.reference.trim(),
      notes: form.notes.trim(),
      createdAt: editingId
        ? transactions.find((t) => t.id === editingId)?.createdAt ?? getTodayIso()
        : getTodayIso(),
    };

    if (editingId) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    resetForm(form.type);
  };

  const toggleSort = (col: 'date' | 'amount') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Type',
      'Source',
      'Libellé',
      'Catégorie',
      'Mode de paiement',
      'Référence',
      'Montant',
      'Notes',
    ];
    const rows = filteredEntries.map((e) => [
      e.date,
      e.type,
      e.source === 'payment' ? 'Paiement client' : 'Saisie manuelle',
      e.title,
      e.category,
      e.paymentMethod,
      e.reference,
      e.type === 'Dépense' ? -e.amount : e.amount,
      e.notes,
    ]);
    downloadCsv('expert-digital-finances.csv', headers, rows);
    onNotify('Journal financier exporté en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8 print-full">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Finances & rentabilité
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Pilotez vos revenus, dépenses, bénéfices nets et marges à partir de vos flux réels et paiements clients.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  period === opt.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={includePayments}
              onChange={(e) => setIncludePayments(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            Inclure paiements clients
          </label>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Revenus totaux
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {formatCurrency(kpis.totalRevenues, settings.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {includePayments
              ? `${formatCurrency(kpis.clientPaymentsTotal, settings.currency)} clients · ${formatCurrency(kpis.manualRevenuesTotal, settings.currency)} manuels`
              : 'Saisies manuelles uniquement'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Dépenses enregistrées
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-red-700 dark:text-red-400">
            {formatCurrency(kpis.totalExpenses, settings.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {kpis.expenseCount} opération{kpis.expenseCount > 1 ? 's' : ''}
            {activePayroll.total > 0
              ? ` · Paie ref. ${formatCurrency(activePayroll.total, settings.currency)}/mois`
              : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Bénéfice net
          </p>
          <p
            className={`font-mono-data mt-2 text-2xl font-semibold ${
              kpis.netProfit >= 0
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {kpis.netProfit > 0 ? '+' : ''}
            {formatCurrency(kpis.netProfit, settings.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {kpis.netProfit >= 0 ? 'Résultat excédentaire' : 'Résultat déficitaire'} sur la période
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge nette
          </p>
          <p
            className={`font-mono-data mt-2 text-2xl font-semibold ${
              kpis.netMargin >= 20
                ? 'text-emerald-700 dark:text-emerald-400'
                : kpis.netMargin >= 0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-red-700 dark:text-red-400'
            }`}
          >
            {kpis.netMargin.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Ratio bénéfice net / revenus totaux
          </p>
        </div>
      </div>

      {/* Entry / Edit Form ABOVE Tables */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="no-print scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Modifier une opération financière' : 'Enregistrer un revenu ou une dépense'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Les paiements factures sont déjà importés automatiquement si l’option ci-dessus est cochée.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activePayroll.total > 0 && !editingId && (
              <button
                type="button"
                onClick={handlePrefillPayroll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Users className="h-3.5 w-3.5" />
                Pré-remplir masse salariale
              </button>
            )}
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
              {(['Dépense', 'Revenu'] as TransactionType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTypeChange(t)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    form.type === t
                      ? t === 'Revenu'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-red-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="fin-title" className={labelClass}>
              Libellé de l’opération *
            </label>
            <input
              id="fin-title"
              type="text"
              value={form.title}
              onChange={(e) => {
                setForm({ ...form, title: e.target.value });
                setFormError('');
              }}
              placeholder={
                form.type === 'Revenu'
                  ? 'Ex. Mission conseil hors devis — Client X'
                  : 'Ex. Abonnement suite logicielle, loyer bureau...'
              }
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="fin-category" className={labelClass}>
              Catégorie
            </label>
            <select
              id="fin-category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className={inputClass}
            >
              {categoryChoices.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fin-amount" className={labelClass}>
              Montant ({settings.currency}) *
            </label>
            <input
              id="fin-amount"
              type="number"
              min={0.01}
              step="0.01"
              value={form.amount}
              onChange={(e) => {
                setForm({ ...form, amount: e.target.value });
                setFormError('');
              }}
              placeholder="0.00"
              className={`${inputClass} font-mono-data`}
            />
          </div>

          <div>
            <label htmlFor="fin-date" className={labelClass}>
              Date *
            </label>
            <input
              id="fin-date"
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="fin-method" className={labelClass}>
              Mode de paiement
            </label>
            <select
              id="fin-method"
              value={form.paymentMethod}
              onChange={(e) =>
                setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })
              }
              className={inputClass}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fin-ref" className={labelClass}>
              Référence / Pièce
            </label>
            <input
              id="fin-ref"
              type="text"
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
              placeholder="Ex. FAC-FOURN-042"
              className={`${inputClass} font-mono-data`}
            />
          </div>

          <div>
            <label htmlFor="fin-notes" className={labelClass}>
              Notes
            </label>
            <input
              id="fin-notes"
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Détails optionnels..."
              className={inputClass}
            />
          </div>
        </div>

        {formError && (
          <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">
            {formError}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => resetForm()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {editingId ? 'Annuler' : 'Réinitialiser'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {editingId
              ? 'Mettre à jour'
              : form.type === 'Revenu'
                ? 'Ajouter le revenu'
                : 'Ajouter la dépense'}
          </button>
        </div>
      </form>

      {/* Main Animated Financial Evolution Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Évolution des revenus, dépenses et bénéfice net
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Synthèse mensuelle calculée à partir de vos écritures et encaissements réels
            </p>
          </div>
          <div className="no-print flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800 self-start sm:self-auto">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setChartRange(m)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  chartRange === m
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {m} mois
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
            Revenus
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-600" aria-hidden="true" />
            Dépenses
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-blue-700" aria-hidden="true" />
            Bénéfice net
          </span>
        </div>

        <div className="mt-4 h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              key={`fin-composed-${chartRange}-${includePayments}`}
              data={monthlySeries}
              margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisTextColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: axisTextColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={66}
                tickFormatter={(value: number) => formatCompactCurrency(value, settings.currency)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  border: `1px solid ${tooltipBorder}`,
                  borderRadius: '8px',
                  color: tooltipText,
                  fontSize: '12px',
                }}
                formatter={(value: unknown, name: unknown) => [
                  formatCurrency(Number(value) || 0, settings.currency),
                  name === 'revenues'
                    ? 'Revenus'
                    : name === 'expenses'
                      ? 'Dépenses'
                      : 'Bénéfice net',
                ]}
              />
              <Bar
                dataKey="revenues"
                fill="#059669"
                radius={[5, 5, 0, 0]}
                maxBarSize={28}
                isAnimationActive={true}
                animationDuration={750}
              />
              <Bar
                dataKey="expenses"
                fill="#E11D48"
                radius={[5, 5, 0, 0]}
                maxBarSize={28}
                isAnimationActive={true}
                animationDuration={800}
              />
              <Line
                type="monotone"
                dataKey="profit"
                stroke="#1D4ED8"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#1D4ED8', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={true}
                animationDuration={900}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Two side-by-side breakdown charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Expense Breakdown Donut */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Répartition des dépenses
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Poids de chaque poste de charge sur la période sélectionnée
          </p>

          {expenseBreakdown.length === 0 ? (
            <div className="mt-5 flex h-[240px] items-center justify-center text-sm text-slate-400 dark:text-slate-500">
              Aucune dépense sur cette période
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-[200px_1fr] items-center">
              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseBreakdown}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                      isAnimationActive={true}
                      animationDuration={750}
                    >
                      {expenseBreakdown.map((item) => (
                        <Cell key={item.category} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        color: tooltipText,
                        fontSize: '12px',
                      }}
                      formatter={(value: unknown) => [
                        formatCurrency(Number(value) || 0, settings.currency),
                        'Dépenses',
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2.5">
                {expenseBreakdown.map((item) => (
                  <div key={item.category} className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        {item.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="font-mono-data font-medium text-slate-900 dark:text-slate-100">
                        {formatCurrency(item.amount, settings.currency)}
                      </span>
                      <span className="font-mono-data text-slate-400 w-10 text-right">
                        {item.percent}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Revenue Breakdown Horizontal Bar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Sources de revenus
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Comparaison entre paiements clients et revenus manuels par catégorie
          </p>

          <div className="mt-5 h-[240px] w-full">
            {revenueBreakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-slate-500">
                Aucun revenu sur cette période
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`fin-rev-${period}-${includePayments}`}
                  data={revenueBreakdown}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: number) => formatCompactCurrency(value, settings.currency)}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    tick={{ fill: axisTextColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={136}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      border: `1px solid ${tooltipBorder}`,
                      borderRadius: '8px',
                      color: tooltipText,
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      formatCurrency(Number(value) || 0, settings.currency),
                      'Revenus',
                    ]}
                  />
                  <Bar
                    dataKey="amount"
                    radius={[0, 6, 6, 0]}
                    barSize={22}
                    isAnimationActive={true}
                    animationDuration={750}
                  >
                    {revenueBreakdown.map((item) => (
                      <Cell key={item.category} fill={item.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Unified Financial Ledger Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:px-6 dark:border-slate-800">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Journal financier
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Historique unifié des écritures manuelles et des paiements clients synchronisés
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">
                {filteredEntries.length} écriture{filteredEntries.length > 1 ? 's' : ''}
              </span>
              <span className="font-mono-data font-medium text-emerald-700 dark:text-emerald-400">
                +{formatCurrency(filteredSummary.rev, settings.currency)}
              </span>
              <span className="font-mono-data font-medium text-red-700 dark:text-red-400">
                −{formatCurrency(filteredSummary.exp, settings.currency)}
              </span>
              <span
                className={`font-mono-data font-semibold ${
                  filteredSummary.net >= 0
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                Solde : {filteredSummary.net > 0 ? '+' : ''}
                {formatCurrency(filteredSummary.net, settings.currency)}
              </span>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher libellé, réf., note..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous types</option>
              <option value="Revenu">Revenus</option>
              <option value="Dépense">Dépenses</option>
            </select>

            <select
              aria-label="Filtrer par source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | LedgerSource)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Toutes sources</option>
              <option value="manual">Saisie manuelle</option>
              <option value="payment">Paiements clients</option>
            </select>

            <select
              aria-label="Filtrer par catégorie"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Toutes catégories</option>
              {availableCategoriesForFilter.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-5 py-3 sm:px-6">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Date
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Libellé / Détails</th>
                <th className="px-4 py-3">Catégorie</th>
                <th className="px-4 py-3">Mode / Réf.</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Montant
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="no-print px-5 py-3 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Aucune opération financière ne correspond aux filtres sélectionnés.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const isEdited = editingId === entry.id;
                  const isRevenue = entry.type === 'Revenu';

                  return (
                    <tr
                      key={entry.id}
                      className={`transition-colors ${
                        isEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums sm:px-6 whitespace-nowrap">
                        {formatDateFr(entry.date)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            isRevenue
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {entry.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs max-w-[280px]">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {entry.title}
                        </p>
                        {entry.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {entry.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {entry.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <p className="text-slate-700 dark:text-slate-300">{entry.paymentMethod}</p>
                        {entry.reference && (
                          <p className="font-mono-data text-[11px] text-slate-400">
                            {entry.reference}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            isRevenue
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {isRevenue ? '+' : '−'}
                          {formatCurrency(entry.amount, settings.currency)}
                        </span>
                      </td>
                      <td className="no-print px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        {entry.source === 'payment' ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('payments')}
                            title="Gérer dans Paiements"
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40 whitespace-nowrap"
                          >
                            Paiements
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditEntry(entry)}
                              title="Modifier"
                              aria-label={`Modifier ${entry.title}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (entry.rawTransaction) onRequestDelete(entry.rawTransaction);
                              }}
                              title="Supprimer"
                              aria-label={`Supprimer ${entry.title}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
