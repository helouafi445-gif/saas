import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Copy,
  Download,
  Eye,
  FileDown,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Client,
  CompanySettings,
  Pack,
  Quote,
  QuoteLineItem,
  QuoteStatus,
} from '../../types';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';
import {
  addDaysToIso,
  computeLineTotal,
  computeQuoteTotals,
  exportQuoteToPdf,
  generateNextQuoteNumber,
} from '../../utils/quotes';

interface QuotesViewProps {
  quotes: Quote[];
  clients: Client[];
  packs: Pack[];
  settings: CompanySettings;
  onAdd: (quote: Quote) => void;
  onUpdate: (quote: Quote) => void;
  onDuplicate: (quote: Quote) => void;
  onUpdateStatus: (quoteId: string, status: QuoteStatus) => void;
  onConvertToInvoice: (quote: Quote) => void;
  onRequestDelete: (quote: Quote) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const QUOTE_STATUSES: QuoteStatus[] = ['Brouillon', 'Envoyé', 'Accepté', 'Refusé'];
const DEFAULT_NOTES =
  'Acompte de 40 % à la signature, solde à la livraison ou par facturation mensuelle. Devis valable 30 jours.';

function getQuoteStatusTextClass(status: QuoteStatus): string {
  switch (status) {
    case 'Accepté':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Envoyé':
      return 'text-blue-700 dark:text-blue-400';
    case 'Refusé':
      return 'text-red-700 dark:text-red-400';
    case 'Brouillon':
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

interface QuoteFormState {
  number: string;
  clientId: string;
  clientName: string;
  clientContact: string;
  clientEmail: string;
  clientAddress: string;
  issueDate: string;
  validUntil: string;
  discountRate: string;
  taxRate: string;
  status: QuoteStatus;
  notes: string;
  items: QuoteLineItem[];
}

function createEmptyLine(pack?: Pack): QuoteLineItem {
  return {
    id: generateId('ql'),
    packId: pack?.id,
    description: pack?.name ?? '',
    details: pack?.description ?? '',
    quantity: 1,
    unitPrice: pack?.price ?? 0,
  };
}

function buildEmptyForm(existingQuotes: Quote[], firstPack?: Pack): QuoteFormState {
  const today = getTodayIso();
  return {
    number: generateNextQuoteNumber(existingQuotes),
    clientId: '',
    clientName: '',
    clientContact: '',
    clientEmail: '',
    clientAddress: '',
    issueDate: today,
    validUntil: addDaysToIso(today, 30),
    discountRate: '0',
    taxRate: '20',
    status: 'Brouillon',
    notes: DEFAULT_NOTES,
    items: [createEmptyLine(firstPack)],
  };
}

export function QuotesView({
  quotes,
  clients,
  packs,
  settings,
  onAdd,
  onUpdate,
  onDuplicate,
  onUpdateStatus,
  onConvertToInvoice,
  onRequestDelete,
  onNotify,
}: QuotesViewProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<QuoteFormState>(() => buildEmptyForm(quotes, packs[0]));
  const [formError, setFormError] = useState('');
  const [previewQuote, setPreviewQuote] = useState<Quote | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QuoteStatus>('all');
  const [sortBy, setSortBy] = useState<'issueDate' | 'number' | 'total'>('issueDate');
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
    const accepted = quotes.filter((q) => q.status === 'Accepté');
    const pending = quotes.filter((q) => q.status === 'Envoyé' || q.status === 'Brouillon');
    const acceptedTotal = accepted.reduce((sum, q) => sum + computeQuoteTotals(q).totalTtc, 0);
    const pendingTotal = pending.reduce((sum, q) => sum + computeQuoteTotals(q).totalTtc, 0);
    const decided = quotes.filter((q) => q.status === 'Accepté' || q.status === 'Refusé').length;
    const acceptanceRate = decided > 0 ? Math.round((accepted.length / decided) * 100) : 0;

    return {
      totalCount: quotes.length,
      acceptedTotal,
      pendingTotal,
      pendingCount: pending.length,
      acceptanceRate,
    };
  }, [quotes]);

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

  const handleIssueDateChange = (nextDate: string) => {
    setForm((prev) => ({
      ...prev,
      issueDate: nextDate,
      validUntil: addDaysToIso(nextDate, 30),
    }));
  };

  const handleAddPackLine = (pack: Pack) => {
    setForm((prev) => {
      // Replace single blank starter row if untouched
      const hasOnlyBlank =
        prev.items.length === 1 &&
        !prev.items[0].description.trim() &&
        Number(prev.items[0].unitPrice) === 0;
      const newLine = createEmptyLine(pack);
      return {
        ...prev,
        items: hasOnlyBlank ? [newLine] : [...prev.items, newLine],
      };
    });
  };

  const handleAddBlankLine = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyLine()],
    }));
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
      return {
        ...prev,
        items: prev.items.filter((item) => item.id !== lineId),
      };
    });
  };

  const buildCurrentQuotePayload = (): Quote => ({
    id: editingId ?? generateId('quote'),
    number: form.number.trim() || generateNextQuoteNumber(quotes),
    clientId: form.clientId,
    clientName: form.clientName.trim(),
    clientContact: form.clientContact.trim(),
    clientEmail: form.clientEmail.trim(),
    clientAddress: form.clientAddress.trim(),
    issueDate: form.issueDate || getTodayIso(),
    validUntil: form.validUntil || addDaysToIso(form.issueDate || getTodayIso(), 30),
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
      ? quotes.find((q) => q.id === editingId)?.createdAt ?? getTodayIso()
      : getTodayIso(),
  });

  const validateForm = (): boolean => {
    if (!form.clientName.trim()) {
      setFormError('Sélectionnez ou saisissez le nom du client.');
      return false;
    }
    const validItems = form.items.filter((item) => item.description.trim());
    if (validItems.length === 0) {
      setFormError('Ajoutez au moins une ligne de prestation avec une description.');
      return false;
    }
    setFormError('');
    return true;
  };

  const resetForm = (nextQuotesList: Quote[] = quotes) => {
    setEditingId(null);
    setForm(buildEmptyForm(nextQuotesList, packs[0]));
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    const payload = buildCurrentQuotePayload();
    if (editingId) {
      onUpdate(payload);
      resetForm(quotes.map((q) => (q.id === payload.id ? payload : q)));
    } else {
      onAdd(payload);
      resetForm([payload, ...quotes]);
    }
  };

  const handleEdit = (quote: Quote) => {
    setEditingId(quote.id);
    setForm({
      number: quote.number,
      clientId: quote.clientId,
      clientName: quote.clientName,
      clientContact: quote.clientContact,
      clientEmail: quote.clientEmail,
      clientAddress: quote.clientAddress,
      issueDate: quote.issueDate,
      validUntil: quote.validUntil,
      discountRate: String(quote.discountRate),
      taxRate: String(quote.taxRate),
      status: quote.status,
      notes: quote.notes,
      items: quote.items.map((item) => ({ ...item })),
    });
    setFormError('');
    setPreviewQuote(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDownloadPdf = (quote: Quote) => {
    try {
      exportQuoteToPdf(quote, settings);
      onNotify(`PDF « ${quote.number} » téléchargé.`, 'success');
    } catch {
      onNotify('Erreur lors de la génération du PDF.', 'error');
    }
  };

  const handlePreviewCurrent = () => {
    if (!validateForm()) return;
    setPreviewQuote(buildCurrentQuotePayload());
  };

  const handleExportCurrentPdf = () => {
    if (!validateForm()) return;
    handleDownloadPdf(buildCurrentQuotePayload());
  };

  const toggleSort = (col: 'issueDate' | 'number' | 'total') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'number' ? 'asc' : 'desc');
    }
  };

  const filteredQuotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = quotes.filter((quote) => {
      if (statusFilter !== 'all' && quote.status !== statusFilter) return false;
      if (!q) return true;
      return (
        quote.number.toLowerCase().includes(q) ||
        quote.clientName.toLowerCase().includes(q) ||
        quote.clientContact.toLowerCase().includes(q) ||
        quote.clientEmail.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'number') cmp = a.number.localeCompare(b.number, 'fr');
      else if (sortBy === 'total')
        cmp = computeQuoteTotals(a).totalTtc - computeQuoteTotals(b).totalTtc;
      else cmp = (a.issueDate || '').localeCompare(b.issueDate || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [quotes, searchQuery, statusFilter, sortBy, sortDir]);

  const handleExportCsv = () => {
    const headers = [
      'Numéro',
      'Client',
      'Contact',
      'Email',
      'Date émission',
      'Validité',
      'Sous-total HT',
      'Remise (%)',
      'Total HT net',
      'TVA (%)',
      'Total TTC',
      'Statut',
    ];
    const rows = filteredQuotes.map((q) => {
      const t = computeQuoteTotals(q);
      return [
        q.number,
        q.clientName,
        q.clientContact,
        q.clientEmail,
        q.issueDate,
        q.validUntil,
        t.subtotalHt,
        q.discountRate,
        t.totalHtNet,
        q.taxRate,
        t.totalTtc,
        q.status,
      ];
    });
    downloadCsv('expert-digital-devis.csv', headers, rows);
    onNotify('Liste des devis exportée en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Générateur de devis
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Créez des devis professionnels à partir de vos packs ou de lignes libres, avec calcul HT/TVA/TTC automatique et export PDF instantané.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Devis enregistrés</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {kpis.totalCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {kpis.pendingCount} en cours
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Montant accepté (TTC)</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {formatCurrency(kpis.acceptedTotal, settings.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">En attente (TTC)</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(kpis.pendingTotal, settings.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Taux d’acceptation</p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-400">
            {kpis.acceptanceRate}%
          </p>
        </div>
      </div>

      {/* Quote Builder Form ABOVE Table */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? `Modifier le devis ${form.number}` : 'Nouveau devis'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sélectionnez un client enregistré ou saisissez les coordonnées d’un prospect.
            </p>
          </div>
          {editingId && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Mode édition actif
            </span>
          )}
        </div>

        {/* Metadata & Client Details */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="q-number" className={labelClass}>
              Numéro du devis
            </label>
            <input
              id="q-number"
              type="text"
              value={form.number}
              onChange={(e) => setForm({ ...form, number: e.target.value })}
              className={`${inputClass} font-mono-data`}
            />
          </div>

          <div>
            <label htmlFor="q-status" className={labelClass}>
              Statut
            </label>
            <select
              id="q-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as QuoteStatus })}
              className={inputClass}
            >
              {QUOTE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="q-issue" className={labelClass}>
              Date d’émission
            </label>
            <input
              id="q-issue"
              type="date"
              value={form.issueDate}
              onChange={(e) => handleIssueDateChange(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="q-valid" className={labelClass}>
              Valable jusqu’au
            </label>
            <input
              id="q-valid"
              type="date"
              value={form.validUntil}
              onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="q-client-pick" className={labelClass}>
              Client existant (optionnel)
            </label>
            <select
              id="q-client-pick"
              value={form.clientId}
              onChange={(e) => handleSelectClient(e.target.value)}
              className={inputClass}
            >
              <option value="">Saisie libre (prospect)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="q-client-name" className={labelClass}>
              Entreprise / Client *
            </label>
            <input
              id="q-client-name"
              type="text"
              value={form.clientName}
              onChange={(e) => setForm({ ...form, clientName: e.target.value })}
              placeholder="Ex. Maison Kenza"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="q-contact" className={labelClass}>
              Interlocuteur
            </label>
            <input
              id="q-contact"
              type="text"
              value={form.clientContact}
              onChange={(e) => setForm({ ...form, clientContact: e.target.value })}
              placeholder="Ex. Kenza Amrani"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="q-email" className={labelClass}>
              Email du client
            </label>
            <input
              id="q-email"
              type="email"
              value={form.clientEmail}
              onChange={(e) => setForm({ ...form, clientEmail: e.target.value })}
              placeholder="contact@entreprise.com"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="q-address" className={labelClass}>
              Adresse du client
            </label>
            <input
              id="q-address"
              type="text"
              value={form.clientAddress}
              onChange={(e) => setForm({ ...form, clientAddress: e.target.value })}
              placeholder="Numéro, rue, code postal, ville"
              className={inputClass}
            />
          </div>
        </div>

        {/* Quick-Add Pack Bar */}
        <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Lignes de prestation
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

          {/* Line Items Table */}
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-3 py-2.5 min-w-[260px]">Description & détails</th>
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
                        placeholder="Précisions / livrables (optionnel)"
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
                        aria-label="Retirer la ligne"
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

        {/* Notes + Live Totals Panel */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="q-discount" className={labelClass}>
                  Remise globale (%)
                </label>
                <input
                  id="q-discount"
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
                  <label htmlFor="q-tax" className="text-xs font-medium text-slate-700 dark:text-slate-300">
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
                  id="q-tax"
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
              <label htmlFor="q-notes" className={labelClass}>
                Conditions de règlement et notes
              </label>
              <textarea
                id="q-notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Récapitulatif automatique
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

        {/* Form Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePreviewCurrent}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" />
              Aperçu
            </button>
            <button
              type="button"
              onClick={handleExportCurrentPdf}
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
              {editingId ? 'Mettre à jour' : 'Enregistrer le devis'}
            </button>
          </div>
        </div>
      </form>

      {/* Saved Quotes Table BELOW Form */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-800">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un devis ou client..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | QuoteStatus)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              {QUOTE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredQuotes.length} devis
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
                    Émission / Validité
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">Total HT net</th>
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
              {filteredQuotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {quotes.length === 0
                      ? 'Aucun devis enregistré. Utilisez le générateur ci-dessus pour créer votre premier devis PDF.'
                      : 'Aucun devis ne correspond à vos filtres.'}
                  </td>
                </tr>
              ) : (
                filteredQuotes.map((quote) => {
                  const totals = computeQuoteTotals(quote);
                  const isBeingEdited = editingId === quote.id;
                  return (
                    <tr
                      key={quote.id}
                      className={`transition-colors ${
                        isBeingEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 font-mono-data text-xs font-semibold text-slate-900 dark:text-slate-100 sm:px-6 whitespace-nowrap">
                        {quote.number}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {quote.clientName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {quote.items.length} prestation{quote.items.length > 1 ? 's' : ''}
                          {quote.clientContact ? ` · ${quote.clientContact}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        <p>{formatDateFr(quote.issueDate)}</p>
                        <p className="text-slate-400 dark:text-slate-500">
                          → {formatDateFr(quote.validUntil)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(totals.totalHtNet, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(totals.totalTtc, settings.currency)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`Statut du devis ${quote.number}`}
                          value={quote.status}
                          onChange={(e) =>
                            onUpdateStatus(quote.id, e.target.value as QuoteStatus)
                          }
                          className={`rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 ${getQuoteStatusTextClass(
                            quote.status
                          )}`}
                        >
                          {QUOTE_STATUSES.map((st) => (
                            <option key={st} value={st} className="text-slate-900 dark:text-slate-100">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewQuote(quote)}
                            title="Aperçu"
                            aria-label={`Aperçu ${quote.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onConvertToInvoice(quote)}
                            title="Convertir en facture"
                            aria-label={`Convertir ${quote.number} en facture`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
                          >
                            <Receipt className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(quote)}
                            title="Télécharger PDF"
                            aria-label={`Télécharger PDF ${quote.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(quote)}
                            title="Dupliquer"
                            aria-label={`Dupliquer ${quote.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(quote)}
                            title="Modifier"
                            aria-label={`Modifier ${quote.number}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(quote)}
                            title="Supprimer"
                            aria-label={`Supprimer ${quote.number}`}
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

      {/* Quote Preview Modal (Clean A4 Sheet) */}
      {previewQuote && (() => {
        const pt = computeQuoteTotals(previewQuote);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              onClick={() => setPreviewQuote(null)}
              aria-hidden="true"
            />
            <div className="animate-modal-in relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700">
              {/* Top Modal Toolbar */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
                <span className="text-xs font-medium text-slate-600">
                  Aperçu du document — <strong className="font-mono-data text-slate-900">{previewQuote.number}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const q = previewQuote;
                      setPreviewQuote(null);
                      onConvertToInvoice(q);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Convertir en facture
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(previewQuote)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Télécharger PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewQuote(null)}
                    aria-label="Fermer l’aperçu"
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* A4 Sheet Body (always crisp white for print/PDF accuracy) */}
              <div className="overflow-y-auto bg-white text-slate-900">
                <div className="bg-slate-900 px-8 py-6 text-white border-b-4 border-blue-700">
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
                      <p className="font-display text-2xl font-bold tracking-tight">DEVIS</p>
                      <p className="font-mono-data text-sm text-blue-200">
                        N° {previewQuote.number}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-300">
                        Statut : {previewQuote.status}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-8 space-y-6">
                  <div className="flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-4 text-xs text-slate-600 tabular-nums">
                    <span>Date d’émission : {formatDateFr(previewQuote.issueDate)}</span>
                    <span>Valable jusqu’au : {formatDateFr(previewQuote.validUntil)}</span>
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
                        Client
                      </p>
                      <p className="mt-1 font-semibold text-slate-900">
                        {previewQuote.clientName}
                      </p>
                      <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                        {previewQuote.clientContact && <p>Attn. : {previewQuote.clientContact}</p>}
                        {previewQuote.clientEmail && <p>{previewQuote.clientEmail}</p>}
                        {previewQuote.clientAddress && <p>{previewQuote.clientAddress}</p>}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="px-4 py-2.5 font-semibold">Description de la prestation</th>
                          <th className="px-3 py-2.5 text-center font-semibold w-16">Qté</th>
                          <th className="px-3 py-2.5 text-right font-semibold w-28">Prix unit. HT</th>
                          <th className="px-4 py-2.5 text-right font-semibold w-28">Total HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewQuote.items.map((item, idx) => (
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
                      {previewQuote.notes && (
                        <>
                          <p className="font-semibold uppercase tracking-wider text-slate-500 text-[11px]">
                            Conditions et modalités
                          </p>
                          <p className="mt-1.5 leading-relaxed">{previewQuote.notes}</p>
                        </>
                      )}
                    </div>
                    <div className="sm:col-span-5 space-y-2 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Sous-total HT</span>
                        <span className="font-mono-data">
                          {formatCurrency(pt.subtotalHt, settings.currency)}
                        </span>
                      </div>
                      {previewQuote.discountRate > 0 && (
                        <>
                          <div className="flex justify-between text-amber-700">
                            <span>Remise ({previewQuote.discountRate}%)</span>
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
                        <span>TVA ({previewQuote.taxRate}%)</span>
                        <span className="font-mono-data">
                          {formatCurrency(pt.taxAmount, settings.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between rounded-md bg-blue-700 px-3 py-2.5 text-sm font-bold text-white">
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
