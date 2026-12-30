import { useMemo, useState } from 'react';
import { ArrowRight, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Client, CompanySettings, Pack, PackBillingType } from '../../types';
import { computePackPerformance } from '../../utils/analytics';
import { formatCurrency, generateId, getTodayIso } from '../../utils/format';
import { PackBanner } from '../PackBanner';

interface PacksViewProps {
  packs: Pack[];
  clients: Client[];
  settings: CompanySettings;
  onAdd: (pack: Pack) => void;
  onUpdate: (pack: Pack) => void;
  onRequestDelete: (pack: Pack) => void;
  onViewPackClients: (packId: string) => void;
}

const COLOR_OPTIONS = ['#1D4ED8', '#0F766E', '#4338CA', '#0369A1', '#334155', '#B45309'];

interface PackFormState {
  name: string;
  shortLabel: string;
  category: string;
  description: string;
  price: string;
  billingType: PackBillingType;
  deliverablesText: string;
  color: string;
}

export function PacksView({
  packs,
  clients,
  settings,
  onAdd,
  onUpdate,
  onRequestDelete,
  onViewPackClients,
}: PacksViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPack, setEditingPack] = useState<Pack | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<PackFormState>({
    name: '',
    shortLabel: '',
    category: '',
    description: '',
    price: '',
    billingType: 'Mensuel',
    deliverablesText: '',
    color: '#1D4ED8',
  });

  const performance = useMemo(
    () => computePackPerformance(packs, clients),
    [packs, clients]
  );

  const perfMap = useMemo(
    () => new Map(performance.map((p) => [p.packId, p])),
    [performance]
  );

  const openCreateModal = () => {
    setEditingPack(null);
    setError('');
    setForm({
      name: '',
      shortLabel: '',
      category: '',
      description: '',
      price: '900',
      billingType: 'Mensuel',
      deliverablesText: '',
      color: '#1D4ED8',
    });
    setModalOpen(true);
  };

  const openEditModal = (pack: Pack) => {
    setEditingPack(pack);
    setError('');
    setForm({
      name: pack.name,
      shortLabel: pack.shortLabel,
      category: pack.category,
      description: pack.description,
      price: String(pack.price),
      billingType: pack.billingType,
      deliverablesText: pack.deliverables.join('\n'),
      color: pack.color,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Le nom du pack est obligatoire.');
      return;
    }
    const price = Number(form.price);
    if (Number.isNaN(price) || price < 0) {
      setError('Veuillez saisir un tarif valide.');
      return;
    }
    const deliverables = form.deliverablesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload: Pack = {
      id: editingPack ? editingPack.id : generateId('pack'),
      name: form.name.trim(),
      shortLabel: form.shortLabel.trim() || form.name.trim(),
      category: form.category.trim() || 'Service digital',
      description: form.description.trim(),
      price,
      billingType: form.billingType,
      deliverables,
      color: form.color,
      imageUrl: editingPack?.imageUrl,
      isCore: editingPack?.isCore ?? false,
      createdAt: editingPack?.createdAt ?? getTodayIso(),
    };

    if (editingPack) {
      onUpdate(payload);
    } else {
      onAdd(payload);
    }
    setModalOpen(false);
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
            Nos Packs
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Les {packs.length} offres commerciales d’Expert Digital avec suivi dynamique du nombre de clients et des revenus.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 self-start rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 sm:self-auto whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Ajouter un pack
        </button>
      </div>

      {/* Cards Grid (2x2 on desktop for the 4 core packs) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {packs.map((pack, index) => {
          const stats = perfMap.get(pack.id);
          const clientsCount = stats?.clientsCount ?? 0;
          const revenueShare = stats?.revenueShare ?? 0;

          return (
            <article
              key={pack.id}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow duration-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <PackBanner pack={pack} />

              <div className="flex flex-1 flex-col p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      0{index + 1}. {pack.category}
                    </p>
                    <h3 className="font-display mt-1 text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {pack.name}
                    </h3>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-data text-xl font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(pack.price, settings.currency)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {pack.billingType === 'Mensuel' ? 'par mois' : 'forfait'}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {pack.description || 'Aucune description renseignée.'}
                </p>

                {pack.deliverables.length > 0 && (
                  <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-300">
                    {pack.deliverables.map((item, i) => (
                      <li key={`${pack.id}-del-${i}`} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0"
                          style={{ color: pack.color || '#1D4ED8' }}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Live Performance Strip */}
                <div className="mt-auto pt-5">
                  <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
                    <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>
                        <strong className="font-semibold text-slate-900 dark:text-slate-100">
                          {clientsCount}
                        </strong>{' '}
                        client{clientsCount > 1 ? 's' : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        CA mensuel :{' '}
                        <strong className="font-mono-data font-semibold text-slate-900 dark:text-slate-100">
                          {formatCurrency(revenueShare, settings.currency)}
                        </strong>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onViewPackClients(pack.id)}
                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
                    >
                      Voir clients
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Card CRUD Actions */}
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(pack)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Modifier
                    </button>
                    {!pack.isCore && (
                      <button
                        type="button"
                        onClick={() => onRequestDelete(pack)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Supprimer
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Add / Edit Pack Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSave}
            className="animate-modal-in relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingPack ? 'Modifier le pack' : 'Nouveau pack de services'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="pack-name" className={labelClass}>
                  Nom du pack *
                </label>
                <input
                  id="pack-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex. Identité visuelle & Branding"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="pack-short" className={labelClass}>
                    Libellé court
                  </label>
                  <input
                    id="pack-short"
                    type="text"
                    value={form.shortLabel}
                    onChange={(e) => setForm({ ...form, shortLabel: e.target.value })}
                    placeholder="Ex. Branding"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="pack-cat" className={labelClass}>
                    Catégorie
                  </label>
                  <input
                    id="pack-cat"
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="Ex. Design"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="pack-price" className={labelClass}>
                    Tarif de référence ({settings.currency}) *
                  </label>
                  <input
                    id="pack-price"
                    type="number"
                    min={0}
                    step="50"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="pack-billing" className={labelClass}>
                    Facturation
                  </label>
                  <select
                    id="pack-billing"
                    value={form.billingType}
                    onChange={(e) =>
                      setForm({ ...form, billingType: e.target.value as PackBillingType })
                    }
                    className={inputClass}
                  >
                    <option value="Mensuel">Mensuel</option>
                    <option value="Forfait">Forfait</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="pack-desc" className={labelClass}>
                  Description
                </label>
                <textarea
                  id="pack-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="pack-deliv" className={labelClass}>
                  Livrables inclus (un par ligne)
                </label>
                <textarea
                  id="pack-deliv"
                  rows={4}
                  value={form.deliverablesText}
                  onChange={(e) => setForm({ ...form, deliverablesText: e.target.value })}
                  placeholder={'Audit initial\nPlan d’action\nReporting mensuel'}
                  className={inputClass}
                />
              </div>

              <div>
                <span className={labelClass}>Couleur graphique</span>
                <div className="flex items-center gap-2">
                  {COLOR_OPTIONS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setForm({ ...form, color: hex })}
                      aria-label={`Couleur ${hex}`}
                      className={`h-7 w-7 rounded-md transition-transform ${
                        form.color === hex
                          ? 'scale-110 ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-slate-900'
                          : ''
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                {editingPack ? 'Enregistrer' : 'Créer le pack'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
