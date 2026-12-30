import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Clock,
  Download,
  FileJson,
  List,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  ActivityAction,
  ActivityLogEntry,
  ActivityModule,
  NavSection,
  StaffMember,
} from '../../types';
import {
  ACTION_META,
  formatActivityDateTime,
  formatActivityTime,
  getActivityDayKey,
  MODULE_META,
} from '../../utils/activity';
import { downloadCsv, downloadJson, getInitials } from '../../utils/format';

interface ActivityViewProps {
  logs: ActivityLogEntry[];
  staff: StaffMember[];
  activeActor: string;
  onChangeActiveActor: (actor: string) => void;
  onNavigate: (section: NavSection) => void;
  onRequestClearLogs: () => void;
  canClearLogs?: boolean;
  onRecordExport: (format: 'CSV' | 'JSON', count: number) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type DateRangeFilter = 'all' | 'today' | '7d' | '30d';
type ViewMode = 'timeline' | 'table';

const PAGE_SIZE = 40;

export function ActivityView({
  logs,
  staff,
  activeActor,
  onChangeActiveActor,
  onNavigate,
  onRequestClearLogs,
  canClearLogs = true,
  onRecordExport,
  onNotify,
}: ActivityViewProps) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'all' | ActivityModule>('all');
  const [actionFilter, setActionFilter] = useState<'all' | ActivityAction>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('timeline');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const actorOptions = useMemo(() => {
    const names = new Set<string>(['Administrateur']);
    staff.forEach((s) => {
      if (s.fullName.trim()) names.add(s.fullName.trim());
    });
    if (activeActor.trim()) names.add(activeActor.trim());
    return Array.from(names);
  }, [staff, activeActor]);

  const filterActorOptions = useMemo(() => {
    const names = new Set<string>();
    logs.forEach((l) => {
      if (l.actor.trim()) names.add(l.actor.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const msPerDay = 1000 * 60 * 60 * 24;

    return logs.filter((entry) => {
      if (moduleFilter !== 'all' && entry.module !== moduleFilter) return false;
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (actorFilter !== 'all' && entry.actor !== actorFilter) return false;

      if (dateRange !== 'all') {
        const ts = new Date(entry.timestamp).getTime();
        if (Number.isNaN(ts)) return false;
        if (dateRange === 'today' && ts < todayStart) return false;
        if (dateRange === '7d' && ts < todayStart - 6 * msPerDay) return false;
        if (dateRange === '30d' && ts < todayStart - 29 * msPerDay) return false;
      }

      if (q) {
        const haystack = [
          entry.summary,
          entry.entityLabel,
          entry.actor,
          entry.details ?? '',
          MODULE_META[entry.module]?.label ?? entry.module,
          ACTION_META[entry.action]?.label ?? entry.action,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [logs, search, moduleFilter, actionFilter, actorFilter, dateRange]);

  const visibleLogs = useMemo(
    () => filteredLogs.slice(0, visibleCount),
    [filteredLogs, visibleCount]
  );

  const groupedByDay = useMemo(() => {
    const groups: { dayLabel: string; entries: ActivityLogEntry[] }[] = [];
    for (const entry of visibleLogs) {
      const label = getActivityDayKey(entry.timestamp);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.dayLabel === label) {
        lastGroup.entries.push(entry);
      } else {
        groups.push({ dayLabel: label, entries: [entry] });
      }
    }
    return groups;
  }, [visibleLogs]);

  const kpis = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    let todayCount = 0;
    let criticalCount = 0;
    const byModule = new Map<ActivityModule, number>();

    for (const entry of logs) {
      const ts = new Date(entry.timestamp).getTime();
      if (!Number.isNaN(ts) && ts >= todayStart) {
        todayCount += 1;
      }
      if (entry.action === 'delete' || entry.action === 'system') {
        criticalCount += 1;
      }
      byModule.set(entry.module, (byModule.get(entry.module) ?? 0) + 1);
    }

    let topModule: { label: string; count: number } | null = null;
    for (const [mod, count] of byModule.entries()) {
      if (!topModule || count > topModule.count) {
        topModule = { label: MODULE_META[mod]?.label ?? mod, count };
      }
    }

    return {
      total: logs.length,
      todayCount,
      criticalCount,
      topModule,
    };
  }, [logs]);

  const hasActiveFilters =
    search.trim() !== '' ||
    moduleFilter !== 'all' ||
    actionFilter !== 'all' ||
    actorFilter !== 'all' ||
    dateRange !== 'all';

  const handleResetFilters = () => {
    setSearch('');
    setModuleFilter('all');
    setActionFilter('all');
    setActorFilter('all');
    setDateRange('all');
    setVisibleCount(PAGE_SIZE);
  };

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) {
      onNotify('Aucune opération à exporter.', 'info');
      return;
    }
    const headers = ['Horodatage', 'Opérateur', 'Module', 'Action', 'Élément', 'Description', 'Détails'];
    const rows = filteredLogs.map((l) => [
      formatActivityDateTime(l.timestamp),
      l.actor,
      MODULE_META[l.module]?.label ?? l.module,
      ACTION_META[l.action]?.label ?? l.action,
      l.entityLabel,
      l.summary,
      l.details ?? '',
    ]);
    downloadCsv('expert-digital-journal-activite.csv', headers, rows);
    onRecordExport('CSV', filteredLogs.length);
    onNotify(`${filteredLogs.length} entrée(s) exportée(s) en CSV.`, 'success');
  };

  const handleExportJson = () => {
    if (filteredLogs.length === 0) {
      onNotify('Aucune opération à exporter.', 'info');
      return;
    }
    downloadJson('expert-digital-journal-activite.json', filteredLogs);
    onRecordExport('JSON', filteredLogs.length);
    onNotify(`${filteredLogs.length} entrée(s) exportée(s) en JSON.`, 'success');
  };

  const selectClass =
    'rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200';

  return (
    <div className="animate-panel-in space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Journal d’activité
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Historique horodaté de toutes les créations, modifications, suppressions et actions système.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800">
            <UserCheck className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <label
              htmlFor="active-actor-select"
              className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              Opérateur :
            </label>
            <select
              id="active-actor-select"
              value={activeActor}
              onChange={(e) => onChangeActiveActor(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
            >
              {actorOptions.map((name) => (
                <option key={name} value={name} className="bg-white dark:bg-slate-900">
                  {name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>

          {canClearLogs && (
            <button
              type="button"
              onClick={onRequestClearLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-900/60 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Vider
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total d’opérations
          </p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {kpis.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Conservation max : 500 entrées
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Aujourd’hui
          </p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-blue-700 tabular-nums dark:text-blue-400">
            {kpis.todayCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Actions enregistrées ce jour
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Suppressions & système
          </p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-red-700 tabular-nums dark:text-red-400">
            {kpis.criticalCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Opérations sensibles tracées
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Module le plus actif
          </p>
          <p className="mt-2 font-display text-xl font-semibold tracking-tight text-slate-900 truncate dark:text-slate-100">
            {kpis.topModule ? kpis.topModule.label : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.topModule
              ? `${kpis.topModule.count} opération${kpis.topModule.count > 1 ? 's' : ''}`
              : 'Aucune donnée'}
          </p>
        </div>
      </div>

      {/* Filters & View Switch */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Rechercher une opération, un client, une facture..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrer par module"
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value as 'all' | ActivityModule);
                setVisibleCount(PAGE_SIZE);
              }}
              className={selectClass}
            >
              <option value="all">Tous les modules</option>
              {(Object.keys(MODULE_META) as ActivityModule[]).map((mod) => (
                <option key={mod} value={mod}>
                  {MODULE_META[mod].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par action"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value as 'all' | ActivityAction);
                setVisibleCount(PAGE_SIZE);
              }}
              className={selectClass}
            >
              <option value="all">Toutes les actions</option>
              {(Object.keys(ACTION_META) as ActivityAction[]).map((act) => (
                <option key={act} value={act}>
                  {ACTION_META[act].label}
                </option>
              ))}
            </select>

            {filterActorOptions.length > 1 && (
              <select
                aria-label="Filtrer par opérateur"
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={selectClass}
              >
                <option value="all">Tous les opérateurs</option>
                {filterActorOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filtrer par période"
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value as DateRangeFilter);
                setVisibleCount(PAGE_SIZE);
              }}
              className={selectClass}
            >
              <option value="all">Toutes dates</option>
              <option value="today">Aujourd’hui</option>
              <option value="7d">7 derniers jours</option>
              <option value="30d">30 derniers jours</option>
            </select>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                aria-pressed={viewMode === 'timeline'}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'timeline'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                Chronologie
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Tableau
              </button>
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredLogs.length} résultat{filteredLogs.length > 1 ? 's' : ''} sur {logs.length}
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              <RotateCcw className="h-3 w-3" />
              Réinitialiser les filtres
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      {filteredLogs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <Activity className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {logs.length === 0 ? 'Aucune activité enregistrée' : 'Aucun résultat pour ces filtres'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {logs.length === 0
              ? 'Dès que vous créez, modifiez ou supprimez un client, un projet, une tâche, un devis ou une facture, l’opération apparaît automatiquement ici.'
              : 'Essayez d’élargir la période ou de réinitialiser vos critères de recherche.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Effacer les filtres
            </button>
          )}
        </div>
      ) : viewMode === 'timeline' ? (
        <div className="space-y-6">
          {groupedByDay.map((group) => (
            <section
              key={group.dayLabel}
              className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {group.dayLabel}
                </h3>
                <span className="font-mono-data text-xs text-slate-500 dark:text-slate-400">
                  {group.entries.length}
                </span>
              </div>

              <div className="relative divide-y divide-slate-100 dark:divide-slate-800/80">
                {group.entries.map((entry) => {
                  const actionMeta = ACTION_META[entry.action];
                  const moduleLabel = MODULE_META[entry.module]?.label ?? entry.module;
                  return (
                    <div
                      key={entry.id}
                      className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-start sm:justify-between dark:hover:bg-slate-800/30"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${actionMeta.dotClass}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${actionMeta.badgeClass}`}
                            >
                              {actionMeta.label}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {moduleLabel}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[9px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                                {getInitials(entry.actor)}
                              </span>
                              {entry.actor}
                            </span>
                          </div>

                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {entry.summary}
                          </p>
                          {entry.details && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {entry.details}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 pl-6 sm:pl-0 shrink-0">
                        <span className="font-mono-data text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {formatActivityTime(entry.timestamp)}
                        </span>
                        {entry.targetSection && (
                          <button
                            type="button"
                            onClick={() => onNavigate(entry.targetSection!)}
                            title={`Ouvrir ${moduleLabel}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-700 dark:hover:text-blue-400"
                          >
                            Ouvrir
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Horodatage</th>
                  <th className="px-4 py-3 whitespace-nowrap">Opérateur</th>
                  <th className="px-4 py-3 whitespace-nowrap">Module</th>
                  <th className="px-4 py-3 whitespace-nowrap">Action</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Accès</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleLogs.map((entry) => {
                  const actionMeta = ACTION_META[entry.action];
                  const moduleLabel = MODULE_META[entry.module]?.label ?? entry.module;
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono-data text-xs text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {formatActivityDateTime(entry.timestamp)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap dark:text-slate-200">
                        {entry.actor}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap dark:text-slate-300">
                        {moduleLabel}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${actionMeta.badgeClass}`}
                        >
                          {actionMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 min-w-[260px]">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {entry.summary}
                        </p>
                        {entry.details && (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {entry.details}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {entry.targetSection ? (
                          <button
                            type="button"
                            onClick={() => onNavigate(entry.targetSection!)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            Voir
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Load more */}
      {filteredLogs.length > visibleCount && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="rounded-lg border border-slate-200 bg-white px-5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Afficher davantage ({filteredLogs.length - visibleCount} restante
            {filteredLogs.length - visibleCount > 1 ? 's' : ''})
          </button>
        </div>
      )}
    </div>
  );
}
