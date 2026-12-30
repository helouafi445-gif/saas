import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  CalendarEvent,
  Client,
  EventStatus,
  EventType,
  StaffMember,
} from '../../types';
import {
  downloadCsv,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';

interface CalendarViewProps {
  events: CalendarEvent[];
  clients: Client[];
  staff: StaffMember[];
  onAdd: (event: CalendarEvent) => void;
  onUpdate: (event: CalendarEvent) => void;
  onToggleStatus: (event: CalendarEvent, nextStatus: EventStatus) => void;
  onRequestDelete: (event: CalendarEvent) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type CalendarMode = 'month' | 'week' | 'list';

interface CalendarDisplayItem {
  id: string;
  title: string;
  type: EventType | 'Renouvellement';
  date: string;
  startTime: string;
  endTime: string;
  status: EventStatus;
  clientId: string;
  staffId: string;
  location: string;
  notes: string;
  isRenewal: boolean;
  sourceEvent?: CalendarEvent;
  sourceClient?: Client;
}

const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const EVENT_TYPES: EventType[] = ['Rendez-vous', 'Réunion', 'Échéance'];
const EVENT_STATUSES: EventStatus[] = ['Planifié', 'Terminé', 'Annulé'];

function toIsoLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(base: Date): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = copy.getDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getEventAccentClass(type: CalendarDisplayItem['type']): string {
  switch (type) {
    case 'Rendez-vous':
      return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900/70';
    case 'Réunion':
      return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-900/70';
    case 'Échéance':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/70';
    case 'Renouvellement':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

function getTypeDotColor(type: CalendarDisplayItem['type']): string {
  switch (type) {
    case 'Rendez-vous':
      return '#1D4ED8';
    case 'Réunion':
      return '#0F766E';
    case 'Échéance':
      return '#B45309';
    case 'Renouvellement':
    default:
      return '#64748B';
  }
}

function getStatusLabelClass(status: EventStatus): string {
  switch (status) {
    case 'Terminé':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Annulé':
      return 'text-slate-500 dark:text-slate-400 line-through';
    case 'Planifié':
    default:
      return 'text-blue-700 dark:text-blue-400';
  }
}

interface EventFormState {
  title: string;
  type: EventType;
  date: string;
  startTime: string;
  endTime: string;
  clientId: string;
  staffId: string;
  location: string;
  status: EventStatus;
  notes: string;
}

export function CalendarView({
  events,
  clients,
  staff,
  onAdd,
  onUpdate,
  onToggleStatus,
  onRequestDelete,
  onNotify,
}: CalendarViewProps) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [mode, setMode] = useState<CalendarMode>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [typeFilter, setTypeFilter] = useState<'all' | EventType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EventStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRenewals, setShowRenewals] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<EventFormState>({
    title: '',
    type: 'Rendez-vous',
    date: todayIso,
    startTime: '10:00',
    endTime: '11:00',
    clientId: '',
    staffId: '',
    location: '',
    status: 'Planifié',
    notes: '',
  });

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const allItems = useMemo<CalendarDisplayItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();

    const mappedEvents: CalendarDisplayItem[] = events
      .filter((evt) => {
        if (typeFilter !== 'all' && evt.type !== typeFilter) return false;
        if (statusFilter !== 'all' && evt.status !== statusFilter) return false;
        if (!q) return true;
        const clientName = clientMap.get(evt.clientId)?.companyName ?? '';
        const staffName = staffMap.get(evt.staffId)?.fullName ?? '';
        return (
          evt.title.toLowerCase().includes(q) ||
          evt.location.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q) ||
          staffName.toLowerCase().includes(q)
        );
      })
      .map((evt) => ({
        id: evt.id,
        title: evt.title,
        type: evt.type,
        date: evt.date,
        startTime: evt.startTime,
        endTime: evt.endTime,
        status: evt.status,
        clientId: evt.clientId,
        staffId: evt.staffId,
        location: evt.location,
        notes: evt.notes,
        isRenewal: false,
        sourceEvent: evt,
      }));

    const renewalItems: CalendarDisplayItem[] =
      showRenewals && typeFilter === 'all' && (statusFilter === 'all' || statusFilter === 'Planifié')
        ? clients
            .filter((c) => Boolean(c.renewalDate) && c.status !== 'Terminé')
            .filter((c) => {
              if (!q) return true;
              return c.companyName.toLowerCase().includes(q) || c.contactName.toLowerCase().includes(q);
            })
            .map((client) => ({
              id: `renewal-${client.id}`,
              title: `Renouvellement — ${client.companyName}`,
              type: 'Renouvellement',
              date: client.renewalDate,
              startTime: '',
              endTime: '',
              status: 'Planifié',
              clientId: client.id,
              staffId: client.assignedStaffId,
              location: '',
              notes: client.notes,
              isRenewal: true,
              sourceClient: client,
            }))
        : [];

    return [...mappedEvents, ...renewalItems].sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });
  }, [events, clients, showRenewals, typeFilter, statusFilter, searchQuery, clientMap, staffMap]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarDisplayItem[]>();
    for (const item of allItems) {
      const existing = map.get(item.date);
      if (existing) existing.push(item);
      else map.set(item.date, [item]);
    }
    return map;
  }, [allItems]);

  // Summary metrics
  const stats = useMemo(() => {
    const now = new Date();
    const startOfWeek = getMondayOfWeek(now);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    const weekStartIso = toIsoLocal(startOfWeek);
    const weekEndIso = toIsoLocal(endOfWeek);

    const planned = events.filter((e) => e.status === 'Planifié');
    return {
      today: events.filter((e) => e.date === todayIso && e.status !== 'Annulé').length,
      thisWeek: planned.filter((e) => e.date >= weekStartIso && e.date <= weekEndIso).length,
      meetings: planned.filter((e) => e.type === 'Réunion').length,
      deadlines: planned.filter((e) => e.type === 'Échéance').length,
    };
  }, [events, todayIso]);

  // Month grid cells (6 rows × 7 days or 5 rows)
  const monthGrid = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startMonday = getMondayOfWeek(firstOfMonth);
    const cells: { date: Date; iso: string; inMonth: boolean }[] = [];

    for (let i = 0; i < 42; i++) {
      const d = new Date(startMonday);
      d.setDate(startMonday.getDate() + i);
      cells.push({
        date: d,
        iso: toIsoLocal(d),
        inMonth: d.getMonth() === month,
      });
    }
    // Trim last row if completely in next month
    const lastRowInMonth = cells.slice(35).some((c) => c.inMonth);
    return lastRowInMonth ? cells : cells.slice(0, 35);
  }, [cursorDate]);

  // Week days for week view
  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return { date: d, iso: toIsoLocal(d) };
    });
  }, [cursorDate]);

  const headerPeriodLabel = useMemo(() => {
    if (mode === 'week') {
      const first = weekDays[0].date;
      const last = weekDays[6].date;
      const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
      return `${fmt.format(first)} — ${fmt.format(last)} ${last.getFullYear()}`;
    }
    const label = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
      cursorDate
    );
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [mode, cursorDate, weekDays]);

  const selectedDayItems = itemsByDate.get(selectedDate) ?? [];

  const handleNavigatePeriod = (direction: -1 | 1) => {
    const next = new Date(cursorDate);
    if (mode === 'week') {
      next.setDate(next.getDate() + direction * 7);
    } else {
      next.setMonth(next.getMonth() + direction);
    }
    setCursorDate(next);
  };

  const handleJumpToday = () => {
    const now = new Date();
    setCursorDate(now);
    setSelectedDate(toIsoLocal(now));
  };

  const openCreateModal = (dateIso?: string) => {
    setEditingEvent(null);
    setFormError('');
    setForm({
      title: '',
      type: 'Rendez-vous',
      date: dateIso || selectedDate || todayIso,
      startTime: '10:00',
      endTime: '11:00',
      clientId: '',
      staffId: staff[0]?.id ?? '',
      location: 'Visioconférence',
      status: 'Planifié',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (evt: CalendarEvent) => {
    setEditingEvent(evt);
    setFormError('');
    setForm({
      title: evt.title,
      type: evt.type,
      date: evt.date,
      startTime: evt.startTime,
      endTime: evt.endTime,
      clientId: evt.clientId,
      staffId: evt.staffId,
      location: evt.location,
      status: evt.status,
      notes: evt.notes,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Le titre de l’événement est obligatoire.');
      return;
    }
    if (!form.date) {
      setFormError('Veuillez sélectionner une date.');
      return;
    }
    if (form.startTime && form.endTime && form.endTime < form.startTime) {
      setFormError('L’heure de fin doit être postérieure à l’heure de début.');
      return;
    }

    const payload: CalendarEvent = {
      id: editingEvent ? editingEvent.id : generateId('evt'),
      title: form.title.trim(),
      type: form.type,
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      clientId: form.clientId,
      staffId: form.staffId,
      location: form.location.trim(),
      status: form.status,
      notes: form.notes.trim(),
      createdAt: editingEvent ? editingEvent.createdAt : todayIso,
    };

    if (editingEvent) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    setSelectedDate(payload.date);
    setModalOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Début',
      'Fin',
      'Type',
      'Titre',
      'Client',
      'Collaborateur',
      'Lieu',
      'Statut',
      'Notes',
    ];
    const rows = allItems.map((item) => [
      item.date,
      item.startTime,
      item.endTime,
      item.type,
      item.title,
      clientMap.get(item.clientId)?.companyName ?? '',
      staffMap.get(item.staffId)?.fullName ?? '',
      item.location,
      item.status,
      item.notes,
    ]);
    downloadCsv('expert-digital-calendrier.csv', headers, rows);
    onNotify('Calendrier exporté en CSV.', 'success');
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Calendrier
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Planifiez vos rendez-vous clients, réunions d’équipe et échéances projet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(selectedDate)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nouvel événement
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Aujourd’hui</p>
          <p className="font-mono-data mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {stats.today}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cette semaine</p>
          <p className="font-mono-data mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {stats.thisWeek}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Réunions planifiées</p>
          <p className="font-mono-data mt-1.5 text-2xl font-semibold text-teal-700 dark:text-teal-400">
            {stats.meetings}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Échéances à venir</p>
          <p className="font-mono-data mt-1.5 text-2xl font-semibold text-amber-700 dark:text-amber-400">
            {stats.deadlines}
          </p>
        </div>
      </div>

      {/* Calendar Controls Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Date Navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => handleNavigatePeriod(-1)}
                aria-label="Période précédente"
                className="p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-l-lg dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="border-x border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Aujourd’hui
              </button>
              <button
                type="button"
                onClick={() => handleNavigatePeriod(1)}
                aria-label="Période suivante"
                className="p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-r-lg dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h3 className="font-display ml-1 text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {headerPeriodLabel}
            </h3>
          </div>

          {/* View Switcher & Type Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
              {(['month', 'week', 'list'] as CalendarMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === m
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {m === 'month' ? 'Mois' : m === 'week' ? 'Semaine' : 'Liste'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filtrer par type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | EventType)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous types</option>
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | EventStatus)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              {EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={showRenewals}
              onChange={(e) => setShowRenewals(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            Afficher les renouvellements clients
          </label>
        </div>
      </div>

      {/* MONTH VIEW + Selected Day Panel */}
      {mode === 'month' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-8 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40">
              {WEEKDAYS_SHORT.map((day) => (
                <div
                  key={day}
                  className="py-2.5 text-center text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
              {monthGrid.map((cell) => {
                const dayItems = itemsByDate.get(cell.iso) ?? [];
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDate;

                return (
                  <div
                    key={cell.iso}
                    onClick={() => setSelectedDate(cell.iso)}
                    onDoubleClick={() => openCreateModal(cell.iso)}
                    className={`group min-h-[96px] cursor-pointer p-1.5 sm:p-2 transition-colors ${
                      !cell.inMonth
                        ? 'bg-slate-50/50 text-slate-400 dark:bg-slate-950/40 dark:text-slate-600'
                        : isSelected
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
                          isToday
                            ? 'bg-blue-700 text-white'
                            : isSelected
                              ? 'text-blue-700 font-semibold dark:text-blue-400'
                              : cell.inMonth
                                ? 'text-slate-700 dark:text-slate-200'
                                : 'text-slate-400 dark:text-slate-600'
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openCreateModal(cell.iso);
                        }}
                        aria-label={`Ajouter un événement le ${formatDateFr(cell.iso)}`}
                        className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 transition-opacity dark:hover:bg-slate-700 dark:hover:text-slate-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="mt-1 space-y-1">
                      {dayItems.slice(0, 2).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(cell.iso);
                            if (item.sourceEvent) openEditModal(item.sourceEvent);
                          }}
                          className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] font-medium transition-opacity ${getEventAccentClass(
                            item.type
                          )} ${item.status === 'Terminé' ? 'opacity-65 line-through' : ''} ${
                            item.status === 'Annulé' ? 'opacity-50 line-through' : ''
                          }`}
                        >
                          {item.startTime ? `${item.startTime} ` : ''}
                          {item.title}
                        </button>
                      ))}
                      {dayItems.length > 2 && (
                        <p className="px-1 text-[10px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          +{dayItems.length - 2} autre{dayItems.length - 2 > 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Day Agenda Panel */}
          <aside className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Programme du jour</p>
                <h3 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {formatDateFr(selectedDate)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(selectedDate)}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>

            {selectedDayItems.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Aucun événement prévu à cette date.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal(selectedDate)}
                  className="mt-3 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  Planifier un rendez-vous ou une réunion
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {selectedDayItems.map((item) => {
                  const client = clientMap.get(item.clientId);
                  const member = staffMap.get(item.staffId);
                  const evt = item.sourceEvent;

                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-200 p-3.5 transition-colors hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: getTypeDotColor(item.type) }}
                              aria-hidden="true"
                            />
                            <span>{item.type}</span>
                            {!item.isRenewal && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className={getStatusLabelClass(item.status)}>
                                  {item.status}
                                </span>
                              </>
                            )}
                          </div>
                          <p
                            className={`mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 ${
                              item.status !== 'Planifié' ? 'line-through opacity-70' : ''
                            }`}
                          >
                            {item.title}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {(item.startTime || item.endTime) && (
                          <p className="flex items-center gap-1.5 tabular-nums">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {item.startTime || '—'}
                              {item.endTime ? ` → ${item.endTime}` : ''}
                            </span>
                          </p>
                        )}
                        {item.location && (
                          <p className="flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{item.location}</span>
                          </p>
                        )}
                        {(client || member) && (
                          <p className="flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">
                              {[client?.companyName, member?.fullName].filter(Boolean).join(' · ')}
                            </span>
                          </p>
                        )}
                        {item.notes && (
                          <p className="pt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                            {item.notes}
                          </p>
                        )}
                      </div>

                      {evt && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              onToggleStatus(evt, evt.status === 'Terminé' ? 'Planifié' : 'Terminé')
                            }
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {evt.status === 'Terminé' ? 'Rouvrir' : 'Terminer'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(evt)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Modifier
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDelete(evt)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Supprimer
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quiet Legend */}
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {(['Rendez-vous', 'Réunion', 'Échéance', 'Renouvellement'] as const).map((label) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: getTypeDotColor(label) }}
                    aria-hidden="true"
                  />
                  {label}
                </span>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* WEEK VIEW */}
      {mode === 'week' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-7">
          {weekDays.map((wd, idx) => {
            const dayItems = itemsByDate.get(wd.iso) ?? [];
            const isToday = wd.iso === todayIso;
            return (
              <div
                key={wd.iso}
                className={`flex min-h-[260px] flex-col rounded-xl border bg-white p-3 dark:bg-slate-900 ${
                  isToday
                    ? 'border-blue-600 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {WEEKDAYS_SHORT[idx]}
                    </p>
                    <p
                      className={`font-display text-sm font-semibold tabular-nums ${
                        isToday
                          ? 'text-blue-700 dark:text-blue-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {wd.date.getDate()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(wd.iso)}
                    aria-label={`Ajouter un événement le ${formatDateFr(wd.iso)}`}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex-1 space-y-2">
                  {dayItems.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
                      Libre
                    </p>
                  ) : (
                    dayItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedDate(wd.iso);
                          if (item.sourceEvent) openEditModal(item.sourceEvent);
                        }}
                        className={`block w-full rounded-lg border p-2 text-left text-xs transition-opacity hover:opacity-90 ${getEventAccentClass(
                          item.type
                        )} ${item.status !== 'Planifié' ? 'opacity-65 line-through' : ''}`}
                      >
                        <p className="font-mono-data text-[10px] opacity-80">
                          {item.startTime ? item.startTime : item.type}
                        </p>
                        <p className="mt-0.5 font-medium leading-snug line-clamp-2">
                          {item.title}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LIST / AGENDA VIEW */}
      {mode === 'list' && (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3 sm:px-6">Date & Heure</th>
                  <th className="px-4 py-3">Événement</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Client / Collaborateur</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-5 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {allItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      Aucun événement ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                ) : (
                  allItems.map((item) => {
                    const client = clientMap.get(item.clientId);
                    const member = staffMap.get(item.staffId);
                    const evt = item.sourceEvent;

                    return (
                      <tr
                        key={item.id}
                        className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-3 sm:px-6 whitespace-nowrap">
                          <p className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatDateFr(item.date)}
                          </p>
                          <p className="font-mono-data text-xs text-slate-500 dark:text-slate-400">
                            {item.startTime
                              ? `${item.startTime}${item.endTime ? ` — ${item.endTime}` : ''}`
                              : 'Journée entière'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p
                            className={`font-medium text-slate-900 dark:text-slate-100 ${
                              item.status !== 'Planifié' ? 'line-through opacity-70' : ''
                            }`}
                          >
                            {item.title}
                          </p>
                          {item.location && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {item.location}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: getTypeDotColor(item.type) }}
                              aria-hidden="true"
                            />
                            {item.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {[client?.companyName, member?.fullName].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                          <span className={getStatusLabelClass(item.status)}>{item.status}</span>
                        </td>
                        <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                          {evt ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleStatus(
                                    evt,
                                    evt.status === 'Terminé' ? 'Planifié' : 'Terminé'
                                  )
                                }
                                title={evt.status === 'Terminé' ? 'Rouvrir' : 'Marquer terminé'}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(evt)}
                                title="Modifier"
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDelete(evt)}
                                title="Supprimer"
                                className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">
                              Auto (Client)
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
      )}

      {/* Create / Edit Event Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSubmit}
            className="animate-modal-in relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingEvent ? 'Modifier l’événement' : 'Nouvel événement'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="evt-title" className={labelClass}>
                  Titre *
                </label>
                <input
                  id="evt-title"
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex. Réunion de lancement SEO — Maison Kenza"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="evt-type" className={labelClass}>
                    Type
                  </label>
                  <select
                    id="evt-type"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}
                    className={inputClass}
                  >
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="evt-status" className={labelClass}>
                    Statut
                  </label>
                  <select
                    id="evt-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as EventStatus })}
                    className={inputClass}
                  >
                    {EVENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="evt-date" className={labelClass}>
                    Date *
                  </label>
                  <input
                    id="evt-date"
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="evt-start" className={labelClass}>
                    Début
                  </label>
                  <input
                    id="evt-start"
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="evt-end" className={labelClass}>
                    Fin
                  </label>
                  <input
                    id="evt-end"
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="evt-client" className={labelClass}>
                    Client associé
                  </label>
                  <select
                    id="evt-client"
                    value={form.clientId}
                    onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">Aucun client spécifique</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="evt-staff" className={labelClass}>
                    Collaborateur assigné
                  </label>
                  <select
                    id="evt-staff"
                    value={form.staffId}
                    onChange={(e) => setForm({ ...form, staffId: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">Non assigné</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="evt-location" className={labelClass}>
                  Lieu ou lien de réunion
                </label>
                <input
                  id="evt-location"
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Ex. Google Meet, Bureau Paris, Téléphone"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="evt-notes" className={labelClass}>
                  Notes / Ordre du jour
                </label>
                <textarea
                  id="evt-notes"
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Points à aborder, livrables attendus..."
                  className={inputClass}
                />
              </div>

              {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <div>
                {editingEvent && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      onRequestDelete(editingEvent);
                    }}
                    className="rounded-lg px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    Supprimer
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  {editingEvent ? 'Mettre à jour' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
