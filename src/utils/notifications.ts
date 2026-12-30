import {
  AppDataState,
  NavSection,
  NotificationCategory,
  NotificationSeverity,
} from '../types';
import { formatCurrency, formatDateFr, getTodayIso } from './format';
import { getEffectiveInvoiceStatus } from './invoices';
import { getInvoiceBalance } from './payments';

export interface UnifiedNotificationItem {
  id: string;
  source: 'alert' | 'event';
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  description: string;
  metaLabel: string;
  targetSection: NavSection;
  sortTimestamp: number;
  read: boolean;
}

function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00`).getTime();
  const to = new Date(`${toIso}T00:00:00`).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.round((to - from) / (1000 * 60 * 60 * 24));
}

function formatDueMeta(diffDays: number): string {
  if (diffDays < 0) return `En retard · ${Math.abs(diffDays)} j`;
  if (diffDays === 0) return 'Aujourd’hui';
  if (diffDays === 1) return 'Demain';
  return `Dans ${diffDays} j`;
}

export function buildUnifiedNotifications(state: AppDataState): UnifiedNotificationItem[] {
  const today = getTodayIso();
  const readSet = new Set(state.readAlertIds ?? []);
  const dismissedSet = new Set(state.dismissedAlertIds ?? []);
  const staffById = new Map(state.staff.map((s) => [s.id, s.fullName]));

  const items: UnifiedNotificationItem[] = [];

  // 1. Live unpaid / overdue invoices
  for (const inv of state.invoices) {
    if (inv.status === 'Annulée') continue;
    const balance = getInvoiceBalance(inv, state.payments);
    if (balance.remainingAmount <= 0.01) continue;

    const effectiveStatus = getEffectiveInvoiceStatus(inv);
    const diff = inv.dueDate ? daysBetween(today, inv.dueDate) : 999;

    if (effectiveStatus === 'En retard' || diff < 0) {
      const id = `alert-inv-overdue-${inv.id}-${inv.dueDate}`;
      if (!dismissedSet.has(id)) {
        items.push({
          id,
          source: 'alert',
          category: 'invoice',
          severity: 'high',
          title: `Facture en retard — ${inv.number}`,
          description: `${inv.clientName} · Solde restant : ${formatCurrency(
            balance.remainingAmount,
            state.settings.currency
          )}`,
          metaLabel: formatDueMeta(diff),
          targetSection: 'payments',
          sortTimestamp: new Date(`${inv.dueDate || today}T09:00:00`).getTime(),
          read: readSet.has(id),
        });
      }
    } else if (diff <= 7) {
      const id = `alert-inv-soon-${inv.id}-${inv.dueDate}`;
      if (!dismissedSet.has(id)) {
        items.push({
          id,
          source: 'alert',
          category: 'invoice',
          severity: 'medium',
          title: `Échéance facture proche — ${inv.number}`,
          description: `${inv.clientName} · Reste ${formatCurrency(
            balance.remainingAmount,
            state.settings.currency
          )}`,
          metaLabel: formatDueMeta(diff),
          targetSection: 'invoices',
          sortTimestamp: new Date(`${inv.dueDate}T09:00:00`).getTime(),
          read: readSet.has(id),
        });
      }
    }
  }

  // 2. Live overdue / urgent / upcoming tasks
  for (const task of state.tasks) {
    if (task.status === 'Terminée') continue;
    const assigneeName = staffById.get(task.assigneeId) || 'Non assignée';
    const diff = task.dueDate ? daysBetween(today, task.dueDate) : 999;

    if (task.dueDate && diff < 0) {
      const id = `alert-tsk-overdue-${task.id}-${task.dueDate}`;
      if (!dismissedSet.has(id)) {
        items.push({
          id,
          source: 'alert',
          category: 'task',
          severity: 'high',
          title: `Tâche en retard : ${task.title}`,
          description: `Assignée à ${assigneeName} · Priorité ${task.priority}`,
          metaLabel: formatDueMeta(diff),
          targetSection: 'tasks',
          sortTimestamp: new Date(`${task.dueDate}T08:00:00`).getTime(),
          read: readSet.has(id),
        });
      }
    } else if (task.priority === 'Urgente') {
      const id = `alert-tsk-urgent-${task.id}`;
      if (!dismissedSet.has(id)) {
        items.push({
          id,
          source: 'alert',
          category: 'task',
          severity: 'high',
          title: `Tâche urgente : ${task.title}`,
          description: `Assignée à ${assigneeName} · Statut : ${task.status}`,
          metaLabel: task.dueDate ? formatDueMeta(diff) : 'Urgente',
          targetSection: 'tasks',
          sortTimestamp: Date.now() - 1000,
          read: readSet.has(id),
        });
      }
    } else if (task.dueDate && diff <= 3) {
      const id = `alert-tsk-soon-${task.id}-${task.dueDate}`;
      if (!dismissedSet.has(id)) {
        items.push({
          id,
          source: 'alert',
          category: 'task',
          severity: 'medium',
          title: `Tâche à échéance : ${task.title}`,
          description: `Assignée à ${assigneeName} · Priorité ${task.priority}`,
          metaLabel: formatDueMeta(diff),
          targetSection: 'tasks',
          sortTimestamp: new Date(`${task.dueDate}T10:00:00`).getTime(),
          read: readSet.has(id),
        });
      }
    }
  }

  // 3. Live calendar events (today or next 3 days)
  for (const evt of state.events) {
    if (evt.status !== 'Planifié' || !evt.date) continue;
    const diff = daysBetween(today, evt.date);
    if (diff < 0 || diff > 3) continue;
    const id = `alert-evt-${evt.id}-${evt.date}`;
    if (!dismissedSet.has(id)) {
      items.push({
        id,
        source: 'alert',
        category: 'deadline',
        severity: diff === 0 ? 'high' : 'medium',
        title: `${evt.type} : ${evt.title}`,
        description: `${evt.startTime || ''}${evt.location ? ` · ${evt.location}` : ''}`.trim() || formatDateFr(evt.date),
        metaLabel: formatDueMeta(diff),
        targetSection: 'calendar',
        sortTimestamp: new Date(`${evt.date}T${evt.startTime || '09:00'}:00`).getTime(),
        read: readSet.has(id),
      });
    }
  }

  // 4. Live project deadlines (overdue or within 7 days)
  for (const prj of state.projects) {
    if (prj.status === 'Terminé' || !prj.endDate) continue;
    const diff = daysBetween(today, prj.endDate);
    if (diff > 7) continue;
    const id = `alert-prj-${prj.id}-${prj.endDate}`;
    if (!dismissedSet.has(id)) {
      items.push({
        id,
        source: 'alert',
        category: 'deadline',
        severity: diff < 0 ? 'high' : 'medium',
        title:
          diff < 0
            ? `Projet en retard : ${prj.name}`
            : `Échéance projet : ${prj.name}`,
        description: `Avancement actuel : ${prj.progress}% · Statut : ${prj.status}`,
        metaLabel: formatDueMeta(diff),
        targetSection: 'projects',
        sortTimestamp: new Date(`${prj.endDate}T11:00:00`).getTime(),
        read: readSet.has(id),
      });
    }
  }

  // 5. Live client contract renewals within 30 days
  for (const client of state.clients) {
    if (client.status !== 'Actif' || !client.renewalDate) continue;
    const diff = daysBetween(today, client.renewalDate);
    if (diff < -14 || diff > 30) continue;
    const id = `alert-ren-${client.id}-${client.renewalDate}`;
    if (!dismissedSet.has(id)) {
      items.push({
        id,
        source: 'alert',
        category: 'client',
        severity: diff <= 7 ? 'medium' : 'info',
        title: `Renouvellement contrat — ${client.companyName}`,
        description: `Budget mensuel : ${formatCurrency(
          client.monthlyBudget,
          state.settings.currency
        )} · Échéance ${formatDateFr(client.renewalDate)}`,
        metaLabel: formatDueMeta(diff),
        targetSection: 'clients',
        sortTimestamp: new Date(`${client.renewalDate}T12:00:00`).getTime(),
        read: readSet.has(id),
      });
    }
  }

  // 6. Recent persisted event notifications (e.g. new client, new task, new payment)
  for (const evt of state.notifications ?? []) {
    const parsedTime = new Date(evt.createdAt).getTime();
    items.push({
      id: evt.id,
      source: 'event',
      category: evt.category,
      severity: evt.severity,
      title: evt.title,
      description: evt.description,
      metaLabel: Number.isNaN(parsedTime)
        ? ''
        : new Intl.DateTimeFormat('fr-FR', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(parsedTime)),
      targetSection: evt.targetSection,
      sortTimestamp: Number.isNaN(parsedTime) ? 0 : parsedTime,
      read: evt.read,
    });
  }

  const severityRank: Record<NotificationSeverity, number> = {
    high: 3,
    medium: 2,
    info: 1,
  };

  return items.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    const sevDiff = severityRank[b.severity] - severityRank[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.sortTimestamp - a.sortTimestamp;
  });
}
