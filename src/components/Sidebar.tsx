import {
  BarChart3,
  Briefcase,
  CalendarDays,
  CheckSquare,
  FileText,
  FolderKanban,
  FolderOpen,
  History,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { NavSection, UserRole } from '../types';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  companyName: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  counts: {
    staff: number;
    clients: number;
    projects: number;
    tasks: number;
    events: number;
    quotes: number;
    invoices: number;
    payments: number;
    transactions: number;
    documents: number;
    packs: number;
    activity: number;
    users: number;
  };
  allowedSections: NavSection[];
  activeRole: UserRole;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'staff', label: 'Personnels Expert Digital', icon: Users },
  { id: 'clients', label: 'Clients', icon: Briefcase },
  { id: 'projects', label: 'Projets', icon: FolderKanban },
  { id: 'tasks', label: 'Tâches', icon: CheckSquare },
  { id: 'calendar', label: 'Calendrier', icon: CalendarDays },
  { id: 'quotes', label: 'Devis', icon: FileText },
  { id: 'invoices', label: 'Facturation', icon: Receipt },
  { id: 'payments', label: 'Paiements', icon: Wallet },
  { id: 'finance', label: 'Finances', icon: TrendingUp },
  { id: 'documents', label: 'Documents', icon: FolderOpen },
  { id: 'packs', label: 'Nos Packs', icon: Package },
  { id: 'reports', label: 'Rapports', icon: BarChart3 },
  { id: 'assistant', label: 'Assistant IA', icon: Sparkles },
  { id: 'activity', label: 'Journal d’activité', icon: History },
  { id: 'users', label: 'Utilisateurs & rôles', icon: ShieldCheck },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  companyName,
  mobileOpen,
  onCloseMobile,
  counts,
  allowedSections,
  activeRole,
}: SidebarProps) {
  const handlePick = (id: NavSection) => {
    onSelect(id);
    onCloseMobile();
  };

  const getCount = (id: NavSection): number | null => {
    if (id === 'staff') return counts.staff;
    if (id === 'clients') return counts.clients;
    if (id === 'projects') return counts.projects;
    if (id === 'tasks') return counts.tasks;
    if (id === 'calendar') return counts.events;
    if (id === 'quotes') return counts.quotes;
    if (id === 'invoices') return counts.invoices;
    if (id === 'payments') return counts.payments;
    if (id === 'finance') return counts.transactions;
    if (id === 'documents') return counts.documents;
    if (id === 'packs') return counts.packs;
    if (id === 'activity') return counts.activity;
    if (id === 'users') return counts.users;
    return null;
  };

  const visibleItems = NAV_ITEMS.filter((item) => allowedSections.includes(item.id));

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => handlePick('dashboard')}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-semibold tracking-tight text-white dark:bg-blue-600 shrink-0">
            ED
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
            {companyName || 'Expert Digital'}
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fermer le menu"
          className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1" aria-label="Navigation principale">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count = getCount(item.id);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handlePick(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`group flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-400'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-blue-700 dark:text-blue-400'
                      : 'text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-300'
                  }`}
                />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {count !== null && (
                <span
                  className={`tabular-nums text-xs shrink-0 ${
                    isActive
                      ? 'text-blue-700 dark:text-blue-400 font-medium'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 dark:border-slate-800 px-5 py-4">
        <p className="text-xs font-medium text-slate-900 dark:text-slate-200">
          Rôle : {activeRole}
        </p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Sauvegarde locale automatique
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
