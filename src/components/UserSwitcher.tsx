import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Lock, ShieldCheck, X } from 'lucide-react';
import { AppUser, NavSection } from '../types';
import { getInitials } from '../utils/format';
import { canManageUsers, ROLE_META, verifyPasscode } from '../utils/permissions';

interface UserSwitcherProps {
  users: AppUser[];
  currentUser: AppUser;
  onSwitchUser: (user: AppUser) => void;
  onNavigate: (section: NavSection) => void;
}

export function UserSwitcher({
  users,
  currentUser,
  onSwitchUser,
  onNavigate,
}: UserSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [pendingUser, setPendingUser] = useState<AppUser | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeUsers = users.filter((u) => u.status === 'Actif');

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelectCandidate = (target: AppUser) => {
    if (target.id === currentUser.id) {
      setOpen(false);
      return;
    }
    if (target.passwordHash && target.passwordSalt) {
      setOpen(false);
      setPendingUser(target);
      setPasscodeInput('');
      setError('');
      return;
    }
    onSwitchUser(target);
    setOpen(false);
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUser || !pendingUser.passwordSalt || !pendingUser.passwordHash) return;
    setVerifying(true);
    setError('');
    try {
      const ok = await verifyPasscode(
        passcodeInput,
        pendingUser.passwordSalt,
        pendingUser.passwordHash
      );
      if (!ok) {
        setError('Code d’accès incorrect. Veuillez réessayer.');
        return;
      }
      onSwitchUser(pendingUser);
      setPendingUser(null);
      setPasscodeInput('');
    } catch {
      setError('Impossible de vérifier le code pour le moment.');
    } finally {
      setVerifying(false);
    }
  };

  const roleMeta = ROLE_META[currentUser.role];

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={`Compte actif : ${currentUser.fullName} (${currentUser.role})`}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 shrink-0"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white dark:bg-blue-600 shrink-0">
            {getInitials(currentUser.fullName)}
          </span>
          <span className="hidden md:flex flex-col leading-none min-w-0 max-w-[140px]">
            <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {currentUser.fullName}
            </span>
            <span className="mt-0.5 truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
              {roleMeta.shortLabel}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
        </button>

        {open && (
          <div
            role="menu"
            aria-label="Changer d’utilisateur"
            className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-72 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Session active
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 truncate dark:text-slate-100">
                {currentUser.fullName}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {currentUser.email}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${roleMeta.badgeClass}`}
                >
                  {roleMeta.label}
                </span>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto py-1.5">
              <p className="px-4 py-1 text-[11px] font-medium text-slate-400">
                Basculer vers un compte
              </p>
              {activeUsers.map((user) => {
                const isCurrent = user.id === currentUser.id;
                const uMeta = ROLE_META[user.role];
                const isProtected = Boolean(user.passwordHash && user.passwordSalt);

                return (
                  <button
                    key={user.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelectCandidate(user)}
                    className={`flex w-full items-center justify-between gap-2 px-4 py-2 text-left transition-colors ${
                      isCurrent
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold shrink-0 ${
                          isCurrent
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {getInitials(user.fullName)}
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate dark:text-slate-100">
                          <span className="truncate">{user.fullName}</span>
                          {isProtected && (
                            <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {uMeta.label}
                        </p>
                      </div>
                    </div>
                    {isCurrent && (
                      <Check className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {canManageUsers(currentUser.role) && (
              <div className="border-t border-slate-100 p-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('users');
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Gérer les utilisateurs et rôles
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Passcode Verification Modal */}
      {pendingUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="passcode-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <h3
                    id="passcode-modal-title"
                    className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Code d’accès requis
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {pendingUser.fullName} · {pendingUser.role}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingUser(null)}
                aria-label="Fermer"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleVerifySubmit} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="switch-passcode-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Saisissez le code personnel du compte
                </label>
                <input
                  id="switch-passcode-input"
                  type="password"
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => {
                    setPasscodeInput(e.target.value);
                    setError('');
                  }}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {error && (
                  <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                    {error}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingUser(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={verifying || !passcodeInput}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
                >
                  {verifying ? 'Vérification...' : 'Ouvrir la session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
