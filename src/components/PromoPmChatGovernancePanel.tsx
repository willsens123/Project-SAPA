import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  GitBranch,
  Megaphone,
  MessageSquareText,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { ChatAutoLogItem, ChatAutoRule } from '../chatAutoSalurData';
import { DonasiOrder } from '../donasiData';
import { IdentitasItem } from '../identitasData';
import { ResiItem } from '../resiData';
import { SalurOrder, SalurProduct } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  AppView,
  KontenPromosiItem,
  ListPMItem,
  TemplatePMItem,
  TimelinePMJourney,
} from '../types';
import { ViaTransaksiSalurItem } from '../viaSalurData';
import {
  PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT,
  PromoPmChatGovernanceIssue,
  PromoPmChatPillar,
  buildPromoPmChatGovernanceDigest,
  executeOneClickHealChatAutoRulesAndLogs,
  executeOneClickHealKontenPromosiAttribution,
  executeOneClickHealPipelineAndRincianPm,
  executeOneClickHealTemplatePmAndBindings,
} from '../utils/promoPmChatGovernanceAuditHelper';

export type PromoPmChatPanelMode =
  | 'konten_promosi'
  | 'pipeline_pm'
  | 'rincian_timeline'
  | 'template_pm'
  | 'chat_auto';

interface PromoPmChatGovernancePanelProps {
  mode: PromoPmChatPanelMode;
  kontenPromosiList?: KontenPromosiItem[];
  templatePMList?: TemplatePMItem[];
  listPMList?: ListPMItem[];
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  identitasList?: IdentitasItem[];
  viaSalurList?: ViaTransaksiSalurItem[];
  chatAutoRules?: ChatAutoRule[];
  chatAutoLogs?: ChatAutoLogItem[];
  resiList?: ResiItem[];
  timelineJourneys?: TimelinePMJourney[];
  currentActorName?: string;
  onUpdateKontenPromosiList?: (updated: KontenPromosiItem[]) => void;
  onUpdateTemplatePMList?: (updated: TemplatePMItem[]) => void;
  onUpdateListPMList?: (updated: ListPMItem[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
  onLocalStateSynced?: () => void;
}

const MODE_META: Record<
  PromoPmChatPanelMode,
  {
    title: string;
    subtitle: string;
    defaultPillar: PromoPmChatPillar | 'all';
  }
> = {
  konten_promosi: {
    title: 'Kendali Atribusi Konten Promosi, Template & Pipeline PM',
    subtitle:
      'Audit keselarasan angka transaksi lintas modul, jendela pengamatan, serta keterhubungan target item promosi.',
    defaultPillar: 'konten_promosi',
  },
  pipeline_pm: {
    title: 'Kendali Pipeline PM, Rincian Broadcast & Template Aktif',
    subtitle:
      'Deteksi dini ketidaksesuaian progres kartu pipeline, target blacklist tertunda, dan tautan identitas penerima.',
    defaultPillar: 'pipeline_rincian',
  },
  rincian_timeline: {
    title: 'Kendali Rincian List PM, Format Nomor & Perjalanan Timeline',
    subtitle:
      'Pastikan nomor WhatsApp +62, identitasId, template pesan baris, dan konsistensi progres selalu akurat.',
    defaultPillar: 'pipeline_rincian',
  },
  template_pm: {
    title: 'Kendali Master Template PM & Binding Chat Auto S-SALUR',
    subtitle:
      'Perbaikan tautan ID template yang patah dari aturan otomatis, lampiran gambar kosong, serta metadata proyek.',
    defaultPillar: 'template_pm',
  },
  chat_auto: {
    title: 'Kendali Chat Auto S-SALUR, Kanal Via & Sinkronisasi List PM',
    subtitle:
      'Validasi ID kanal Via, tumpang-tindih aturan resi, penghitung log historis, dan sinkronisasi kartu List PM.',
    defaultPillar: 'chat_auto',
  },
};

const PILLAR_LABELS: Record<PromoPmChatPillar, string> = {
  konten_promosi: 'Konten Promosi',
  template_pm: 'Template PM',
  pipeline_rincian: 'Pipeline & Rincian',
  chat_auto: 'Chat Auto S-SALUR',
};

export const PromoPmChatGovernancePanel: React.FC<
  PromoPmChatGovernancePanelProps
> = ({
  mode,
  kontenPromosiList,
  templatePMList,
  listPMList,
  salurItems,
  salurOrders,
  donasiOrders,
  transaksiAjarList,
  identitasList,
  viaSalurList,
  chatAutoRules,
  chatAutoLogs,
  resiList,
  timelineJourneys,
  currentActorName = 'Admin Promosi & PM',
  onUpdateKontenPromosiList,
  onUpdateTemplatePMList,
  onUpdateListPMList,
  onNavigateView,
  onShowToast,
  onLocalStateSynced,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyPriority, setOnlyPriority] = useState(false);
  const [activePillar, setActivePillar] = useState<PromoPmChatPillar | 'all'>(
    MODE_META[mode].defaultPillar
  );

  useEffect(() => {
    setActivePillar(MODE_META[mode].defaultPillar);
  }, [mode]);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT, bump);
    window.addEventListener('list_pm_updated', bump);
    return () => {
      window.removeEventListener(PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT, bump);
      window.removeEventListener('list_pm_updated', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildPromoPmChatGovernanceDigest({
        kontenPromosiList,
        templatePMList,
        listPMList,
        salurItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        identitasList,
        viaSalurList,
        chatAutoRules,
        chatAutoLogs,
        resiList,
        timelineJourneys,
      }),
    [
      kontenPromosiList,
      templatePMList,
      listPMList,
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      identitasList,
      viaSalurList,
      chatAutoRules,
      chatAutoLogs,
      resiList,
      timelineJourneys,
      syncTick,
    ]
  );

  const visibleIssues = useMemo(() => {
    let base: PromoPmChatGovernanceIssue[];
    if (activePillar === 'konten_promosi') {
      base = digest.kontenPromosiIssues;
    } else if (activePillar === 'template_pm') {
      base = digest.templatePmIssues;
    } else if (activePillar === 'pipeline_rincian') {
      base = digest.pipelineRincianIssues;
    } else if (activePillar === 'chat_auto') {
      base = digest.chatAutoIssues;
    } else {
      base = digest.allIssues;
    }

    return base.filter((issue) => {
      if (
        onlyPriority &&
        issue.severity !== 'CRITICAL' &&
        issue.severity !== 'HIGH'
      ) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.detail.toLowerCase().includes(q) ||
        issue.entityLabel.toLowerCase().includes(q)
      );
    });
  }, [digest, activePillar, onlyPriority, searchQuery]);

  const modeScopedCount = useMemo(() => {
    if (mode === 'konten_promosi') return digest.kontenPromosiIssues.length;
    if (mode === 'template_pm') return digest.templatePmIssues.length;
    if (mode === 'pipeline_pm' || mode === 'rincian_timeline') {
      return digest.pipelineRincianIssues.length;
    }
    if (mode === 'chat_auto') return digest.chatAutoIssues.length;
    return digest.totalIssueCount;
  }, [digest, mode]);

  const handleHealKonten = () => {
    const r = executeOneClickHealKontenPromosiAttribution({
      kontenPromosiList,
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      onUpdateKontenPromosiList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onLocalStateSynced?.();
    onShowToast?.(
      `Atribusi Konten Promosi disinkronkan: ${r.kontenUpdated} konten diperbarui, ${r.targetsAligned} target item ditautkan.`
    );
  };

  const handleHealTemplate = () => {
    const r = executeOneClickHealTemplatePmAndBindings({
      templatePMList,
      chatAutoRules,
      listPMList,
      salurOrders,
      onUpdateTemplatePMList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onLocalStateSynced?.();
    onShowToast?.(
      `Template PM & Relasi dirapikan: ${r.templatesUpdated} template diperbarui, ${r.rulesRelinked} tautan aturan diperbaiki.`
    );
  };

  const handleHealPipeline = () => {
    const r = executeOneClickHealPipelineAndRincianPm({
      listPMList,
      identitasList,
      templatePMList,
      onUpdateListPMList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onLocalStateSynced?.();
    onShowToast?.(
      `Pipeline & Rincian PM dirapikan: ${r.campaignsUpdated} proyek PM, ${r.rowsNormalized} baris penerima dinormalisasi.`
    );
  };

  const handleHealChatAuto = () => {
    const r = executeOneClickHealChatAutoRulesAndLogs({
      chatAutoRules,
      chatAutoLogs,
      templatePMList,
      viaSalurList,
      resiList,
      listPMList,
      onUpdateListPMList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onLocalStateSynced?.();
    onShowToast?.(
      `Chat Auto S-SALUR disinkronkan: ${r.rulesUpdated} aturan, ${r.logsUpdated} log, ${r.listPmSynced} kartu List PM aktif.`
    );
  };

  const runContextualAction = () => {
    if (mode === 'konten_promosi') return handleHealKonten();
    if (mode === 'template_pm') return handleHealTemplate();
    if (mode === 'chat_auto') return handleHealChatAuto();
    return handleHealPipeline();
  };

  const meta = MODE_META[mode];

  const getSeverityTextClass = (sev: PromoPmChatGovernanceIssue['severity']) => {
    if (sev === 'CRITICAL') return 'text-rose-600 dark:text-rose-400';
    if (sev === 'HIGH') return 'text-amber-600 dark:text-amber-400';
    if (sev === 'MEDIUM') return 'text-sky-600 dark:text-sky-400';
    return 'text-slate-500 dark:text-slate-400';
  };

  const renderModeIcon = () => {
    if (mode === 'konten_promosi') return <Megaphone className="w-4 h-4" />;
    if (mode === 'template_pm') return <FileText className="w-4 h-4" />;
    if (mode === 'chat_auto') return <MessageSquareText className="w-4 h-4" />;
    return <GitBranch className="w-4 h-4" />;
  };

  const navTargets: Array<{ view: AppView; label: string }> = [
    { view: 'kontenPromosi', label: 'Konten Promosi' },
    { view: 'pipelinePM', label: 'Pipeline PM' },
    { view: 'rincianListPM', label: 'Rincian List PM' },
    { view: 'templatePM', label: 'Template PM' },
    { view: 'timelinePM', label: 'Timeline PM' },
    { view: 'autoInputListPMKhususSalur', label: 'Auto Input & Chat S-SALUR' },
  ];

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
      {/* Compact Top Control Header */}
      <div className="px-4 sm:px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              digest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {digest.totalIssueCount > 0 ? renderModeIcon() : (
              <CheckCircle2 className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              {meta.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {meta.subtitle}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono tabular-nums font-semibold">
                {digest.kontenPromosiIssues.length} konten
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.templatePmIssues.length} template
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.pipelineRincianIssues.length} pipeline/rincian
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.chatAutoIssues.length} chat auto
              </span>
              {digest.criticalCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {digest.criticalCount} kritis
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {modeScopedCount > 0 && (
            <button
              type="button"
              onClick={runContextualAction}
              className="px-3.5 py-2 rounded-xl bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Perbaiki Modul Ini (
                <span className="font-mono tabular-nums">{modeScopedCount}</span>)
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>
              {isExpanded ? 'Tutup Rincian Audit' : 'Buka Workbench Audit'}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({digest.totalIssueCount})
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable 4-Pillar Audit Workbench */}
      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-4 space-y-4">
          {/* Pillar Tabs + Search & Priority Filter */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActivePillar('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activePillar === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Semua (<span className="font-mono tabular-nums">{digest.totalIssueCount}</span>)
              </button>
              {(Object.keys(PILLAR_LABELS) as PromoPmChatPillar[]).map(
                (pillarKey) => {
                  const count =
                    pillarKey === 'konten_promosi'
                      ? digest.kontenPromosiIssues.length
                      : pillarKey === 'template_pm'
                      ? digest.templatePmIssues.length
                      : pillarKey === 'pipeline_rincian'
                      ? digest.pipelineRincianIssues.length
                      : digest.chatAutoIssues.length;
                  return (
                    <button
                      key={pillarKey}
                      type="button"
                      onClick={() => setActivePillar(pillarKey)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        activePillar === pillarKey
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {PILLAR_LABELS[pillarKey]} (
                      <span className="font-mono tabular-nums">{count}</span>)
                    </button>
                  );
                }
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari temuan atau aturan..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#05828e]/30"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyPriority((p) => !p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  onlyPriority
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Hanya Kritis &amp; Tinggi
              </button>
            </div>
          </div>

          {/* 4 Pillar 1-Click Healing Action Row */}
          <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            {digest.kontenPromosiIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealKonten}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>
                  Sinkronkan Atribusi Konten (
                  <span className="font-mono tabular-nums">
                    {digest.kontenPromosiIssues.filter((i) => i.canAutoFix).length}
                  </span>
                  )
                </span>
              </button>
            )}

            {digest.templatePmIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealTemplate}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  Perbaiki Binding Template (
                  <span className="font-mono tabular-nums">
                    {digest.templatePmIssues.filter((i) => i.canAutoFix).length}
                  </span>
                  )
                </span>
              </button>
            )}

            {digest.pipelineRincianIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealPipeline}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>
                  Rapikan Pipeline &amp; Rincian (
                  <span className="font-mono tabular-nums">
                    {
                      digest.pipelineRincianIssues.filter((i) => i.canAutoFix)
                        .length
                    }
                  </span>
                  )
                </span>
              </button>
            )}

            {digest.chatAutoIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealChatAuto}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>
                  Sinkronkan Chat Auto (
                  <span className="font-mono tabular-nums">
                    {digest.chatAutoIssues.filter((i) => i.canAutoFix).length}
                  </span>
                  )
                </span>
              </button>
            )}
          </div>

          {/* Findings List */}
          {visibleIssues.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {digest.totalIssueCount === 0
                ? 'Seluruh data Konten Promosi, Pipeline PM, Template PM, dan Chat Auto S-SALUR sudah selaras.'
                : 'Tidak ada temuan pada filter pilar atau pencarian saat ini.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {visibleIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span
                        className={`font-mono font-bold inline-flex items-center gap-1 ${getSeverityTextClass(
                          issue.severity
                        )}`}
                      >
                        {issue.severity === 'CRITICAL' ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {issue.severity}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        {PILLAR_LABELS[issue.pillar]}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {issue.entityLabel}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {issue.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {issue.detail} — <span className="italic">{issue.impact}</span>
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-2 pt-1 sm:pt-0">
                    {issue.canAutoFix ? (
                      <span className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400 whitespace-nowrap">
                        Siap 1-Klik
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        Perlu Tinjauan Manual
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Cross-Module Quick Navigation */}
          {onNavigateView && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Buka modul terkait:
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {navTargets.map((target) => (
                  <button
                    key={target.view}
                    type="button"
                    onClick={() => onNavigateView(target.view)}
                    className="inline-flex items-center gap-1 font-semibold text-[#05828e] dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>{target.label}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
