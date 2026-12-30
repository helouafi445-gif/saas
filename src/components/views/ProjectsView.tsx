import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  Download,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  Client,
  CompanySettings,
  Pack,
  Project,
  ProjectMilestone,
  ProjectPriority,
  ProjectStatus,
  StaffMember,
} from '../../types';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';

interface ProjectsViewProps {
  projects: Project[];
  clients: Client[];
  packs: Pack[];
  staff: StaffMember[];
  settings: CompanySettings;
  onAdd: (project: Project) => void;
  onUpdate: (project: Project) => void;
  onRequestDelete: (project: Project) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const PROJECT_STATUSES: ProjectStatus[] = ['Planifié', 'En cours', 'En pause', 'Terminé'];
const PROJECT_PRIORITIES: ProjectPriority[] = ['Basse', 'Normale', 'Haute'];

function computeMilestoneProgress(milestones: ProjectMilestone[], fallback: number): number {
  if (milestones.length === 0) return Math.max(0, Math.min(100, Math.round(fallback)));
  const doneCount = milestones.filter((m) => m.done).length;
  return Math.round((doneCount / milestones.length) * 100);
}

interface FormState {
  name: string;
  clientId: string;
  packId: string;
  assignedStaffId: string;
  budget: string;
  spent: string;
  startDate: string;
  endDate: string;
  progress: number;
  status: ProjectStatus;
  priority: ProjectPriority;
  milestones: ProjectMilestone[];
  notes: string;
}

export function ProjectsView({
  projects,
  clients,
  packs,
  staff,
  settings,
  onAdd,
  onUpdate,
  onRequestDelete,
  onNotify,
}: ProjectsViewProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const today = getTodayIso();

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [newMilestoneLabel, setNewMilestoneLabel] = useState('');

  const [form, setForm] = useState<FormState>({
    name: '',
    clientId: clients[0]?.id ?? '',
    packId: packs[0]?.id ?? '',
    assignedStaffId: staff[0]?.id ?? '',
    budget: '',
    spent: '0',
    startDate: today,
    endDate: '',
    progress: 0,
    status: 'Planifié',
    priority: 'Normale',
    milestones: [],
    notes: '',
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ProjectPriority>('all');
  const [sortBy, setSortBy] = useState<'endDate' | 'budget' | 'progress' | 'name'>('endDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const packById = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);
  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const isOverdue = (project: Project) =>
    project.status !== 'Terminé' && Boolean(project.endDate) && project.endDate < today;

  // KPIs
  const kpis = useMemo(() => {
    const activeCount = projects.filter(
      (p) => p.status === 'En cours' || p.status === 'Planifié'
    ).length;
    const avgProgress =
      projects.length > 0
        ? Math.round(
            projects.reduce((sum, p) => sum + (Number(p.progress) || 0), 0) / projects.length
          )
        : 0;
    const totalBudget = projects.reduce((sum, p) => sum + (Number(p.budget) || 0), 0);
    const totalSpent = projects.reduce((sum, p) => sum + (Number(p.spent) || 0), 0);
    const overdueCount = projects.filter(isOverdue).length;

    return {
      activeCount,
      avgProgress,
      totalBudget,
      totalSpent,
      overdueCount,
    };
  }, [projects, today]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (clientFilter !== 'all' && p.clientId !== clientFilter) return false;
      if (priorityFilter !== 'all' && p.priority !== priorityFilter) return false;
      if (!q) return true;
      const clientName = clientById.get(p.clientId)?.companyName ?? '';
      const packName = packById.get(p.packId)?.shortLabel ?? '';
      const staffName = staffById.get(p.assignedStaffId)?.fullName ?? '';
      return (
        p.name.toLowerCase().includes(q) ||
        clientName.toLowerCase().includes(q) ||
        packName.toLowerCase().includes(q) ||
        staffName.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'budget') cmp = (a.budget || 0) - (b.budget || 0);
      else if (sortBy === 'progress') cmp = (a.progress || 0) - (b.progress || 0);
      else if (sortBy === 'name') cmp = a.name.localeCompare(b.name, 'fr');
      else cmp = (a.endDate || '9999-12-31').localeCompare(b.endDate || '9999-12-31');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    projects,
    statusFilter,
    clientFilter,
    priorityFilter,
    searchQuery,
    sortBy,
    sortDir,
    clientById,
    packById,
    staffById,
  ]);

  const handleAddMilestoneToForm = () => {
    const clean = newMilestoneLabel.trim();
    if (!clean) return;
    const nextMilestones: ProjectMilestone[] = [
      ...form.milestones,
      { id: generateId('ms'), label: clean, done: false },
    ];
    setForm((prev) => ({
      ...prev,
      milestones: nextMilestones,
      progress: computeMilestoneProgress(nextMilestones, prev.progress),
    }));
    setNewMilestoneLabel('');
  };

  const handleToggleFormMilestone = (msId: string) => {
    const nextMilestones = form.milestones.map((m) =>
      m.id === msId ? { ...m, done: !m.done } : m
    );
    setForm((prev) => ({
      ...prev,
      milestones: nextMilestones,
      progress: computeMilestoneProgress(nextMilestones, prev.progress),
    }));
  };

  const handleRemoveFormMilestone = (msId: string) => {
    const nextMilestones = form.milestones.filter((m) => m.id !== msId);
    setForm((prev) => ({
      ...prev,
      milestones: nextMilestones,
      progress: computeMilestoneProgress(nextMilestones, prev.progress),
    }));
  };

  const resetForm = () => {
    setEditingId(null);
    setFormError('');
    setNewMilestoneLabel('');
    setForm({
      name: '',
      clientId: clients[0]?.id ?? '',
      packId: packs[0]?.id ?? '',
      assignedStaffId: staff[0]?.id ?? '',
      budget: '',
      spent: '0',
      startDate: today,
      endDate: '',
      progress: 0,
      status: 'Planifié',
      priority: 'Normale',
      milestones: [],
      notes: '',
    });
  };

  const handleEditProject = (project: Project) => {
    setEditingId(project.id);
    setFormError('');
    setNewMilestoneLabel('');
    setForm({
      name: project.name,
      clientId: project.clientId,
      packId: project.packId,
      assignedStaffId: project.assignedStaffId,
      budget: String(project.budget),
      spent: String(project.spent),
      startDate: project.startDate,
      endDate: project.endDate,
      progress: project.progress,
      status: project.status,
      priority: project.priority,
      milestones: project.milestones.map((m) => ({ ...m })),
      notes: project.notes,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      setFormError('Veuillez renseigner le nom du projet.');
      return;
    }
    const budgetNum = Number(form.budget) || 0;
    const spentNum = Number(form.spent) || 0;
    if (budgetNum < 0 || spentNum < 0) {
      setFormError('Les montants de budget et de coût consommé doivent être positifs.');
      return;
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      setFormError('La date d’échéance doit être postérieure ou égale à la date de début.');
      return;
    }

    const computedProgress = computeMilestoneProgress(form.milestones, form.progress);
    const payload: Project = {
      id: editingId ?? generateId('prj'),
      name: cleanName,
      clientId: form.clientId,
      packId: form.packId,
      assignedStaffId: form.assignedStaffId,
      budget: Math.round(budgetNum * 100) / 100,
      spent: Math.round(spentNum * 100) / 100,
      startDate: form.startDate || today,
      endDate: form.endDate,
      progress: computedProgress,
      status: form.status,
      priority: form.priority,
      milestones: form.milestones,
      notes: form.notes.trim(),
      createdAt: editingId
        ? projects.find((p) => p.id === editingId)?.createdAt ?? today
        : today,
    };

    if (editingId) onUpdate(payload);
    else onAdd(payload);
    resetForm();
  };

  const handleToggleProjectMilestone = (project: Project, msId: string) => {
    const nextMilestones = project.milestones.map((m) =>
      m.id === msId ? { ...m, done: !m.done } : m
    );
    const nextProgress = computeMilestoneProgress(nextMilestones, project.progress);
    onUpdate({
      ...project,
      milestones: nextMilestones,
      progress: nextProgress,
    });
  };

  const handleInlineStatusChange = (project: Project, nextStatus: ProjectStatus) => {
    onUpdate({
      ...project,
      status: nextStatus,
      progress: nextStatus === 'Terminé' && project.milestones.length === 0 ? 100 : project.progress,
    });
  };

  const toggleSort = (col: 'endDate' | 'budget' | 'progress' | 'name') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir(col === 'budget' || col === 'progress' ? 'desc' : 'asc');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Projet',
      'Client',
      'Pack',
      'Responsable',
      'Statut',
      'Priorité',
      'Début',
      'Échéance',
      'Budget',
      'Consommé',
      'Avancement (%)',
      'Notes',
    ];
    const rows = filteredProjects.map((p) => [
      p.name,
      clientById.get(p.clientId)?.companyName ?? 'Interne',
      packById.get(p.packId)?.shortLabel ?? '',
      staffById.get(p.assignedStaffId)?.fullName ?? 'Non assigné',
      p.status,
      p.priority,
      p.startDate,
      p.endDate,
      p.budget,
      p.spent,
      p.progress,
      p.notes,
    ]);
    downloadCsv('expert-digital-projets.csv', headers, rows);
    onNotify('Liste des projets exportée en CSV.', 'success');
  };

  const getStatusTextClass = (status: ProjectStatus) => {
    if (status === 'Terminé') return 'text-emerald-700 dark:text-emerald-400';
    if (status === 'En cours') return 'text-blue-700 dark:text-blue-400';
    if (status === 'En pause') return 'text-amber-700 dark:text-amber-400';
    return 'text-slate-600 dark:text-slate-400';
  };

  const getPriorityTextClass = (priority: ProjectPriority) => {
    if (priority === 'Haute') return 'text-red-700 dark:text-red-400';
    if (priority === 'Normale') return 'text-slate-600 dark:text-slate-400';
    return 'text-slate-400 dark:text-slate-500';
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Gestion des projets
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Pilotez vos missions clients, budgets consommés, échéances et jalons d’avancement depuis un seul tableau de suivi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cartes
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Tableau
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Projets actifs
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-400">
            {kpis.activeCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Sur {projects.length} projet{projects.length > 1 ? 's' : ''} au total
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Avancement moyen
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {kpis.avgProgress}%
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-700 transition-all duration-300"
              style={{ width: `${kpis.avgProgress}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Budget total engagé
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(kpis.totalBudget, settings.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Consommé : {formatCurrency(kpis.totalSpent, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Échéances dépassées
          </p>
          <p
            className={`font-mono-data mt-2 text-2xl font-semibold ${
              kpis.overdueCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {kpis.overdueCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {kpis.overdueCount > 0 ? 'Projets à prioriser' : 'Tout est dans les délais'}
          </p>
        </div>
      </div>

      {/* Create / Edit Project Form ABOVE List */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Modifier le projet' : 'Créer un nouveau projet'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Ajoutez des jalons pour calculer automatiquement le pourcentage d’avancement du projet.
            </p>
          </div>
          {editingId && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Mode édition actif
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="prj-name" className={labelClass}>
              Nom du projet *
            </label>
            <input
              id="prj-name"
              type="text"
              value={form.name}
              onChange={(e) => {
                setForm({ ...form, name: e.target.value });
                setFormError('');
              }}
              placeholder="Ex. Refonte e-commerce & stratégie SEO"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="prj-client" className={labelClass}>
              Client associé
            </label>
            <select
              id="prj-client"
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              className={inputClass}
            >
              <option value="">Interne / Aucun client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prj-pack" className={labelClass}>
              Pack concerné
            </label>
            <select
              id="prj-pack"
              value={form.packId}
              onChange={(e) => setForm({ ...form, packId: e.target.value })}
              className={inputClass}
            >
              <option value="">Aucun pack spécifique</option>
              {packs.map((pk) => (
                <option key={pk.id} value={pk.id}>
                  {pk.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prj-staff" className={labelClass}>
              Responsable
            </label>
            <select
              id="prj-staff"
              value={form.assignedStaffId}
              onChange={(e) => setForm({ ...form, assignedStaffId: e.target.value })}
              className={inputClass}
            >
              <option value="">Non assigné</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prj-budget" className={labelClass}>
              Budget alloué ({settings.currency})
            </label>
            <input
              id="prj-budget"
              type="number"
              min={0}
              step="50"
              value={form.budget}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
              placeholder="0"
              className={`${inputClass} font-mono-data`}
            />
          </div>

          <div>
            <label htmlFor="prj-spent" className={labelClass}>
              Budget consommé ({settings.currency})
            </label>
            <input
              id="prj-spent"
              type="number"
              min={0}
              step="50"
              value={form.spent}
              onChange={(e) => setForm({ ...form, spent: e.target.value })}
              placeholder="0"
              className={`${inputClass} font-mono-data`}
            />
          </div>

          <div>
            <label htmlFor="prj-status" className={labelClass}>
              Statut
            </label>
            <select
              id="prj-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}
              className={inputClass}
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prj-start" className={labelClass}>
              Date de début
            </label>
            <input
              id="prj-start"
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="prj-end" className={labelClass}>
              Date d’échéance
            </label>
            <input
              id="prj-end"
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="prj-priority" className={labelClass}>
              Priorité
            </label>
            <select
              id="prj-priority"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as ProjectPriority })}
              className={inputClass}
            >
              {PROJECT_PRIORITIES.map((pr) => (
                <option key={pr} value={pr}>
                  {pr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="prj-progress" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Avancement
              </label>
              <span className="font-mono-data text-xs font-semibold text-blue-700 dark:text-blue-400">
                {computeMilestoneProgress(form.milestones, form.progress)}%
              </span>
            </div>
            <input
              id="prj-progress"
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={form.milestones.length > 0}
              value={computeMilestoneProgress(form.milestones, form.progress)}
              onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })}
              className="mt-2 h-2 w-full cursor-pointer accent-blue-700 disabled:opacity-50"
            />
          </div>
        </div>

        {/* Milestones Builder */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Jalons / Étapes clés ({form.milestones.filter((m) => m.done).length}/{form.milestones.length})
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {form.milestones.length > 0
                ? 'Le pourcentage est calculé automatiquement depuis les jalons cochés.'
                : 'Optionnel : ajoutez des étapes pour automatiser le suivi.'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newMilestoneLabel}
              onChange={(e) => setNewMilestoneLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddMilestoneToForm();
                }
              }}
              placeholder="Ex. Validation maquette page d’accueil"
              className={`${inputClass} py-1.5 text-xs`}
            />
            <button
              type="button"
              onClick={handleAddMilestoneToForm}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter
            </button>
          </div>

          {form.milestones.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {form.milestones.map((ms) => (
                <li
                  key={ms.id}
                  className="flex items-center justify-between gap-2 rounded-md bg-white px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleFormMilestone(ms.id)}
                    className="flex items-center gap-2 text-left min-w-0 flex-1"
                  >
                    {ms.done ? (
                      <CheckSquare className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                    <span
                      className={`truncate ${
                        ms.done
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {ms.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveFormMilestone(ms.id)}
                    aria-label={`Retirer le jalon ${ms.label}`}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-4">
          <label htmlFor="prj-notes" className={labelClass}>
            Notes / Objectifs
          </label>
          <input
            id="prj-notes"
            type="text"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Points clés, livrables attendus ou dépendances..."
            className={inputClass}
          />
        </div>

        {formError && (
          <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">
            {formError}
          </p>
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
            {editingId ? 'Mettre à jour' : 'Enregistrer le projet'}
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap flex-1 items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher projet, client, pack..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filtrer par statut"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Tous statuts</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par client"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Tous clients</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.companyName}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par priorité"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | ProjectPriority)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Toutes priorités</option>
            {PROJECT_PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>
                Priorité {pr.toLowerCase()}
              </option>
            ))}
          </select>
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
          {filteredProjects.length} projet{filteredProjects.length > 1 ? 's' : ''}
        </span>
      </div>

      {/* Cards View */}
      {viewMode === 'cards' ? (
        filteredProjects.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Aucun projet ne correspond à vos filtres.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
            {filteredProjects.map((project) => {
              const client = clientById.get(project.clientId);
              const pack = packById.get(project.packId);
              const owner = staffById.get(project.assignedStaffId);
              const overdue = isOverdue(project);
              const budgetPercent =
                project.budget > 0
                  ? Math.min(100, Math.round((project.spent / project.budget) * 100))
                  : 0;
              const overBudget = project.budget > 0 && project.spent > project.budget;

              return (
                <article
                  key={project.id}
                  className={`flex flex-col rounded-xl border bg-white p-5 transition-colors dark:bg-slate-900 ${
                    editingId === project.id
                      ? 'border-blue-600 dark:border-blue-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {pack && (
                          <span
                            className="h-2 w-2 rounded-sm shrink-0"
                            style={{ backgroundColor: pack.color }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">
                          {client?.companyName ?? 'Interne'}
                          {pack ? ` · ${pack.shortLabel}` : ''}
                        </span>
                      </div>
                      <h3 className="font-display mt-1 text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {project.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditProject(project)}
                        title="Modifier"
                        aria-label={`Modifier ${project.name}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDelete(project)}
                        title="Supprimer"
                        aria-label={`Supprimer ${project.name}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Status & Priority row */}
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                    <select
                      aria-label={`Statut de ${project.name}`}
                      value={project.status}
                      onChange={(e) =>
                        handleInlineStatusChange(project, e.target.value as ProjectStatus)
                      }
                      className={`rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800 ${getStatusTextClass(
                        project.status
                      )}`}
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <span className={`font-medium ${getPriorityTextClass(project.priority)}`}>
                      Priorité {project.priority.toLowerCase()}
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-500 dark:text-slate-400">Avancement</span>
                      <span className="font-mono-data font-semibold text-slate-900 dark:text-slate-100">
                        {project.progress}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          project.status === 'Terminé' || project.progress === 100
                            ? 'bg-emerald-600'
                            : 'bg-blue-700'
                        }`}
                        style={{ width: `${project.progress}%` }}
                      />
                    </div>
                  </div>

                  {/* Interactive Milestones Checklist */}
                  {project.milestones.length > 0 && (
                    <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                      {project.milestones.map((ms) => (
                        <li key={ms.id}>
                          <button
                            type="button"
                            onClick={() => handleToggleProjectMilestone(project, ms.id)}
                            className="flex w-full items-start gap-2 text-left text-xs hover:text-blue-700 dark:hover:text-blue-400"
                          >
                            {ms.done ? (
                              <CheckSquare className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Square className="mt-0.5 h-3.5 w-3.5 text-slate-400 shrink-0" />
                            )}
                            <span
                              className={
                                ms.done
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-700 dark:text-slate-300'
                              }
                            >
                              {ms.label}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Footer Meta: Budget & Dates & Owner */}
                  <div className="mt-auto pt-4">
                    <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Budget / Consommé</p>
                        <p className="font-mono-data mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(project.budget, settings.currency)}
                        </p>
                        <p
                          className={`font-mono-data text-[11px] ${
                            overBudget
                              ? 'font-medium text-red-700 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatCurrency(project.spent, settings.currency)} ({budgetPercent}%)
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Échéance</p>
                        <p
                          className={`mt-0.5 font-medium tabular-nums ${
                            overdue
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {project.endDate ? formatDateFr(project.endDate) : '—'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {owner?.fullName ?? 'Non assigné'}
                        </p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : (
        /* Table View */
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3 sm:px-6">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      Projet / Client
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Responsable</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('endDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      Échéance
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('budget')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      Budget
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 min-w-[160px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('progress')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      Avancement
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-5 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredProjects.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      Aucun projet ne correspond à vos filtres.
                    </td>
                  </tr>
                ) : (
                  filteredProjects.map((project) => {
                    const client = clientById.get(project.clientId);
                    const pack = packById.get(project.packId);
                    const owner = staffById.get(project.assignedStaffId);
                    const overdue = isOverdue(project);
                    const overBudget = project.budget > 0 && project.spent > project.budget;

                    return (
                      <tr
                        key={project.id}
                        className={
                          editingId === project.id
                            ? 'bg-blue-50/60 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="px-5 py-3 sm:px-6 max-w-[280px]">
                          <p className="font-medium text-xs text-slate-900 dark:text-slate-100 truncate">
                            {project.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {client?.companyName ?? 'Interne'}
                            {pack ? ` · ${pack.shortLabel}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {owner?.fullName ?? 'Non assigné'}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums whitespace-nowrap">
                          <span
                            className={
                              overdue
                                ? 'font-medium text-red-700 dark:text-red-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }
                          >
                            {project.endDate ? formatDateFr(project.endDate) : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <p className="font-mono-data text-xs font-medium text-slate-900 dark:text-slate-100">
                            {formatCurrency(project.budget, settings.currency)}
                          </p>
                          <p
                            className={`font-mono-data text-[11px] ${
                              overBudget
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {formatCurrency(project.spent, settings.currency)} consommé
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  project.status === 'Terminé' || project.progress === 100
                                    ? 'bg-emerald-600'
                                    : 'bg-blue-700'
                                }`}
                                style={{ width: `${project.progress}%` }}
                              />
                            </div>
                            <span className="font-mono-data text-[11px] text-slate-600 dark:text-slate-300 w-9 text-right">
                              {project.progress}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <select
                            aria-label={`Statut de ${project.name}`}
                            value={project.status}
                            onChange={(e) =>
                              handleInlineStatusChange(project, e.target.value as ProjectStatus)
                            }
                            className={`rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800 ${getStatusTextClass(
                              project.status
                            )}`}
                          >
                            {PROJECT_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditProject(project)}
                              title="Modifier"
                              aria-label={`Modifier ${project.name}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDelete(project)}
                              title="Supprimer"
                              aria-label={`Supprimer ${project.name}`}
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
      )}
    </div>
  );
}
