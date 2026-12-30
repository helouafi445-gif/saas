import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Client, ClientStatus, CompanySettings, Pack, StaffMember } from '../../types';
import { getStatusTextClass } from '../../utils/analytics';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
  isValidEmail,
} from '../../utils/format';

interface ClientsViewProps {
  clients: Client[];
  packs: Pack[];
  staff: StaffMember[];
  settings: CompanySettings;
  initialPackFilter: string;
  onConsumePackFilter: () => void;
  onAdd: (client: Client) => void;
  onUpdate: (client: Client) => void;
  onRequestDelete: (client: Client) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const CLIENT_STATUSES: ClientStatus[] = ['Actif', 'Prospect', 'En pause', 'Terminé'];

interface FormState {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  sector: string;
  packIds: string[];
  assignedStaffId: string;
  monthlyBudget: string;
  startDate: string;
  renewalDate: string;
  status: ClientStatus;
  notes: string;
}

function emptyForm(defaultPackId: string, defaultStaffId: string): FormState {
  return {
    companyName: '',
    contactName: '',
    email: '',
    phone: '',
    sector: '',
    packIds: defaultPackId ? [defaultPackId] : [],
    assignedStaffId: defaultStaffId,
    monthlyBudget: '',
    startDate: getTodayIso(),
    renewalDate: '',
    status: 'Actif',
    notes: '',
  };
}

export function ClientsView({
  clients,
  packs,
  staff,
  settings,
  initialPackFilter,
  onConsumePackFilter,
  onAdd,
  onUpdate,
  onRequestDelete,
  onNotify,
}: ClientsViewProps) {
  const formRef = useRef<HTMLFormElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() =>
    emptyForm(packs[0]?.id ?? '', staff[0]?.id ?? '')
  );
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [selectedDetail, setSelectedDetail] = useState<Client | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [packFilter, setPackFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'companyName' | 'monthlyBudget' | 'startDate'>('startDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    if (initialPackFilter && initialPackFilter !== 'all') {
      setPackFilter(initialPackFilter);
      onConsumePackFilter();
    }
  }, [initialPackFilter, onConsumePackFilter]);

  const packMap = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const togglePackSelection = (packId: string) => {
    setForm((prev) => {
      const exists = prev.packIds.includes(packId);
      const nextPackIds = exists
        ? prev.packIds.filter((id) => id !== packId)
        : [...prev.packIds, packId];
      return { ...prev, packIds: nextPackIds };
    });
  };

  const suggestPriceFromPacks = () => {
    const sum = form.packIds.reduce((acc, pid) => acc + (packMap.get(pid)?.price ?? 0), 0);
    setForm((prev) => ({ ...prev, monthlyBudget: String(sum) }));
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (!form.companyName.trim()) next.companyName = 'Le nom de l’entreprise est requis.';
    if (!form.contactName.trim()) next.contactName = 'Le nom de l’interlocuteur est requis.';
    if (!form.email.trim()) {
      next.email = 'L’adresse e-mail est requise.';
    } else if (!isValidEmail(form.email)) {
      next.email = 'Format d’e-mail invalide.';
    }
    if (form.packIds.length === 0) {
      next.packIds = 'Sélectionnez au moins un pack.';
    }
    if (!form.monthlyBudget || Number(form.monthlyBudget) < 0) {
      next.monthlyBudget = 'Saisissez un montant mensuel valide.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm(packs[0]?.id ?? '', staff[0]?.id ?? ''));
    setErrors({});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const payload: Client = {
      id: editingId ?? generateId('client'),
      companyName: form.companyName.trim(),
      contactName: form.contactName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      sector: form.sector.trim(),
      packIds: form.packIds,
      assignedStaffId: form.assignedStaffId,
      monthlyBudget: Number(form.monthlyBudget) || 0,
      startDate: form.startDate || getTodayIso(),
      renewalDate: form.renewalDate,
      status: form.status,
      notes: form.notes.trim(),
      createdAt: editingId
        ? clients.find((c) => c.id === editingId)?.createdAt ?? getTodayIso()
        : getTodayIso(),
    };

    if (editingId) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    resetForm();
  };

  const handleEdit = (client: Client) => {
    setEditingId(client.id);
    setForm({
      companyName: client.companyName,
      contactName: client.contactName,
      email: client.email,
      phone: client.phone,
      sector: client.sector,
      packIds: [...client.packIds],
      assignedStaffId: client.assignedStaffId,
      monthlyBudget: String(client.monthlyBudget),
      startDate: client.startDate,
      renewalDate: client.renewalDate,
      status: client.status,
      notes: client.notes,
    });
    setErrors({});
    setSelectedDetail(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const toggleSort = (col: 'companyName' | 'monthlyBudget' | 'startDate') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'companyName' ? 'asc' : 'desc');
    }
  };

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = clients.filter((client) => {
      if (packFilter !== 'all' && !client.packIds.includes(packFilter)) return false;
      if (statusFilter !== 'all' && client.status !== statusFilter) return false;
      if (!q) return true;
      return (
        client.companyName.toLowerCase().includes(q) ||
        client.contactName.toLowerCase().includes(q) ||
        client.email.toLowerCase().includes(q) ||
        client.sector.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'companyName') cmp = a.companyName.localeCompare(b.companyName, 'fr');
      else if (sortBy === 'monthlyBudget') cmp = (a.monthlyBudget || 0) - (b.monthlyBudget || 0);
      else cmp = (a.startDate || '').localeCompare(b.startDate || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [clients, searchQuery, packFilter, statusFilter, sortBy, sortDir]);

  const handleExportCsv = () => {
    const headers = [
      'Entreprise',
      'Interlocuteur',
      'Email',
      'Téléphone',
      'Secteur',
      'Packs souscrits',
      'Responsable',
      'Budget mensuel',
      'Date de début',
      'Renouvellement',
      'Statut',
      'Notes',
    ];
    const rows = filteredClients.map((c) => [
      c.companyName,
      c.contactName,
      c.email,
      c.phone,
      c.sector,
      c.packIds.map((pid) => packMap.get(pid)?.shortLabel ?? pid).join(' / '),
      staffMap.get(c.assignedStaffId)?.fullName ?? 'Non assigné',
      c.monthlyBudget,
      c.startDate,
      c.renewalDate,
      c.status,
      c.notes,
    ]);
    downloadCsv('expert-digital-clients.csv', headers, rows);
    onNotify('Liste des clients exportée en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Clients
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Enregistrez vos clients, attribuez un ou plusieurs packs et suivez leurs contrats directement dans le tableau ci-dessous.
        </p>
      </div>

      {/* Form ABOVE Table */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Modifier une fiche client' : 'Enregistrer un nouveau client'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {editingId
                ? 'Actualisez les informations du contrat puis validez.'
                : 'Les champs marqués d’un astérisque (*) sont obligatoires.'}
            </p>
          </div>
          {editingId && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Mode édition actif
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="client-company" className={labelClass}>
              Entreprise / Client *
            </label>
            <input
              id="client-company"
              type="text"
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="Ex. Maison Kenza"
              className={inputClass}
            />
            {errors.companyName && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.companyName}</p>
            )}
          </div>

          <div>
            <label htmlFor="client-contact" className={labelClass}>
              Interlocuteur principal *
            </label>
            <input
              id="client-contact"
              type="text"
              value={form.contactName}
              onChange={(e) => setForm({ ...form, contactName: e.target.value })}
              placeholder="Ex. Kenza Amrani"
              className={inputClass}
            />
            {errors.contactName && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.contactName}</p>
            )}
          </div>

          <div>
            <label htmlFor="client-email" className={labelClass}>
              Email *
            </label>
            <input
              id="client-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="contact@entreprise.com"
              className={inputClass}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email}</p>
            )}
          </div>

          <div>
            <label htmlFor="client-phone" className={labelClass}>
              Téléphone
            </label>
            <input
              id="client-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+33 6 00 00 00 00"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="client-sector" className={labelClass}>
              Secteur d’activité
            </label>
            <input
              id="client-sector"
              type="text"
              value={form.sector}
              onChange={(e) => setForm({ ...form, sector: e.target.value })}
              placeholder="Ex. E-commerce, Immobilier"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="client-staff" className={labelClass}>
              Responsable assigné
            </label>
            <select
              id="client-staff"
              value={form.assignedStaffId}
              onChange={(e) => setForm({ ...form, assignedStaffId: e.target.value })}
              className={inputClass}
            >
              <option value="">Non assigné</option>
              {staff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.fullName} — {member.role}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="client-budget" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Budget mensuel ({settings.currency}) *
              </label>
              <button
                type="button"
                onClick={suggestPriceFromPacks}
                className="text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
              >
                Estimer
              </button>
            </div>
            <input
              id="client-budget"
              type="number"
              min={0}
              step="50"
              value={form.monthlyBudget}
              onChange={(e) => setForm({ ...form, monthlyBudget: e.target.value })}
              placeholder="1500"
              className={`${inputClass} tabular-nums`}
            />
            {errors.monthlyBudget && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.monthlyBudget}</p>
            )}
          </div>

          <div>
            <label htmlFor="client-status" className={labelClass}>
              Statut du contrat
            </label>
            <select
              id="client-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ClientStatus })}
              className={inputClass}
            >
              {CLIENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Multi-pack checkboxes */}
          <div className="sm:col-span-2 lg:col-span-4">
            <span className={labelClass}>Pack(s) souscrit(s) *</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {packs.map((pack) => {
                const checked = form.packIds.includes(pack.id);
                return (
                  <label
                    key={pack.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                      checked
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900 dark:border-blue-500 dark:bg-blue-950/30 dark:text-slate-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePackSelection(pack.id)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium leading-snug">{pack.shortLabel}</span>
                      <span className="block text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {formatCurrency(pack.price, settings.currency)} / {pack.billingType === 'Mensuel' ? 'mois' : 'forfait'}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.packIds && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.packIds}</p>
            )}
          </div>

          <div>
            <label htmlFor="client-start" className={labelClass}>
              Date de début
            </label>
            <input
              id="client-start"
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="client-renewal" className={labelClass}>
              Date de renouvellement
            </label>
            <input
              id="client-renewal"
              type="date"
              value={form.renewalDate}
              onChange={(e) => setForm({ ...form, renewalDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="client-notes" className={labelClass}>
              Notes & objectifs du projet
            </label>
            <input
              id="client-notes"
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Objectifs clés, lien du site, échéances..."
              className={inputClass}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {editingId ? 'Annuler' : 'Réinitialiser'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {editingId ? 'Mettre à jour le client' : 'Enregistrer le client'}
          </button>
        </div>
      </form>

      {/* Table BELOW Form */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-800">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un client..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par pack"
              value={packFilter}
              onChange={(e) => setPackFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous les packs</option>
              {packs.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.shortLabel}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              {CLIENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredClients.length} affiché{filteredClients.length > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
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
                    onClick={() => toggleSort('companyName')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Entreprise
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Pack(s)</th>
                <th className="px-4 py-3">Responsable</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('startDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Début
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('monthlyBudget')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Budget
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-5 py-3 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {clients.length === 0
                      ? 'Aucun client enregistré. Remplissez le formulaire ci-dessus pour ajouter votre premier contrat.'
                      : 'Aucun client ne correspond à votre recherche ou aux filtres actifs.'}
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => {
                  const packLabels = client.packIds
                    .map((id) => packMap.get(id)?.shortLabel)
                    .filter(Boolean)
                    .join(' · ');
                  const owner = staffMap.get(client.assignedStaffId);
                  const isBeingEdited = editingId === client.id;

                  return (
                    <tr
                      key={client.id}
                      className={`transition-colors ${
                        isBeingEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 sm:px-6">
                        <p className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {client.companyName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {client.contactName}
                          {client.sector ? ` · ${client.sector}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 max-w-[240px]">
                        {packLabels || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {owner ? owner.fullName : 'Non assigné'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateFr(client.startDate)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                        <span className={getStatusTextClass(client.status)}>{client.status}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(client.monthlyBudget, settings.currency)}
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedDetail(client)}
                            title="Voir le détail"
                            aria-label={`Voir ${client.companyName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(client)}
                            title="Modifier"
                            aria-label={`Modifier ${client.companyName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(client)}
                            title="Supprimer"
                            aria-label={`Supprimer ${client.companyName}`}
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

      {/* Client Detail Modal */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setSelectedDetail(null)}
            aria-hidden="true"
          />
          <div className="animate-modal-in relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedDetail.sector || 'Dossier client'} ·{' '}
                  <span className={getStatusTextClass(selectedDetail.status)}>
                    {selectedDetail.status}
                  </span>
                </p>
                <h3 className="font-display mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {selectedDetail.companyName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                aria-label="Fermer"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Interlocuteur</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {selectedDetail.contactName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Budget mensuel</dt>
                <dd className="font-mono-data mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {formatCurrency(selectedDetail.monthlyBudget, settings.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Email</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300">{selectedDetail.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Téléphone</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300 tabular-nums">
                  {selectedDetail.phone || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Responsable</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                  {staffMap.get(selectedDetail.assignedStaffId)?.fullName ?? 'Non assigné'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Période</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatDateFr(selectedDetail.startDate)}
                  {selectedDetail.renewalDate ? ` → ${formatDateFr(selectedDetail.renewalDate)}` : ''}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Packs souscrits</dt>
                <dd className="mt-1 space-y-1">
                  {selectedDetail.packIds.map((pid) => {
                    const pack = packMap.get(pid);
                    return (
                      <div key={pid} className="text-slate-800 dark:text-slate-200">
                        · {pack?.name ?? pid}
                      </div>
                    );
                  })}
                </dd>
              </div>
              {selectedDetail.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Notes</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selectedDetail.notes}
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleEdit(selectedDetail)}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Modifier la fiche
              </button>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
