import {
  ActivityAction,
  ActivityLogEntry,
  ActivityModule,
  NavSection,
} from '../types';
import { generateId } from './format';

export const MAX_ACTIVITY_LOGS = 500;

export const ACTION_META: Record<
  ActivityAction,
  { label: string; badgeClass: string; dotClass: string }
> = {
  create: {
    label: 'Création',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
  },
  update: {
    label: 'Modification',
    badgeClass:
      'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-400',
    dotClass: 'bg-blue-600 dark:bg-blue-400',
  },
  delete: {
    label: 'Suppression',
    badgeClass:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400',
    dotClass: 'bg-red-600 dark:bg-red-400',
  },
  status: {
    label: 'Statut',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-400',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
  },
  duplicate: {
    label: 'Duplication',
    badgeClass:
      'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dotClass: 'bg-slate-500 dark:bg-slate-400',
  },
  convert: {
    label: 'Conversion',
    badgeClass:
      'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-400',
    dotClass: 'bg-indigo-600 dark:bg-indigo-400',
  },
  export: {
    label: 'Export',
    badgeClass:
      'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
    dotClass: 'bg-slate-500 dark:bg-slate-400',
  },
  import: {
    label: 'Import',
    badgeClass:
      'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-900/60 dark:bg-cyan-950/40 dark:text-cyan-400',
    dotClass: 'bg-cyan-600 dark:bg-cyan-400',
  },
  system: {
    label: 'Système',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
    dotClass: 'bg-slate-700 dark:bg-slate-300',
  },
};

export const MODULE_META: Record<
  ActivityModule,
  { label: string; navSection?: NavSection }
> = {
  staff: { label: 'Personnel', navSection: 'staff' },
  clients: { label: 'Clients', navSection: 'clients' },
  projects: { label: 'Projets', navSection: 'projects' },
  tasks: { label: 'Tâches', navSection: 'tasks' },
  calendar: { label: 'Calendrier', navSection: 'calendar' },
  quotes: { label: 'Devis', navSection: 'quotes' },
  invoices: { label: 'Facturation', navSection: 'invoices' },
  payments: { label: 'Paiements', navSection: 'payments' },
  finance: { label: 'Finances', navSection: 'finance' },
  documents: { label: 'Documents', navSection: 'documents' },
  packs: { label: 'Nos Packs', navSection: 'packs' },
  notifications: { label: 'Notifications' },
  assistant: { label: 'Assistant IA', navSection: 'assistant' },
  settings: { label: 'Paramètres', navSection: 'settings' },
  system: { label: 'Système', navSection: 'settings' },
};

export function createActivityEntry(params: {
  actor: string;
  action: ActivityAction;
  module: ActivityModule;
  entityLabel: string;
  summary: string;
  details?: string;
  targetSection?: NavSection;
}): ActivityLogEntry {
  return {
    id: generateId('act'),
    timestamp: new Date().toISOString(),
    actor: params.actor.trim() || 'Administrateur',
    action: params.action,
    module: params.module,
    entityLabel: params.entityLabel,
    summary: params.summary,
    details: params.details,
    targetSection: params.targetSection ?? MODULE_META[params.module].navSection,
  };
}

export function formatActivityTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function formatActivityDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getActivityDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Inconnue';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(date, today)) return 'Aujourd’hui';
  if (sameDay(date, yesterday)) return 'Hier';

  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
