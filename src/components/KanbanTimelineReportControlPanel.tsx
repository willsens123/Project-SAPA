import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Kanban,
  ListTodo,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { PapanTrelloCard } from '../papanTrelloData';
import { SapaTimelineTask } from '../timelineProyekSapaData';
import { AppView, KaryawanItem, ProjectItem, TodoTaskItem } from '../types';
import {
  KanbanTimelineReportIssue,
  KanbanTimelineReportPillar,
  buildKanbanTimelineReportGovernanceDigest,
  executeOneClickHealAllKanbanTimelineReport,
  executeOneClickHealKanbanCards,
  executeOneClickHealReportAccuracy,
  executeOneClickHealTimelineReconciliation,
  subscribeKanbanTimelineReportEvents,
} from '../utils/kanbanTimelineReportGovernanceHelper';

export type KanbanTimelineReportPanelMode = 'kanban' | 'timeline' | 'report';

interface KanbanTimelineReportControlPanelProps {
  mode: KanbanTimelineReportPanelMode;
  cards?: PapanTrelloCard[];
  timelineTasks?: SapaTimelineTask[];
  projectTodos?: Record<string, TodoTaskItem[]>;
  projects?: ProjectItem[];
  karyawanList?: KaryawanItem[];
  currentAdminName?: string;
  onUpdateCards?: (next: PapanTrelloCard[]) => void;
  onUpdateTimelineTasks?: (next: SapaTimelineTask[]) => void;
  onUpdateAllProjectTodos?: (next: Record<string, TodoTaskItem[]>) => void;
  onNavigateView?: (view: AppView) => void;
  onNavigateToPapanTrello?: () => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_PILLAR_BY_MODE: Record<
  KanbanTimelineReportPanelMode,
  KanbanTimelineReportPillar
> = {
  kanban: 'kanban_cards',
  timeline: 'timeline_reconciliation',
  report: 'report_accuracy',
};

const PILLAR_META: Record<
  KanbanTimelineReportPillar,
  { label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }
> = {
  kanban_cards: {
    label: 'Sinkronisasi & Kebersihan Kartu Kanban',
    shortLabel: 'Kartu Kanban',
    icon: Kanban,
  },
  timeline_reconciliation: {
    label: 'Rekonsiliasi Kegiatan Aktual vs Timeline',
    shortLabel: 'Timeline',
    icon: Clock,
  },
  report_accuracy: {
    label: 'Akurasi Pemetaan & Kelengkapan Laporan',
    shortLabel: 'Laporan To-Do',
    icon: ListTodo,
  },
  cross_module_sync: {
    label: 'Kesinambungan Sinyal Lintas Modul',
    shortLabel: 'Sinkronisasi',
    icon: RefreshCw,
  },
};

export const KanbanTimelineReportControlPanel: React.FC<
  KanbanTimelineReportControlPanelProps
> = ({
  mode,
  cards,
  timelineTasks,
  projectTodos,
  projects,
  karyawanList,
  currentAdminName = 'Admin YPPLN',
  onUpdateCards,
  onUpdateTimelineTasks,
  onUpdateAllProjectTodos,
  onNavigateView,
  onNavigateToPapanTrello,
  onShowToast,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activePillar, setActivePillar] = useState<KanbanTimelineReportPillar>(
    DEFAULT_PILLAR_BY_MODE[mode]
  );
  const [syncTick, setSyncTick] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  useEffect(() => {
    setActivePillar(DEFAULT_PILLAR_BY_MODE[mode]);
  }, [mode]);

  useEffect(() => {
    return subscribeKanbanTimelineReportEvents(() => {
      setSyncTick((prev) => prev + 1);
    });
  }, []);

  const digest = useMemo(
    () =>
      buildKanbanTimelineReportGovernanceDigest({
        cards,
        timelineTasks,
        projectTodos,
        projects,
        karyawanList,
      }),
    [cards, timelineTasks, projectTodos, projects, karyawanList, syncTick]
  );

  const visibleIssues = useMemo<KanbanTimelineReportIssue[]>(() => {
    if (activePillar === 'kanban_cards') return digest.kanbanIssues;
    if (activePillar === 'timeline_reconciliation') return digest.timelineIssues;
    if (activePillar === 'report_accuracy') return digest.reportIssues;
    return digest.syncIssues;
  }, [activePillar, digest]);

  const pillarCountMap: Record<KanbanTimelineReportPillar, number> = {
    kanban_cards: digest.pillar1IssueCount,
    timeline_reconciliation: digest.pillar2IssueCount,
    report_accuracy: digest.pillar3IssueCount,
    cross_module_sync: digest.pillar4IssueCount,
  };

  const notify = (msg: string) => {
    setLastFeedback(msg);
    onShowToast?.(msg);
    setSyncTick((prev) => prev + 1);
  };

  const handleHealPillar = (
    pillar: KanbanTimelineReportPillar,
    targetIssueId?: string
  ) => {
    if (pillar === 'kanban_cards') {
      const r = executeOneClickHealKanbanCards({
        cards,
        projectTodos,
        projects,
        karyawanList,
        targetIssueId,
        onUpdateCards,
        actorName: currentAdminName,
      });
      const total =
        r.orphansRemoved +
        r.duplicatesMerged +
        r.driftsAligned +
        r.kendalaFilled +
        r.picsFilled +
        r.deadlinesFixed;
      notify(
        total > 0
          ? `Kanban dirapikan: ${r.orphansRemoved} yatim, ${r.duplicatesMerged} duplikat, ${r.driftsAligned} drift, ${r.picsFilled} PIC, ${r.kendalaFilled} kendala, ${r.deadlinesFixed} tenggat.`
          : 'Tidak ada isu Kanban otomatis yang perlu diperbaiki.'
      );
      return;
    }

    if (pillar === 'timeline_reconciliation') {
      const r = executeOneClickHealTimelineReconciliation({
        timelineTasks,
        cards,
        karyawanList,
        targetIssueId,
        onUpdateTimelineTasks,
        actorName: currentAdminName,
      });
      const total =
        r.boundsNormalized +
        r.realTimelinesSynced +
        r.statusesAligned +
        r.picDivisiAligned;
      notify(
        total > 0
          ? `Timeline direkonsiliasi: ${r.realTimelinesSynced} realisasi, ${r.statusesAligned} status, ${r.picDivisiAligned} PIC/divisi, ${r.boundsNormalized} rentang.`
          : 'Tidak ada deviasi Timeline otomatis yang perlu diselaraskan.'
      );
      return;
    }

    if (pillar === 'report_accuracy') {
      const r = executeOneClickHealReportAccuracy({
        projectTodos,
        timelineTasks,
        projects,
        karyawanList,
        targetIssueId,
        onUpdateAllProjectTodos,
        onUpdateTimelineTasks,
        actorName: currentAdminName,
      });
      const total = r.picsFilled + r.deadlinesDerived;
      notify(
        total > 0
          ? `Laporan To-Do diperbarui: ${r.picsFilled} PIC dilengkapi & ${r.deadlinesDerived} tenggat Timeline diturunkan.`
          : 'Seluruh item Laporan To-Do otomatis sudah lengkap.'
      );
      return;
    }

    const r = executeOneClickHealAllKanbanTimelineReport({
      cards,
      timelineTasks,
      projectTodos,
      projects,
      karyawanList,
      onUpdateCards,
      onUpdateTimelineTasks,
      onUpdateAllProjectTodos,
      actorName: currentAdminName,
    });
    notify(
      `Sinkronisasi selesai: ${r.kanbanFixed} Kanban, ${r.timelineFixed} Timeline, ${r.reportFixed} Laporan To-Do dirapikan.`
    );
  };

  const healthColor =
    digest.healthScorePct >= 85
      ? 'text-emerald-700 dark:text-emerald-400'
      : digest.healthScorePct >= 65
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-rose-700 dark:text-rose-400';

  const activeFixableCount = visibleIssues.filter((i) => i.canAutoFix).length;

  return (
    <div className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Compact Header Strip */}
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
              digest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
                : digest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-900/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {digest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                Kendali Alur Kanban, Timeline &amp; Laporan To-Do
              </h3>
              <span className={`font-mono tabular-nums text-xs font-bold ${healthColor}`}>
                Kesehatan {digest.healthScorePct}%
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>
                Kanban: <strong className="text-slate-800 dark:text-slate-200">{digest.pillar1IssueCount}</strong>
              </span>
              <span>
                Timeline: <strong className="text-slate-800 dark:text-slate-200">{digest.pillar2IssueCount}</strong>
              </span>
              <span>
                Laporan: <strong className="text-slate-800 dark:text-slate-200">{digest.pillar3IssueCount}</strong>
              </span>
              {digest.criticalCount > 0 && (
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  {digest.criticalCount} kritis
                </span>
              )}
              <span className="text-slate-400 dark:text-slate-500">
                dicek {digest.summaryMetrics.lastEvaluatedAt}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={() => handleHealPillar('cross_module_sync')}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sinkron &amp; Pulihkan ({digest.autoFixableCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Detail' : 'Lihat Temuan'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable 4-Pillar Body */}
      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
          {/* Tabs */}
          <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-3 flex-wrap border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(Object.keys(PILLAR_META) as KanbanTimelineReportPillar[]).map((key) => {
                const meta = PILLAR_META[key];
                const Icon = meta.icon;
                const active = activePillar === key;
                const count = pillarCountMap[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActivePillar(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                      active
                        ? 'bg-white dark:bg-slate-800 border-[#05828e] text-[#05828e] dark:text-teal-400'
                        : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{meta.shortLabel}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80">
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeFixableCount > 0 && activePillar !== 'cross_module_sync' && (
                <button
                  type="button"
                  onClick={() => handleHealPillar(activePillar)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Perbaiki Semua Pilar ({activeFixableCount})</span>
                </button>
              )}
              {mode !== 'kanban' && onNavigateToPapanTrello && (
                <button
                  type="button"
                  onClick={onNavigateToPapanTrello}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Buka Kanban</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              {mode !== 'report' && onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('todoList')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Menu To-Do</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {lastFeedback && (
            <div className="mx-4 mt-3 px-3 py-2 rounded-lg border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>{lastFeedback}</span>
              </span>
              <button
                type="button"
                onClick={() => setLastFeedback(null)}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Issue Rows */}
          <div className="p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {PILLAR_META[activePillar].label}
              </p>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {visibleIssues.length} temuan aktif
              </span>
            </div>

            {visibleIssues.length === 0 ? (
              <div className="py-6 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Tidak ada hambatan terdeteksi pada pilar ini
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Seluruh data sudah tersinkronisasi melalui bus event lintas modul.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden max-h-72 overflow-y-auto">
                {visibleIssues.slice(0, 40).map((issue) => (
                  <div
                    key={issue.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          className={`text-[11px] font-mono font-semibold uppercase ${
                            issue.severity === 'critical'
                              ? 'text-rose-600 dark:text-rose-400'
                              : issue.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {issue.severity === 'critical'
                            ? 'KRITIS'
                            : issue.severity === 'warning'
                            ? 'PERHATIAN'
                            : 'INFO'}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {issue.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                        {issue.detail}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-500 mt-0.5">
                        Rekomendasi: {issue.recommendation}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {issue.canAutoFix && (
                        <button
                          type="button"
                          onClick={() =>
                            handleHealPillar(
                              issue.pillar,
                              issue.pillar === 'cross_module_sync'
                                ? undefined
                                : issue.id
                            )
                          }
                          className="px-2.5 py-1 rounded-md bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 text-[#05828e] dark:text-teal-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Perbaiki 1-Klik</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {visibleIssues.length > 40 && (
                  <div className="px-3.5 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/40 font-mono tabular-nums">
                    Menampilkan 40 dari {visibleIssues.length} temuan. Gunakan &ldquo;Perbaiki Semua Pilar&rdquo; untuk menangani seluruh item sekaligus.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
