import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CompanySettings,
  Invoice,
  Payment,
  PaymentMethod,
} from '../../types';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';
import { getEffectiveInvoiceStatus } from '../../utils/invoices';
import { getInvoiceBalance } from '../../utils/payments';

interface PaymentsViewProps {
  payments: Payment[];
  invoices: Invoice[];
  settings: CompanySettings;
  onAdd: (payment: Payment) => void;
  onUpdate: (payment: Payment) => void;
  onRequestDelete: (payment: Payment) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Carte bancaire',
  'Chèque',
  'Espèces',
  'Prélèvement',
];

interface FormState {
  invoiceId: string;
  amount: string;
  date: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
}

export function PaymentsView({
  payments,
  invoices,
  settings,
  onAdd,
  onUpdate,
  onRequestDelete,
  onNotify,
}: PaymentsViewProps) {
  const formRef = useRef<HTMLFormElement>(null);

  const invoiceBalances = useMemo(() => {
    return invoices
      .filter((inv) => inv.status !== 'Annulée')
      .map((inv) => ({
        invoice: inv,
        effectiveStatus: getEffectiveInvoiceStatus(inv),
        balance: getInvoiceBalance(inv, payments),
      }));
  }, [invoices, payments]);

  const unpaidInvoices = useMemo(
    () => invoiceBalances.filter((row) => row.balance.remainingAmount > 0.01),
    [invoiceBalances]
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<FormState>(() => ({
    invoiceId: unpaidInvoices[0]?.invoice.id ?? invoices[0]?.id ?? '',
    amount: '',
    date: getTodayIso(),
    method: 'Virement bancaire',
    reference: '',
    notes: '',
  }));

  const [balanceFilter, setBalanceFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // KPI calculations
  const kpis = useMemo(() => {
    const totalInvoiced = invoiceBalances.reduce((sum, r) => sum + r.balance.totalTtc, 0);
    const totalCollected = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalRemaining = invoiceBalances.reduce(
      (sum, r) => sum + r.balance.remainingAmount,
      0
    );
    const partialRows = invoiceBalances.filter((r) => r.balance.isPartial);
    const partialRemaining = partialRows.reduce(
      (sum, r) => sum + r.balance.remainingAmount,
      0
    );
    const collectionRate =
      totalInvoiced > 0 ? Math.min(100, Math.round((totalCollected / totalInvoiced) * 100)) : 0;

    return {
      totalCollected,
      totalRemaining,
      partialCount: partialRows.length,
      partialRemaining,
      collectionRate,
    };
  }, [invoiceBalances, payments]);

  // Selected invoice info (excluding current edited payment so max amount is accurate!)
  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === form.invoiceId) ?? null,
    [invoices, form.invoiceId]
  );

  const selectedBalanceForForm = useMemo(() => {
    if (!selectedInvoice) return null;
    const otherPayments = editingId
      ? payments.filter((p) => p.id !== editingId)
      : payments;
    return getInvoiceBalance(selectedInvoice, otherPayments);
  }, [selectedInvoice, payments, editingId]);

  const handleQuickFill = (ratio: number) => {
    if (!selectedBalanceForForm) return;
    const suggested = Math.round(selectedBalanceForForm.remainingAmount * ratio * 100) / 100;
    setForm((prev) => ({ ...prev, amount: suggested > 0 ? String(suggested) : '' }));
    setFormError('');
  };

  const resetForm = () => {
    setEditingId(null);
    setFormError('');
    setForm({
      invoiceId: unpaidInvoices[0]?.invoice.id ?? invoices[0]?.id ?? '',
      amount: '',
      date: getTodayIso(),
      method: 'Virement bancaire',
      reference: '',
      notes: '',
    });
  };

  const handlePickInvoiceToPay = (invoiceId: string, remaining: number) => {
    setEditingId(null);
    setFormError('');
    setForm({
      invoiceId,
      amount: String(remaining),
      date: getTodayIso(),
      method: 'Virement bancaire',
      reference: '',
      notes: '',
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleEditPayment = (payment: Payment) => {
    setEditingId(payment.id);
    setFormError('');
    setForm({
      invoiceId: payment.invoiceId,
      amount: String(payment.amount),
      date: payment.date,
      method: payment.method,
      reference: payment.reference,
      notes: payment.notes,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || !selectedBalanceForForm) {
      setFormError('Veuillez sélectionner une facture valide.');
      return;
    }
    const numericAmount = Number(form.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Saisissez un montant strictement supérieur à 0.');
      return;
    }
    if (numericAmount > selectedBalanceForForm.remainingAmount + 0.01) {
      setFormError(
        `Le montant dépasse le solde restant (${formatCurrency(
          selectedBalanceForForm.remainingAmount,
          settings.currency
        )}).`
      );
      return;
    }

    const payload: Payment = {
      id: editingId ?? generateId('pay'),
      invoiceId: selectedInvoice.id,
      invoiceNumber: selectedInvoice.number,
      clientId: selectedInvoice.clientId,
      clientName: selectedInvoice.clientName,
      amount: Math.round(numericAmount * 100) / 100,
      date: form.date || getTodayIso(),
      method: form.method,
      reference: form.reference.trim(),
      notes: form.notes.trim(),
      createdAt: editingId
        ? payments.find((p) => p.id === editingId)?.createdAt ?? getTodayIso()
        : getTodayIso(),
    };

    if (editingId) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    resetForm();
  };

  const filteredBalances = useMemo(() => {
    return invoiceBalances
      .filter((row) => {
        if (balanceFilter === 'unpaid') return row.balance.remainingAmount > 0.01;
        if (balanceFilter === 'partial') return row.balance.isPartial;
        if (balanceFilter === 'paid') return row.balance.isFullyPaid;
        return true;
      })
      .sort((a, b) => b.balance.remainingAmount - a.balance.remainingAmount);
  }, [invoiceBalances, balanceFilter]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = payments.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (!q) return true;
      return (
        p.invoiceNumber.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const cmp =
        sortBy === 'amount'
          ? (a.amount || 0) - (b.amount || 0)
          : (a.date || '').localeCompare(b.date || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [payments, searchQuery, methodFilter, sortBy, sortDir]);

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
      'Facture',
      'Client',
      'Montant',
      'Mode de paiement',
      'Référence',
      'Notes',
    ];
    const rows = filteredPayments.map((p) => [
      p.date,
      p.invoiceNumber,
      p.clientName,
      p.amount,
      p.method,
      p.reference,
      p.notes,
    ]);
    downloadCsv('expert-digital-paiements.csv', headers, rows);
    onNotify('Historique des paiements exporté en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Suivi des paiements
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Enregistrez les règlements intégraux ou partiels, suivez les soldes restants dus et consultez l’historique complet des encaissements.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total encaissé</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {formatCurrency(kpis.totalCollected, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Soldes restants dus</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-red-700 dark:text-red-400">
            {formatCurrency(kpis.totalRemaining, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Paiements partiels
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-amber-700 dark:text-amber-400">
            {kpis.partialCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Reste {formatCurrency(kpis.partialRemaining, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Taux d’encaissement
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-400">
            {kpis.collectionRate}%
          </p>
        </div>
      </div>

      {/* Payment Entry Form ABOVE Tables */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Modifier un paiement' : 'Enregistrer un paiement'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Le statut de la facture associée est recalculé automatiquement (partiel ou intégral).
            </p>
          </div>
          {editingId && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Mode édition actif
            </span>
          )}
        </div>

        {invoices.length === 0 ? (
          <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
            Aucune facture disponible. Créez d’abord une facture dans le module Facturation pour enregistrer un règlement.
          </p>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label htmlFor="pay-invoice" className={labelClass}>
                  Facture concernée *
                </label>
                <select
                  id="pay-invoice"
                  value={form.invoiceId}
                  onChange={(e) => {
                    setForm({ ...form, invoiceId: e.target.value, amount: '' });
                    setFormError('');
                  }}
                  className={inputClass}
                >
                  <option value="">Sélectionner une facture...</option>
                  {invoiceBalances.map(({ invoice, balance }) => (
                    <option key={invoice.id} value={invoice.id}>
                      {invoice.number} — {invoice.clientName} (Reste :{' '}
                      {formatCurrency(balance.remainingAmount, settings.currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="pay-amount" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Montant ({settings.currency}) *
                  </label>
                  {selectedBalanceForForm && selectedBalanceForForm.remainingAmount > 0 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleQuickFill(0.5)}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickFill(1)}
                        className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-400"
                      >
                        Solde
                      </button>
                    </div>
                  )}
                </div>
                <input
                  id="pay-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="0.00"
                  className={`${inputClass} font-mono-data`}
                />
              </div>

              <div>
                <label htmlFor="pay-date" className={labelClass}>
                  Date du règlement *
                </label>
                <input
                  id="pay-date"
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="pay-method" className={labelClass}>
                  Mode de paiement
                </label>
                <select
                  id="pay-method"
                  value={form.method}
                  onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}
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
                <label htmlFor="pay-ref" className={labelClass}>
                  Référence transaction
                </label>
                <input
                  id="pay-ref"
                  type="text"
                  value={form.reference}
                  onChange={(e) => setForm({ ...form, reference: e.target.value })}
                  placeholder="Ex. VIR-2026-042"
                  className={`${inputClass} font-mono-data`}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="pay-notes" className={labelClass}>
                  Notes / Commentaire
                </label>
                <input
                  id="pay-notes"
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ex. Acompte 1 sur 2, reçu par virement..."
                  className={inputClass}
                />
              </div>
            </div>

            {/* Live Selected Invoice Balance Summary */}
            {selectedInvoice && selectedBalanceForForm && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>
                    Total TTC :{' '}
                    <strong className="font-mono-data text-slate-900 dark:text-slate-100">
                      {formatCurrency(selectedBalanceForForm.totalTtc, settings.currency)}
                    </strong>
                  </span>
                  <span>
                    Déjà encaissé :{' '}
                    <strong className="font-mono-data text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(selectedBalanceForForm.paidAmount, settings.currency)}
                    </strong>
                  </span>
                  <span>
                    Solde restant :{' '}
                    <strong className="font-mono-data text-red-700 dark:text-red-400">
                      {formatCurrency(selectedBalanceForForm.remainingAmount, settings.currency)}
                    </strong>
                  </span>
                </div>
                <span className="font-mono-data font-medium text-slate-500 dark:text-slate-400">
                  {selectedBalanceForForm.progressPercent}% réglé
                </span>
              </div>
            )}

            {formError && (
              <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={resetForm}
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
                {editingId ? 'Mettre à jour' : 'Enregistrer le paiement'}
              </button>
            </div>
          </>
        )}
      </form>

      {/* Remaining Balances per Invoice */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Soldes restants par facture
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Progression des encaissements pour chaque facture active
            </p>
          </div>

          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                ['all', 'Toutes'],
                ['unpaid', 'À encaisser'],
                ['partial', 'Partielles'],
                ['paid', 'Soldées'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBalanceFilter(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  balanceFilter === key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-5 py-3 sm:px-6">Facture / Client</th>
                <th className="px-4 py-3">Échéance</th>
                <th className="px-4 py-3 min-w-[180px]">Progression</th>
                <th className="px-4 py-3 text-right">Total TTC</th>
                <th className="px-4 py-3 text-right">Payé</th>
                <th className="px-4 py-3 text-right">Solde restant</th>
                <th className="px-5 py-3 text-right sm:px-6">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredBalances.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Aucune facture dans cette vue.
                  </td>
                </tr>
              ) : (
                filteredBalances.map(({ invoice, effectiveStatus, balance }) => {
                  const barColor = balance.isFullyPaid
                    ? 'bg-emerald-600'
                    : effectiveStatus === 'En retard'
                      ? 'bg-red-600'
                      : balance.isPartial
                        ? 'bg-amber-500'
                        : 'bg-slate-300 dark:bg-slate-700';

                  return (
                    <tr key={invoice.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 sm:px-6 whitespace-nowrap">
                        <p className="font-mono-data text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {invoice.number}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {invoice.clientName}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            effectiveStatus === 'En retard'
                              ? 'font-medium text-red-700 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {formatDateFr(invoice.dueDate)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                              style={{ width: `${balance.progressPercent}%` }}
                            />
                          </div>
                          <span className="font-mono-data text-[11px] text-slate-500 dark:text-slate-400 w-9 text-right">
                            {balance.progressPercent}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(balance.totalTtc, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatCurrency(balance.paidAmount, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            balance.remainingAmount > 0.01
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }
                        >
                          {formatCurrency(balance.remainingAmount, settings.currency)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        {balance.remainingAmount > 0.01 ? (
                          <button
                            type="button"
                            onClick={() =>
                              handlePickInvoiceToPay(invoice.id, balance.remainingAmount)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-400 whitespace-nowrap"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            Encaisser
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            Soldée
                          </span>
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

      {/* Full Payment History Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-800">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher paiement, facture, réf..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par mode de paiement"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous modes</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredPayments.length} paiement{filteredPayments.length > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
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
                <th className="px-4 py-3">Facture</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Référence / Notes</th>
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
                <th className="px-5 py-3 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Aucun paiement enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment) => {
                  const isBeingEdited = editingId === payment.id;
                  return (
                    <tr
                      key={payment.id}
                      className={`transition-colors ${
                        isBeingEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums sm:px-6 whitespace-nowrap">
                        {formatDateFr(payment.date)}
                      </td>
                      <td className="px-4 py-3 font-mono-data text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {payment.invoiceNumber}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {payment.clientName}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {payment.method}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 max-w-[260px]">
                        <p className="font-mono-data text-slate-700 dark:text-slate-300 truncate">
                          {payment.reference || '—'}
                        </p>
                        {payment.notes && (
                          <p className="truncate text-[11px]">{payment.notes}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatCurrency(payment.amount, settings.currency)}
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditPayment(payment)}
                            title="Modifier"
                            aria-label={`Modifier paiement ${payment.reference || payment.invoiceNumber}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(payment)}
                            title="Supprimer"
                            aria-label={`Supprimer paiement ${payment.reference || payment.invoiceNumber}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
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
