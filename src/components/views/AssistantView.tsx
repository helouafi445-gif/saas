import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lightbulb,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppDataState, AssistantMessage, BusinessAuditResult } from '../../types';
import { buildBusinessSnapshot } from '../../utils/assistant';
import { formatCurrency, generateId } from '../../utils/format';

interface AssistantViewProps {
  state: AppDataState;
  messages: AssistantMessage[];
  latestAudit: BusinessAuditResult | null;
  onUpdateMessages: (next: AssistantMessage[]) => void;
  onUpdateAudit: (audit: BusinessAuditResult | null) => void;
  onClearConversation: () => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const SUGGESTED_PROMPTS = [
  'Quel pack génère le plus de revenus et lequel mérite un effort commercial ?',
  'Quelles factures dois-je relancer en priorité et pour quel montant ?',
  'Analyse ma marge nette et propose 3 leviers pour l’augmenter.',
  'Comment est répartie la charge de travail entre mes collaborateurs ?',
  'Quels clients actifs arrivent bientôt à renouvellement ?',
];

function renderInlineBold(text: string) {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{seg}</span>;
  });
}

function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0 || !listType) return;
    if (listType === 'ul') {
      nodes.push(
        <ul key={`${keyPrefix}-ul`} className="my-2 list-disc space-y-1 pl-5">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineBold(item)}</li>
          ))}
        </ul>
      );
    } else {
      nodes.push(
        <ol key={`${keyPrefix}-ol`} className="my-2 list-decimal space-y-1 pl-5">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineBold(item)}</li>
          ))}
        </ol>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`l-${idx}`);
      return;
    }

    if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      flushList(`l-${idx}`);
      const clean = line.replace(/^#{1,3}\s+/, '');
      nodes.push(
        <h4
          key={`h-${idx}`}
          className="mt-3 mb-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          {renderInlineBold(clean)}
        </h4>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (listType !== 'ul') {
        flushList(`l-${idx}`);
        listType = 'ul';
      }
      listItems.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+\.\s+(.*)$/);
    if (orderedMatch) {
      if (listType !== 'ol') {
        flushList(`l-${idx}`);
        listType = 'ol';
      }
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(`l-${idx}`);
    nodes.push(
      <p key={`p-${idx}`} className="my-1.5 leading-relaxed">
        {renderInlineBold(line)}
      </p>
    );
  });

  flushList('end');
  return <div className="text-sm text-slate-700 dark:text-slate-300">{nodes}</div>;
}

export function AssistantView({
  state,
  messages,
  latestAudit,
  onUpdateMessages,
  onUpdateAudit,
  onClearConversation,
  onNotify,
}: AssistantViewProps) {
  const [question, setQuestion] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [chatError, setChatError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const snapshot = useMemo(() => buildBusinessSnapshot(state), [state]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isSending]);

  const handleRunAudit = async () => {
    setIsAnalyzing(true);
    setAuditError('');
    try {
      const response = await fetch('/api/assistant/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      });
      const data = (await response.json()) as { audit?: BusinessAuditResult; error?: string };
      if (!response.ok || !data.audit) {
        throw new Error(data.error || 'Impossible de générer le diagnostic IA.');
      }
      onUpdateAudit(data.audit);
      onNotify('Diagnostic IA généré à partir de vos données actuelles.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l’analyse IA.';
      setAuditError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? question).trim();
    if (!trimmed || isSending) return;

    const userMsg: AssistantMessage = {
      id: generateId('msg'),
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextWithUser = [...messages, userMsg];
    onUpdateMessages(nextWithUser);
    setQuestion('');
    setChatError('');
    setIsSending(true);

    try {
      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          snapshot,
        }),
      });
      const data = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Impossible d’obtenir une réponse de l’assistant.');
      }

      const aiMsg: AssistantMessage = {
        id: generateId('msg'),
        role: 'assistant',
        text: data.reply,
        createdAt: new Date().toISOString(),
      };
      onUpdateMessages([...nextWithUser, aiMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de communication avec l’assistant IA.';
      setChatError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handleExportReport = () => {
    if (!latestAudit && messages.length === 0) {
      onNotify('Lancez d’abord une analyse ou une conversation avant d’exporter.', 'info');
      return;
    }
    const parts: string[] = [
      `RAPPORT ASSISTANT IA — ${state.settings.companyName || 'Expert Digital'}`,
      `Généré le ${new Date().toLocaleDateString('fr-FR')}`,
      '',
    ];

    if (latestAudit) {
      parts.push(
        `SCORE DE SANTÉ : ${latestAudit.healthScore} / 100 (${latestAudit.healthLabel})`,
        '',
        'SYNTHÈSE EXÉCUTIVE',
        latestAudit.executiveSummary,
        '',
        'POINTS FORTS',
        ...latestAudit.strengths.map((s) => `- ${s.title} : ${s.detail}`),
        '',
        'RISQUES & VIGILANCE',
        ...latestAudit.risks.map((r) => `- [${r.severity}] ${r.title} : ${r.detail}`),
        '',
        'RECOMMANDATIONS PRIORITAIRES',
        ...latestAudit.recommendations.map(
          (rec) => `- (${rec.category} · Impact ${rec.impact}) ${rec.title} : ${rec.action}`
        ),
        ''
      );
    }

    if (messages.length > 0) {
      parts.push('HISTORIQUE DES ÉCHANGES');
      for (const m of messages) {
        parts.push(
          '',
          m.role === 'user' ? 'Dirigeant :' : 'Assistant IA :',
          m.text
        );
      }
    }

    const blob = new Blob([parts.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'expert-digital-analyse-ia.txt');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Rapport d’analyse exporté.', 'success');
  };

  const scoreBarColor =
    !latestAudit
      ? 'bg-slate-300'
      : latestAudit.healthScore >= 75
        ? 'bg-emerald-600'
        : latestAudit.healthScore >= 50
          ? 'bg-blue-700'
          : 'bg-amber-500';

  const scoreTextColor =
    !latestAudit
      ? 'text-slate-900 dark:text-slate-100'
      : latestAudit.healthScore >= 75
        ? 'text-emerald-700 dark:text-emerald-400'
        : latestAudit.healthScore >= 50
          ? 'text-blue-700 dark:text-blue-400'
          : 'text-amber-700 dark:text-amber-400';

  return (
    <div className="animate-panel-in space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Assistant IA
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Analyse intelligente de vos clients, packs, devis, factures, paiements, finances et charge d’équipe en temps réel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter
          </button>
          <button
            type="button"
            onClick={handleRunAudit}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isAnalyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isAnalyzing ? 'Analyse en cours...' : latestAudit ? 'Actualiser l’audit' : 'Lancer l’audit complet'}
          </button>
        </div>
      </div>

      {/* Live Database Context Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">MRR Actif</p>
          <p className="font-mono-data mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(snapshot.kpis.monthlyRecurringRevenue, state.settings.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Clients actifs</p>
          <p className="font-mono-data mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
            {snapshot.kpis.activeClients} / {snapshot.kpis.totalClients}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bénéfice net (12m)</p>
          <p
            className={`font-mono-data mt-1 text-base font-semibold ${
              snapshot.kpis.netProfit12m >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatCurrency(snapshot.kpis.netProfit12m, state.settings.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Impayés restants</p>
          <p className="font-mono-data mt-1 text-base font-semibold text-red-700 dark:text-red-400">
            {formatCurrency(snapshot.kpis.remainingUnpaid, state.settings.currency)}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Factures en retard</p>
          <p className="font-mono-data mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
            {snapshot.kpis.overdueInvoicesCount}
          </p>
        </div>
      </div>

      {/* Executive Audit Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Diagnostic exécutif
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {latestAudit?.generatedAt
                ? `Dernière analyse effectuée le ${new Date(latestAudit.generatedAt).toLocaleString('fr-FR', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Lancez un audit en un clic pour évaluer la santé globale de votre agence.'}
            </p>
          </div>
        </div>

        {auditError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
            {auditError}
          </div>
        )}

        {isAnalyzing && !latestAudit ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-blue-700 dark:text-blue-400" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              Analyse de vos indicateurs en cours...
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Consolidation des clients, des packs, des factures impayées et de la rentabilité.
            </p>
          </div>
        ) : !latestAudit ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <Sparkles className="h-7 w-7 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              Aucun diagnostic enregistré pour le moment
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Obtenez un score de santé sur 100, une synthèse chiffrée, les risques prioritaires et un plan d’action concret basé sur votre base locale.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            {/* Score + Summary */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[240px_1fr] items-center rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Score de santé global
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className={`font-mono-data text-3xl font-semibold ${scoreTextColor}`}>
                    {latestAudit.healthScore}
                  </span>
                  <span className="font-mono-data text-xs text-slate-400">/ 100</span>
                  <span className={`ml-auto text-xs font-semibold ${scoreTextColor}`}>
                    {latestAudit.healthLabel}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${scoreBarColor}`}
                    style={{ width: `${latestAudit.healthScore}%` }}
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5 dark:border-slate-700">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Synthèse exécutive
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {latestAudit.executiveSummary}
                </p>
              </div>
            </div>

            {/* Strengths & Risks */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Points forts
                </div>
                <ul className="mt-3 space-y-3">
                  {latestAudit.strengths.map((item, idx) => (
                    <li key={idx} className="text-xs">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Risques et points de vigilance
                </div>
                <ul className="mt-3 space-y-3">
                  {latestAudit.risks.map((item, idx) => (
                    <li key={idx} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <span
                          className={`font-medium shrink-0 ${
                            item.severity === 'Élevée'
                              ? 'text-red-700 dark:text-red-400'
                              : item.severity === 'Modérée'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.severity}
                        </span>
                      </div>
                      <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Actionable Recommendations */}
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400 mb-3">
                <Lightbulb className="h-4 w-4 shrink-0" />
                Plan d’action recommandé
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {latestAudit.recommendations.map((rec, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                      <span className="text-slate-500 dark:text-slate-400">{rec.category}</span>
                      <span
                        className={
                          rec.impact === 'Élevé'
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        Impact {rec.impact.toLowerCase()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rec.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {rec.action}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Interactive Q&A Chat */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Dialogue analytique
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Posez n’importe quelle question sur vos chiffres, vos clients ou votre stratégie.
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearConversation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-red-400 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Effacer
            </button>
          )}
        </div>

        {/* Suggested Prompts */}
        <div className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3 sm:px-6 dark:border-slate-800">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isSending}
              onClick={() => handleSendMessage(prompt)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-300"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Messages Thread */}
        <div className="max-h-[460px] min-h-[240px] overflow-y-auto px-5 py-5 sm:px-6 space-y-4">
          {messages.length === 0 ? (
            <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Prêt à analyser vos données Expert Digital
              </p>
              <p className="mt-1 max-w-md text-xs">
                Sélectionnez une question rapide ci-dessus ou rédigez votre propre demande en bas de cette section.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white dark:bg-blue-700 text-sm'
                      : 'border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                  ) : (
                    <SafeMarkdown content={msg.text} />
                  )}
                </div>
              </div>
            ))
          )}

          {isSending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700 dark:text-blue-400" />
                Analyse de votre base en cours...
              </div>
            </div>
          )}

          {chatError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
              {chatError}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
          className="flex items-end gap-2.5 border-t border-slate-200 p-4 sm:px-6 dark:border-slate-800"
        >
          <textarea
            rows={1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendMessage();
              }
            }}
            placeholder="Posez une question sur vos revenus, clients, factures impayées ou marges..."
            className="flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={isSending || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            Envoyer
          </button>
        </form>
      </section>
    </div>
  );
}
