export type NavSection =
  | 'dashboard'
  | 'staff'
  | 'clients'
  | 'projects'
  | 'tasks'
  | 'calendar'
  | 'quotes'
  | 'invoices'
  | 'payments'
  | 'finance'
  | 'documents'
  | 'packs'
  | 'reports'
  | 'assistant'
  | 'activity'
  | 'users'
  | 'settings';

export type CurrencyCode = 'EUR' | 'MAD' | 'USD';

export type StaffStatus = 'Actif' | 'En congé' | 'Freelance' | 'Inactif';

export type ClientStatus = 'Actif' | 'Prospect' | 'En pause' | 'Terminé';

export type PackBillingType = 'Mensuel' | 'Forfait';

export type EventType = 'Rendez-vous' | 'Réunion' | 'Échéance';

export type EventStatus = 'Planifié' | 'Terminé' | 'Annulé';

export interface CalendarEvent {
  id: string;
  title: string;
  type: EventType;
  date: string;
  startTime: string;
  endTime: string;
  clientId: string;
  staffId: string;
  location: string;
  status: EventStatus;
  notes: string;
  createdAt: string;
}

export type QuoteStatus = 'Brouillon' | 'Envoyé' | 'Accepté' | 'Refusé';

export interface QuoteLineItem {
  id: string;
  packId?: string;
  description: string;
  details: string;
  quantity: number;
  unitPrice: number;
}

export interface Quote {
  id: string;
  number: string;
  clientId: string;
  clientName: string;
  clientContact: string;
  clientEmail: string;
  clientAddress: string;
  issueDate: string;
  validUntil: string;
  discountRate: number;
  taxRate: number;
  status: QuoteStatus;
  notes: string;
  items: QuoteLineItem[];
  createdAt: string;
}

export type InvoiceStatus = 'Brouillon' | 'Émise' | 'Payée' | 'En retard' | 'Annulée';

export type PaymentMethod =
  | 'Virement bancaire'
  | 'Carte bancaire'
  | 'Chèque'
  | 'Espèces'
  | 'Prélèvement';

export interface Invoice {
  id: string;
  number: string;
  quoteId?: string;
  quoteNumber?: string;
  clientId: string;
  clientName: string;
  clientContact: string;
  clientEmail: string;
  clientAddress: string;
  issueDate: string;
  dueDate: string;
  paidDate: string;
  paymentMethod: PaymentMethod;
  discountRate: number;
  taxRate: number;
  status: InvoiceStatus;
  notes: string;
  items: QuoteLineItem[];
  createdAt: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  amount: number;
  date: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
  createdAt: string;
}

export type TransactionType = 'Revenu' | 'Dépense';

export interface FinancialTransaction {
  id: string;
  type: TransactionType;
  title: string;
  category: string;
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  createdAt: string;
}

export type DocumentCategory = 'Contrat' | 'Devis' | 'Facture' | 'Fichier client';

export interface StoredDocument {
  id: string;
  title: string;
  category: DocumentCategory;
  clientId: string;
  clientName: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  hasFileContent: boolean;
  tags: string[];
  notes: string;
  uploadedAt: string;
  updatedAt: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

export interface BusinessAuditResult {
  healthScore: number;
  healthLabel: string;
  executiveSummary: string;
  strengths: { title: string; detail: string }[];
  risks: { title: string; detail: string; severity: string }[];
  recommendations: {
    title: string;
    action: string;
    impact: string;
    category: string;
  }[];
  generatedAt: string;
}

export type ProjectStatus = 'Planifié' | 'En cours' | 'En pause' | 'Terminé';

export type ProjectPriority = 'Basse' | 'Normale' | 'Haute';

export interface ProjectMilestone {
  id: string;
  label: string;
  done: boolean;
}

export interface Project {
  id: string;
  name: string;
  clientId: string;
  packId: string;
  assignedStaffId: string;
  budget: number;
  spent: number;
  startDate: string;
  endDate: string;
  progress: number;
  status: ProjectStatus;
  priority: ProjectPriority;
  milestones: ProjectMilestone[];
  notes: string;
  createdAt: string;
}

export type TaskStatus = 'À faire' | 'En cours' | 'En revue' | 'Terminée';

export type TaskPriority = 'Basse' | 'Normale' | 'Haute' | 'Urgente';

export interface Task {
  id: string;
  title: string;
  description: string;
  assigneeId: string;
  projectId: string;
  clientId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  createdAt: string;
}

export type NotificationCategory = 'client' | 'deadline' | 'task' | 'invoice';

export type NotificationSeverity = 'high' | 'medium' | 'info';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  description: string;
  targetSection: NavSection;
  createdAt: string;
  read: boolean;
}

export type ActivityAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'status'
  | 'duplicate'
  | 'convert'
  | 'export'
  | 'import'
  | 'system';

export type ActivityModule =
  | 'staff'
  | 'clients'
  | 'projects'
  | 'tasks'
  | 'calendar'
  | 'quotes'
  | 'invoices'
  | 'payments'
  | 'finance'
  | 'documents'
  | 'packs'
  | 'notifications'
  | 'assistant'
  | 'settings'
  | 'system';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: ActivityAction;
  module: ActivityModule;
  entityLabel: string;
  summary: string;
  details?: string;
  targetSection?: NavSection;
}

export type UserRole = 'Administrateur' | 'Manager' | 'Employé';

export type UserStatus = 'Actif' | 'Désactivé';

export interface AppUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  staffId?: string;
  passwordSalt?: string;
  passwordHash?: string;
  createdAt: string;
  lastActiveAt?: string;
}

export interface Pack {
  id: string;
  name: string;
  shortLabel: string;
  category: string;
  description: string;
  price: number;
  billingType: PackBillingType;
  deliverables: string[];
  color: string;
  imageUrl?: string;
  isCore?: boolean;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  packId: string;
  hireDate: string;
  salary: number;
  status: StaffStatus;
  notes: string;
  createdAt: string;
}

export interface Client {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  sector: string;
  packIds: string[];
  assignedStaffId: string;
  monthlyBudget: number;
  startDate: string;
  renewalDate: string;
  status: ClientStatus;
  notes: string;
  createdAt: string;
}

export interface CompanySettings {
  companyName: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  website: string;
  currency: CurrencyCode;
  monthlyTarget: number;
  darkMode: boolean;
}

export interface AppDataState {
  packs: Pack[];
  staff: StaffMember[];
  clients: Client[];
  events: CalendarEvent[];
  quotes: Quote[];
  invoices: Invoice[];
  payments: Payment[];
  transactions: FinancialTransaction[];
  documents: StoredDocument[];
  projects: Project[];
  tasks: Task[];
  notifications?: AppNotification[];
  readAlertIds?: string[];
  dismissedAlertIds?: string[];
  assistantMessages?: AssistantMessage[];
  latestAudit?: BusinessAuditResult | null;
  activityLogs?: ActivityLogEntry[];
  activeActor?: string;
  users?: AppUser[];
  currentUserId?: string;
  settings: CompanySettings;
  hasDemoSeeded: boolean;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'error';
}
