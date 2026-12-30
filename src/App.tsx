import { useCallback, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { NotificationCenter } from './components/NotificationCenter';
import { Sidebar } from './components/Sidebar';
import { ToastStack } from './components/Toast';
import { TopBar } from './components/TopBar';
import { UserSwitcher } from './components/UserSwitcher';
import { ActivityView } from './components/views/ActivityView';
import { AssistantView } from './components/views/AssistantView';
import { CalendarView } from './components/views/CalendarView';
import { ClientsView } from './components/views/ClientsView';
import { DashboardView } from './components/views/DashboardView';
import { DocumentsView } from './components/views/DocumentsView';
import { FinanceView } from './components/views/FinanceView';
import { InvoicesView } from './components/views/InvoicesView';
import { PacksView } from './components/views/PacksView';
import { PaymentsView } from './components/views/PaymentsView';
import { ProjectsView } from './components/views/ProjectsView';
import { QuotesView } from './components/views/QuotesView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';
import { StaffView } from './components/views/StaffView';
import { TasksView } from './components/views/TasksView';
import { UsersView } from './components/views/UsersView';
import {
  DEFAULT_PACKS,
  DEFAULT_SETTINGS,
  DEFAULT_USERS,
  INITIAL_STATE,
  SAMPLE_CLIENTS,
  SAMPLE_DOCUMENTS,
  SAMPLE_EVENTS,
  SAMPLE_INVOICES,
  SAMPLE_PAYMENTS,
  SAMPLE_PROJECTS,
  SAMPLE_QUOTES,
  SAMPLE_STAFF,
  SAMPLE_TASKS,
  SAMPLE_TRANSACTIONS,
} from './data/defaults';
import { useAppStore } from './hooks/useAppStore';
import {
  ActivityAction,
  ActivityLogEntry,
  ActivityModule,
  AppDataState,
  AppNotification,
  AppUser,
  AssistantMessage,
  BusinessAuditResult,
  CalendarEvent,
  Client,
  CompanySettings,
  EventStatus,
  FinancialTransaction,
  Invoice,
  InvoiceStatus,
  NavSection,
  Pack,
  Payment,
  Project,
  Quote,
  QuoteStatus,
  StaffMember,
  StoredDocument,
  Task,
  TaskStatus,
  ToastMessage,
} from './types';
import { createActivityEntry, MAX_ACTIVITY_LOGS } from './utils/activity';
import { clearAllFileBlobs, deleteFileBlob } from './utils/fileStorage';
import { formatCurrency, generateId, getTodayIso } from './utils/format';
import { generateNextInvoiceNumber } from './utils/invoices';
import {
  buildUnifiedNotifications,
  UnifiedNotificationItem,
} from './utils/notifications';
import { getInvoiceBalance, reconcileInvoiceFromPayments } from './utils/payments';
import {
  canDeleteSensitiveRecord,
  canManageUsers,
  getAccessibleSections,
  hasSectionAccess,
} from './utils/permissions';
import { addDaysToIso, generateNextQuoteNumber } from './utils/quotes';

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export default function App() {
  const [state, setState] = useAppStore();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [clientsPackFilter, setClientsPackFilter] = useState<string>('all');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'info' | 'error' = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const users = useMemo(
    () => (Array.isArray(state.users) && state.users.length > 0 ? state.users : DEFAULT_USERS),
    [state.users]
  );

  const currentUser = useMemo(() => {
    return (
      users.find((u) => u.id === state.currentUserId && u.status === 'Actif') ??
      users.find((u) => u.role === 'Administrateur' && u.status === 'Actif') ??
      users.find((u) => u.status === 'Actif') ??
      users[0]
    );
  }, [users, state.currentUserId]);

  const allowedSections = useMemo(
    () => getAccessibleSections(currentUser.role),
    [currentUser.role]
  );

  const handleSelectSection = useCallback(
    (section: NavSection) => {
      if (!hasSectionAccess(currentUser.role, section)) {
        notify(`Accès restreint pour le rôle ${currentUser.role}.`, 'error');
        return;
      }
      setActiveSection(section);
    },
    [currentUser.role, notify]
  );

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, darkMode: !prev.settings.darkMode },
    }));
  }, [setState]);

  const appendNotification = (
    prev: AppDataState,
    entry: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
  ): AppNotification[] => {
    const nextItem: AppNotification = {
      ...entry,
      id: generateId('notif'),
      createdAt: new Date().toISOString(),
      read: false,
    };
    return [nextItem, ...(prev.notifications ?? [])].slice(0, 40);
  };

  const appendActivity = (
    prev: AppDataState,
    entry: {
      action: ActivityAction;
      module: ActivityModule;
      entityLabel: string;
      summary: string;
      details?: string;
      targetSection?: NavSection;
      actor?: string;
    }
  ): ActivityLogEntry[] => {
    const nextEntry = createActivityEntry({
      ...entry,
      actor: entry.actor ?? prev.activeActor ?? 'Administrateur',
    });
    return [nextEntry, ...(prev.activityLogs ?? [])].slice(0, MAX_ACTIVITY_LOGS);
  };

  const handleChangeActiveActor = useCallback(
    (actor: string) => {
      const normalized = actor.trim() || 'Administrateur';
      setState((prev) => ({
        ...prev,
        activeActor: normalized,
      }));
      notify(`Opérateur actif : ${normalized}.`, 'info');
    },
    [setState, notify]
  );

  const handleRecordActivityExport = useCallback(
    (format: 'CSV' | 'JSON', count: number) => {
      setState((prev) => ({
        ...prev,
        activityLogs: appendActivity(prev, {
          action: 'export',
          module: 'settings',
          entityLabel: `Journal (${format})`,
          summary: `Export ${format} du journal d’activité`,
          details: `${count} entrée(s) exportée(s)`,
          targetSection: 'activity',
        }),
      }));
    },
    [setState]
  );

  const handleRequestClearActivityLogs = () => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    setConfirmState({
      title: 'Vider le journal d’activité ?',
      description:
        'Toutes les entrées historiques seront supprimées. Une nouvelle trace indiquera que le journal a été vidé.',
      confirmLabel: 'Vider le journal',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          activityLogs: [
            createActivityEntry({
              actor: prev.activeActor ?? 'Administrateur',
              action: 'system',
              module: 'system',
              entityLabel: 'Journal d’activité',
              summary: 'Journal d’activité purgé par l’opérateur',
              targetSection: 'activity',
            }),
          ],
        }));
        setConfirmState(null);
        notify('Journal d’activité vidé.', 'info');
      },
    });
  };

  const unifiedNotifications = useMemo(() => buildUnifiedNotifications(state), [state]);

  const handleMarkNotificationRead = useCallback(
    (item: UnifiedNotificationItem) => {
      setState((prev) => {
        if (item.source === 'alert') {
          const existing = prev.readAlertIds ?? [];
          if (existing.includes(item.id)) return prev;
          return { ...prev, readAlertIds: [...existing, item.id] };
        }
        return {
          ...prev,
          notifications: (prev.notifications ?? []).map((n) =>
            n.id === item.id ? { ...n, read: true } : n
          ),
        };
      });
    },
    [setState]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    const currentAlertIds = unifiedNotifications
      .filter((item) => item.source === 'alert')
      .map((item) => item.id);
    setState((prev) => ({
      ...prev,
      readAlertIds: Array.from(new Set([...(prev.readAlertIds ?? []), ...currentAlertIds])),
      notifications: (prev.notifications ?? []).map((n) => ({ ...n, read: true })),
      activityLogs: appendActivity(prev, {
        action: 'status',
        module: 'notifications',
        entityLabel: 'Notifications',
        summary: 'Toutes les notifications marquées comme lues',
        details: `${unifiedNotifications.filter((i) => !i.read).length} notification(s) traitée(s)`,
      }),
    }));
    notify('Toutes les notifications sont marquées comme lues.', 'info');
  }, [unifiedNotifications, setState, notify]);

  const handleDismissNotification = useCallback(
    (item: UnifiedNotificationItem) => {
      setState((prev) => {
        if (item.source === 'alert') {
          const existing = prev.dismissedAlertIds ?? [];
          if (existing.includes(item.id)) return prev;
          return { ...prev, dismissedAlertIds: [...existing, item.id] };
        }
        return {
          ...prev,
          notifications: (prev.notifications ?? []).filter((n) => n.id !== item.id),
        };
      });
    },
    [setState]
  );

  const handleClearReadNotifications = useCallback(() => {
    setState((prev) => {
      const removedCount = (prev.notifications ?? []).filter((n) => n.read).length;
      return {
        ...prev,
        notifications: (prev.notifications ?? []).filter((n) => !n.read),
        activityLogs: appendActivity(prev, {
          action: 'delete',
          module: 'notifications',
          entityLabel: 'Notifications lues',
          summary: 'Notifications lues effacées',
          details: `${removedCount} notification(s) retirée(s)`,
        }),
      };
    });
    notify('Notifications lues effacées.', 'info');
  }, [setState, notify]);

  const handleRestoreDismissedAlerts = useCallback(() => {
    setState((prev) => ({
      ...prev,
      dismissedAlertIds: [],
      activityLogs: appendActivity(prev, {
        action: 'system',
        module: 'notifications',
        entityLabel: 'Alertes masquées',
        summary: 'Alertes masquées restaurées',
        details: `${(prev.dismissedAlertIds ?? []).length} alerte(s) réactivée(s)`,
      }),
    }));
    notify('Alertes masquées restaurées.', 'info');
  }, [setState, notify]);

  // Staff CRUD
  const handleAddStaff = (member: StaffMember) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Ajout de collaborateurs réservé aux Administrateurs.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      staff: [member, ...prev.staff],
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'staff',
        entityLabel: member.fullName,
        summary: `Collaborateur ajouté : ${member.fullName}`,
        details: `${member.role} · Statut : ${member.status}`,
      }),
    }));
    notify(`Collaborateur « ${member.fullName} » ajouté.`, 'success');
  };

  const handleUpdateStaff = (member: StaffMember) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Modification du personnel réservée aux Administrateurs.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.id === member.id ? member : s)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'staff',
        entityLabel: member.fullName,
        summary: `Fiche collaborateur mise à jour : ${member.fullName}`,
        details: `${member.role} · Statut : ${member.status}`,
      }),
    }));
    notify(`Fiche de « ${member.fullName} » mise à jour.`, 'success');
  };

  const handleRequestDeleteStaff = (member: StaffMember) => {
    if (!canDeleteSensitiveRecord(currentUser.role, 'staff')) {
      notify('Suppression de collaborateurs réservée aux Administrateurs.', 'error');
      return;
    }
    setConfirmState({
      title: 'Supprimer ce collaborateur ?',
      description: `La fiche de « ${member.fullName} » sera définitivement supprimée. Les clients qui lui étaient assignés passeront en « Non assigné ».`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          staff: prev.staff.filter((s) => s.id !== member.id),
          clients: prev.clients.map((c) =>
            c.assignedStaffId === member.id ? { ...c, assignedStaffId: '' } : c
          ),
          events: prev.events.map((e) =>
            e.staffId === member.id ? { ...e, staffId: '' } : e
          ),
          projects: prev.projects.map((p) =>
            p.assignedStaffId === member.id ? { ...p, assignedStaffId: '' } : p
          ),
          tasks: prev.tasks.map((t) =>
            t.assigneeId === member.id ? { ...t, assigneeId: '' } : t
          ),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'staff',
            entityLabel: member.fullName,
            summary: `Collaborateur supprimé : ${member.fullName}`,
            details: member.role,
          }),
        }));
        setConfirmState(null);
        notify(`Collaborateur « ${member.fullName} » supprimé.`, 'info');
      },
    });
  };

  // Clients CRUD
  const handleAddClient = (client: Client) => {
    setState((prev) => ({
      ...prev,
      clients: [client, ...prev.clients],
      notifications: appendNotification(prev, {
        category: 'client',
        severity: 'info',
        title: `Nouveau client ajouté : ${client.companyName}`,
        description: `${client.contactName || 'Contact non renseigné'} · Budget ${formatCurrency(
          client.monthlyBudget,
          prev.settings.currency
        )}`,
        targetSection: 'clients',
      }),
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'clients',
        entityLabel: client.companyName,
        summary: `Client créé : ${client.companyName}`,
        details: `Budget mensuel : ${formatCurrency(client.monthlyBudget, prev.settings.currency)} · Statut : ${client.status}`,
      }),
    }));
    notify(`Client « ${client.companyName} » enregistré.`, 'success');
  };

  const handleUpdateClient = (client: Client) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === client.id ? client : c)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'clients',
        entityLabel: client.companyName,
        summary: `Fiche client mise à jour : ${client.companyName}`,
        details: `Budget mensuel : ${formatCurrency(client.monthlyBudget, prev.settings.currency)} · Statut : ${client.status}`,
      }),
    }));
    notify(`Client « ${client.companyName} » mis à jour.`, 'success');
  };

  const handleRequestDeleteClient = (client: Client) => {
    setConfirmState({
      title: 'Supprimer ce client ?',
      description: `Le dossier « ${client.companyName} » sera définitivement retiré de votre portefeuille et des statistiques.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          clients: prev.clients.filter((c) => c.id !== client.id),
          events: prev.events.map((e) =>
            e.clientId === client.id ? { ...e, clientId: '' } : e
          ),
          documents: prev.documents.map((d) =>
            d.clientId === client.id ? { ...d, clientId: '' } : d
          ),
          projects: prev.projects.map((p) =>
            p.clientId === client.id ? { ...p, clientId: '' } : p
          ),
          tasks: prev.tasks.map((t) =>
            t.clientId === client.id ? { ...t, clientId: '' } : t
          ),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'clients',
            entityLabel: client.companyName,
            summary: `Client supprimé : ${client.companyName}`,
            details: client.sector || client.contactName,
          }),
        }));
        setConfirmState(null);
        notify(`Client « ${client.companyName} » supprimé.`, 'info');
      },
    });
  };

  // Projects CRUD
  const handleAddProject = (project: Project) => {
    setState((prev) => ({
      ...prev,
      projects: [project, ...prev.projects],
      notifications: appendNotification(prev, {
        category: 'deadline',
        severity: 'info',
        title: `Nouveau projet : ${project.name}`,
        description: `Échéance prévue : ${project.endDate || 'Non définie'} · Budget ${formatCurrency(
          project.budget,
          prev.settings.currency
        )}`,
        targetSection: 'projects',
      }),
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'projects',
        entityLabel: project.name,
        summary: `Projet créé : ${project.name}`,
        details: `Budget : ${formatCurrency(project.budget, prev.settings.currency)} · Statut : ${project.status}`,
      }),
    }));
    notify(`Projet « ${project.name} » créé.`, 'success');
  };

  const handleUpdateProject = (project: Project) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === project.id ? project : p)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'projects',
        entityLabel: project.name,
        summary: `Projet mis à jour : ${project.name}`,
        details: `Avancement : ${project.progress}% · Statut : ${project.status}`,
      }),
    }));
    notify(`Projet « ${project.name} » mis à jour.`, 'success');
  };

  const handleRequestDeleteProject = (project: Project) => {
    if (!canDeleteSensitiveRecord(currentUser.role, 'projects')) {
      notify('Suppression de projets non autorisée pour votre rôle.', 'error');
      return;
    }
    setConfirmState({
      title: 'Supprimer ce projet ?',
      description: `Le projet « ${project.name} » et ses jalons seront définitivement supprimés.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          projects: prev.projects.filter((p) => p.id !== project.id),
          tasks: prev.tasks.map((t) =>
            t.projectId === project.id ? { ...t, projectId: '' } : t
          ),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'projects',
            entityLabel: project.name,
            summary: `Projet supprimé : ${project.name}`,
            details: `Budget : ${formatCurrency(project.budget, prev.settings.currency)}`,
          }),
        }));
        setConfirmState(null);
        notify(`Projet « ${project.name} » supprimé.`, 'info');
      },
    });
  };

  // Tasks CRUD
  const handleAddTask = (task: Task) => {
    setState((prev) => {
      const assigneeName = prev.staff.find((s) => s.id === task.assigneeId)?.fullName;
      return {
        ...prev,
        tasks: [task, ...prev.tasks],
        notifications: appendNotification(prev, {
          category: 'task',
          severity: task.priority === 'Urgente' ? 'high' : 'info',
          title: `Nouvelle tâche : ${task.title}`,
          description: `${
            assigneeName ? `Assignée à ${assigneeName}` : 'Non assignée'
          } · Priorité ${task.priority}`,
          targetSection: 'tasks',
        }),
        activityLogs: appendActivity(prev, {
          action: 'create',
          module: 'tasks',
          entityLabel: task.title,
          summary: `Tâche créée : ${task.title}`,
          details: `${assigneeName ? `Assignée à ${assigneeName}` : 'Non assignée'} · Priorité ${task.priority}`,
        }),
      };
    });
    notify(`Tâche « ${task.title} » ajoutée.`, 'success');
  };

  const handleUpdateTask = (task: Task) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === task.id ? task : t)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'tasks',
        entityLabel: task.title,
        summary: `Tâche mise à jour : ${task.title}`,
        details: `Statut : ${task.status} · Priorité ${task.priority}`,
      }),
    }));
    notify(`Tâche « ${task.title} » mise à jour.`, 'success');
  };

  const handleMoveTaskStatus = (taskId: string, status: TaskStatus) => {
    setState((prev) => {
      const existing = prev.tasks.find((t) => t.id === taskId);
      if (!existing || existing.status === status) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)),
        activityLogs: appendActivity(prev, {
          action: 'status',
          module: 'tasks',
          entityLabel: existing.title,
          summary: `Statut tâche modifié : ${existing.title}`,
          details: `${existing.status} → ${status}`,
        }),
      };
    });
    notify(`Tâche déplacée vers « ${status} ».`, 'info');
  };

  const handleRequestDeleteTask = (task: Task) => {
    setConfirmState({
      title: 'Supprimer cette tâche ?',
      description: `La tâche « ${task.title} » sera définitivement retirée du tableau.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== task.id),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'tasks',
            entityLabel: task.title,
            summary: `Tâche supprimée : ${task.title}`,
            details: `Priorité ${task.priority}`,
          }),
        }));
        setConfirmState(null);
        notify(`Tâche « ${task.title} » supprimée.`, 'info');
      },
    });
  };

  // Calendar Events CRUD
  const handleAddEvent = (event: CalendarEvent) => {
    setState((prev) => ({
      ...prev,
      events: [event, ...prev.events],
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'calendar',
        entityLabel: event.title,
        summary: `Événement planifié : ${event.title}`,
        details: `${event.type} · ${event.date}${event.startTime ? ` à ${event.startTime}` : ''}`,
      }),
    }));
    notify(`Événement « ${event.title} » ajouté au calendrier.`, 'success');
  };

  const handleUpdateEvent = (event: CalendarEvent) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === event.id ? event : e)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'calendar',
        entityLabel: event.title,
        summary: `Événement mis à jour : ${event.title}`,
        details: `${event.type} · ${event.date} · ${event.status}`,
      }),
    }));
    notify(`Événement « ${event.title} » mis à jour.`, 'success');
  };

  const handleToggleEventStatus = (event: CalendarEvent, nextStatus: EventStatus) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) =>
        e.id === event.id ? { ...e, status: nextStatus } : e
      ),
      activityLogs: appendActivity(prev, {
        action: 'status',
        module: 'calendar',
        entityLabel: event.title,
        summary: `Statut événement modifié : ${event.title}`,
        details: `${event.status} → ${nextStatus}`,
      }),
    }));
    notify(
      nextStatus === 'Terminé'
        ? `« ${event.title} » marqué comme terminé.`
        : `« ${event.title} » replanifié.`,
      'info'
    );
  };

  const handleRequestDeleteEvent = (event: CalendarEvent) => {
    setConfirmState({
      title: 'Supprimer cet événement ?',
      description: `« ${event.title} » sera définitivement retiré de votre calendrier.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          events: prev.events.filter((e) => e.id !== event.id),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'calendar',
            entityLabel: event.title,
            summary: `Événement supprimé : ${event.title}`,
            details: `${event.type} · ${event.date}`,
          }),
        }));
        setConfirmState(null);
        notify(`Événement « ${event.title} » supprimé.`, 'info');
      },
    });
  };

  // Quotes CRUD
  const handleAddQuote = (quote: Quote) => {
    setState((prev) => ({
      ...prev,
      quotes: [quote, ...prev.quotes],
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'quotes',
        entityLabel: quote.number,
        summary: `Devis créé : ${quote.number}`,
        details: `${quote.clientName} · Statut : ${quote.status}`,
      }),
    }));
    notify(`Devis « ${quote.number} » enregistré.`, 'success');
  };

  const handleUpdateQuote = (quote: Quote) => {
    setState((prev) => ({
      ...prev,
      quotes: prev.quotes.map((q) => (q.id === quote.id ? quote : q)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'quotes',
        entityLabel: quote.number,
        summary: `Devis mis à jour : ${quote.number}`,
        details: `${quote.clientName} · Statut : ${quote.status}`,
      }),
    }));
    notify(`Devis « ${quote.number} » mis à jour.`, 'success');
  };

  const handleDuplicateQuote = (quote: Quote) => {
    setState((prev) => {
      const nextNum = generateNextQuoteNumber(prev.quotes);
      const copy: Quote = {
        ...quote,
        id: generateId('quote'),
        number: nextNum,
        status: 'Brouillon',
        issueDate: getTodayIso(),
        items: quote.items.map((item) => ({ ...item, id: generateId('ql') })),
        createdAt: getTodayIso(),
      };
      notify(`Devis dupliqué sous « ${nextNum} ».`, 'success');
      return {
        ...prev,
        quotes: [copy, ...prev.quotes],
        activityLogs: appendActivity(prev, {
          action: 'duplicate',
          module: 'quotes',
          entityLabel: nextNum,
          summary: `Devis dupliqué : ${quote.number} → ${nextNum}`,
          details: quote.clientName,
        }),
      };
    });
  };

  const handleUpdateQuoteStatus = (quoteId: string, status: QuoteStatus) => {
    setState((prev) => {
      const target = prev.quotes.find((q) => q.id === quoteId);
      if (!target || target.status === status) return prev;
      return {
        ...prev,
        quotes: prev.quotes.map((q) => (q.id === quoteId ? { ...q, status } : q)),
        activityLogs: appendActivity(prev, {
          action: 'status',
          module: 'quotes',
          entityLabel: target.number,
          summary: `Statut devis modifié : ${target.number}`,
          details: `${target.status} → ${status} · ${target.clientName}`,
        }),
      };
    });
    notify(`Statut du devis mis à jour : ${status}.`, 'info');
  };

  const handleRequestDeleteQuote = (quote: Quote) => {
    setConfirmState({
      title: 'Supprimer ce devis ?',
      description: `Le devis « ${quote.number} » pour « ${quote.clientName} » sera définitivement supprimé.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          quotes: prev.quotes.filter((q) => q.id !== quote.id),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'quotes',
            entityLabel: quote.number,
            summary: `Devis supprimé : ${quote.number}`,
            details: quote.clientName,
          }),
        }));
        setConfirmState(null);
        notify(`Devis « ${quote.number} » supprimé.`, 'info');
      },
    });
  };

  // Invoices CRUD
  const handleAddInvoice = (invoice: Invoice) => {
    setState((prev) => ({
      ...prev,
      invoices: [invoice, ...prev.invoices],
      notifications: appendNotification(prev, {
        category: 'invoice',
        severity: 'info',
        title: `Nouvelle facture : ${invoice.number}`,
        description: `${invoice.clientName} · Statut : ${invoice.status}`,
        targetSection: 'invoices',
      }),
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'invoices',
        entityLabel: invoice.number,
        summary: `Facture créée : ${invoice.number}`,
        details: `${invoice.clientName} · Statut : ${invoice.status}`,
      }),
    }));
    notify(`Facture « ${invoice.number} » enregistrée.`, 'success');
  };

  const handleUpdateInvoice = (invoice: Invoice) => {
    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) => (i.id === invoice.id ? invoice : i)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'invoices',
        entityLabel: invoice.number,
        summary: `Facture mise à jour : ${invoice.number}`,
        details: `${invoice.clientName} · Statut : ${invoice.status}`,
      }),
    }));
    notify(`Facture « ${invoice.number} » mise à jour.`, 'success');
  };

  const handleDuplicateInvoice = (invoice: Invoice) => {
    setState((prev) => {
      const nextNum = generateNextInvoiceNumber(prev.invoices);
      const today = getTodayIso();
      const copy: Invoice = {
        ...invoice,
        id: generateId('inv'),
        number: nextNum,
        status: 'Brouillon',
        issueDate: today,
        dueDate: addDaysToIso(today, 30),
        paidDate: '',
        items: invoice.items.map((item) => ({ ...item, id: generateId('il') })),
        createdAt: today,
      };
      notify(`Facture dupliquée sous « ${nextNum} ».`, 'success');
      return {
        ...prev,
        invoices: [copy, ...prev.invoices],
        activityLogs: appendActivity(prev, {
          action: 'duplicate',
          module: 'invoices',
          entityLabel: nextNum,
          summary: `Facture dupliquée : ${invoice.number} → ${nextNum}`,
          details: invoice.clientName,
        }),
      };
    });
  };

  const handleUpdateInvoiceStatus = (invoiceId: string, status: InvoiceStatus) => {
    setState((prev) => {
      const target = prev.invoices.find((i) => i.id === invoiceId);
      if (!target) return prev;
      const today = getTodayIso();
      let nextPayments = prev.payments;
      let autoSettledAmount = 0;

      // If marked Payée directly and balance remains, auto-record the settlement payment
      if (status === 'Payée') {
        const bal = getInvoiceBalance(target, prev.payments);
        if (bal.remainingAmount > 0.01) {
          autoSettledAmount = bal.remainingAmount;
          const settlement: Payment = {
            id: generateId('pay'),
            invoiceId: target.id,
            invoiceNumber: target.number,
            clientId: target.clientId,
            clientName: target.clientName,
            amount: bal.remainingAmount,
            date: today,
            method: target.paymentMethod,
            reference: `SOLDE-${target.number}`,
            notes: 'Règlement complet enregistré depuis Facturation.',
            createdAt: today,
          };
          nextPayments = [settlement, ...prev.payments];
        }
      }

      return {
        ...prev,
        payments: nextPayments,
        invoices: prev.invoices.map((inv) => {
          if (inv.id !== invoiceId) return inv;
          return {
            ...inv,
            status,
            paidDate: status === 'Payée' ? inv.paidDate || today : '',
          };
        }),
        activityLogs: appendActivity(prev, {
          action: 'status',
          module: 'invoices',
          entityLabel: target.number,
          summary: `Statut facture modifié : ${target.number}`,
          details: `${target.status} → ${status}${
            autoSettledAmount > 0
              ? ` · Solde auto-encaissé : ${formatCurrency(autoSettledAmount, prev.settings.currency)}`
              : ''
          }`,
        }),
      };
    });
    notify(`Statut de la facture mis à jour : ${status}.`, 'info');
  };

  const handleRequestDeleteInvoice = (invoice: Invoice) => {
    setConfirmState({
      title: 'Supprimer cette facture ?',
      description: `La facture « ${invoice.number} » pour « ${invoice.clientName} » et ses paiements associés seront définitivement supprimés.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          invoices: prev.invoices.filter((i) => i.id !== invoice.id),
          payments: prev.payments.filter((p) => p.invoiceId !== invoice.id),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'invoices',
            entityLabel: invoice.number,
            summary: `Facture supprimée : ${invoice.number}`,
            details: invoice.clientName,
          }),
        }));
        setConfirmState(null);
        notify(`Facture « ${invoice.number} » supprimée.`, 'info');
      },
    });
  };

  // Payments CRUD (automatically reconciles linked invoice status & paidDate)
  const handleAddPayment = (payment: Payment) => {
    setState((prev) => {
      const nextPayments = [payment, ...prev.payments];
      const nextInvoices = prev.invoices.map((inv) =>
        inv.id === payment.invoiceId ? reconcileInvoiceFromPayments(inv, nextPayments) : inv
      );
      return {
        ...prev,
        payments: nextPayments,
        invoices: nextInvoices,
        notifications: appendNotification(prev, {
          category: 'invoice',
          severity: 'info',
          title: `Paiement encaissé : ${payment.invoiceNumber}`,
          description: `${formatCurrency(payment.amount, prev.settings.currency)} reçu de ${
            payment.clientName
          }`,
          targetSection: 'payments',
        }),
        activityLogs: appendActivity(prev, {
          action: 'create',
          module: 'payments',
          entityLabel: payment.invoiceNumber,
          summary: `Paiement enregistré sur ${payment.invoiceNumber}`,
          details: `${formatCurrency(payment.amount, prev.settings.currency)} · ${payment.clientName} · ${payment.method}`,
        }),
      };
    });
    notify(`Paiement enregistré pour « ${payment.invoiceNumber} ».`, 'success');
  };

  const handleUpdatePayment = (payment: Payment) => {
    setState((prev) => {
      const previous = prev.payments.find((p) => p.id === payment.id);
      const nextPayments = prev.payments.map((p) => (p.id === payment.id ? payment : p));
      const touchedIds = new Set<string>([payment.invoiceId]);
      if (previous?.invoiceId) touchedIds.add(previous.invoiceId);

      const nextInvoices = prev.invoices.map((inv) =>
        touchedIds.has(inv.id) ? reconcileInvoiceFromPayments(inv, nextPayments) : inv
      );
      return {
        ...prev,
        payments: nextPayments,
        invoices: nextInvoices,
        activityLogs: appendActivity(prev, {
          action: 'update',
          module: 'payments',
          entityLabel: payment.invoiceNumber,
          summary: `Paiement modifié sur ${payment.invoiceNumber}`,
          details: `${formatCurrency(payment.amount, prev.settings.currency)} · ${payment.clientName}`,
        }),
      };
    });
    notify(`Paiement mis à jour.`, 'success');
  };

  const handleRequestDeletePayment = (payment: Payment) => {
    setConfirmState({
      title: 'Supprimer ce paiement ?',
      description: `Ce règlement pour la facture « ${payment.invoiceNumber} » sera supprimé et le solde restant sera recalculé automatiquement.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => {
          const nextPayments = prev.payments.filter((p) => p.id !== payment.id);
          const nextInvoices = prev.invoices.map((inv) =>
            inv.id === payment.invoiceId ? reconcileInvoiceFromPayments(inv, nextPayments) : inv
          );
          return {
            ...prev,
            payments: nextPayments,
            invoices: nextInvoices,
            activityLogs: appendActivity(prev, {
              action: 'delete',
              module: 'payments',
              entityLabel: payment.invoiceNumber,
              summary: `Paiement supprimé sur ${payment.invoiceNumber}`,
              details: `${formatCurrency(payment.amount, prev.settings.currency)} · ${payment.clientName}`,
            }),
          };
        });
        setConfirmState(null);
        notify(`Paiement supprimé et solde mis à jour.`, 'info');
      },
    });
  };

  // Financial Transactions CRUD
  const handleAddTransaction = (tx: FinancialTransaction) => {
    setState((prev) => ({
      ...prev,
      transactions: [tx, ...prev.transactions],
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'finance',
        entityLabel: tx.title,
        summary: `${tx.type} enregistré : ${tx.title}`,
        details: `${formatCurrency(tx.amount, prev.settings.currency)} · ${tx.category}`,
      }),
    }));
    notify(
      `${tx.type === 'Revenu' ? 'Revenu' : 'Dépense'} « ${tx.title} » enregistré.`,
      'success'
    );
  };

  const handleUpdateTransaction = (tx: FinancialTransaction) => {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.id === tx.id ? tx : t)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'finance',
        entityLabel: tx.title,
        summary: `Écriture financière mise à jour : ${tx.title}`,
        details: `${tx.type} · ${formatCurrency(tx.amount, prev.settings.currency)}`,
      }),
    }));
    notify(`Opération « ${tx.title} » mise à jour.`, 'success');
  };

  const handleRequestDeleteTransaction = (tx: FinancialTransaction) => {
    setConfirmState({
      title: 'Supprimer cette opération ?',
      description: `L’écriture « ${tx.title} » sera définitivement supprimée du journal financier et des graphiques.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          transactions: prev.transactions.filter((t) => t.id !== tx.id),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'finance',
            entityLabel: tx.title,
            summary: `Écriture financière supprimée : ${tx.title}`,
            details: `${tx.type} · ${formatCurrency(tx.amount, prev.settings.currency)}`,
          }),
        }));
        setConfirmState(null);
        notify(`Opération « ${tx.title} » supprimée.`, 'info');
      },
    });
  };

  // Documents CRUD (with IndexedDB binary cleanup)
  const handleAddDocument = (doc: StoredDocument) => {
    setState((prev) => ({
      ...prev,
      documents: [doc, ...prev.documents],
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'documents',
        entityLabel: doc.title,
        summary: `Document ajouté : ${doc.title}`,
        details: `${doc.category}${doc.clientName ? ` · ${doc.clientName}` : ''}`,
      }),
    }));
    notify(`Document « ${doc.title} » ajouté au stockage.`, 'success');
  };

  const handleUpdateDocument = (doc: StoredDocument) => {
    setState((prev) => ({
      ...prev,
      documents: prev.documents.map((d) => (d.id === doc.id ? doc : d)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'documents',
        entityLabel: doc.title,
        summary: `Document mis à jour : ${doc.title}`,
        details: doc.category,
      }),
    }));
    notify(`Document « ${doc.title} » mis à jour.`, 'success');
  };

  const handleRequestDeleteDocument = (doc: StoredDocument) => {
    if (!canDeleteSensitiveRecord(currentUser.role, 'documents')) {
      notify('Suppression de documents non autorisée pour votre rôle.', 'error');
      return;
    }
    setConfirmState({
      title: 'Supprimer ce document ?',
      description: `« ${doc.title} » et sa pièce jointe locale seront définitivement retirés de votre espace de stockage.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        if (doc.hasFileContent) {
          void deleteFileBlob(doc.id);
        }
        setState((prev) => ({
          ...prev,
          documents: prev.documents.filter((d) => d.id !== doc.id),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'documents',
            entityLabel: doc.title,
            summary: `Document supprimé : ${doc.title}`,
            details: doc.category,
          }),
        }));
        setConfirmState(null);
        notify(`Document « ${doc.title} » supprimé.`, 'info');
      },
    });
  };

  const handleConvertQuoteToInvoice = (quote: Quote) => {
    const today = getTodayIso();
    setState((prev) => {
      const nextNum = generateNextInvoiceNumber(prev.invoices);
      const invoice: Invoice = {
        id: generateId('inv'),
        number: nextNum,
        quoteId: quote.id,
        quoteNumber: quote.number,
        clientId: quote.clientId,
        clientName: quote.clientName,
        clientContact: quote.clientContact,
        clientEmail: quote.clientEmail,
        clientAddress: quote.clientAddress,
        issueDate: today,
        dueDate: addDaysToIso(today, 30),
        paidDate: '',
        paymentMethod: 'Virement bancaire',
        discountRate: quote.discountRate,
        taxRate: quote.taxRate,
        status: 'Émise',
        notes: 'Paiement sous 30 jours à réception de facture.',
        items: quote.items.map((item) => ({ ...item, id: generateId('il') })),
        createdAt: today,
      };
      notify(`Devis ${quote.number} converti en facture ${nextNum}.`, 'success');
      return {
        ...prev,
        quotes: prev.quotes.map((q) => (q.id === quote.id ? { ...q, status: 'Accepté' } : q)),
        invoices: [invoice, ...prev.invoices],
        notifications: appendNotification(prev, {
          category: 'invoice',
          severity: 'info',
          title: `Nouvelle facture : ${nextNum}`,
          description: `Convertie depuis le devis ${quote.number} · ${quote.clientName}`,
          targetSection: 'invoices',
        }),
        activityLogs: appendActivity(prev, {
          action: 'convert',
          module: 'quotes',
          entityLabel: `${quote.number} → ${nextNum}`,
          summary: `Devis ${quote.number} converti en facture ${nextNum}`,
          details: quote.clientName,
          targetSection: 'invoices',
        }),
      };
    });
    setActiveSection('invoices');
  };

  // Packs CRUD
  const handleAddPack = (pack: Pack) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Création de packs réservée aux Administrateurs.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      packs: [...prev.packs, pack],
      activityLogs: appendActivity(prev, {
        action: 'create',
        module: 'packs',
        entityLabel: pack.shortLabel,
        summary: `Pack créé : ${pack.name}`,
        details: `${formatCurrency(pack.price, prev.settings.currency)} · ${pack.billingType}`,
      }),
    }));
    notify(`Pack « ${pack.name} » créé.`, 'success');
  };

  const handleUpdatePack = (pack: Pack) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Modification des packs réservée aux Administrateurs.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      packs: prev.packs.map((p) => (p.id === pack.id ? pack : p)),
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'packs',
        entityLabel: pack.shortLabel,
        summary: `Pack mis à jour : ${pack.name}`,
        details: `${formatCurrency(pack.price, prev.settings.currency)} · ${pack.billingType}`,
      }),
    }));
    notify(`Pack « ${pack.shortLabel} » mis à jour.`, 'success');
  };

  const handleRequestDeletePack = (pack: Pack) => {
    if (!canDeleteSensitiveRecord(currentUser.role, 'packs')) {
      notify('Suppression de packs réservée aux Administrateurs.', 'error');
      return;
    }
    setConfirmState({
      title: 'Supprimer ce pack ?',
      description: `L’offre « ${pack.name} » sera supprimée et retirée des fiches clients associées.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          packs: prev.packs.filter((p) => p.id !== pack.id),
          clients: prev.clients.map((c) => ({
            ...c,
            packIds: c.packIds.filter((pid) => pid !== pack.id),
          })),
          projects: prev.projects.map((p) =>
            p.packId === pack.id ? { ...p, packId: '' } : p
          ),
          activityLogs: appendActivity(prev, {
            action: 'delete',
            module: 'packs',
            entityLabel: pack.shortLabel,
            summary: `Pack supprimé : ${pack.name}`,
          }),
        }));
        setConfirmState(null);
        notify(`Pack « ${pack.shortLabel} » supprimé.`, 'info');
      },
    });
  };

  // Navigation shortcut from Packs / Dashboard charts
  const handleFilterClientsByPack = (packId: string) => {
    if (!hasSectionAccess(currentUser.role, 'clients')) {
      notify(`Accès au module Clients restreint pour le rôle ${currentUser.role}.`, 'error');
      return;
    }
    setClientsPackFilter(packId);
    setActiveSection('clients');
  };

  // Settings & Data Management
  const handleSaveSettings = (nextSettings: CompanySettings) => {
    setState((prev) => ({
      ...prev,
      settings: nextSettings,
      activityLogs: appendActivity(prev, {
        action: 'update',
        module: 'settings',
        entityLabel: nextSettings.companyName,
        summary: 'Paramètres de l’entreprise enregistrés',
        details: `Devise : ${nextSettings.currency} · Objectif : ${formatCurrency(
          nextSettings.monthlyTarget,
          nextSettings.currency
        )}`,
      }),
    }));
    notify('Paramètres enregistrés.', 'success');
  };

  const handleImportState = (nextState: AppDataState) => {
    setState((prev) => ({
      ...nextState,
      activityLogs: appendActivity(nextState, {
        actor: prev.activeActor ?? 'Administrateur',
        action: 'import',
        module: 'settings',
        entityLabel: 'Sauvegarde JSON',
        summary: 'Sauvegarde JSON importée',
        details: `${nextState.clients.length} client(s), ${nextState.projects.length} projet(s), ${nextState.invoices.length} facture(s)`,
      }),
    }));
  };

  const handleLoadDemo = () => {
    setState((prev) => ({
      ...prev,
      packs: prev.packs.length >= 4 ? prev.packs : DEFAULT_PACKS,
      staff: SAMPLE_STAFF,
      clients: SAMPLE_CLIENTS,
      events: SAMPLE_EVENTS,
      quotes: SAMPLE_QUOTES,
      invoices: SAMPLE_INVOICES,
      payments: SAMPLE_PAYMENTS,
      transactions: SAMPLE_TRANSACTIONS,
      documents: SAMPLE_DOCUMENTS,
      projects: SAMPLE_PROJECTS,
      tasks: SAMPLE_TASKS,
      hasDemoSeeded: true,
      activityLogs: appendActivity(prev, {
        action: 'system',
        module: 'system',
        entityLabel: 'Données d’exemple',
        summary: 'Jeu de données d’exemple chargé',
        details: `${SAMPLE_CLIENTS.length} clients, ${SAMPLE_PROJECTS.length} projets, ${SAMPLE_TASKS.length} tâches`,
      }),
    }));
    notify('Jeu d’exemples chargé avec succès.', 'success');
  };

  const handleSwitchUser = useCallback(
    (target: AppUser) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const list = prev.users && prev.users.length > 0 ? prev.users : DEFAULT_USERS;
        const nextUsers = list.map((u) =>
          u.id === target.id ? { ...u, lastActiveAt: nowIso } : u
        );
        return {
          ...prev,
          users: nextUsers,
          currentUserId: target.id,
          activeActor: target.fullName,
          activityLogs: [
            createActivityEntry({
              actor: target.fullName,
              action: 'system',
              module: 'system',
              entityLabel: target.role,
              summary: `Session ouverte par ${target.fullName} (${target.role})`,
            }),
            ...(prev.activityLogs ?? []),
          ].slice(0, MAX_ACTIVITY_LOGS),
        };
      });

      if (!hasSectionAccess(target.role, activeSection)) {
        setActiveSection('dashboard');
        notify(
          `Connecté en tant que ${target.fullName} (${target.role}). Redirection vers le tableau de bord.`,
          'info'
        );
      } else {
        notify(`Connecté en tant que ${target.fullName} (${target.role}).`, 'success');
      }
    },
    [setState, activeSection, notify]
  );

  const handleAddUser = (user: AppUser) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      users: [...(prev.users ?? DEFAULT_USERS), user],
      activityLogs: [
        createActivityEntry({
          actor: currentUser.fullName,
          action: 'create',
          module: 'settings',
          entityLabel: user.fullName,
          summary: `Compte utilisateur créé : ${user.fullName}`,
          details: `Rôle : ${user.role} · ${user.email}`,
          targetSection: 'users',
        }),
        ...(prev.activityLogs ?? []),
      ].slice(0, MAX_ACTIVITY_LOGS),
    }));
    notify(`Utilisateur « ${user.fullName} » créé.`, 'success');
  };

  const handleUpdateUser = (user: AppUser) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    setState((prev) => {
      const list = prev.users ?? DEFAULT_USERS;
      const previous = list.find((u) => u.id === user.id);
      const nextUsers = list.map((u) => (u.id === user.id ? user : u));
      return {
        ...prev,
        users: nextUsers,
        activeActor: prev.currentUserId === user.id ? user.fullName : prev.activeActor,
        activityLogs: [
          createActivityEntry({
            actor: currentUser.fullName,
            action: 'update',
            module: 'settings',
            entityLabel: user.fullName,
            summary: `Compte utilisateur modifié : ${user.fullName}`,
            details:
              previous && previous.role !== user.role
                ? `Rôle : ${previous.role} → ${user.role} · Statut : ${user.status}`
                : `Rôle : ${user.role} · Statut : ${user.status}`,
            targetSection: 'users',
          }),
          ...(prev.activityLogs ?? []),
        ].slice(0, MAX_ACTIVITY_LOGS),
      };
    });
    notify(`Compte « ${user.fullName} » mis à jour.`, 'success');
  };

  const handleRequestDeleteUser = (user: AppUser) => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    const activeAdmins = users.filter((u) => u.role === 'Administrateur' && u.status === 'Actif');
    if (user.role === 'Administrateur' && user.status === 'Actif' && activeAdmins.length <= 1) {
      notify('Impossible de supprimer le dernier Administrateur actif.', 'error');
      return;
    }
    if (user.id === currentUser.id) {
      notify('Changez d’abord de session avant de supprimer votre compte actif.', 'error');
      return;
    }
    setConfirmState({
      title: 'Supprimer ce compte utilisateur ?',
      description: `Le compte de « ${user.fullName} » (${user.role}) sera définitivement supprimé.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        setState((prev) => ({
          ...prev,
          users: (prev.users ?? DEFAULT_USERS).filter((u) => u.id !== user.id),
          activityLogs: [
            createActivityEntry({
              actor: currentUser.fullName,
              action: 'delete',
              module: 'settings',
              entityLabel: user.fullName,
              summary: `Compte utilisateur supprimé : ${user.fullName}`,
              details: `Rôle : ${user.role}`,
              targetSection: 'users',
            }),
            ...(prev.activityLogs ?? []),
          ].slice(0, MAX_ACTIVITY_LOGS),
        }));
        setConfirmState(null);
        notify(`Utilisateur « ${user.fullName} » supprimé.`, 'info');
      },
    });
  };

  const handleClearRecordsConfirmed = () => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    void clearAllFileBlobs();
    setState((prev) => ({
      ...prev,
      staff: [],
      clients: [],
      events: [],
      quotes: [],
      invoices: [],
      payments: [],
      transactions: [],
      documents: [],
      projects: [],
      tasks: [],
      assistantMessages: [],
      latestAudit: null,
      notifications: [],
      readAlertIds: [],
      dismissedAlertIds: [],
      hasDemoSeeded: false,
      activityLogs: appendActivity(prev, {
        action: 'system',
        module: 'system',
        entityLabel: 'Données opérationnelles',
        summary: 'Toutes les données opérationnelles ont été vidées',
        details: 'Les 4 packs de services ont été conservés.',
      }),
    }));
    setConfirmState(null);
    notify('Données opérationnelles vidées. Vos 4 packs sont conservés.', 'info');
  };

  const handleRequestClearRecords = () => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    setConfirmState({
      title: 'Vider toutes les données saisies ?',
      description:
        'Toutes les fiches du personnel, des clients, des projets, des tâches, des événements, des devis, des factures, des paiements, des écritures financières et des documents stockés seront effacées. Vos 4 packs restent intacts.',
      confirmLabel: 'Vider maintenant',
      onConfirm: handleClearRecordsConfirmed,
    });
  };

  const handleRequestFullReset = () => {
    if (!canManageUsers(currentUser.role)) {
      notify('Action réservée aux Administrateurs.', 'error');
      return;
    }
    setConfirmState({
      title: 'Réinitialiser l’application ?',
      description:
        'Cette action restaure les 4 packs officiels, les paramètres par défaut et les données d’exemple initiales.',
      confirmLabel: 'Réinitialiser',
      onConfirm: () => {
        void clearAllFileBlobs();
        setState({
          ...INITIAL_STATE,
          packs: DEFAULT_PACKS,
          settings: DEFAULT_SETTINGS,
          users: DEFAULT_USERS,
          currentUserId: DEFAULT_USERS[0].id,
          activeActor: DEFAULT_USERS[0].fullName,
          activityLogs: [
            createActivityEntry({
              actor: DEFAULT_USERS[0].fullName,
              action: 'system',
              module: 'system',
              entityLabel: 'Réinitialisation complète',
              summary: 'Application réinitialisée aux valeurs par défaut',
            }),
          ],
        });
        setConfirmState(null);
        notify('Application réinitialisée.', 'info');
      },
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelect={handleSelectSection}
        companyName={state.settings.companyName}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        allowedSections={allowedSections}
        activeRole={currentUser.role}
        counts={{
          staff: state.staff.length,
          clients: state.clients.length,
          projects: state.projects.length,
          tasks: state.tasks.filter((t) => t.status !== 'Terminée').length,
          events: state.events.filter((e) => e.status === 'Planifié').length,
          quotes: state.quotes.length,
          invoices: state.invoices.length,
          payments: state.payments.length,
          transactions: state.transactions.length,
          documents: state.documents.length,
          packs: state.packs.length,
          activity: (state.activityLogs ?? []).length,
          users: users.length,
        }}
      />

      <div className="lg:pl-64 flex min-h-screen flex-col">
        <TopBar
          activeSection={activeSection}
          companyName={state.settings.companyName}
          darkMode={state.settings.darkMode}
          onToggleTheme={toggleTheme}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          notificationSlot={
            <NotificationCenter
              items={unifiedNotifications.filter((item) =>
                hasSectionAccess(currentUser.role, item.targetSection)
              )}
              dismissedAlertsCount={(state.dismissedAlertIds ?? []).length}
              onNavigate={handleSelectSection}
              onMarkRead={handleMarkNotificationRead}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onDismiss={handleDismissNotification}
              onClearReadEvents={handleClearReadNotifications}
              onRestoreAlerts={handleRestoreDismissedAlerts}
            />
          }
          userSlot={
            <UserSwitcher
              users={users}
              currentUser={currentUser}
              onSwitchUser={handleSwitchUser}
              onNavigate={handleSelectSection}
            />
          }
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-[1440px]">
            {activeSection === 'dashboard' && (
              <DashboardView
                packs={state.packs}
                staff={state.staff}
                clients={state.clients}
                events={state.events}
                settings={state.settings}
                hasDemoSeeded={state.hasDemoSeeded}
                onNavigate={handleSelectSection}
                onClearDemoData={handleRequestClearRecords}
                onLoadDemoData={handleLoadDemo}
                onFilterClientsByPack={handleFilterClientsByPack}
              />
            )}

            {activeSection === 'staff' && hasSectionAccess(currentUser.role, 'staff') && (
              <StaffView
                staff={state.staff}
                packs={state.packs}
                settings={state.settings}
                onAdd={handleAddStaff}
                onUpdate={handleUpdateStaff}
                onRequestDelete={handleRequestDeleteStaff}
                onNotify={notify}
              />
            )}

            {activeSection === 'clients' && hasSectionAccess(currentUser.role, 'clients') && (
              <ClientsView
                clients={state.clients}
                packs={state.packs}
                staff={state.staff}
                settings={state.settings}
                initialPackFilter={clientsPackFilter}
                onConsumePackFilter={() => setClientsPackFilter('all')}
                onAdd={handleAddClient}
                onUpdate={handleUpdateClient}
                onRequestDelete={handleRequestDeleteClient}
                onNotify={notify}
              />
            )}

            {activeSection === 'projects' && (
              <ProjectsView
                projects={state.projects}
                clients={state.clients}
                packs={state.packs}
                staff={state.staff}
                settings={state.settings}
                onAdd={handleAddProject}
                onUpdate={handleUpdateProject}
                onRequestDelete={handleRequestDeleteProject}
                onNotify={notify}
              />
            )}

            {activeSection === 'tasks' && (
              <TasksView
                tasks={state.tasks}
                staff={state.staff}
                projects={state.projects}
                clients={state.clients}
                onAdd={handleAddTask}
                onUpdate={handleUpdateTask}
                onMoveStatus={handleMoveTaskStatus}
                onRequestDelete={handleRequestDeleteTask}
                onNotify={notify}
              />
            )}

            {activeSection === 'calendar' && (
              <CalendarView
                events={state.events}
                clients={state.clients}
                staff={state.staff}
                onAdd={handleAddEvent}
                onUpdate={handleUpdateEvent}
                onToggleStatus={handleToggleEventStatus}
                onRequestDelete={handleRequestDeleteEvent}
                onNotify={notify}
              />
            )}

            {activeSection === 'quotes' && hasSectionAccess(currentUser.role, 'quotes') && (
              <QuotesView
                quotes={state.quotes}
                clients={state.clients}
                packs={state.packs}
                settings={state.settings}
                onAdd={handleAddQuote}
                onUpdate={handleUpdateQuote}
                onDuplicate={handleDuplicateQuote}
                onUpdateStatus={handleUpdateQuoteStatus}
                onConvertToInvoice={handleConvertQuoteToInvoice}
                onRequestDelete={handleRequestDeleteQuote}
                onNotify={notify}
              />
            )}

            {activeSection === 'invoices' && hasSectionAccess(currentUser.role, 'invoices') && (
              <InvoicesView
                invoices={state.invoices}
                clients={state.clients}
                packs={state.packs}
                quotes={state.quotes}
                payments={state.payments}
                settings={state.settings}
                onAdd={handleAddInvoice}
                onUpdate={handleUpdateInvoice}
                onDuplicate={handleDuplicateInvoice}
                onUpdateStatus={handleUpdateInvoiceStatus}
                onRequestDelete={handleRequestDeleteInvoice}
                onNotify={notify}
              />
            )}

            {activeSection === 'payments' && hasSectionAccess(currentUser.role, 'payments') && (
              <PaymentsView
                payments={state.payments}
                invoices={state.invoices}
                settings={state.settings}
                onAdd={handleAddPayment}
                onUpdate={handleUpdatePayment}
                onRequestDelete={handleRequestDeletePayment}
                onNotify={notify}
              />
            )}

            {activeSection === 'finance' && hasSectionAccess(currentUser.role, 'finance') && (
              <FinanceView
                transactions={state.transactions}
                payments={state.payments}
                staff={state.staff}
                settings={state.settings}
                onAdd={handleAddTransaction}
                onUpdate={handleUpdateTransaction}
                onRequestDelete={handleRequestDeleteTransaction}
                onNavigate={handleSelectSection}
                onNotify={notify}
              />
            )}

            {activeSection === 'documents' && hasSectionAccess(currentUser.role, 'documents') && (
              <DocumentsView
                documents={state.documents}
                clients={state.clients}
                quotes={state.quotes}
                invoices={state.invoices}
                settings={state.settings}
                onAdd={handleAddDocument}
                onUpdate={handleUpdateDocument}
                onRequestDelete={handleRequestDeleteDocument}
                onNavigate={handleSelectSection}
                onNotify={notify}
              />
            )}

            {activeSection === 'packs' && hasSectionAccess(currentUser.role, 'packs') && (
              <PacksView
                packs={state.packs}
                clients={state.clients}
                settings={state.settings}
                onAdd={handleAddPack}
                onUpdate={handleUpdatePack}
                onRequestDelete={handleRequestDeletePack}
                onViewPackClients={handleFilterClientsByPack}
              />
            )}

            {activeSection === 'reports' && hasSectionAccess(currentUser.role, 'reports') && (
              <ReportsView
                packs={state.packs}
                staff={state.staff}
                clients={state.clients}
                settings={state.settings}
                onNotify={notify}
              />
            )}

            {activeSection === 'assistant' && hasSectionAccess(currentUser.role, 'assistant') && (
              <AssistantView
                state={state}
                messages={state.assistantMessages ?? []}
                latestAudit={state.latestAudit ?? null}
                onUpdateMessages={(next: AssistantMessage[]) =>
                  setState((prev) => ({ ...prev, assistantMessages: next }))
                }
                onUpdateAudit={(audit: BusinessAuditResult | null) =>
                  setState((prev) => ({
                    ...prev,
                    latestAudit: audit,
                    activityLogs: audit
                      ? appendActivity(prev, {
                          action: 'create',
                          module: 'assistant',
                          entityLabel: `Audit (${audit.healthScore}/100)`,
                          summary: `Diagnostic IA exécutif généré`,
                          details: `Score de santé : ${audit.healthScore}/100 (${audit.healthLabel})`,
                        })
                      : prev.activityLogs,
                  }))
                }
                onClearConversation={() => {
                  setConfirmState({
                    title: 'Effacer la conversation IA ?',
                    description:
                      'Tout l’historique des échanges avec l’assistant sera supprimé. Votre dernier diagnostic exécutif restera conservé.',
                    confirmLabel: 'Effacer',
                    onConfirm: () => {
                      setState((prev) => ({
                        ...prev,
                        assistantMessages: [],
                        activityLogs: appendActivity(prev, {
                          action: 'delete',
                          module: 'assistant',
                          entityLabel: 'Conversation IA',
                          summary: 'Historique de conversation IA effacé',
                        }),
                      }));
                      setConfirmState(null);
                      notify('Historique de conversation effacé.', 'info');
                    },
                  });
                }}
                onNotify={notify}
              />
            )}

            {!hasSectionAccess(currentUser.role, activeSection) && (
              <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
                <Lock className="mx-auto h-8 w-8 text-amber-600 dark:text-amber-400" />
                <h2 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Accès restreint
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Votre rôle actuel ({currentUser.role}) ne dispose pas des droits nécessaires pour consulter ce module.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSection('dashboard')}
                  className="mt-5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  Retour au tableau de bord
                </button>
              </div>
            )}

            {activeSection === 'activity' && hasSectionAccess(currentUser.role, 'activity') && (
              <ActivityView
                logs={state.activityLogs ?? []}
                staff={state.staff}
                activeActor={currentUser.fullName}
                onChangeActiveActor={handleChangeActiveActor}
                onNavigate={handleSelectSection}
                onRequestClearLogs={handleRequestClearActivityLogs}
                canClearLogs={canManageUsers(currentUser.role)}
                onRecordExport={handleRecordActivityExport}
                onNotify={notify}
              />
            )}

            {activeSection === 'users' && hasSectionAccess(currentUser.role, 'users') && (
              <UsersView
                users={users}
                staff={state.staff}
                currentUserId={currentUser.id}
                onAddUser={handleAddUser}
                onUpdateUser={handleUpdateUser}
                onRequestDeleteUser={handleRequestDeleteUser}
                onSwitchUser={handleSwitchUser}
                onNotify={notify}
              />
            )}

            {activeSection === 'settings' && hasSectionAccess(currentUser.role, 'settings') && (
              <SettingsView
                state={state}
                onSaveSettings={handleSaveSettings}
                onImportState={handleImportState}
                onLoadDemo={handleLoadDemo}
                onRequestClearRecords={handleRequestClearRecords}
                onRequestFullReset={handleRequestFullReset}
                onNotify={notify}
              />
            )}
          </div>
        </main>
      </div>

      <ConfirmModal
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
