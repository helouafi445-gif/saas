import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CalendarDays, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { CalendarEvent, Client, CompanySettings, NavSection, Pack, StaffMember } from '../../types';
import {
  buildMonthlySeries,
  computeClientStatusBreakdown,
  computePackPerformance,
  getStatusTextClass,
} from '../../utils/analytics';
import { formatCompactCurrency, formatCurrency, formatDateFr, getTodayIso } from '../../utils/format';

interface DashboardViewProps {
  packs: Pack[];
  staff: StaffMember[];
  clients: Client[];
  events: CalendarEvent[];
  settings: CompanySettings;
  hasDemoSeeded: boolean;
  onNavigate: (section: NavSection) => void;
  onClearDemoData: () => void;
  onLoadDemoData: () => void;
  onFilterClientsByPack: (packId: string) => void;
}

export function DashboardView({
  packs,
  staff,
  clients,
  events,
  settings,
  hasDemoSeeded,
  onNavigate,
  onClearDemoData,
  onLoadDemoData,
  onFilterClientsByPack,
}: DashboardViewProps) {
  const [monthsRange, setMonthsRange] = useState<6 | 12>(6);
  const [chartMetric, setChartMetric] = useState<'revenue' | 'activeClients'>('revenue');
  const [animKey, setAnimKey] = useState(0);

  const isDark = settings.darkMode;
  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const axisTextColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#0F172A' : '#FFFFFF';
  const tooltipBorder = isDark ? '#334155' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  const activeClients = useMemo(
    () => clients.filter((c) => c.status === 'Actif'),
    [clients]
  );

  const monthlyRevenue = useMemo(
    () => activeClients.reduce((sum, c) => sum + (Number(c.monthlyBudget) || 0), 0),
    [activeClients]
  );

  const activeStaffCount = useMemo(
    () => staff.filter((s) => s.status === 'Actif' || s.status === 'Freelance').length,
    [staff]
  );

  const activeContractsCount = useMemo(
    () => activeClients.reduce((sum, c) => sum + c.packIds.length, 0),
    [activeClients]
  );

  const targetProgress = settings.monthlyTarget > 0
    ? Math.min(999, Math.round((monthlyRevenue / settings.monthlyTarget) * 100))
    : 0;

  const monthlySeries = useMemo(
    () => buildMonthlySeries(clients, monthsRange, settings.monthlyTarget),
    [clients, monthsRange, settings.monthlyTarget]
  );

  const packPerf = useMemo(
    () => computePackPerformance(packs, clients),
    [packs, clients]
  );

  const pieData = useMemo(
    () => packPerf.filter((p) => p.revenueShare > 0 || p.clientsCount > 0),
    [packPerf]
  );

  const statusBreakdown = useMemo(
    () => computeClientStatusBreakdown(clients),
    [clients]
  );

  const recentClients = useMemo(() => {
    return [...clients]
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))
      .slice(0, 5);
  }, [clients]);

  const packMap = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const upcomingEvents = useMemo(() => {
    const today = getTodayIso();
    return [...events]
      .filter((e) => e.status === 'Planifié' && e.date >= today)
      .sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        return d !== 0 ? d : (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
      })
      .slice(0, 4);
  }, [events]);

  const handleReplay = () => setAnimKey((k) => k + 1);

  return (
    <div className="animate-panel-in space-y-8">
      {/* Page Intro & Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Synthèse d’activité
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {settings.tagline || 'Suivi en temps réel de vos équipes, clients et 4 packs digitaux.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReplay}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Animer les graphes
          </button>
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau client
          </button>
        </div>
      </div>

      {/* Subtle Demo Data Notice */}
      {hasDemoSeeded && clients.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Des exemples de démonstration sont chargés pour visualiser les graphiques animés. Vous pouvez les modifier librement ou repartir de zéro.
          </p>
          <button
            type="button"
            onClick={onClearDemoData}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-red-700 sm:self-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-red-400 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Vider les exemples
          </button>
        </div>
      )}

      {/* Empty State Prompt when no data */}
      {clients.length === 0 && staff.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Prêt à enregistrer vos données Expert Digital
          </h3>
          <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500 dark:text-slate-400">
            Vos 4 packs sont configurés. Ajoutez vos collaborateurs et vos premiers clients pour animer les statistiques KPI et les graphiques.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              Ajouter du personnel
            </button>
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              Ajouter un client
            </button>
            <button
              type="button"
              onClick={onLoadDemoData}
              className="rounded-lg px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Charger des exemples
            </button>
          </div>
        </div>
      )}

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Chiffre d’affaires mensuel
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {formatCurrency(monthlyRevenue, settings.currency)}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span className={targetProgress >= 100 ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-blue-700 dark:text-blue-400 font-medium'}>
              {targetProgress}%
            </span>{' '}
            · Objectif {formatCompactCurrency(settings.monthlyTarget, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Clients actifs
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {activeClients.length}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {clients.length} total · {clients.filter((c) => c.status === 'Prospect').length} prospects
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Personnels Expert Digital
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {staff.length}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {activeStaffCount} opérationnels
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Packs souscrits actifs
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {activeContractsCount}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Répartis sur {packs.length} offres
          </p>
        </div>
      </div>

      {/* Primary Animated Charts Row */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Area Chart */}
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {chartMetric === 'revenue' ? 'Évolution du chiffre d’affaires' : 'Évolution des clients actifs'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Sur les {monthsRange} derniers mois · Calculé à partir des contrats enregistrés
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setChartMetric('revenue')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    chartMetric === 'revenue'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Revenus
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('activeClients')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    chartMetric === 'activeClients'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Clients
                </button>
              </div>

              <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setMonthsRange(6)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    monthsRange === 6
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  6 mois
                </button>
                <button
                  type="button"
                  onClick={() => setMonthsRange(12)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    monthsRange === 12
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  12 mois
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                key={`area-${animKey}-${monthsRange}-${chartMetric}`}
                data={monthlySeries}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="edAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D4ED8" stopOpacity={isDark ? 0.35 : 0.2} />
                    <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  dy={8}
                />
                <YAxis
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                  tickFormatter={(value: number) =>
                    chartMetric === 'revenue'
                      ? formatCompactCurrency(value, settings.currency)
                      : String(value)
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    color: tooltipText,
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => {
                    const num = Number(value) || 0;
                    return chartMetric === 'revenue'
                      ? [formatCurrency(num, settings.currency), 'CA mensuel']
                      : [num, 'Clients actifs'];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={chartMetric}
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  fill="url(#edAreaFill)"
                  activeDot={{ r: 5, fill: '#1D4ED8', stroke: isDark ? '#0F172A' : '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={true}
                  animationDuration={850}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Donut Chart: Revenue Share by Pack */}
        <section className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Répartition par Pack
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Part des revenus mensuels actifs
          </p>

          <div className="mt-4 h-[210px] w-full">
            {pieData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-slate-500">
                Aucun contrat actif enregistré
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart key={`pie-${animKey}`}>
                  <Pie
                    data={pieData}
                    dataKey="revenueShare"
                    nameKey="shortLabel"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={3}
                    stroke="none"
                    isAnimationActive={true}
                    animationDuration={800}
                    animationEasing="ease-out"
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.packId} fill={entry.color} />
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
                      'Revenu estimé',
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            {packPerf.map((entry) => (
              <button
                key={entry.packId}
                type="button"
                onClick={() => onFilterClientsByPack(entry.packId)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: entry.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-slate-700 dark:text-slate-300">
                    {entry.shortLabel}
                  </span>
                </span>
                <span className="font-mono-data text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                  {formatCurrency(entry.revenueShare, settings.currency)}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Secondary Row: Bar Chart + Status Chart */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Nombre de clients par Pack
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Comparaison des offres souscrites (tous statuts)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('packs')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              Voir les packs
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-5 h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                key={`bar-pack-${animKey}`}
                data={packPerf}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(30,41,59,0.5)' : 'rgba(241,245,249,0.8)' }}
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    color: tooltipText,
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [Number(value) || 0, 'Clients']}
                />
                <Bar
                  dataKey="clientsCount"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={52}
                  isAnimationActive={true}
                  animationDuration={750}
                  animationEasing="ease-out"
                >
                  {packPerf.map((entry) => (
                    <Cell key={entry.packId} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Statuts des clients
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Répartition actuelle du portefeuille
          </p>

          <div className="mt-5 h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                key={`bar-status-${animKey}`}
                data={statusBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 18, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="status"
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={76}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(30,41,59,0.5)' : 'rgba(241,245,249,0.8)' }}
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    border: `1px solid ${tooltipBorder}`,
                    borderRadius: '8px',
                    color: tooltipText,
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [Number(value) || 0, 'Clients']}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 6, 6, 0]}
                  barSize={24}
                  isAnimationActive={true}
                  animationDuration={750}
                >
                  {statusBreakdown.map((entry) => (
                    <Cell key={entry.status} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom Row: Recent Clients + Upcoming Calendar */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Derniers clients enregistrés
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Les 5 dossiers les plus récents par date de début
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              Tout gérer
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3 sm:px-6">Entreprise</th>
                  <th className="px-4 py-3">Pack(s)</th>
                  <th className="px-4 py-3">Responsable</th>
                  <th className="px-4 py-3">Début</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-5 py-3 text-right sm:px-6">Budget mensuel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {recentClients.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Aucun client enregistré pour le moment.
                    </td>
                  </tr>
                ) : (
                  recentClients.map((client) => {
                    const packLabels = client.packIds
                      .map((id) => packMap.get(id)?.shortLabel)
                      .filter(Boolean)
                      .join(' · ');
                    const owner = staffMap.get(client.assignedStaffId);

                    return (
                      <tr
                        key={client.id}
                        className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-3 sm:px-6">
                          <p className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {client.companyName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {client.contactName}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {packLabels || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {owner ? owner.fullName : 'Non assigné'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateFr(client.startDate)}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                          <span className={getStatusTextClass(client.status)}>{client.status}</span>
                        </td>
                        <td className="px-5 py-3 text-right font-mono-data text-sm text-slate-900 dark:text-slate-100 sm:px-6 whitespace-nowrap">
                          {formatCurrency(client.monthlyBudget, settings.currency)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Agenda à venir
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Prochains rendez-vous et échéances
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              Calendrier
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {upcomingEvents.length === 0 ? (
            <div className="py-8 text-center">
              <CalendarDays className="mx-auto h-6 w-6 text-slate-400 dark:text-slate-500" />
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Aucun événement à venir.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="mt-2 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
              >
                Planifier dans le calendrier
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
              {upcomingEvents.map((evt) => {
                const client = clientMap.get(evt.clientId);
                return (
                  <li key={evt.id} className="py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onNavigate('calendar')}
                      className="w-full text-left group"
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateFr(evt.date)}
                        {evt.startTime ? ` · ${evt.startTime}` : ''} · {evt.type}
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-400 truncate">
                        {evt.title}
                      </p>
                      {client && (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                          {client.companyName}
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
