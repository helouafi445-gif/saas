import { NavSection, UserRole } from '../types';

export interface RoleMeta {
  label: UserRole;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  Administrateur: {
    label: 'Administrateur',
    shortLabel: 'Admin',
    description: 'Accès complet à tous les modules, utilisateurs, sauvegardes et paramètres.',
    badgeClass:
      'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-400',
  },
  Manager: {
    label: 'Manager',
    shortLabel: 'Manager',
    description: 'Pilotage clients, projets, devis, factures, paiements, finances et rapports.',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400',
  },
  Employé: {
    label: 'Employé',
    shortLabel: 'Employé',
    description: 'Exécution opérationnelle : tableau de bord, projets, tâches, calendrier et documents.',
    badgeClass:
      'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

export const ROLE_SECTIONS: Record<UserRole, NavSection[]> = {
  Administrateur: [
    'dashboard',
    'staff',
    'clients',
    'projects',
    'tasks',
    'calendar',
    'quotes',
    'invoices',
    'payments',
    'finance',
    'documents',
    'packs',
    'reports',
    'assistant',
    'activity',
    'users',
    'settings',
  ],
  Manager: [
    'dashboard',
    'staff',
    'clients',
    'projects',
    'tasks',
    'calendar',
    'quotes',
    'invoices',
    'payments',
    'finance',
    'documents',
    'packs',
    'reports',
    'assistant',
    'activity',
  ],
  Employé: [
    'dashboard',
    'projects',
    'tasks',
    'calendar',
    'documents',
    'packs',
  ],
};

export type AccessLevel = 'Complet' | 'Lecture & suivi' | 'Aucun';

export interface PermissionMatrixRow {
  label: string;
  section: NavSection;
  levels: Record<UserRole, AccessLevel>;
}

export const PERMISSION_MATRIX: PermissionMatrixRow[] = [
  {
    label: 'Tableau de bord',
    section: 'dashboard',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Lecture & suivi' },
  },
  {
    label: 'Personnel Expert Digital',
    section: 'staff',
    levels: { Administrateur: 'Complet', Manager: 'Lecture & suivi', Employé: 'Aucun' },
  },
  {
    label: 'Clients',
    section: 'clients',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Projets',
    section: 'projects',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Lecture & suivi' },
  },
  {
    label: 'Tâches & Kanban',
    section: 'tasks',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Complet' },
  },
  {
    label: 'Calendrier',
    section: 'calendar',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Complet' },
  },
  {
    label: 'Devis',
    section: 'quotes',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Facturation',
    section: 'invoices',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Paiements',
    section: 'payments',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Finances',
    section: 'finance',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Documents & Stockage',
    section: 'documents',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Lecture & suivi' },
  },
  {
    label: 'Nos Packs',
    section: 'packs',
    levels: { Administrateur: 'Complet', Manager: 'Lecture & suivi', Employé: 'Lecture & suivi' },
  },
  {
    label: 'Rapports',
    section: 'reports',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Assistant IA',
    section: 'assistant',
    levels: { Administrateur: 'Complet', Manager: 'Complet', Employé: 'Aucun' },
  },
  {
    label: 'Journal d’activité',
    section: 'activity',
    levels: { Administrateur: 'Complet', Manager: 'Lecture & suivi', Employé: 'Aucun' },
  },
  {
    label: 'Utilisateurs & rôles',
    section: 'users',
    levels: { Administrateur: 'Complet', Manager: 'Aucun', Employé: 'Aucun' },
  },
  {
    label: 'Paramètres & sauvegardes',
    section: 'settings',
    levels: { Administrateur: 'Complet', Manager: 'Aucun', Employé: 'Aucun' },
  },
];

export function hasSectionAccess(role: UserRole, section: NavSection): boolean {
  return ROLE_SECTIONS[role].includes(section);
}

export function canManageUsers(role: UserRole): boolean {
  return role === 'Administrateur';
}

export function canPerformAdminAction(role: UserRole): boolean {
  return role === 'Administrateur';
}

export function canDeleteSensitiveRecord(role: UserRole, section: NavSection): boolean {
  if (role === 'Administrateur') return true;
  if (role === 'Manager') {
    return section !== 'staff' && section !== 'packs' && section !== 'users' && section !== 'settings' && section !== 'activity';
  }
  // Employé can only delete tasks or calendar events they handle operationally
  return section === 'tasks' || section === 'calendar';
}

export function getAccessibleSections(role: UserRole): NavSection[] {
  return ROLE_SECTIONS[role];
}

// Passcode hashing using Web Crypto API (SHA-256 + random salt) so no plaintext passcodes are stored
function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPasscode(
  passcode: string,
  existingSalt?: string
): Promise<{ salt: string; hash: string }> {
  const saltBytes = new Uint8Array(16);
  if (!existingSalt) {
    crypto.getRandomValues(saltBytes);
  }
  const salt = existingSalt || bufferToHex(saltBytes);
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${passcode}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return { salt, hash: bufferToHex(digest) };
}

export async function verifyPasscode(
  passcode: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!salt || !expectedHash) return true;
  const { hash } = await hashPasscode(passcode, salt);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}
