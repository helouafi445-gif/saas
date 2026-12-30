import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ArrowUpRight,
  Download,
  Eye,
  File,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Client,
  CompanySettings,
  DocumentCategory,
  Invoice,
  NavSection,
  Quote,
  StoredDocument,
} from '../../types';
import {
  MAX_FILE_SIZE_BYTES,
  deleteFileBlob,
  formatFileSize,
  getFileBlob,
  getFileKind,
  saveFileBlob,
  triggerBlobDownload,
} from '../../utils/fileStorage';
import {
  downloadCsv,
  formatCurrency,
  formatDateFr,
  generateId,
  getTodayIso,
} from '../../utils/format';
import { exportInvoiceToPdf, getEffectiveInvoiceStatus } from '../../utils/invoices';
import { computeQuoteTotals, exportQuoteToPdf } from '../../utils/quotes';

interface DocumentsViewProps {
  documents: StoredDocument[];
  clients: Client[];
  quotes: Quote[];
  invoices: Invoice[];
  settings: CompanySettings;
  onAdd: (doc: StoredDocument) => void;
  onUpdate: (doc: StoredDocument) => void;
  onRequestDelete: (doc: StoredDocument) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type UnifiedSource = 'uploaded' | 'quote' | 'invoice';

interface UnifiedDocRow {
  id: string;
  source: UnifiedSource;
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
  date: string;
  metaLabel?: string;
  rawDocument?: StoredDocument;
  rawQuote?: Quote;
  rawInvoice?: Invoice;
}

interface FormState {
  title: string;
  category: DocumentCategory;
  clientId: string;
  tagsInput: string;
  notes: string;
}

interface PreviewState {
  title: string;
  fileName: string;
  kind: 'pdf' | 'image' | 'text';
  url?: string;
  textContent?: string;
  blob: Blob;
}

const CATEGORIES: DocumentCategory[] = [
  'Contrat',
  'Devis',
  'Facture',
  'Fichier client',
];

export function DocumentsView({
  documents,
  clients,
  quotes,
  invoices,
  settings,
  onAdd,
  onUpdate,
  onRequestDelete,
  onNavigate,
  onNotify,
}: DocumentsViewProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<FormState>({
    title: '',
    category: 'Contrat',
    clientId: '',
    tagsInput: '',
    notes: '',
  });

  const [activeCategory, setActiveCategory] = useState<'all' | DocumentCategory>('all');
  const [includeGenerated, setIncludeGenerated] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'uploaded' | 'generated'>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'title' | 'size'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [preview, setPreview] = useState<PreviewState | null>(null);

  // Clean up object URL when preview closes or unmounts
  useEffect(() => {
    return () => {
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview]);

  const closePreview = () => {
    if (preview?.url) {
      URL.revokeObjectURL(preview.url);
    }
    setPreview(null);
  };

  // Combine uploaded documents + auto-indexed Quotes & Invoices
  const allRows = useMemo<UnifiedDocRow[]>(() => {
    const uploadedRows: UnifiedDocRow[] = documents.map((d) => ({
      id: d.id,
      source: 'uploaded',
      title: d.title,
      category: d.category,
      clientId: d.clientId,
      clientName: d.clientName || clients.find((c) => c.id === d.clientId)?.companyName || '—',
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      hasFileContent: d.hasFileContent,
      tags: d.tags,
      notes: d.notes,
      date: d.uploadedAt,
      rawDocument: d,
    }));

    if (!includeGenerated) return uploadedRows;

    const quoteRows: UnifiedDocRow[] = quotes.map((q) => {
      const totals = computeQuoteTotals(q);
      return {
        id: `auto-quote-${q.id}`,
        source: 'quote',
        title: `Devis ${q.number} — ${q.clientName}`,
        category: 'Devis',
        clientId: q.clientId,
        clientName: q.clientName || '—',
        fileName: `Devis-${q.number}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 0,
        hasFileContent: true,
        tags: [q.status],
        notes: `${formatCurrency(totals.totalTtc, settings.currency)} TTC · Généré automatiquement`,
        date: q.issueDate,
        metaLabel: q.status,
        rawQuote: q,
      };
    });

    const invoiceRows: UnifiedDocRow[] = invoices.map((inv) => {
      const totals = computeQuoteTotals(inv);
      const effectiveStatus = getEffectiveInvoiceStatus(inv);
      return {
        id: `auto-inv-${inv.id}`,
        source: 'invoice',
        title: `Facture ${inv.number} — ${inv.clientName}`,
        category: 'Facture',
        clientId: inv.clientId,
        clientName: inv.clientName || '—',
        fileName: `Facture-${inv.number}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 0,
        hasFileContent: true,
        tags: [effectiveStatus],
        notes: `${formatCurrency(totals.totalTtc, settings.currency)} TTC · Générée automatiquement`,
        date: inv.issueDate,
        metaLabel: effectiveStatus,
        rawInvoice: inv,
      };
    });

    return [...uploadedRows, ...quoteRows, ...invoiceRows];
  }, [documents, quotes, invoices, clients, includeGenerated, settings.currency]);

  // Folder counts and real stored volume
  const stats = useMemo(() => {
    const counts: Record<DocumentCategory, number> = {
      Contrat: 0,
      Devis: 0,
      Facture: 0,
      'Fichier client': 0,
    };
    for (const row of allRows) {
      counts[row.category] += 1;
    }
    const storedBytes = documents.reduce((sum, d) => sum + (d.hasFileContent ? d.sizeBytes : 0), 0);
    const attachedCount = documents.filter((d) => d.hasFileContent).length;
    return {
      counts,
      storedBytes,
      attachedCount,
      generatedCount: quotes.length + invoices.length,
    };
  }, [allRows, documents, quotes.length, invoices.length]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allRows.filter((row) => {
      if (activeCategory !== 'all' && row.category !== activeCategory) return false;
      if (sourceFilter === 'uploaded' && row.source !== 'uploaded') return false;
      if (sourceFilter === 'generated' && row.source === 'uploaded') return false;
      if (clientFilter !== 'all' && row.clientId !== clientFilter) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.fileName.toLowerCase().includes(q) ||
        row.clientName.toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q) ||
        row.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'title') cmp = a.title.localeCompare(b.title, 'fr');
      else if (sortBy === 'size') cmp = a.sizeBytes - b.sizeBytes;
      else cmp = (a.date || '').localeCompare(b.date || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [allRows, activeCategory, sourceFilter, clientFilter, searchQuery, sortBy, sortDir]);

  const handlePickedFile = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFormError('Fichier trop volumineux. Taille maximale autorisée : 15 Mo.');
      return;
    }
    setSelectedFile(file);
    setFormError('');
    if (!form.title.trim()) {
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      setForm((prev) => ({ ...prev, title: baseName }));
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setSelectedFile(null);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setForm({
      title: '',
      category: activeCategory === 'all' ? 'Contrat' : activeCategory,
      clientId: '',
      tagsInput: '',
      notes: '',
    });
  };

  const handleEditDocument = (doc: StoredDocument) => {
    setEditingId(doc.id);
    setSelectedFile(null);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setForm({
      title: doc.title,
      category: doc.category,
      clientId: doc.clientId,
      tagsInput: doc.tags.join(', '),
      notes: doc.notes,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      setFormError('Veuillez saisir un titre pour ce document.');
      return;
    }

    const existing = editingId ? documents.find((d) => d.id === editingId) : undefined;
    if (!existing && !selectedFile) {
      setFormError('Sélectionnez un fichier à importer depuis votre ordinateur.');
      return;
    }

    setIsSaving(true);
    setFormError('');
    try {
      const id = existing?.id ?? generateId('doc');
      const linkedClient = clients.find((c) => c.id === form.clientId);
      const parsedTags = form.tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
      const today = getTodayIso();

      let fileName = existing?.fileName ?? '';
      let mimeType = existing?.mimeType ?? '';
      let sizeBytes = existing?.sizeBytes ?? 0;
      let hasFileContent = existing?.hasFileContent ?? false;

      if (selectedFile) {
        await saveFileBlob(id, selectedFile);
        fileName = selectedFile.name;
        mimeType = selectedFile.type || 'application/octet-stream';
        sizeBytes = selectedFile.size;
        hasFileContent = true;
      }

      const payload: StoredDocument = {
        id,
        title: cleanTitle,
        category: form.category,
        clientId: form.clientId,
        clientName: linkedClient?.companyName ?? existing?.clientName ?? '',
        fileName,
        mimeType,
        sizeBytes,
        hasFileContent,
        tags: parsedTags,
        notes: form.notes.trim(),
        uploadedAt: existing?.uploadedAt ?? today,
        updatedAt: today,
      };

      if (existing) {
        onUpdate(payload);
      } else {
        onAdd(payload);
      }
      resetForm();
    } catch {
      setFormError('Erreur lors de l’enregistrement du fichier dans le stockage local.');
      if (!existing && selectedFile) {
        await deleteFileBlob(editingId ?? '');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenPreview = async (row: UnifiedDocRow) => {
    if (row.source === 'quote' && row.rawQuote) {
      exportQuoteToPdf(row.rawQuote, settings);
      onNotify(`Devis ${row.rawQuote.number} téléchargé en PDF.`, 'success');
      return;
    }
    if (row.source === 'invoice' && row.rawInvoice) {
      exportInvoiceToPdf(row.rawInvoice, settings);
      onNotify(`Facture ${row.rawInvoice.number} téléchargée en PDF.`, 'success');
      return;
    }
    if (!row.rawDocument) return;
    if (!row.rawDocument.hasFileContent) {
      onNotify('Fiche d’archive sans pièce jointe. Cliquez sur Modifier pour attacher un fichier.', 'info');
      return;
    }

    const blob = await getFileBlob(row.rawDocument.id);
    if (!blob) {
      onNotify('Fichier introuvable dans le stockage de ce navigateur.', 'error');
      return;
    }

    const kind = getFileKind(row.mimeType, row.fileName);
    if (kind === 'text') {
      const text = await blob.text();
      setPreview({
        title: row.title,
        fileName: row.fileName,
        kind: 'text',
        textContent: text,
        blob,
      });
      return;
    }
    if (kind === 'pdf' || kind === 'image') {
      const url = URL.createObjectURL(blob);
      setPreview({
        title: row.title,
        fileName: row.fileName,
        kind,
        url,
        blob,
      });
      return;
    }

    // Fallback download for non-previewable binary docs (docx, xlsx, etc.)
    triggerBlobDownload(blob, row.fileName);
    onNotify(`Téléchargement de « ${row.fileName} » lancé.`, 'info');
  };

  const handleDownloadRow = async (row: UnifiedDocRow) => {
    if (row.source === 'quote' && row.rawQuote) {
      exportQuoteToPdf(row.rawQuote, settings);
      onNotify(`PDF ${row.rawQuote.number} exporté.`, 'success');
      return;
    }
    if (row.source === 'invoice' && row.rawInvoice) {
      exportInvoiceToPdf(row.rawInvoice, settings);
      onNotify(`PDF ${row.rawInvoice.number} exporté.`, 'success');
      return;
    }
    if (!row.rawDocument) return;
    if (!row.rawDocument.hasFileContent) {
      onNotify('Aucun fichier binaire attaché à cette fiche d’archive.', 'info');
      return;
    }
    const blob = await getFileBlob(row.rawDocument.id);
    if (!blob) {
      onNotify('Fichier introuvable dans le stockage local de ce navigateur.', 'error');
      return;
    }
    triggerBlobDownload(blob, row.rawDocument.fileName);
    onNotify(`Téléchargement de « ${row.rawDocument.fileName} » lancé.`, 'success');
  };

  const toggleSort = (col: 'date' | 'title' | 'size') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir(col === 'title' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Catégorie',
      'Source',
      'Titre',
      'Fichier',
      'Client',
      'Taille',
      'Mots-clés',
      'Notes',
    ];
    const rows = filteredRows.map((r) => [
      r.date,
      r.category,
      r.source === 'uploaded' ? 'Fichier importé' : r.source === 'quote' ? 'Devis SaaS' : 'Facture SaaS',
      r.title,
      r.fileName,
      r.clientName,
      r.source === 'uploaded' && r.hasFileContent ? formatFileSize(r.sizeBytes) : '—',
      r.tags.join(', '),
      r.notes,
    ]);
    downloadCsv('expert-digital-documents.csv', headers, rows);
    onNotify('Index des documents exporté en CSV.', 'success');
  };

  const renderFileIcon = (row: UnifiedDocRow) => {
    const iconBase = 'h-4 w-4 shrink-0';
    if (row.category === 'Contrat') return <FileSignature className={`${iconBase} text-indigo-600 dark:text-indigo-400`} />;
    const kind = getFileKind(row.mimeType, row.fileName);
    if (kind === 'pdf') return <FileText className={`${iconBase} text-red-600 dark:text-red-400`} />;
    if (kind === 'image') return <ImageIcon className={`${iconBase} text-emerald-600 dark:text-emerald-400`} />;
    if (kind === 'sheet') return <FileSpreadsheet className={`${iconBase} text-teal-600 dark:text-teal-400`} />;
    if (kind === 'doc') return <FileText className={`${iconBase} text-blue-600 dark:text-blue-400`} />;
    return <File className={`${iconBase} text-slate-500 dark:text-slate-400`} />;
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Espace de stockage
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Organisez vos contrats signés, devis, factures et fichiers clients au même endroit avec aperçu et téléchargement instantané.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Importer un fichier
          </button>
        </div>
      </div>

      {/* 4 Interactive Folder Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CATEGORIES.map((category) => {
          const isSelected = activeCategory === category;
          const count = stats.counts[category];
          const subtitle =
            category === 'Contrat'
              ? 'Contrats & avenants'
              : category === 'Devis'
                ? 'Fichiers & devis générés'
                : category === 'Facture'
                  ? 'Fichiers & factures émises'
                  : 'Briefs, chartes & médias';

          return (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(isSelected ? 'all' : category)}
              className={`rounded-xl border p-5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isSelected
                  ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {category === 'Contrat' ? 'Contrats' : category === 'Devis' ? 'Devis' : category === 'Facture' ? 'Factures' : 'Fichiers clients'}
                </span>
                <FolderOpen
                  className={`h-4 w-4 shrink-0 ${
                    isSelected
                      ? 'text-blue-700 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
              </div>
              <p className="font-mono-data mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {count}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Live Storage Summary Line */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
          <span>
            <strong className="font-mono-data text-slate-900 dark:text-slate-100">
              {stats.attachedCount}
            </strong>{' '}
            fichier{stats.attachedCount > 1 ? 's' : ''} binaire{stats.attachedCount > 1 ? 's' : ''} stocké{stats.attachedCount > 1 ? 's' : ''} localement
          </span>
          <span>
            Volume utilisé :{' '}
            <strong className="font-mono-data text-slate-900 dark:text-slate-100">
              {stats.storedBytes > 0 ? formatFileSize(stats.storedBytes) : '0 o'}
            </strong>
          </span>
          <span>
            <strong className="font-mono-data text-slate-900 dark:text-slate-100">
              {stats.generatedCount}
            </strong>{' '}
            devis & factures indexés automatiquement
          </span>
        </div>
        <span className="text-slate-500 dark:text-slate-400">
          Limite par fichier : 15 Mo
        </span>
      </div>

      {/* Upload / Edit Form ABOVE Table */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Modifier le document' : 'Ajouter un fichier au stockage'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Importez vos fichiers PDF, images, Word, Excel, CSV ou texte — les métadonnées sont synchronisées avec vos clients.
            </p>
          </div>
          {editingId && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Mode édition actif
            </span>
          )}
        </div>

        {/* Drag & Drop Picker */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0] ?? null;
            handlePickedFile(dropped);
          }}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
              : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-800/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.xls,.xlsx,.csv,.txt,.json,.md"
            onChange={(e) => handlePickedFile(e.target.files?.[0] ?? null)}
          />

          {selectedFile ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Paperclip className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {selectedFile.name}
              </span>
              <span className="font-mono-data text-xs text-slate-500 dark:text-slate-400">
                ({formatFileSize(selectedFile.size)})
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                aria-label="Retirer le fichier sélectionné"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              <Upload className="h-6 w-6 text-slate-400 dark:text-slate-500" />
              <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                Glissez-déposez un fichier ici ou{' '}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  parcourez votre ordinateur
                </button>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {editingId
                  ? 'Optionnel en édition : importez un fichier uniquement pour attacher ou remplacer la pièce jointe.'
                  : 'PDF, PNG, JPG, Word, Excel, CSV ou TXT · Jusqu’à 15 Mo'}
              </p>
            </>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="doc-title" className={labelClass}>
              Titre du document *
            </label>
            <input
              id="doc-title"
              type="text"
              value={form.title}
              onChange={(e) => {
                setForm({ ...form, title: e.target.value });
                setFormError('');
              }}
              placeholder="Ex. Contrat annuel signé — Maison Kenza"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="doc-category" className={labelClass}>
              Dossier / Catégorie
            </label>
            <select
              id="doc-category"
              value={form.category}
              onChange={(e) =>
                setForm({ ...form, category: e.target.value as DocumentCategory })
              }
              className={inputClass}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="doc-client" className={labelClass}>
              Client associé
            </label>
            <select
              id="doc-client"
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              className={inputClass}
            >
              <option value="">Interne / Aucun client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="doc-tags" className={labelClass}>
              Mots-clés (séparés par des virgules)
            </label>
            <input
              id="doc-tags"
              type="text"
              value={form.tagsInput}
              onChange={(e) => setForm({ ...form, tagsInput: e.target.value })}
              placeholder="Ex. Signé, SEO, 2026"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="doc-notes" className={labelClass}>
              Notes / Description
            </label>
            <input
              id="doc-notes"
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Résumé ou informations utiles..."
              className={inputClass}
            />
          </div>
        </div>

        {formError && (
          <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">
            {formError}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {editingId ? 'Annuler' : 'Réinitialiser'}
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {isSaving
              ? 'Enregistrement...'
              : editingId
                ? 'Mettre à jour'
                : 'Enregistrer dans le stockage'}
          </button>
        </div>
      </form>

      {/* Unified Documents Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:px-6 dark:border-slate-800">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800 self-start">
              {(
                [
                  ['all', 'Tous'],
                  ['Contrat', 'Contrats'],
                  ['Devis', 'Devis'],
                  ['Facture', 'Factures'],
                  ['Fichier client', 'Fichiers clients'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveCategory(key)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeCategory === key
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={includeGenerated}
                onChange={(e) => setIncludeGenerated(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Inclure devis & factures générés
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap flex-1 items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher document, client, mot-clé..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <select
                aria-label="Filtrer par client"
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="all">Tous les clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrer par source"
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as 'all' | 'uploaded' | 'generated')
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="all">Toutes sources</option>
                <option value="uploaded">Fichiers importés</option>
                <option value="generated">Générés par le SaaS</option>
              </select>
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {filteredRows.length} élément{filteredRows.length > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-5 py-3 sm:px-6">
                  <button
                    type="button"
                    onClick={() => toggleSort('title')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Document
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Dossier</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('size')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Taille / Statut
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Date
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-5 py-3 text-right sm:px-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Aucun document ne correspond à votre recherche.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isEdited = editingId === row.id;
                  const canPreviewInline =
                    row.source === 'uploaded' &&
                    row.hasFileContent &&
                    ['pdf', 'image', 'text'].includes(getFileKind(row.mimeType, row.fileName));

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isEdited
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3 sm:px-6 max-w-[320px]">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5">{renderFileIcon(row)}</span>
                          <div className="min-w-0">
                            <p className="font-medium text-xs text-slate-900 dark:text-slate-100 truncate">
                              {row.title}
                            </p>
                            <p className="font-mono-data text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {row.fileName || '—'}
                            </p>
                            {row.tags.length > 0 && row.source === 'uploaded' && (
                              <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                {row.tags.join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.clientName}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {row.source === 'uploaded' ? (
                          row.hasFileContent ? (
                            <span className="font-mono-data text-slate-700 dark:text-slate-300">
                              {formatFileSize(row.sizeBytes)}
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400">
                              Fiche archive
                            </span>
                          )
                        ) : (
                          <span className="text-blue-700 dark:text-blue-400">
                            {row.metaLabel || 'Auto'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatDateFr(row.date)}
                      </td>
                      <td className="px-5 py-3 text-right sm:px-6 whitespace-nowrap">
                        {row.source === 'uploaded' && row.rawDocument ? (
                          <div className="inline-flex items-center gap-1">
                            {canPreviewInline && (
                              <button
                                type="button"
                                onClick={() => handleOpenPreview(row)}
                                title="Aperçu"
                                aria-label={`Aperçu ${row.title}`}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            )}
                            {row.hasFileContent && (
                              <button
                                type="button"
                                onClick={() => handleDownloadRow(row)}
                                title="Télécharger"
                                aria-label={`Télécharger ${row.fileName}`}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                              >
                                <Download className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (row.rawDocument) handleEditDocument(row.rawDocument);
                              }}
                              title={row.hasFileContent ? 'Modifier' : 'Modifier / attacher fichier'}
                              aria-label={`Modifier ${row.title}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (row.rawDocument) onRequestDelete(row.rawDocument);
                              }}
                              title="Supprimer"
                              aria-label={`Supprimer ${row.title}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadRow(row)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
                            >
                              <Download className="h-3 w-3" />
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(row.source === 'quote' ? 'quotes' : 'invoices')
                              }
                              title={row.source === 'quote' ? 'Ouvrir Devis' : 'Ouvrir Facturation'}
                              className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40 whitespace-nowrap"
                            >
                              Ouvrir
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Inline Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Aperçu : ${preview.title}`}
        >
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px]"
            onClick={closePreview}
            aria-hidden="true"
          />
          <div className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {preview.title}
                </h3>
                <p className="font-mono-data text-xs text-slate-500 dark:text-slate-400 truncate">
                  {preview.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(preview.blob, preview.fileName)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Télécharger
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  aria-label="Fermer l’aperçu"
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 p-4 dark:bg-slate-950">
              {preview.kind === 'pdf' && preview.url && (
                <iframe
                  src={preview.url}
                  title={preview.title}
                  className="h-[72vh] w-full rounded-lg border border-slate-200 bg-white dark:border-slate-800"
                />
              )}
              {preview.kind === 'image' && preview.url && (
                <div className="flex items-center justify-center">
                  <img
                    src={preview.url}
                    alt={preview.title}
                    className="max-h-[72vh] rounded-lg border border-slate-200 object-contain shadow-sm dark:border-slate-800"
                  />
                </div>
              )}
              {preview.kind === 'text' && (
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white p-4 font-mono-data text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                  {preview.textContent}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
