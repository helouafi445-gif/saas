import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Briefcase,
  CalendarDays,
  Check,
  CheckCheck,
  CheckSquare,
  Receipt,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { NavSection, NotificationCategory } from '../types';
import { UnifiedNotificationItem } from '../utils/notifications';

interface NotificationCenterProps {
  items: UnifiedNotificationItem[];
  dismissedAlertsCount: number;
  onNavigate: (section: NavSection) => void;
  onMarkRead: (item: UnifiedNotificationItem) => void;
  onMarkAllRead: () => void;
  onDismiss: (item: UnifiedNotificationItem) => void;
  onClearReadEvents: () => void;
  onRestoreAlerts: () => void;
}

const TABS: { id: 'all' | NotificationCategory; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'client', label: 'Clients' },
  { id: 'deadline', label: 'Échéances' },
  { id: 'task', label: 'Tâches' },
  { id: 'invoice', label: 'Factures' },
];

export function NotificationCenter({
  items,
  dismissedAlertsCount,
  onNavigate,
  onMarkRead,
  onMarkAllRead,
  onDismiss,
  onClearReadEvents,
  onRestoreAlerts,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | NotificationCategory>('all');
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = useMemo(
    () => items.filter((item) => !item.read).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    if (activeTab === 'all') return items;
    return items.filter((item) => item.category === activeTab);
  }, [items, activeTab]);

  const hasReadEvents = useMemo(
    () => items.some((i) => i.source === 'event' && i.read),
    [items]
  );

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const getCategoryIcon = (category: NotificationCategory, severity: UnifiedNotificationItem['severity']) => {
    const colorClass =
      severity === 'high'
        ? 'text-red-600 dark:text-red-400'
        : severity === 'medium'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-blue-700 dark:text-blue-400';

    if (category === 'client') return <Briefcase className={`h-4 w-4 ${colorClass}`} />;
    if (category === 'deadline') return <CalendarDays className={`h-4 w-4 ${colorClass}`} />;
    if (category === 'task') return <CheckSquare className={`h-4 w-4 ${colorClass}`} />;
    return <Receipt className={`h-4 w-4 ${colorClass}`} />;
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} non lues)` : ''}`}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 shrink-0"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 font-mono-data text-[10px] font-semibold text-white ring-2 ring-white dark:ring-slate-900">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Centre de notifications"
          className="fixed inset-x-3 top-16 z-50 flex max-h-[calc(100vh-5rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[400px] sm:max-h-[540px] dark:border-slate-700 dark:bg-slate-900"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Notifications
              </h2>
              {unreadCount > 0 && (
                <span className="font-mono-data text-xs font-medium text-red-700 dark:text-red-400">
                  {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40 whitespace-nowrap"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Tout lire
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer les notifications"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            {TABS.map((tab) => {
              const tabUnread =
                tab.id === 'all'
                  ? unreadCount
                  : items.filter((i) => i.category === tab.id && !i.read).length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? 'bg-slate-900 text-white dark:bg-blue-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tabUnread > 0 && (
                    <span className="font-mono-data text-[10px] opacity-80">
                      {tabUnread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Notification Items List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredItems.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <Bell className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Aucune notification
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Vous êtes à jour dans cette catégorie.
                </p>
              </div>
            ) : (
              filteredItems.map((item) => (
                <div
                  key={item.id}
                  className={`group flex items-start gap-3 px-4 py-3 transition-colors ${
                    item.read
                      ? 'bg-white dark:bg-slate-900 opacity-75 hover:opacity-100'
                      : 'bg-blue-50/40 hover:bg-blue-50/70 dark:bg-blue-950/20 dark:hover:bg-blue-950/35'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {getCategoryIcon(item.category, item.severity)}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      if (!item.read) onMarkRead(item);
                      onNavigate(item.targetSection);
                      setOpen(false);
                    }}
                    className="flex-1 min-w-0 text-left focus:outline-none"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs leading-snug ${
                          item.read
                            ? 'font-medium text-slate-700 dark:text-slate-300'
                            : 'font-semibold text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {item.description}
                    </p>
                    {item.metaLabel && (
                      <p
                        className={`mt-1 text-[11px] font-medium tabular-nums ${
                          item.severity === 'high' && !item.read
                            ? 'text-red-700 dark:text-red-400'
                            : item.severity === 'medium' && !item.read
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.metaLabel}
                      </p>
                    )}
                  </button>

                  <div className="flex flex-col items-center gap-1 shrink-0">
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(item)}
                        title="Marquer comme lue"
                        aria-label={`Marquer « ${item.title} » comme lue`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-emerald-700 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDismiss(item)}
                      title="Masquer"
                      aria-label={`Masquer « ${item.title} »`}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-red-700 dark:hover:bg-slate-800 dark:hover:text-red-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer Actions */}
          {(hasReadEvents || dismissedAlertsCount > 0) && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
              {hasReadEvents ? (
                <button
                  type="button"
                  onClick={onClearReadEvents}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap"
                >
                  <Trash2 className="h-3 w-3" />
                  Effacer les lues
                </button>
              ) : (
                <span />
              )}
              {dismissedAlertsCount > 0 && (
                <button
                  type="button"
                  onClick={onRestoreAlerts}
                  className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restaurer {dismissedAlertsCount} alerte{dismissedAlertsCount > 1 ? 's' : ''}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
