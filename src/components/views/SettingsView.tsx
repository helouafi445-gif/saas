import { useRef, useState } from 'react';
import { Download, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { AppDataState, CompanySettings, CurrencyCode } from '../../types';
import { downloadJson } from '../../utils/format';

interface SettingsViewProps {
  state: AppDataState;
  onSaveSettings: (next: CompanySettings) => void;
  onImportState: (next: AppDataState) => void;
  onLoadDemo: () => void;
  onRequestClearRecords: () => void;
  onRequestFullReset: () => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function SettingsView({
  state,
  onSaveSettings,
  onImportState,
  onLoadDemo,
  onRequestClearRecords,
  onRequestFullReset,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState<CompanySettings>(state.settings);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...form,
      companyName: form.companyName.trim() || 'Expert Digital',
      monthlyTarget: Math.max(0, Number(form.monthlyTarget) || 0),
    });
  };

  const handleExportJson = () => {
    downloadJson('expert-digital-sauvegarde.json', state);
    onNotify('Sauvegarde JSON exportée.', 'success');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<AppDataState>;
        if (!Array.isArray(parsed.packs) || !Array.isArray(parsed.staff) || !Array.isArray(parsed.clients)) {
          onNotify('Le fichier JSON ne correspond pas au format Expert Digital.', 'error');
          return;
        }
        onImportState({
          packs: parsed.packs,
          staff: parsed.staff,
          clients: parsed.clients,
          events: Array.isArray(parsed.events) ? parsed.events : [],
          quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          assistantMessages: Array.isArray(parsed.assistantMessages) ? parsed.assistantMessages : [],
          latestAudit: parsed.latestAudit ?? null,
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          readAlertIds: Array.isArray(parsed.readAlertIds) ? parsed.readAlertIds : [],
          dismissedAlertIds: Array.isArray(parsed.dismissedAlertIds) ? parsed.dismissedAlertIds : [],
          activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
          users:
            Array.isArray(parsed.users) && parsed.users.length > 0
              ? parsed.users
              : state.users,
          currentUserId:
            typeof parsed.currentUserId === 'string' && parsed.currentUserId
              ? parsed.currentUserId
              : state.currentUserId,
          activeActor:
            typeof parsed.activeActor === 'string' && parsed.activeActor.trim()
              ? parsed.activeActor.trim()
              : state.activeActor ?? 'Administrateur',
          settings: { ...state.settings, ...(parsed.settings ?? {}) },
          hasDemoSeeded: Boolean(parsed.hasDemoSeeded),
        });
        if (parsed.settings) {
          setForm({ ...state.settings, ...parsed.settings });
        }
        onNotify('Données importées avec succès.', 'success');
      } catch {
        onNotify('Impossible de lire ce fichier JSON.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="animate-panel-in space-y-8 max-w-4xl">
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Paramètres
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configurez l’identité d’Expert Digital, la devise d’affichage, l’objectif mensuel et vos sauvegardes.
        </p>
      </div>

      {/* Company Settings Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Informations de l’entreprise
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Ces paramètres sont appliqués sur le tableau de bord, les formulaires et les rapports.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-name" className={labelClass}>
              Nom de l’entreprise
            </label>
            <input
              id="set-name"
              type="text"
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="set-tagline" className={labelClass}>
              Slogan / Sous-titre
            </label>
            <input
              id="set-tagline"
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="set-email" className={labelClass}>
              Email de contact
            </label>
            <input
              id="set-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="set-phone" className={labelClass}>
              Téléphone
            </label>
            <input
              id="set-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="set-address" className={labelClass}>
              Adresse
            </label>
            <input
              id="set-address"
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="set-website" className={labelClass}>
              Site web
            </label>
            <input
              id="set-website"
              type="url"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="set-currency" className={labelClass}>
              Devise par défaut
            </label>
            <select
              id="set-currency"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
              className={inputClass}
            >
              <option value="EUR">Euro (EUR — €)</option>
              <option value="MAD">Dirham marocain (MAD — DH)</option>
              <option value="USD">Dollar américain (USD — $)</option>
            </select>
          </div>

          <div>
            <label htmlFor="set-target" className={labelClass}>
              Objectif de CA mensuel ({form.currency})
            </label>
            <input
              id="set-target"
              type="number"
              min={0}
              step="500"
              value={form.monthlyTarget}
              onChange={(e) => setForm({ ...form, monthlyTarget: Number(e.target.value) })}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div className="sm:col-span-2 pt-2">
            <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 cursor-pointer dark:border-slate-700 dark:bg-slate-800/50">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Apparence sombre
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Activer le mode sombre sur l’ensemble du SaaS
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.darkMode}
                onChange={(e) => setForm({ ...form, darkMode: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
            </label>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            Enregistrer les paramètres
          </button>
        </div>
      </form>

      {/* Data Backup & Reset */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Sauvegarde et gestion des données
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Les données sont sauvegardées automatiquement dans ce navigateur. Exportez régulièrement une copie JSON.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Exporter la sauvegarde JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Importer une sauvegarde JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleImportFile}
          />

          <button
            type="button"
            onClick={onLoadDemo}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            Charger des données d’exemple
          </button>

          <button
            type="button"
            onClick={onRequestClearRecords}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-amber-700 transition-colors hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-400 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4" />
            Vider les données saisies
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Réinitialisation complète : restaure les 4 packs officiels et les réglages par défaut.
          </p>
          <button
            type="button"
            onClick={onRequestFullReset}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Réinitialiser tout
          </button>
        </div>
      </section>
    </div>
  );
}
