import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { Client, CompanySettings, Pack, StaffMember } from '../../types';
import {
  buildMonthlySeries,
  computePackPerformance,
  computeStaffWorkload,
} from '../../utils/analytics';
import { downloadCsv, formatCompactCurrency, formatCurrency } from '../../utils/format';

interface ReportsViewProps {
  packs: Pack[];
  staff: StaffMember[];
  clients: Client[];
  settings: CompanySettings;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function ReportsView({
  packs,
  staff,
  clients,
  settings,
  onNotify,
}: ReportsViewProps) {
  const [selectedPackId, setSelectedPackId] = useState<string>('all');
  const [monthsRange, setMonthsRange] = useState<6 | 12>(12);

  const isDark = settings.darkMode;
  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const axisTextColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#0F172A' : '#FFFFFF';
  const tooltipBorder = isDark ? '#334155' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  const filteredClients = useMemo(() => {
    if (selectedPackId === 'all') return clients;
    return clients.filter((c) => c.packIds.includes(selectedPackId));
  }, [clients, selectedPackId]);

  const activeClients = useMemo(
    () => filteredClients.filter((c) => c.status === 'Actif'),
    [filteredClients]
  );

  const totalMrr = useMemo(
    () => activeClients.reduce((sum, c) => sum + (Number(c.monthlyBudget) || 0), 0),
    [activeClients]
  );

  const totalAnnualized = totalMrr * 12;
  const avgTicket = activeClients.length > 0 ? totalMrr / activeClients.length : 0;
  const retentionRate =
    filteredClients.length > 0
      ? Math.round(
          (filteredClients.filter((c) => c.status === 'Actif' || c.status === 'En pause').length /
            filteredClients.length) *
            100
        )
      : 0;

  const monthlySeries = useMemo(
    () => buildMonthlySeries(filteredClients, monthsRange, settings.monthlyTarget),
    [filteredClients, monthsRange, settings.monthlyTarget]
  );

  const packPerformance = useMemo(
    () => computePackPerformance(packs, clients),
    [packs, clients]
  );

  const staffWorkload = useMemo(
    () => computeStaffWorkload(staff, filteredClients),
    [staff, filteredClients]
  );

  const handleExportReport = () => {
    const headers = [
      'Pack',
      'Catégorie',
      'Clients totaux',
      'Clients actifs',
      'Revenu mensuel estimé',
      'Tarif de référence',
    ];
    const rows = packPerformance.map((p) => {
      const pack = packs.find((pk) => pk.id === p.packId);
      return [
        p.name,
        pack?.category ?? '',
        p.clientsCount,
        p.activeClientsCount,
        p.revenueShare,
        p.basePrice,
      ];
    });
    downloadCsv('expert-digital-rapport-packs.csv', headers, rows);
    onNotify('Rapport CSV téléchargé.', 'success');
  };

  return (
    <div className="animate-panel-in space-y-8 print-full">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Rapports et performance
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Analyse financière consolidée par pack, période et collaborateur.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrer par pack"
            value={selectedPackId}
            onChange={(e) => setSelectedPackId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">Tous les packs</option>
            {packs.map((pack) => (
              <option key={pack.id} value={pack.id}>
                {pack.shortLabel}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMonthsRange(6)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                monthsRange === 6
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              6 mois
            </button>
            <button
              type="button"
              onClick={() => setMonthsRange(12)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                monthsRange === 12
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              12 mois
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Revenu mensuel récurrent
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(totalMrr, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Projection annuelle (x12)
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(totalAnnualized, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Panier moyen client actif
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(avgTicket, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Taux de maintien portefeuille
          </p>
          <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {retentionRate}%
          </p>
        </div>
      </div>

      {/* Revenue vs Target Composed Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Chiffre d’affaires mensuel vs objectif
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Comparaison sur {monthsRange} mois (objectif défini dans Paramètres :{' '}
          {formatCurrency(settings.monthlyTarget, settings.currency)})
        </p>

        <div className="mt-5 h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              key={`rep-composed-${selectedPackId}-${monthsRange}`}
              data={monthlySeries}
              margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisTextColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: axisTextColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={62}
                tickFormatter={(value: number) => formatCompactCurrency(value, settings.currency)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  border: `1px solid ${tooltipBorder}`,
                  borderRadius: '8px',
                  color: tooltipText,
                  fontSize: '12px',
                }}
                formatter={(value: unknown, name: unknown) => [
                  formatCurrency(Number(value) || 0, settings.currency),
                  name === 'revenue' ? 'CA mensuel' : 'Objectif',
                ]}
              />
              <Bar
                dataKey="revenue"
                fill="#1D4ED8"
                radius={[6, 6, 0, 0]}
                maxBarSize={42}
                isAnimationActive={true}
                animationDuration={800}
              />
              <Line
                type="monotone"
                dataKey="target"
                stroke="#0F766E"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                isAnimationActive={true}
                animationDuration={900}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Two side-by-side charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Revenus générés par Pack
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Allocation proportionnelle des contrats actifs
          </p>

          <div className="mt-5 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={packPerformance}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) => formatCompactCurrency(value, settings.currency)}
                />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  tick={{ fill: axisTextColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={120}
                />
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
                    'Revenu mensuel',
                  ]}
                />
                <Bar
                  dataKey="revenueShare"
                  radius={[0, 6, 6, 0]}
                  barSize={24}
                  isAnimationActive={true}
                  animationDuration={750}
                >
                  {packPerformance.map((p) => (
                    <Cell key={p.packId} fill={p.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Portefeuille par collaborateur
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Revenu mensuel actif piloté par chaque membre
          </p>

          <div className="mt-5 h-[260px] w-full">
            {staffWorkload.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-slate-500">
                Ajoutez du personnel pour afficher cette analyse
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  key={`rep-staff-${selectedPackId}`}
                  data={staffWorkload}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: axisTextColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: string) => v.split(' ')[0]}
                  />
                  <YAxis
                    tick={{ fill: axisTextColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    tickFormatter={(value: number) =>
                      formatCompactCurrency(value, settings.currency)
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
                    formatter={(value: unknown) => [
                      formatCurrency(Number(value) || 0, settings.currency),
                      'Portefeuille actif',
                    ]}
                  />
                  <Bar
                    dataKey="activeRevenue"
                    fill="#0369A1"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={48}
                    isAnimationActive={true}
                    animationDuration={750}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Pack Performance Summary Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Tableau récapitulatif des offres
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-5 py-3 sm:px-6">Pack</th>
                <th className="px-4 py-3 text-right">Clients totaux</th>
                <th className="px-4 py-3 text-right">Clients actifs</th>
                <th className="px-4 py-3 text-right">Tarif de référence</th>
                <th className="px-5 py-3 text-right sm:px-6">Revenu mensuel estimé</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {packPerformance.map((p) => (
                <tr key={p.packId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 sm:px-6">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: p.color }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {p.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data text-slate-700 dark:text-slate-300">
                    {p.clientsCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data text-slate-700 dark:text-slate-300">
                    {p.activeClientsCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-data text-slate-700 dark:text-slate-300">
                    {formatCurrency(p.basePrice, settings.currency)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono-data font-medium text-slate-900 dark:text-slate-100 sm:px-6">
                    {formatCurrency(p.revenueShare, settings.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
