import { useEffect, useState } from 'react';
import { DEFAULT_PACKS, DEFAULT_SETTINGS, DEFAULT_USERS, INITIAL_STATE } from '../data/defaults';
import { AppDataState } from '../types';

const STORAGE_KEY = 'expert_digital_saas_v1';

function loadInitialState(): AppDataState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<AppDataState>;
    const hydratedUsers =
      Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : DEFAULT_USERS;
    const validCurrentUser =
      hydratedUsers.find((u) => u.id === parsed.currentUserId && u.status === 'Actif') ??
      hydratedUsers.find((u) => u.role === 'Administrateur' && u.status === 'Actif') ??
      hydratedUsers.find((u) => u.status === 'Actif') ??
      hydratedUsers[0];

    return {
      packs: Array.isArray(parsed.packs) && parsed.packs.length > 0 ? parsed.packs : DEFAULT_PACKS,
      staff: Array.isArray(parsed.staff) ? parsed.staff : [],
      clients: Array.isArray(parsed.clients) ? parsed.clients : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      readAlertIds: Array.isArray(parsed.readAlertIds) ? parsed.readAlertIds : [],
      dismissedAlertIds: Array.isArray(parsed.dismissedAlertIds) ? parsed.dismissedAlertIds : [],
      assistantMessages: Array.isArray(parsed.assistantMessages) ? parsed.assistantMessages : [],
      latestAudit: parsed.latestAudit ?? null,
      activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
      users: hydratedUsers,
      currentUserId: validCurrentUser?.id,
      activeActor:
        validCurrentUser?.fullName ||
        (typeof parsed.activeActor === 'string' && parsed.activeActor.trim()
          ? parsed.activeActor.trim()
          : 'Administrateur'),
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
      hasDemoSeeded: Boolean(parsed.hasDemoSeeded),
    };
  } catch {
    return INITIAL_STATE;
  }
}

export function useAppStore() {
  const [state, setState] = useState<AppDataState>(() => loadInitialState());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota exceptions silently
    }
  }, [state]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.settings.darkMode]);

  return [state, setState] as const;
}
