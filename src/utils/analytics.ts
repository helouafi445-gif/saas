import { Client, Pack, StaffMember } from '../types';
import { FRENCH_MONTHS } from './format';

export interface MonthlyPoint {
  key: string;
  label: string;
  revenue: number;
  activeClients: number;
  newClients: number;
  target: number;
}

export interface PackPerformance {
  packId: string;
  name: string;
  shortLabel: string;
  color: string;
  clientsCount: number;
  activeClientsCount: number;
  revenueShare: number;
  totalBudgetShare: number;
  basePrice: number;
}

export interface StaffWorkload {
  staffId: string;
  name: string;
  role: string;
  clientsCount: number;
  activeRevenue: number;
}

export interface StatusBreakdown {
  status: string;
  count: number;
  color: string;
}

export function buildMonthlySeries(
  clients: Client[],
  monthCount: 6 | 12,
  monthlyTarget: number
): MonthlyPoint[] {
  const now = new Date();
  const points: MonthlyPoint[] = [];

  for (let i = monthCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59);
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    const label = `${FRENCH_MONTHS[month]} ${String(year).slice(2)}`;

    let revenue = 0;
    let activeClients = 0;
    let newClients = 0;

    for (const client of clients) {
      const start = client.startDate ? new Date(`${client.startDate}T00:00:00`) : null;
      if (!start || Number.isNaN(start.getTime())) continue;

      if (start.getFullYear() === year && start.getMonth() === month) {
        newClients += 1;
      }

      const startedBeforeEnd = start <= monthEnd;
      const countsAsActive =
        startedBeforeEnd && (client.status === 'Actif' || client.status === 'En pause');

      if (countsAsActive) {
        activeClients += 1;
        if (client.status === 'Actif') {
          revenue += Number(client.monthlyBudget) || 0;
        }
      }
    }

    points.push({
      key,
      label,
      revenue: Math.round(revenue),
      activeClients,
      newClients,
      target: monthlyTarget,
    });
  }

  return points;
}

export function computePackPerformance(packs: Pack[], clients: Client[]): PackPerformance[] {
  const activeClients = clients.filter((c) => c.status === 'Actif');
  const map = new Map<string, PackPerformance>();

  for (const pack of packs) {
    map.set(pack.id, {
      packId: pack.id,
      name: pack.name,
      shortLabel: pack.shortLabel || pack.name,
      color: pack.color || '#1D4ED8',
      clientsCount: 0,
      activeClientsCount: 0,
      revenueShare: 0,
      totalBudgetShare: 0,
      basePrice: pack.price,
    });
  }

  for (const client of clients) {
    const validPackIds = client.packIds.filter((pid) => map.has(pid));
    if (validPackIds.length === 0) continue;
    const allocated = (Number(client.monthlyBudget) || 0) / validPackIds.length;
    for (const pid of validPackIds) {
      const entry = map.get(pid);
      if (!entry) continue;
      entry.clientsCount += 1;
      entry.totalBudgetShare += allocated;
    }
  }

  for (const client of activeClients) {
    const validPackIds = client.packIds.filter((pid) => map.has(pid));
    if (validPackIds.length === 0) continue;
    const allocated = (Number(client.monthlyBudget) || 0) / validPackIds.length;
    for (const pid of validPackIds) {
      const entry = map.get(pid);
      if (!entry) continue;
      entry.activeClientsCount += 1;
      entry.revenueShare += allocated;
    }
  }

  return Array.from(map.values()).map((item) => ({
    ...item,
    revenueShare: Math.round(item.revenueShare),
    totalBudgetShare: Math.round(item.totalBudgetShare),
  }));
}

export function computeStaffWorkload(staff: StaffMember[], clients: Client[]): StaffWorkload[] {
  return staff.map((member) => {
    const assigned = clients.filter((c) => c.assignedStaffId === member.id);
    const activeRevenue = assigned
      .filter((c) => c.status === 'Actif')
      .reduce((sum, c) => sum + (Number(c.monthlyBudget) || 0), 0);
    return {
      staffId: member.id,
      name: member.fullName,
      role: member.role,
      clientsCount: assigned.length,
      activeRevenue: Math.round(activeRevenue),
    };
  });
}

export function computeClientStatusBreakdown(clients: Client[]): StatusBreakdown[] {
  const palette: Record<string, string> = {
    Actif: '#15803D',
    Prospect: '#1D4ED8',
    'En pause': '#B45309',
    Terminé: '#64748B',
  };
  const order = ['Actif', 'Prospect', 'En pause', 'Terminé'];
  return order.map((status) => ({
    status,
    count: clients.filter((c) => c.status === status).length,
    color: palette[status],
  }));
}

export function getStatusTextClass(status: string): string {
  switch (status) {
    case 'Actif':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Prospect':
    case 'Freelance':
      return 'text-blue-700 dark:text-blue-400';
    case 'En pause':
    case 'En congé':
      return 'text-amber-700 dark:text-amber-400';
    case 'Terminé':
    case 'Inactif':
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}
