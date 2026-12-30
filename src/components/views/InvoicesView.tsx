import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileDown,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Client,
  CompanySettings,
  Invoice,
  InvoiceStatus,
  Pack,
  Payment,
  PaymentMethod,
  Quote,
  QuoteLineItem,
} from '../../types';
import { getInvoiceBalance } from '../../utils/payments';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';
import {
  exportInvoiceToPdf,
  generateNextInvoiceNumber,
  getEffectiveInvoiceStatus,
} from '../../utils/invoices';
import {
  addDaysToIso,
  computeLineTotal,
  computeQuoteTotals,
} from '../../utils/quotes';

interface InvoicesViewProps {
  invoices: Invoice[];
  clients: Client[];
  packs: Pack[];
  quotes: Quote[];
  payments: Payment[];
  settings: CompanySettings;
  onAdd: (invoice: Invoice) => void;
  onUpdate: (invoice: Invoice) => void;
  onDuplicate: (invoice: Invoice) => void;
  onUpdateStatus: (invoiceId: string, status: InvoiceStatus) => void;
  onRequestDelete: (invoice: Invoice) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const INVOICE_STATUSES: InvoiceStatus[] = [
  'Brouillon',
  'Émise',
  'Payée',
  'En retard',
  'Annulée',
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Carte bancaire',
  'Chèque',
  'Espèces',
  'Prélèvement',
];

const DEFAULT_INVOICE_NOTES =
  'Paiement sous 30 jours à réception de facture. Tout retard entraîne des pénalités conformément aux conditions générales.';

function getInvoiceStatusTextClass(status: InvoiceStatus): string {
  switch (status) {
    case 'Payée':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Émise':
      return 'text-blue-700 dark:text-blue-400';
    case 'En retard':
      return 'text-red-700 dark:text-red-400';
    case 'Annulée':
      return 'text-slate-400 dark:text-slate-500 line-through';
    case 'Brouillon':
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

interface InvoiceFormState {
  number: string;
  quoteId: string;
  quoteNumber: string;
  clientId: string;
  clientName: string;
  clientContact: string;
  clientEmail: string;
  clientAddress: string;
  issueDate: string;
  dueDate: string;
  paidDate: string;
  paymentMethod: PaymentMethod;
  discountRate: string;
  taxRate: string;
  status: InvoiceStatus;
  notes: string;
  items: QuoteLineItem[];
}

function createLine(pack?: Pack): QuoteLineItem {
  return {
    id: generateId('il'),
    packId: pack?.id,
    description: pack?.name ?? '',
    details: pack?.description ?? '',
    quantity: 1,
    unitPrice: pack?.price ?? 0,
  };
}

function buildEmptyForm(existingInvoices: Invoice[], firstPack?: Pack): InvoiceFormState {
  const today = getTodayIso();
  return {
    number: generateNextInvoiceNumber(existingInvoices),
    quoteId: '',
    quoteNumber: '',
    clientId: '',
    clientName: '',
    clientContact: '',
    clientEmail: '',
    clientAddress: '',
    issueDate: today,
    dueDate: addDaysToIso(today, 30),
    paidDate: '',
    paymentMethod: 'Virement bancaire',
    discountRate: '0',
    taxRate: '20',
    status: 'Émise',
    notes: DEFAULT_INVOICE_NOTES,
    items: [createLine(firstPack)],
  };
}

export function InvoicesView({
  invoices,
  clients,
  packs,
  quotes,
  payments,
  settings,
  onAdd,
  onUpdate,
  onDuplicate,
  onUpdateStatus,
  onRequestDelete,
  onNotify,
}: InvoicesViewProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InvoiceFormState>(() => buildEmptyForm(invoices, packs[0]));
  const [formError, setFormError] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [sortBy, setSortBy] = useState<'issueDate' | 'dueDate' | 'number' | 'total'>('issueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const liveTotals = useMemo(
    () =>
      computeQuoteTotals({
        items: form.items,
        discountRate: Number(form.discountRate) || 0,
        taxRate: Number(form.taxRate) || 0,
      }),
    [form.items, form.discountRate, form.taxRate]
  );

  const kpis = useMemo(() => {
    let paidTotal = 0;
    let pendingTotal = 0;
    let overdueTotal = 0;
    let overdueCount = 0;
    let taxCollected = 0;

    for (const inv of invoices) {
      if (inv.status === 'Annulée') continue;
      const effective = getEffectiveInvoiceStatus(inv);
      const totals = computeQuoteTotals(inv);
      const bal = getInvoiceBalance(inv, payments);
      paidTotal += bal.paidAmount;
      if (effective === 'Payée') {
        taxCollected += totals.taxAmount;
      } else if (effective === 'Émise') {
        pendingTotal += bal.remainingAmount;
      } else if (effective === 'En retard') {
        overdueTotal += bal.remainingAmount;
        overdueCount += 1;
      }
    }

    return { paidTotal, pendingTotal, overdueTotal, overdueCount, taxCollected };
  }, [invoices, payments]);

  const handleSelectClient = (clientId: string) => {
    const found = clients.find((c) => c.id === clientId);
    if (!found) {
      setForm((prev) => ({ ...prev, clientId: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      clientId: found.id,
      clientName: found.companyName,
      clientContact: found.contactName,
      clientEmail: found.email,
    }));
  };

  const handleImportFromQuote = (quoteId: string) => {
    const q = quotes.find((item) => item.id === quoteId);
    if (!q) return;
    setForm((prev) => ({
      ...prev,
      quoteId: q.id,
      quoteNumber: q.number,
      clientId: q.clientId,
      clientName: q.clientName,
      clientContact: q.clientContact,
      clientEmail: q.clientEmail,
      clientAddress: q.clientAddress,
      discountRate: String(q.discountRate),
      taxRate: String(q.taxRate),
      items: q.items.map((item) => ({ ...item, id: generateId('il') })),
    }));
    onNotify(`Lignes importées depuis le devis ${q.number}.`, 'info');
  };

  const handleIssueDateChange = (nextDate: string) => {
    setForm((prev) => ({
      ...prev,
      issueDate: nextDate,
      dueDate: addDaysToIso(nextDate, 30),
    }));
  };

  const handleStatusChangeInForm = (nextStatus: InvoiceStatus) => {
    setForm((prev) => ({
      ...prev,
      status: nextStatus,
      paidDate: nextStatus === 'Payée' ? prev.paidDate || getTodayIso() : prev.paidDate,
    }));
  };

  const handleAddPackLine = (pack: Pack) => {
    setForm((prev) => {
      const hasOnlyBlank =
        prev.items.length === 1 &&
        !prev.items[0].description.trim() &&
        Number(prev.items[0].unitPrice) === 0;
      const next = createLine(pack);
      return {
        ...prev,
        items: hasOnlyBlank ? [next] : [...prev.items, next],
      };
    });
  };

  const handleAddBlankLine = () => {
    setForm((prev) => ({ ...prev, items: [...prev.items, createLine()] }));
  };

  const handleUpdateLine = (lineId: string, patch: Partial<QuoteLineItem>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === lineId ? { ...item, ...patch } : item)),
    }));
  };

  const handleRemoveLine = (lineId: string) => {
    setForm((prev) => {
      if (prev.items.length <= 1) return prev;
      return { ...prev, items: prev.items.filter((item) => item.id !== lineId) };
    });
  };

  const buildPayload = (): Invoice => ({
    id: editingId ?? generateId('inv'),
    number: form.number.trim() || generateNextInvoiceNumber(invoices),
    quoteId: form.quoteId || undefined,
    quoteNumber: form.quoteNumber || undefined,
    clientId: form.clientId,
    clientName: form.clientName.trim(),
    clientContact: form.clientContact.trim(),
    clientEmail: form.clientEmail.trim(),
    clientAddress: form.clientAddress.trim(),
    issueDate: form.issueDate || getTodayIso(),
    dueDate: form.dueDate || addDaysToIso(form.issueDate || getTodayIso(), 30),
    paidDate: form.status === 'Payée' ? form.paidDate || getTodayIso() : '',
    paymentMethod: form.paymentMethod,
    discountRate: Math.min(100, Math.max(0, Number(form.discountRate) || 0)),
    taxRate: Math.max(0, Number(form.taxRate) || 0),
    status: form.status,
    notes: form.notes.trim(),
    items: form.items.map((item) => ({
      ...item,
      description: item.description.trim(),
      details: item.details.trim(),
      quantity: Math.max(0, Number(item.quantity) || 0),
      unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    })),
    createdAt: editingId
      ? invoices.find((i) => i.id === editingId)?.createdAt ?? getTodayIso()
      : getTodayIso(),
  });

  const validateForm = (): boolean => {
    if (!form.clientName.trim()) {
      setFormError('Sélectionnez ou saisissez le nom du client.');
      return false;
    }
    if (form.items.filter((i) => i.description.trim()).length === 0) {
      setFormError('Ajoutez au moins une ligne de facturation.');
      return false;
    }
    setFormError('');
    return true;
  };

  const resetForm = (nextList: Invoice[] = invoices) => {
    setEditingId(null);
    setForm(buildEmptyForm(nextList, packs[0]));
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    const payload = buildPayload();
    if (editingId) {
      onUpdate(payload);
      resetForm(invoices.map((i) => (i.id === payload.id ? payload : i)));
    } else {
      onAdd(payload);
      resetForm([payload, ...invoices]);
    }
  };

  const handleEdit = (invoice: Invoice) => {
    setEditingId(invoice.id);
    setForm({
      number: invoice.number,
      quoteId: invoice.quoteId ?? '',
      quoteNumber: invoice.quoteNumber ?? '',
      clientId: invoice.clientId,
      clientName: invoice.clientName,
      clientContact: invoice.clientContact,
      clientEmail: invoice.clientEmail,
      clientAddress: invoice.clientAddress,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      paidDate: invoice.paidDate,
      paymentMethod: invoice.paymentMethod,
      discountRate: String(invoice.discountRate),
      taxRate: String(invoice.taxRate),
      status: invoice.status,
      notes: invoice.notes,
      items: invoice.items.map((item) => ({ ...item })),
    });
    setFormError('');
    setPreviewInvoice(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDownloadPdf = (invoice: Invoice) => {
    try {
      exportInvoiceToPdf(invoice, settings);
      onNotify(`PDF « ${invoice.number} » téléchargé.`, 'success');
    } catch {
      onNotify('Erreur lors de la génération du PDF.', 'error');
    }
  };

  const toggleSort = (col: 'issueDate' | 'dueDate' | 'number' | 'total') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'number' ? 'asc' : 'desc');
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = invoices.filter((inv) => {
      const effectiveStatus = getEffectiveInvoiceStatus(inv);
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.number.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        inv.clientContact.toLowerCase().includes(q) ||
        (inv.quoteNumber ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'number') cmp = a.number.localeCompare(b.number, 'fr');
      else if (sortBy === 'dueDate') cmp = (a.dueDate || '').localeCompare(b.dueDate || '');
      else if (sortBy === 'total')
        cmp = computeQuoteTotals(a).totalTtc - computeQuoteTotals(b).totalTtc;
      else cmp = (a.issueDate || '').localeCompare(b.issueDate || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [invoices, searchQuery, statusFilter, sortBy, sortDir]);

  const handleExportCsv = () => {
    const headers = [
      'Numéro',
      'Réf. devis',
      'Client',
      'Émission',
      'Échéance',
      'Paiement',
      'Mode',
      'Total HT net',
      'TVA (%)',
      'TVA montant',
      'Total TTC',
      'Statut',
    ];
    const rows = filteredInvoices.map((inv) => {
      const t = computeQuoteTotals(inv);
      return [
        inv.number,
        inv.quoteNumber ?? '',
        inv.clientName,
        inv.issueDate,
        inv.dueDate,
        inv.paidDate,
        inv.paymentMethod,
        t.totalHtNet,
        inv.taxRate,
        t.taxAmount,
        t.totalTtc,
        getEffectiveInvoiceStatus(inv),
      ];
    });
    downloadCsv('expert-digital-factures.csv', headers, rows);
    onNotify('Factures exportées en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Facturation
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Émettez des factures numérotées automatiquement avec calcul TVA, suivi des encaissements, relances d’échéances et export PDF.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total encaissé (TTC)</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {formatCurrency(kpis.paidTotal, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">En attente (TTC)</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(kpis.pendingTotal, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">En retard (TTC)</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-red-700 dark:text-red-400">
            {formatCurrency(kpis.overdueTotal, settings.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {kpis.overdueCount} facture{kpis.overdueCount > 1 ? 's' : ''} échue{kpis.overdueCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">TVA collectée (payées)</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-400">
            {formatCurrency(kpis.taxCollected, settings.currency)}
          </p>
        </div>
      </div>

      {/* Invoice Builder Form ABOVE Table */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? `Modifier la facture ${form.number}` : 'Nouvelle facture'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {form.quoteNumber
                ? `Liée au devis ${form.quoteNumber} · Numérotation séquentielle automatique.`
                : 'Numérotation séquentielle automatique ou import direct depuis un devis.'}
            </p>
          </div>

          {!editingId && quotes.length > 0 && (
            <select
              aria-label="Importer depuis un devis"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  handleImportFromQuote(e.target.value);
                  e.target.value = '';
                }
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="">Importer depuis un devis...</option>
              {quotes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.number} — {q.clientName} ({q.status})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Metadata & Client */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="inv-number" className={labelClass}>
              Numéro de facture
            </label>
            <input
              id="inv-number"
              type="text"
              value={form.number}
              onChange={(e) => setForm({ ...form, number: e.target.value })}
              className={`${inputClass} font-mono-data`}
            />
          </div>

          <div>
            <label htmlFor="inv-status" className={labelClass}>
              Statut
            </label>
            <select
              id="inv-status"
              value={form.status}
              onChange={(e) => handleStatusChangeInForm(e.target.value as InvoiceStatus)}
              className={inputClass}
            >
              {INVOICE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-issue" className={labelClass}>
              Date d’émission
            </label>
            <input
              id="inv-issue"
              type="date"
              value={form.issueDate}
              onChange={(e) => handleIssueDateChange(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="inv-due" className={labelClass}>
              Date d’échéance
            </label>
            <input
              id="inv-due"
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="inv-client-pick" className={labelClass}>
              Client existant (optionnel)
            </label>
            <select
              id="inv-client-pick"
              value={form.clientId}
              onChange={(e) => handleSelectClient(e.target.value)}
              className={inputClass}
            >
              <option value="">Saisie libre</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-client-name" className={labelClass}>
              Entreprise / Client *
            </label>
            <input
              id="inv-client-name"
              type="text"
              value={form.clientName}
              onChange={(e) => setForm({ ...form, clientName: e.target.value })}
              placeholder="Ex. Optique Horizon"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="inv-method" className={labelClass}>
              Mode de règlement
            </label>
            <select
              id="inv-method"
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
            <label htmlFor="inv-paid-date" className={labelClass}>
              {form.status === 'Payée' ? 'Date de paiement' : 'Interlocuteur'}
            </label>
            {form.status === 'Payée' ? (
              <input
                id="inv-paid-date"
                type="date"
                value={form.paidDate}
                onChange={(e) => setForm({ ...form, paidDate: e.target.value })}
                className={inputClass}
              />
            ) : (
              <input
                id="inv-paid-date"
                type="text"
                value={form.clientContact}
                onChange={(e) => setForm({ ...form, clientContact: e.target.value })}
                placeholder="Nom du contact"
                className={inputClass}
              />
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="inv-email" className={labelClass}>
              Email de facturation
            </label>
            <input
              id="inv-email"
              type="email"
              value={form.clientEmail}
              onChange={(e) => setForm({ ...form, clientEmail: e.target.value })}
              placeholder="comptabilite@entreprise.com"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="inv-address" className={labelClass}>
              Adresse de facturation
            </label>
            <input
              id="inv-address"
              type="text"
              value={form.clientAddress}
              onChange={(e) => setForm({ ...form, clientAddress: e.target.value })}
              placeholder="Numéro, rue, code postal, ville"
              className={inputClass}
            />
          </div>
        </div>

        {/* Line Items */}
        <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Lignes de facturation
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {packs.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => handleAddPackLine(pack)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-600 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:text-blue-400 whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" />
                  {pack.shortLabel}
                </button>
              ))}
              <button
                type="button"
                onClick={handleAddBlankLine}
                className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-500 hover:text-slate-900 dark:border-slate-600 dark:text-slate-300 dark:hover:text-white whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                Ligne libre
              </button>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-3 py-2.5 min-w-[260px]">Désignation</th>
                  <th className="px-3 py-2.5 w-24 text-center">Qté</th>
                  <th className="px-3 py-2.5 w-36 text-right">Prix HT ({settings.currency})</th>
                  <th className="px-3 py-2.5 w-36 text-right">Total HT</th>
                  <th className="px-2 py-2.5 w-10" aria-label="Supprimer" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {form.items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="p-2.5 space-y-1.5">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          handleUpdateLine(item.id, { description: e.target.value })
                        }
                        placeholder="Intitulé de la prestation *"
                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={item.details}
                        onChange={(e) => handleUpdateLine(item.id, { details: e.target.value })}
                        placeholder="Détails (optionnel)"
                        className="w-full rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300"
                      />
                    </td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={item.quantity}
                        onChange={(e) =>
                          handleUpdateLine(item.id, { quantity: Number(e.target.value) })
                        }
                        aria-label="Quantité"
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-center font-mono-data text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        min={0}
                        step="10"
                        value={item.unitPrice}
                        onChange={(e) =>
                          handleUpdateLine(item.id, { unitPrice: Number(e.target.value) })
                        }
                        aria-label="Prix unitaire HT"
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono-data text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </td>
                    <td className="p-2.5 pt-4 text-right font-mono-data text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(computeLineTotal(item), settings.currency)}
                    </td>
                    <td className="p-2.5 pt-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(item.id)}
                        disabled={form.items.length <= 1}
                        aria-label="Supprimer la ligne"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Discount / TVA / Notes / Totals */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="inv-discount" className={labelClass}>
                  Remise globale (%)
                </label>
                <input
                  id="inv-discount"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.discountRate}
                  onChange={(e) => setForm({ ...form, discountRate: e.target.value })}
                  className={`${inputClass} font-mono-data`}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="inv-tax" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    TVA (%)
                  </label>
                  <div className="flex items-center gap-1">
                    {['0', '10', '20'].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setForm({ ...form, taxRate: rate })}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                          form.taxRate === rate
                            ? 'bg-slate-900 text-white dark:bg-blue-600'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="inv-tax"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.taxRate}
                  onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                  className={`${inputClass} font-mono-data`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="inv-notes" className={labelClass}>
                Mentions de règlement / RIB / Notes
              </label>
              <textarea
                id="inv-notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Calcul automatique de la facture
              </p>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <dt>Sous-total HT</dt>
                  <dd className="font-mono-data">
                    {formatCurrency(liveTotals.subtotalHt, settings.currency)}
                  </dd>
                </div>
                {Number(form.discountRate) > 0 && (
                  <>
                    <div className="flex items-center justify-between text-amber-700 dark:text-amber-400">
                      <dt>Remise ({form.discountRate}%)</dt>
                      <dd className="font-mono-data">
                        - {formatCurrency(liveTotals.discountAmount, settings.currency)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between font-medium text-slate-800 dark:text-slate-200">
                      <dt>Total HT net</dt>
                      <dd className="font-mono-data">
                        {formatCurrency(liveTotals.totalHtNet, settings.currency)}
                      </dd>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <dt>TVA ({form.taxRate || 0}%)</dt>
                  <dd className="font-mono-data">
                    {formatCurrency(liveTotals.taxAmount, settings.currency)}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                  <dt>Total TTC</dt>
                  <dd className="font-mono-data text-lg text-blue-700 dark:text-blue-400">
                    {formatCurrency(liveTotals.totalTtc, settings.currency)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {formError && (
          <p className="mt-4 text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!validateForm()) return;
                setPreviewInvoice(buildPayload());
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" />
              Aperçu
            </button>
            <button
              type="button"
              onClick={() => {
                if (!validateForm()) return;
                handleDownloadPdf(buildPayload());
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" />
              Exporter PDF
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              {editingId ? 'Mettre à jour' : 'Enregistrer la facture'}
            </button>
          </div>
        </div>
      </form>

      {/* Saved Invoices Table BELOW Form */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-800">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher facture ou client..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | InvoiceStatus)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              {INVOICE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredInvoices.length} facture{filteredInvoices.length > 1 ? 's' : ''}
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
                    onClick={() => toggleSort('number')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Numéro
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('issueDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Émission
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('dueDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Échéance
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">TVA</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('total')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Total TTC
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-5 py-3 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {invoices.length === 0
                      ? 'Aucune facture enregistrée. Utilisez le formulaire ci-dessus pour émettre votre première facture.'
                      : 'Aucune facture ne correspond à vos filtres.'}
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const totals = computeQuoteTotals(inv);
                  const balance = getInvoiceBalance(inv, payments);
                  const effective = getEffectiveInvoiceStatus(inv);
                  const isBeingEdited = editingId === inv.id;

                  return (
                    <tr
                      key={inv.id}
                      className={`transition-colors ${
                        isBeingEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 sm:px-6 whitespace-nowrap">
                        <p className="font-mono-data text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {inv.number}
                        </p>
                        {inv.quoteNumber && (
                          <p className="font-mono-data text-[10px] text-slate-400 dark:text-slate-500">
                            Réf. {inv.quoteNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {inv.clientName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {inv.paymentMethod}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateFr(inv.issueDate)}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            effective === 'En retard'
                              ? 'font-medium text-red-700 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {formatDateFr(inv.dueDate)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatCurrency(totals.taxAmount, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatCurrency(totals.totalTtc, settings.currency)}
                        </p>
                        {balance.isPartial && (
                          <p className="text-[10px] text-amber-700 dark:text-amber-400">
                            Reste {formatCurrency(balance.remainingAmount, settings.currency)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`Statut de la facture ${inv.number}`}
                          value={effective}
                          onChange={(e) =>
                            onUpdateStatus(inv.id, e.target.value as InvoiceStatus)
                          }
                          className={`rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 ${getInvoiceStatusTextClass(
                            effective
                          )}`}
                        >
                          {INVOICE_STATUSES.map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="text-slate-900 dark:text-slate-100"
                            >
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {(effective === 'Émise' || effective === 'En retard') && (
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(inv.id, 'Payée')}
                              title="Marquer payée"
                              aria-label={`Marquer ${inv.number} payée`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            title="Aperçu"
                            aria-label={`Aperçu ${inv.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(inv)}
                            title="Télécharger PDF"
                            aria-label={`Télécharger PDF ${inv.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(inv)}
                            title="Dupliquer"
                            aria-label={`Dupliquer ${inv.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(inv)}
                            title="Modifier"
                            aria-label={`Modifier ${inv.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(inv)}
                            title="Supprimer"
                            aria-label={`Supprimer ${inv.number}`}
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

      {/* Invoice Preview Modal (A4 sheet) */}
      {previewInvoice && (() => {
        const pt = computeQuoteTotals(previewInvoice);
        const effStatus = getEffectiveInvoiceStatus(previewInvoice);
        const accentBorder =
          effStatus === 'Payée'
            ? 'border-emerald-700'
            : effStatus === 'En retard'
              ? 'border-red-700'
              : 'border-blue-700';
        const bannerBg =
          effStatus === 'Payée'
            ? 'bg-emerald-700'
            : effStatus === 'En retard'
              ? 'bg-red-700'
              : 'bg-blue-700';

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              onClick={() => setPreviewInvoice(null)}
              aria-hidden="true"
            />
            <div className="animate-modal-in relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
                <span className="text-xs font-medium text-slate-600">
                  Aperçu de la facture —{' '}
                  <strong className="font-mono-data text-slate-900">
                    {previewInvoice.number}
                  </strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(previewInvoice)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Télécharger PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewInvoice(null)}
                    aria-label="Fermer l’aperçu"
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto bg-white text-slate-900">
                <div className={`bg-slate-900 px-8 py-6 text-white border-b-4 ${accentBorder}`}>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-700 text-sm font-bold text-white">
                        ED
                      </span>
                      <div>
                        <p className="font-display text-lg font-semibold leading-tight">
                          {settings.companyName || 'Expert Digital'}
                        </p>
                        <p className="text-xs text-slate-300">{settings.tagline}</p>
                      </div>
                    </div>
                    <div className="sm:text-right">
                      <p className="font-display text-2xl font-bold tracking-tight">FACTURE</p>
                      <p className="font-mono-data text-sm text-blue-200">
                        N° {previewInvoice.number}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-300">
                        Statut : {effStatus}
                        {previewInvoice.quoteNumber ? ` · Réf. ${previewInvoice.quoteNumber}` : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-8 space-y-6">
                  <div className="flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-4 text-xs text-slate-600 tabular-nums">
                    <span>Émission : {formatDateFr(previewInvoice.issueDate)}</span>
                    <span>Échéance : {formatDateFr(previewInvoice.dueDate)}</span>
                    <span>
                      {effStatus === 'Payée' && previewInvoice.paidDate
                        ? `Payée le : ${formatDateFr(previewInvoice.paidDate)}`
                        : `Mode : ${previewInvoice.paymentMethod}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Émetteur
                      </p>
                      <p className="mt-1 font-semibold text-slate-900">
                        {settings.companyName || 'Expert Digital'}
                      </p>
                      <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                        {settings.address && <p>{settings.address}</p>}
                        {settings.email && <p>{settings.email}</p>}
                        {settings.phone && <p>{settings.phone}</p>}
                        {settings.website && <p>{settings.website}</p>}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Facturer à
                      </p>
                      <p className="mt-1 font-semibold text-slate-900">
                        {previewInvoice.clientName}
                      </p>
                      <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                        {previewInvoice.clientContact && <p>Attn. : {previewInvoice.clientContact}</p>}
                        {previewInvoice.clientEmail && <p>{previewInvoice.clientEmail}</p>}
                        {previewInvoice.clientAddress && <p>{previewInvoice.clientAddress}</p>}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="px-4 py-2.5 font-semibold">Désignation</th>
                          <th className="px-3 py-2.5 text-center font-semibold w-16">Qté</th>
                          <th className="px-3 py-2.5 text-right font-semibold w-28">Prix unit. HT</th>
                          <th className="px-4 py-2.5 text-right font-semibold w-28">Total HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewInvoice.items.map((item, idx) => (
                          <tr key={item.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : ''}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">{item.description}</p>
                              {item.details && (
                                <p className="mt-0.5 text-slate-500 leading-relaxed">
                                  {item.details}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-3 text-center font-mono-data text-slate-700">
                              {item.quantity}
                            </td>
                            <td className="px-3 py-3 text-right font-mono-data text-slate-700">
                              {formatCurrency(item.unitPrice, settings.currency)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-data font-medium text-slate-900">
                              {formatCurrency(computeLineTotal(item), settings.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-12">
                    <div className="sm:col-span-7 text-xs text-slate-600">
                      <p className="font-semibold uppercase tracking-wider text-slate-500 text-[11px]">
                        Modalités de règlement
                      </p>
                      <p className="mt-1.5">Mode : {previewInvoice.paymentMethod}</p>
                      {previewInvoice.notes && (
                        <p className="mt-1 leading-relaxed">{previewInvoice.notes}</p>
                      )}
                    </div>
                    <div className="sm:col-span-5 space-y-2 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Sous-total HT</span>
                        <span className="font-mono-data">
                          {formatCurrency(pt.subtotalHt, settings.currency)}
                        </span>
                      </div>
                      {previewInvoice.discountRate > 0 && (
                        <>
                          <div className="flex justify-between text-amber-700">
                            <span>Remise ({previewInvoice.discountRate}%)</span>
                            <span className="font-mono-data">
                              - {formatCurrency(pt.discountAmount, settings.currency)}
                            </span>
                          </div>
                          <div className="flex justify-between font-medium text-slate-800">
                            <span>Total HT net</span>
                            <span className="font-mono-data">
                              {formatCurrency(pt.totalHtNet, settings.currency)}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>TVA ({previewInvoice.taxRate}%)</span>
                        <span className="font-mono-data">
                          {formatCurrency(pt.taxAmount, settings.currency)}
                        </span>
                      </div>
                      <div
                        className={`flex justify-between rounded-md px-3 py-2.5 text-sm font-bold text-white ${bannerBg}`}
                      >
                        <span>TOTAL TTC</span>
                        <span className="font-mono-data">
                          {formatCurrency(pt.totalTtc, settings.currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
