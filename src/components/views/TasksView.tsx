import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Download,
  KanbanSquare,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Client,
  Project,
  StaffMember,
  Task,
  TaskPriority,
  TaskStatus,
} from '../../types';
import {
  downloadCsv,
  formatDateFr,
  generateId,
  getInitials,
  getTodayIso,
} from '../../utils/format';

interface TasksViewProps {
  tasks: Task[];
  staff: StaffMember[];
  projects: Project[];
  clients: Client[];
  onAdd: (task: Task) => void;
  onUpdate: (task: Task) => void;
  onMoveStatus: (taskId: string, status: TaskStatus) => void;
  onRequestDelete: (task: Task) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const COLUMNS: { status: TaskStatus; accent: string }[] = [
  { status: 'À faire', accent: 'bg-slate-400' },
  { status: 'En cours', accent: 'bg-blue-600' },
  { status: 'En revue', accent: 'bg-indigo-600' },
  { status: 'Terminée', accent: 'bg-emerald-600' },
];

const TASK_STATUSES: TaskStatus[] = ['À faire', 'En cours', 'En revue', 'Terminée'];
const TASK_PRIORITIES: TaskPriority[] = ['Basse', 'Normale', 'Haute', 'Urgente'];

const PRIORITY_RANK: Record<TaskPriority, number> = {
  Urgente: 4,
  Haute: 3,
  Normale: 2,
  Basse: 1,
};

interface FormState {
  title: string;
  description: string;
  assigneeId: string;
  projectId: string;
  clientId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
}

export function TasksView({
  tasks,
  staff,
  projects,
  clients,
  onAdd,
  onUpdate,
  onMoveStatus,
  onRequestDelete,
  onNotify,
}: TasksViewProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const today = getTodayIso();

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState<FormState>({
    title: '',
    description: '',
    assigneeId: staff[0]?.id ?? '',
    projectId: '',
    clientId: '',
    priority: 'Normale',
    status: 'À faire',
    dueDate: today,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'dueDate' | 'priority' | 'title'>('dueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const isOverdue = (task: Task) =>
    task.status !== 'Terminée' && Boolean(task.dueDate) && task.dueDate < today;

  // KPI strip
  const kpis = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'Terminée');
    const inFlight = tasks.filter(
      (t) => t.status === 'En cours' || t.status === 'En revue'
    ).length;
    const highPriority = open.filter(
      (t) => t.priority === 'Haute' || t.priority === 'Urgente'
    ).length;
    const overdue = open.filter((t) => Boolean(t.dueDate) && t.dueDate < today).length;
    return {
      openCount: open.length,
      doneCount: tasks.length - open.length,
      inFlight,
      highPriority,
      overdue,
    };
  }, [tasks, today]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (projectFilter !== 'all' && t.projectId !== projectFilter) return false;
      if (overdueOnly && !isOverdue(t)) return false;
      if (!q) return true;
      const empName = staffById.get(t.assigneeId)?.fullName ?? '';
      const projName = projectById.get(t.projectId)?.name ?? '';
      const cliName = clientById.get(t.clientId)?.companyName ?? '';
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        empName.toLowerCase().includes(q) ||
        projName.toLowerCase().includes(q) ||
        cliName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'priority') {
        cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      } else if (sortBy === 'title') {
        cmp = a.title.localeCompare(b.title, 'fr');
      } else {
        cmp = (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    tasks,
    assigneeFilter,
    priorityFilter,
    projectFilter,
    overdueOnly,
    searchQuery,
    sortBy,
    sortDir,
    staffById,
    projectById,
    clientById,
    today,
  ]);

  const tasksByStatus = useMemo(() => {
    const map: Record<TaskStatus, Task[]> = {
      'À faire': [],
      'En cours': [],
      'En revue': [],
      Terminée: [],
    };
    for (const task of filteredTasks) {
      map[task.status].push(task);
    }
    // Sort inside Kanban columns by priority desc then dueDate asc
    for (const status of TASK_STATUSES) {
      map[status].sort((a, b) => {
        const prDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        if (prDiff !== 0) return prDiff;
        return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      });
    }
    return map;
  }, [filteredTasks]);

  const resetForm = (defaultStatus: TaskStatus = 'À faire') => {
    setEditingId(null);
    setFormError('');
    setForm({
      title: '',
      description: '',
      assigneeId: staff[0]?.id ?? '',
      projectId: '',
      clientId: '',
      priority: 'Normale',
      status: defaultStatus,
      dueDate: today,
    });
  };

  const handleQuickAddInColumn = (status: TaskStatus) => {
    resetForm(status);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => titleInputRef.current?.focus(), 250);
  };

  const handleEditTask = (task: Task) => {
    setEditingId(task.id);
    setFormError('');
    setForm({
      title: task.title,
      description: task.description,
      assigneeId: task.assigneeId,
      projectId: task.projectId,
      clientId: task.clientId,
      priority: task.priority,
      status: task.status,
      dueDate: task.dueDate,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleProjectSelect = (nextProjectId: string) => {
    const project = projectById.get(nextProjectId);
    setForm((prev) => ({
      ...prev,
      projectId: nextProjectId,
      clientId: project?.clientId || prev.clientId,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      setFormError('Veuillez saisir un titre pour cette tâche.');
      return;
    }

    const payload: Task = {
      id: editingId ?? generateId('tsk'),
      title: cleanTitle,
      description: form.description.trim(),
      assigneeId: form.assigneeId,
      projectId: form.projectId,
      clientId: form.clientId,
      priority: form.priority,
      status: form.status,
      dueDate: form.dueDate,
      createdAt: editingId
        ? tasks.find((t) => t.id === editingId)?.createdAt ?? today
        : today,
    };

    if (editingId) onUpdate(payload);
    else onAdd(payload);
    resetForm(form.status);
  };

  const handleDropOnColumn = (targetStatus: TaskStatus) => {
    if (draggedTaskId) {
      const targetTask = tasks.find((t) => t.id === draggedTaskId);
      if (targetTask && targetTask.status !== targetStatus) {
        onMoveStatus(draggedTaskId, targetStatus);
      }
    }
    setDraggedTaskId(null);
    setDragOverStatus(null);
  };

  const toggleSort = (col: 'dueDate' | 'priority' | 'title') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir(col === 'priority' ? 'desc' : 'asc');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Tâche',
      'Statut',
      'Priorité',
      'Collaborateur',
      'Projet',
      'Client',
      'Échéance',
      'Description',
    ];
    const rows = filteredTasks.map((t) => [
      t.title,
      t.status,
      t.priority,
      staffById.get(t.assigneeId)?.fullName ?? 'Non assigné',
      projectById.get(t.projectId)?.name ?? '',
      clientById.get(t.clientId)?.companyName ?? '',
      t.dueDate,
      t.description,
    ]);
    downloadCsv('expert-digital-taches.csv', headers, rows);
    onNotify('Tâches exportées en CSV.', 'success');
  };

  const getPriorityClass = (priority: TaskPriority) => {
    if (priority === 'Urgente') return 'text-red-700 dark:text-red-400 font-semibold';
    if (priority === 'Haute') return 'text-amber-700 dark:text-amber-400 font-medium';
    if (priority === 'Normale') return 'text-blue-700 dark:text-blue-400 font-medium';
    return 'text-slate-500 dark:text-slate-400';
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
            Gestion des tâches
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Attribuez les actions à vos collaborateurs, suivez les priorités et glissez-déposez vos cartes sur le tableau Kanban.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <KanbanSquare className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Liste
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
            Tâches ouvertes
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {kpis.openCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {kpis.doneCount} terminée{kpis.doneCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            En cours / En revue
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-400">
            {kpis.inFlight}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Haute priorité / urgente
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-amber-700 dark:text-amber-400">
            {kpis.highPriority}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Échéances dépassées
          </p>
          <p
            className={`font-mono-data mt-2 text-2xl font-semibold ${
              kpis.overdue > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {kpis.overdue}
          </p>
        </div>
      </div>

      {/* Create / Edit Task Form ABOVE Board */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Modifier la tâche' : 'Créer une nouvelle tâche'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Liez une tâche à un projet pour associer automatiquement le client correspondant.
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
            <label htmlFor="tsk-title" className={labelClass}>
              Titre de la tâche *
            </label>
            <input
              ref={titleInputRef}
              id="tsk-title"
              type="text"
              value={form.title}
              onChange={(e) => {
                setForm({ ...form, title: e.target.value });
                setFormError('');
              }}
              placeholder="Ex. Valider les visuels de la campagne Meta Ads"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="tsk-assignee" className={labelClass}>
              Collaborateur assigné
            </label>
            <select
              id="tsk-assignee"
              value={form.assigneeId}
              onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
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
            <label htmlFor="tsk-due" className={labelClass}>
              Échéance
            </label>
            <input
              id="tsk-due"
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="tsk-status" className={labelClass}>
              Colonne / Statut
            </label>
            <select
              id="tsk-status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
              className={inputClass}
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tsk-priority" className={labelClass}>
              Priorité
            </label>
            <select
              id="tsk-priority"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
              className={inputClass}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tsk-project" className={labelClass}>
              Projet lié
            </label>
            <select
              id="tsk-project"
              value={form.projectId}
              onChange={(e) => handleProjectSelect(e.target.value)}
              className={inputClass}
            >
              <option value="">Aucun projet</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tsk-client" className={labelClass}>
              Client lié
            </label>
            <select
              id="tsk-client"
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

          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="tsk-desc" className={labelClass}>
              Détails / Instructions
            </label>
            <input
              id="tsk-desc"
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Précisions, lien vers brief ou livrable attendu..."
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
            {editingId ? 'Mettre à jour' : 'Ajouter la tâche'}
          </button>
        </div>
      </form>

      {/* Filters Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap flex-1 items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher tâche, employé, projet..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filtrer par collaborateur"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Tous collaborateurs</option>
            {staff.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par priorité"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Toutes priorités</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrer par projet"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Tous projets</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
            />
            En retard
          </label>
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
          {filteredTasks.length} tâche{filteredTasks.length > 1 ? 's' : ''}
        </span>
      </div>

      {/* Kanban Board View */}
      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 items-start">
          {COLUMNS.map((col, colIdx) => {
            const colTasks = tasksByStatus[col.status];
            const isOver = dragOverStatus === col.status;
            const prevStatus = colIdx > 0 ? COLUMNS[colIdx - 1].status : null;
            const nextStatus = colIdx < COLUMNS.length - 1 ? COLUMNS[colIdx + 1].status : null;

            return (
              <section
                key={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStatus !== col.status) setDragOverStatus(col.status);
                }}
                onDragLeave={() => {
                  if (dragOverStatus === col.status) setDragOverStatus(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnColumn(col.status);
                }}
                className={`flex min-h-[260px] flex-col rounded-xl border p-3.5 transition-colors ${
                  isOver
                    ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/60'
                }`}
              >
                {/* Column Header */}
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-2.5 w-2.5 rounded-sm shrink-0 ${col.accent}`} aria-hidden="true" />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {col.status}
                    </h3>
                    <span className="font-mono-data text-xs text-slate-500 dark:text-slate-400">
                      {colTasks.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleQuickAddInColumn(col.status)}
                    title={`Ajouter dans ${col.status}`}
                    aria-label={`Ajouter une tâche dans ${col.status}`}
                    className="rounded-md p-1 text-slate-500 hover:bg-white hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {/* Column Cards */}
                <div className="space-y-3">
                  {colTasks.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
                      Déposez une tâche ici
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const emp = staffById.get(task.assigneeId);
                      const proj = projectById.get(task.projectId);
                      const cli = clientById.get(task.clientId);
                      const overdue = isOverdue(task);
                      const isDragging = draggedTaskId === task.id;

                      return (
                        <article
                          key={task.id}
                          draggable
                          onDragStart={() => setDraggedTaskId(task.id)}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverStatus(null);
                          }}
                          className={`cursor-grab rounded-xl border bg-white p-3.5 shadow-xs transition-all active:cursor-grabbing dark:bg-slate-900 ${
                            isDragging
                              ? 'opacity-50 border-blue-600'
                              : editingId === task.id
                                ? 'border-blue-600 dark:border-blue-500'
                                : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className={`text-[11px] ${getPriorityClass(task.priority)}`}>
                              {task.priority}
                            </span>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditTask(task)}
                                title="Modifier"
                                aria-label={`Modifier ${task.title}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDelete(task)}
                                title="Supprimer"
                                aria-label={`Supprimer ${task.title}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <h4
                            className={`mt-1.5 text-sm font-medium leading-snug ${
                              task.status === 'Terminée'
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </h4>

                          {task.description && (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                              {task.description}
                            </p>
                          )}

                          {(proj || cli) && (
                            <p className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {proj?.name ?? ''}
                              {proj && cli ? ' · ' : ''}
                              {cli?.companyName ?? ''}
                            </p>
                          )}

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200 shrink-0">
                                {emp ? getInitials(emp.fullName) : '—'}
                              </span>
                              <span className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                                {emp ? emp.fullName.split(' ')[0] : 'Non assigné'}
                              </span>
                            </div>

                            {task.dueDate && (
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] tabular-nums shrink-0 ${
                                  overdue
                                    ? 'font-semibold text-red-700 dark:text-red-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <Calendar className="h-3 w-3" />
                                {formatDateFr(task.dueDate)}
                              </span>
                            )}
                          </div>

                          {/* Touch / keyboard quick move buttons */}
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              disabled={!prevStatus}
                              onClick={() => prevStatus && onMoveStatus(task.id, prevStatus)}
                              title={prevStatus ? `Déplacer vers ${prevStatus}` : undefined}
                              aria-label={prevStatus ? `Déplacer vers ${prevStatus}` : 'Première colonne'}
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <ArrowLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={!nextStatus}
                              onClick={() => nextStatus && onMoveStatus(task.id, nextStatus)}
                              title={nextStatus ? `Déplacer vers ${nextStatus}` : undefined}
                              aria-label={nextStatus ? `Déplacer vers ${nextStatus}` : 'Dernière colonne'}
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* Table / List View */
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3 sm:px-6">
                    <button
                      type="button"
                      onClick={() => toggleSort('title')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      Tâche
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Collaborateur</th>
                  <th className="px-4 py-3">Projet / Client</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('priority')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      Priorité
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
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-5 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      Aucune tâche ne correspond à vos filtres.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const emp = staffById.get(task.assigneeId);
                    const proj = projectById.get(task.projectId);
                    const cli = clientById.get(task.clientId);
                    const overdue = isOverdue(task);

                    return (
                      <tr
                        key={task.id}
                        className={
                          editingId === task.id
                            ? 'bg-blue-50/60 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="px-5 py-3 sm:px-6 max-w-[280px]">
                          <p
                            className={`text-xs font-medium truncate ${
                              task.status === 'Terminée'
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.description && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {task.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {emp?.fullName ?? 'Non assigné'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                          {proj?.name || cli?.companyName || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className={getPriorityClass(task.priority)}>{task.priority}</span>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums whitespace-nowrap">
                          <span
                            className={
                              overdue
                                ? 'font-semibold text-red-700 dark:text-red-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }
                          >
                            {task.dueDate ? formatDateFr(task.dueDate) : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <select
                            aria-label={`Statut de ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              onMoveStatus(task.id, e.target.value as TaskStatus)
                            }
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {TASK_STATUSES.map((s) => (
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
                              onClick={() => handleEditTask(task)}
                              title="Modifier"
                              aria-label={`Modifier ${task.title}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDelete(task)}
                              title="Supprimer"
                              aria-label={`Supprimer ${task.title}`}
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
