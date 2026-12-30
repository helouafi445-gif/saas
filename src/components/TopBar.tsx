import type { ReactNode } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import { NavSection } from '../types';

interface TopBarProps {
  activeSection: NavSection;
  companyName: string;
  darkMode: boolean;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  notificationSlot?: ReactNode;
  userSlot?: ReactNode;
}

const SECTION_META: Record<NavSection, { title: string; parent: string }> = {
  dashboard: { title: 'Tableau de bord', parent: 'Vue d’ensemble' },
  staff: { title: 'Personnels Expert Digital', parent: 'Organisation' },
  clients: { title: 'Clients', parent: 'Portefeuille' },
  projects: { title: 'Projets', parent: 'Livraison' },
  tasks: { title: 'Tâches', parent: 'Livraison' },
  calendar: { title: 'Calendrier', parent: 'Agenda' },
  quotes: { title: 'Devis', parent: 'Commercial' },
  invoices: { title: 'Facturation', parent: 'Finance' },
  payments: { title: 'Paiements', parent: 'Finance' },
  finance: { title: 'Finances', parent: 'Finance' },
  documents: { title: 'Documents', parent: 'Stockage' },
  packs: { title: 'Nos Packs', parent: 'Catalogue' },
  reports: { title: 'Rapports', parent: 'Analytique' },
  assistant: { title: 'Assistant IA', parent: 'Intelligence' },
  activity: { title: 'Journal d’activité', parent: 'Traçabilité' },
  users: { title: 'Utilisateurs & rôles', parent: 'Administration' },
  settings: { title: 'Paramètres', parent: 'Configuration' },
};

export function TopBar({
  activeSection,
  companyName,
  darkMode,
  onToggleTheme,
  onOpenMobileMenu,
  notificationSlot,
  userSlot,
}: TopBarProps) {
  const meta = SECTION_META[activeSection];

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Ouvrir le menu"
          className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {companyName || 'Expert Digital'}
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            /
          </span>
          <span className="hidden md:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {meta.parent}
          </span>
          <span className="hidden md:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate whitespace-nowrap">
            {meta.title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {notificationSlot}
        {userSlot}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Passer au mode clair' : 'Passer au mode sombre'}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          {darkMode ? (
            <>
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">Mode clair</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Mode sombre</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
