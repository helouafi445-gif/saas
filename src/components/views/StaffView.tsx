import { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Download, Pencil, RotateCcw, Search, Trash2, UserPlus } from 'lucide-react';
import { CompanySettings, Pack, StaffMember, StaffStatus } from '../../types';
import { getStatusTextClass } from '../../utils/analytics';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getInitials,
  getTodayIso,
  isValidEmail,
} from '../../utils/format';

interface StaffViewProps {
  staff: StaffMember[];
  packs: Pack[];
  settings: CompanySettings;
  onAdd: (member: StaffMember) => void;
  onUpdate: (member: StaffMember) => void;
  onRequestDelete: (member: StaffMember) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const STAFF_STATUSES: StaffStatus[] = ['Actif', 'Freelance', 'En congé', 'Inactif'];

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  role: string;
  packId: string;
  hireDate: string;
  salary: string;
  status: StaffStatus;
  notes: string;
}

function emptyForm(defaultPackId: string): FormState {
  return {
    fullName: '',
    email: '',
    phone: '',
    role: '',
    packId: defaultPackId,
    hireDate: getTodayIso(),
    salary: '',
    status: 'Actif',
    notes: '',
  };
}

export function StaffView({
  staff,
  packs,
  settings,
  onAdd,
  onUpdate,
  onRequestDelete,
  onNotify,
}: StaffViewProps) {
  const defaultPackId = packs[0]?.id ?? '';
  const formRef = useRef<HTMLFormElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm(defaultPackId));
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [packFilter, setPackFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'fullName' | 'hireDate' | 'salary'>('fullName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const packMap = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);

  const validate = (): boolean => {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (!form.fullName.trim()) next.fullName = 'Le nom complet est requis.';
    if (!form.email.trim()) {
      next.email = 'L’adresse e-mail est requise.';
    } else if (!isValidEmail(form.email)) {
      next.email = 'Format d’e-mail invalide.';
    }
    if (!form.role.trim()) next.role = 'Le poste / rôle est requis.';
    if (form.salary && Number(form.salary) < 0) {
      next.salary = 'Le salaire doit être positif.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm(defaultPackId));
    setErrors({});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const payload: StaffMember = {
      id: editingId ?? generateId('staff'),
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      role: form.role.trim(),
      packId: form.packId,
      hireDate: form.hireDate || getTodayIso(),
      salary: Number(form.salary) || 0,
      status: form.status,
      notes: form.notes.trim(),
      createdAt: editingId
        ? staff.find((s) => s.id === editingId)?.createdAt ?? getTodayIso()
        : getTodayIso(),
    };

    if (editingId) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    resetForm();
  };

  const handleEdit = (member: StaffMember) => {
    setEditingId(member.id);
    setForm({
      fullName: member.fullName,
      email: member.email,
      phone: member.phone,
      role: member.role,
      packId: member.packId,
      hireDate: member.hireDate,
      salary: member.salary ? String(member.salary) : '',
      status: member.status,
      notes: member.notes,
    });
    setErrors({});
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const toggleSort = (col: 'fullName' | 'hireDate' | 'salary') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = staff.filter((member) => {
      if (packFilter !== 'all' && member.packId !== packFilter) return false;
      if (statusFilter !== 'all' && member.status !== statusFilter) return false;
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q) ||
        member.role.toLowerCase().includes(q) ||
        member.phone.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'fullName') cmp = a.fullName.localeCompare(b.fullName, 'fr');
      else if (sortBy === 'hireDate') cmp = (a.hireDate || '').localeCompare(b.hireDate || '');
      else cmp = (a.salary || 0) - (b.salary || 0);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [staff, searchQuery, packFilter, statusFilter, sortBy, sortDir]);

  const handleExportCsv = () => {
    const headers = [
      'Nom complet',
      'Email',
      'Téléphone',
      'Poste',
      'Spécialité / Pack',
      'Date d’embauche',
      'Salaire mensuel',
      'Statut',
      'Notes',
    ];
    const rows = filteredStaff.map((s) => [
      s.fullName,
      s.email,
      s.phone,
      s.role,
      s.packId === 'direction'
        ? 'Direction / Commercial'
        : packMap.get(s.packId)?.shortLabel ?? 'Non assigné',
      s.hireDate,
      s.salary,
      s.status,
      s.notes,
    ]);
    downloadCsv('expert-digital-personnels.csv', headers, rows);
    onNotify('Liste du personnel exportée en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Personnels Expert Digital
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Ajoutez, modifiez et suivez les membres de votre équipe. Les enregistrements s’affichent directement dans le tableau ci-dessous.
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
              {editingId ? 'Modifier un collaborateur' : 'Ajouter un collaborateur'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {editingId
                ? 'Modifiez les champs puis cliquez sur Mettre à jour.'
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
            <label htmlFor="staff-name" className={labelClass}>
              Nom complet *
            </label>
            <input
              id="staff-name"
              type="text"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Ex. Salma Benali"
              className={inputClass}
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.fullName}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-email" className={labelClass}>
              Email professionnel *
            </label>
            <input
              id="staff-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="nom@expert-digital.fr"
              className={inputClass}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-phone" className={labelClass}>
              Téléphone
            </label>
            <input
              id="staff-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+33 6 00 00 00 00"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="staff-role" className={labelClass}>
              Poste / Rôle *
            </label>
            <input
              id="staff-role"
              type="text"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              placeholder="Ex. Consultante SEO"
              className={inputClass}
            />
            {errors.role && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.role}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-pack" className={labelClass}>
              Pack principal attribué
            </label>
            <select
              id="staff-pack"
              value={form.packId}
              onChange={(e) => setForm({ ...form, packId: e.target.value })}
              className={inputClass}
            >
              {packs.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.name}
                </option>
              ))}
              <option value="direction">Direction / Commercial</option>
            </select>
          </div>

          <div>
            <label htmlFor="staff-date" className={labelClass}>
              Date d’embauche
            </label>
            <input
              id="staff-date"
              type="date"
              value={form.hireDate}
              onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="staff-salary" className={labelClass}>
              Salaire mensuel ({settings.currency})
            </label>
            <input
              id="staff-salary"
              type="number"
              min={0}
              step="50"
              value={form.salary}
              onChange={(e) => setForm({ ...form, salary: e.target.value })}
              placeholder="3000"
              className={`${inputClass} tabular-nums`}
            />
            {errors.salary && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.salary}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-status" className={labelClass}>
              Statut
            </label>
            <select
              id="staff-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as StaffStatus })}
              className={inputClass}
            >
              {STAFF_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="staff-notes" className={labelClass}>
              Notes internes
            </label>
            <textarea
              id="staff-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Compétences clés, disponibilités, certifications..."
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
            <UserPlus className="h-4 w-4" />
            {editingId ? 'Mettre à jour' : 'Enregistrer'}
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
                placeholder="Rechercher un collaborateur..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par spécialité"
              value={packFilter}
              onChange={(e) => setPackFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Toutes spécialités</option>
              {packs.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.shortLabel}
                </option>
              ))}
              <option value="direction">Direction / Commercial</option>
            </select>

            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              {STAFF_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredStaff.length} affiché{filteredStaff.length > 1 ? 's' : ''}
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
                    onClick={() => toggleSort('fullName')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Collaborateur
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Poste</th>
                <th className="px-4 py-3">Pack principal</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('hireDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Embauche
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('salary')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Salaire
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-5 py-3 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {staff.length === 0
                      ? 'Aucun collaborateur enregistré. Utilisez le formulaire ci-dessus pour ajouter votre premier membre.'
                      : 'Aucun résultat ne correspond à vos filtres.'}
                  </td>
                </tr>
              ) : (
                filteredStaff.map((member) => {
                  const pack = packMap.get(member.packId);
                  const isBeingEdited = editingId === member.id;

                  return (
                    <tr
                      key={member.id}
                      className={`transition-colors ${
                        isBeingEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 sm:px-6">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200 shrink-0">
                            {getInitials(member.fullName)}
                          </span>
                          <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {member.fullName}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {member.role}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {member.packId === 'direction'
                          ? 'Direction / Commercial'
                          : pack?.shortLabel ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        <p className="whitespace-nowrap">{member.email}</p>
                        {member.phone && (
                          <p className="text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                            {member.phone}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateFr(member.hireDate)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {member.salary > 0 ? formatCurrency(member.salary, settings.currency) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                        <span className={getStatusTextClass(member.status)}>{member.status}</span>
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEdit(member)}
                            title="Modifier"
                            aria-label={`Modifier ${member.fullName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(member)}
                            title="Supprimer"
                            aria-label={`Supprimer ${member.fullName}`}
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
