import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Edit2,
  Lock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AppUser, StaffMember, UserRole, UserStatus } from '../../types';
import { generateId, getInitials, getTodayIso, isValidEmail } from '../../utils/format';
import {
  AccessLevel,
  hashPasscode,
  PERMISSION_MATRIX,
  ROLE_META,
} from '../../utils/permissions';

interface UsersViewProps {
  users: AppUser[];
  staff: StaffMember[];
  currentUserId: string;
  onAddUser: (user: AppUser) => void;
  onUpdateUser: (user: AppUser) => void;
  onRequestDeleteUser: (user: AppUser) => void;
  onSwitchUser: (user: AppUser) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const ROLES: UserRole[] = ['Administrateur', 'Manager', 'Employé'];

function formatLastActive(iso?: string): string {
  if (!iso) return 'Jamais';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function renderAccessCell(level: AccessLevel) {
  if (level === 'Complet') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <Check className="h-3.5 w-3.5" />
        Complet
      </span>
    );
  }
  if (level === 'Lecture & suivi') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
        <ShieldCheck className="h-3.5 w-3.5" />
        Lecture & suivi
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
      <Minus className="h-3.5 w-3.5" />
      Aucun
    </span>
  );
}

export function UsersView({
  users,
  staff,
  currentUserId,
  onAddUser,
  onUpdateUser,
  onRequestDeleteUser,
  onSwitchUser,
  onNotify,
}: UsersViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);

  // Form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('Employé');
  const [status, setStatus] = useState<UserStatus>('Actif');
  const [staffId, setStaffId] = useState('');
  const [passcode, setPasscode] = useState('');
  const [removePasscode, setRemovePasscode] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const staffById = useMemo(
    () => new Map(staff.map((s) => [s.id, s])),
    [staff]
  );

  const activeAdminCount = useMemo(
    () => users.filter((u) => u.role === 'Administrateur' && u.status === 'Actif').length,
    [users]
  );

  const kpis = useMemo(() => {
    return {
      total: users.length,
      admins: users.filter((u) => u.role === 'Administrateur').length,
      managers: users.filter((u) => u.role === 'Manager').length,
      employees: users.filter((u) => u.role === 'Employé').length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setRole('Employé');
    setStatus('Actif');
    setStaffId('');
    setPasscode('');
    setRemovePasscode(false);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (user: AppUser) => {
    setEditingUser(user);
    setFullName(user.fullName);
    setEmail(user.email);
    setRole(user.role);
    setStatus(user.status);
    setStaffId(user.staffId ?? '');
    setPasscode('');
    setRemovePasscode(false);
    setFormError('');
    setModalOpen(true);
  };

  const handleStaffSelect = (selectedStaffId: string) => {
    setStaffId(selectedStaffId);
    const member = staffById.get(selectedStaffId);
    if (member && !editingUser) {
      if (!fullName.trim()) setFullName(member.fullName);
      if (!email.trim()) setEmail(member.email);
    }
  };

  const isLastActiveAdmin = (user: AppUser) =>
    user.role === 'Administrateur' && user.status === 'Actif' && activeAdminCount <= 1;

  const handleInlineRoleChange = (user: AppUser, nextRole: UserRole) => {
    if (nextRole === user.role) return;
    if (isLastActiveAdmin(user) && nextRole !== 'Administrateur') {
      onNotify('Impossible de retirer le rôle au dernier Administrateur actif.', 'error');
      return;
    }
    onUpdateUser({ ...user, role: nextRole });
  };

  const handleToggleStatus = (user: AppUser) => {
    const nextStatus: UserStatus = user.status === 'Actif' ? 'Désactivé' : 'Actif';
    if (nextStatus === 'Désactivé' && isLastActiveAdmin(user)) {
      onNotify('Impossible de désactiver le dernier Administrateur actif.', 'error');
      return;
    }
    if (nextStatus === 'Désactivé' && user.id === currentUserId) {
      onNotify('Changez d’abord de session avant de désactiver votre compte actif.', 'error');
      return;
    }
    onUpdateUser({ ...user, status: nextStatus });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName) {
      setFormError('Veuillez renseigner le nom complet de l’utilisateur.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setFormError('Veuillez saisir une adresse email valide.');
      return;
    }
    const emailTaken = users.some(
      (u) => u.email.toLowerCase() === cleanEmail && u.id !== editingUser?.id
    );
    if (emailTaken) {
      setFormError('Cette adresse email est déjà attribuée à un autre compte.');
      return;
    }
    if (passcode && passcode.length < 4) {
      setFormError('Le code d’accès doit contenir au moins 4 caractères.');
      return;
    }
    if (
      editingUser &&
      isLastActiveAdmin(editingUser) &&
      (role !== 'Administrateur' || status !== 'Actif')
    ) {
      setFormError('Le dernier Administrateur actif doit conserver son rôle et rester actif.');
      return;
    }

    setSaving(true);
    try {
      let passwordSalt = editingUser?.passwordSalt;
      let passwordHash = editingUser?.passwordHash;

      if (removePasscode) {
        passwordSalt = undefined;
        passwordHash = undefined;
      } else if (passcode) {
        const hashed = await hashPasscode(passcode);
        passwordSalt = hashed.salt;
        passwordHash = hashed.hash;
      }

      if (editingUser) {
        onUpdateUser({
          ...editingUser,
          fullName: cleanName,
          email: cleanEmail,
          role,
          status,
          staffId: staffId || undefined,
          passwordSalt,
          passwordHash,
        });
      } else {
        onAddUser({
          id: generateId('user'),
          fullName: cleanName,
          email: cleanEmail,
          role,
          status,
          staffId: staffId || undefined,
          passwordSalt,
          passwordHash,
          createdAt: getTodayIso(),
        });
      }
      setModalOpen(false);
    } catch {
      setFormError('Erreur lors de l’enregistrement du compte.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Utilisateurs & rôles
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Gérez les comptes de votre équipe, attribuez les rôles (Administrateur, Manager, Employé) et contrôlez les accès locaux.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          Nouvel utilisateur
        </button>
      </div>

      {/* Local Security Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
        <p className="leading-relaxed">
          Les comptes, rôles et codes d’accès chiffrés (empreinte SHA-256 salée) sont stockés dans la même base locale que le reste d’Expert Digital. Vous pouvez basculer de session depuis l’en-tête pour tester chaque niveau d’accès en temps réel.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total comptes</p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {kpis.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {users.filter((u) => u.status === 'Actif').length} actif(s)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Administrateurs</p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-blue-700 tabular-nums dark:text-blue-400">
            {kpis.admins}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Accès total & sécurité</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Managers</p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
            {kpis.managers}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Pilotage & finances</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Employés</p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {kpis.employees}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Projets, tâches & agenda</p>
        </div>
      </div>

      {/* Filters & Users Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un utilisateur..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrer par rôle"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous les rôles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | UserStatus)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              <option value="Actif">Actifs</option>
              <option value="Désactivé">Désactivés</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Utilisateur</th>
                <th className="px-4 py-3 whitespace-nowrap">Rôle</th>
                <th className="px-4 py-3 whitespace-nowrap">Collaborateur lié</th>
                <th className="px-4 py-3 whitespace-nowrap">Sécurité</th>
                <th className="px-4 py-3 whitespace-nowrap">Statut</th>
                <th className="px-4 py-3 whitespace-nowrap">Dernière session</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Aucun utilisateur ne correspond à vos critères.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const isCurrent = user.id === currentUserId;
                  const linkedStaff = user.staffId ? staffById.get(user.staffId) : undefined;
                  const hasPasscode = Boolean(user.passwordHash && user.passwordSalt);

                  return (
                    <tr
                      key={user.id}
                      className={`transition-colors ${
                        isCurrent
                          ? 'bg-blue-50/30 dark:bg-blue-950/15'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold shrink-0 ${
                              isCurrent
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {getInitials(user.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                              <span className="truncate">{user.fullName}</span>
                              {isCurrent && (
                                <span className="text-[10px] font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
                                  Session active
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`Rôle de ${user.fullName}`}
                          value={user.role}
                          onChange={(e) => handleInlineRoleChange(user, e.target.value as UserRole)}
                          className={`rounded-md border px-2 py-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${ROLE_META[user.role].badgeClass}`}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap dark:text-slate-300">
                        {linkedStaff ? linkedStaff.fullName : '—'}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {hasPasscode ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                            <Lock className="h-3.5 w-3.5" />
                            Protégé
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Accès rapide
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(user)}
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            user.status === 'Actif'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {user.status}
                        </button>
                      </td>

                      <td className="px-4 py-3 font-mono-data text-xs text-slate-500 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {formatLastActive(user.lastActiveAt)}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!isCurrent && user.status === 'Actif' && (
                            <button
                              type="button"
                              onClick={() => onSwitchUser(user)}
                              title={`Basculer vers ${user.fullName}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-blue-400"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              Tester
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(user)}
                            aria-label={`Modifier ${user.fullName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteUser(user)}
                            disabled={isLastActiveAdmin(user) || isCurrent}
                            aria-label={`Supprimer ${user.fullName}`}
                            title={
                              isCurrent
                                ? 'Impossible de supprimer la session active'
                                : isLastActiveAdmin(user)
                                  ? 'Dernier administrateur actif'
                                  : `Supprimer ${user.fullName}`
                            }
                            className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Role & Permissions Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Matrice des droits par rôle
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Ces permissions contrôlent réellement les menus visibles et les actions autorisées dans l’application.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Module</th>
                <th className="px-5 py-3 whitespace-nowrap">Administrateur</th>
                <th className="px-5 py-3 whitespace-nowrap">Manager</th>
                <th className="px-5 py-3 whitespace-nowrap">Employé</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.section} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                  <td className="px-5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                    {row.label}
                  </td>
                  <td className="px-5 py-2.5 whitespace-nowrap">
                    {renderAccessCell(row.levels.Administrateur)}
                  </td>
                  <td className="px-5 py-2.5 whitespace-nowrap">
                    {renderAccessCell(row.levels.Manager)}
                  </td>
                  <td className="px-5 py-2.5 whitespace-nowrap">
                    {renderAccessCell(row.levels.Employé)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3
                id="user-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingUser ? 'Modifier l’utilisateur' : 'Nouvel utilisateur'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div>
                <label htmlFor="u-staff" className={labelClass}>
                  Lier à un collaborateur (optionnel)
                </label>
                <select
                  id="u-staff"
                  value={staffId}
                  onChange={(e) => handleStaffSelect(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Aucun lien</option>
                  {staff.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName} — {member.role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="u-name" className={labelClass}>
                    Nom complet *
                  </label>
                  <input
                    id="u-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex. Nadia Mansouri"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="u-email" className={labelClass}>
                    Email *
                  </label>
                  <input
                    id="u-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@expert-digital.fr"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="u-role" className={labelClass}>
                    Rôle attribué
                  </label>
                  <select
                    id="u-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className={inputClass}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {ROLE_META[role].description}
                  </p>
                </div>

                <div>
                  <label htmlFor="u-status" className={labelClass}>
                    Statut du compte
                  </label>
                  <select
                    id="u-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as UserStatus)}
                    className={inputClass}
                  >
                    <option value="Actif">Actif</option>
                    <option value="Désactivé">Désactivé</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="u-passcode" className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-slate-500" />
                    Code d’accès personnel (optionnel)
                  </label>
                  {editingUser?.passwordHash && (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Actuellement protégé
                    </span>
                  )}
                </div>

                <input
                  id="u-passcode"
                  type="password"
                  disabled={removePasscode}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder={
                    editingUser?.passwordHash
                      ? 'Laisser vide pour conserver le code actuel'
                      : 'Définir un code (4 caractères min.)'
                  }
                  className={inputClass}
                />

                {editingUser?.passwordHash && (
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={removePasscode}
                      onChange={(e) => {
                        setRemovePasscode(e.target.checked);
                        if (e.target.checked) setPasscode('');
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                    />
                    Retirer la protection par code sur ce compte
                  </label>
                )}
              </div>

              {formError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {saving ? 'Enregistrement...' : editingUser ? 'Enregistrer' : 'Créer le compte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
