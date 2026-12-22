import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListChecks,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { DonasiOrder } from '../donasiData';
import {
  FunnelingGroupCard,
  FunnelingMemberItem,
  JenisGroupFunnelingItem,
} from '../funnelingData';
import { SalurOrder } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { AppView, ListPMItem, TemplatePMItem } from '../types';
import {
  DetailTemplateFunnelIssue,
  DetailTemplateFunnelPillar,
  buildDetailTemplateFunnelDigest,
  executeOneClickHealAllDetailTemplateFunnel,
  executeOneClickHealDetailPM,
  executeOneClickHealFunnelingGroups,
  executeOneClickHealTemplatePM,
  subscribeDetailTemplateFunnelEvents,
} from '../utils/detailTemplateFunnelGovernanceHelper';

interface DetailTemplateFunnelControlPanelProps {
  mode: DetailTemplateFunnelPillar;
  activePmItem?: ListPMItem | null;
  listPMItems?: ListPMItem[];
  salurOrders?: SalurOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  donasiOrders?: DonasiOrder[];
  templatePMList?: TemplatePMItem[];
  funnelingGroups?: FunnelingGroupCard[];
  funnelingMembers?: FunnelingMemberItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
  currentAdminName?: string;
  onUpdateActivePmItem?: (updated: ListPMItem) => void;
  onUpdateListPMItems?: (updated: ListPMItem[]) => void;
  onUpdateTemplatePMList?: (updated: TemplatePMItem[]) => void;
  onGroupsUpdated?: (updated: FunnelingGroupCard[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const PILLAR_META: Record<
  DetailTemplateFunnelPillar,
  {
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  detail_pm: {
    label: 'Konsistensi Progres, Duplikasi & Sinkronisasi Detail PM',
    shortLabel: 'Detail PM',
    icon: ListChecks,
  },
  template_pm: {
    label: 'Sintaks Placeholder, Duplikasi & Inisial Template PM',
    shortLabel: 'Template PM',
    icon: MessageSquareText,
  },
  group_funneling: {
    label: 'Integritas Jenis, Duplikasi & Hitungan Group Funneling',
    shortLabel: 'Group Funneling',
    icon: Users,
  },
};

export const DetailTemplateFunnelControlPanel: React.FC<
  DetailTemplateFunnelControlPanelProps
> = ({
  mode,
  activePmItem,
  listPMItems,
  salurOrders = [],
  transaksiAjarList = [],
  donasiOrders = [],
  templatePMList,
  funnelingGroups,
  funnelingMembers,
  jenisGroupList,
  currentAdminName = 'Admin YPPLN',
  onUpdateActivePmItem,
  onUpdateListPMItems,
  onUpdateTemplatePMList,
  onGroupsUpdated,
  onNavigateView,
  onShowToast,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activePillar, setActivePillar] =
    useState<DetailTemplateFunnelPillar>(mode);
  const [syncTick, setSyncTick] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  useEffect(() => {
    setActivePillar(mode);
  }, [mode]);

  useEffect(() => {
    return subscribeDetailTemplateFunnelEvents(() => {
      setSyncTick((prev) => prev + 1);
    });
  }, []);

  const digest = useMemo(
    () =>
      buildDetailTemplateFunnelDigest({
        activePmItem,
        listPMItems,
        salurOrders,
        transaksiAjarList,
        donasiOrders,
        templatePMList,
        funnelingGroups,
        funnelingMembers,
        jenisGroupList,
      }),
    [
      activePmItem,
      listPMItems,
      salurOrders,
      transaksiAjarList,
      donasiOrders,
      templatePMList,
      funnelingGroups,
      funnelingMembers,
      jenisGroupList,
      syncTick,
    ]
  );

  const visibleIssues = useMemo<DetailTemplateFunnelIssue[]>(() => {
    if (activePillar === 'detail_pm') return digest.detailPmIssues;
    if (activePillar === 'template_pm') return digest.templatePmIssues;
    return digest.funnelingGroupIssues;
  }, [activePillar, digest]);

  const pillarCountMap: Record<DetailTemplateFunnelPillar, number> = {
    detail_pm: digest.pillar1IssueCount,
    template_pm: digest.pillar2IssueCount,
    group_funneling: digest.pillar3IssueCount,
  };

  const activeIssuesForMode =
    mode === 'detail_pm'
      ? digest.detailPmIssues
      : mode === 'template_pm'
      ? digest.templatePmIssues
      : digest.funnelingGroupIssues;

  const activeFixableCount = visibleIssues.filter((i) => i.canAutoFix).length;
  const modeFixableCount = activeIssuesForMode.filter((i) => i.canAutoFix).length;

  const notify = (msg: string) => {
    setLastFeedback(msg);
    onShowToast?.(msg);
    setSyncTick((prev) => prev + 1);
  };

  const handleFixPillar = (pillar: DetailTemplateFunnelPillar) => {
    if (pillar === 'detail_pm') {
      const r = executeOneClickHealDetailPM({
        activePmItem,
        listPMItems,
        salurOrders,
        transaksiAjarList,
        donasiOrders,
        onUpdateActiveItem: onUpdateActivePmItem,
        onUpdateListPMItems,
        actorName: currentAdminName,
      });
      notify(
        `Detail PM disinkronkan: ${r.campaignsUpdated} kampanye, ${r.dedupedRows} duplikat digabung, ${r.txSyncedRows} status transaksi diperbarui.`
      );
      return;
    }

    if (pillar === 'template_pm') {
      const r = executeOneClickHealTemplatePM({
        templatePMList,
        onUpdateTemplatePMList,
        actorName: currentAdminName,
      });
      notify(
        `Template PM dirapikan: ${r.initialsAligned} inisial selaras, ${r.trimmedCount} nama/kegiatan dibersihkan.`
      );
      return;
    }

    const r = executeOneClickHealFunnelingGroups({
      funnelingGroups,
      funnelingMembers,
      jenisGroupList,
      onGroupsUpdated,
      actorName: currentAdminName,
    });
    notify(
      `Group Funneling dirapikan: ${r.countsSynced} hitungan disinkronkan, ${r.orphanDeactivated} jenis yatim dinonaktifkan, ${r.statusAligned} status selaras.`
    );
  };

  const handleHealAllMode = () => {
    if (mode === 'detail_pm' && activePmItem && onUpdateActivePmItem) {
      handleFixPillar('detail_pm');
      return;
    }
    const r = executeOneClickHealAllDetailTemplateFunnel({
      listPMItems,
      salurOrders,
      transaksiAjarList,
      donasiOrders,
      templatePMList,
      jenisGroupList,
      onUpdateListPMItems,
      onUpdateTemplatePMList,
      actorName: currentAdminName,
    });
    if (onGroupsUpdated) {
      const grp = executeOneClickHealFunnelingGroups({
        funnelingGroups,
        funnelingMembers,
        jenisGroupList,
        onGroupsUpdated,
        actorName: currentAdminName,
      });
      notify(
        `Perbaikan selesai: ${r.detailFixed} Detail PM, ${r.templateFixed} Template PM, ${
          grp.countsSynced + grp.orphanDeactivated + grp.statusAligned
        } Group Funneling.`
      );
      return;
    }
    notify(
      `Perbaikan selesai: ${r.detailFixed} Detail PM, ${r.templateFixed} Template PM, ${r.groupFixed} Group Funneling.`
    );
  };

  const ModeIcon = PILLAR_META[mode].icon;

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden mb-4">
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              activeIssuesForMode.some((i) => i.severity === 'critical')
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : activeIssuesForMode.length > 0
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {activeIssuesForMode.length === 0 ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <ModeIcon className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Kendali Terpadu: {PILLAR_META[mode].label}
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  activeIssuesForMode.some((i) => i.severity === 'critical')
                    ? 'text-rose-600 dark:text-rose-400'
                    : activeIssuesForMode.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {activeIssuesForMode.length === 0
                  ? 'AMAN'
                  : `${activeIssuesForMode.length} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {mode === 'detail_pm' &&
                digest.detailSummary &&
                `Progres Terpadu: ${digest.detailSummary.expectedProgress}% (tersimpan ${digest.detailSummary.storedProgress}%) · Duplikat: ${digest.detailSummary.duplicateRowCount} · Menunggu Sinkron: ${
                  digest.detailSummary.pendingTxUpgradeCount +
                  digest.detailSummary.pendingTxDowngradeCount
                }`}
              {mode === 'detail_pm' &&
                !digest.detailSummary &&
                `Detail PM: ${digest.pillar1IssueCount} · Template PM: ${digest.pillar2IssueCount} · Group: ${digest.pillar3IssueCount}`}
              {mode === 'template_pm' &&
                `Temuan Template: ${digest.pillar2IssueCount} · Nama Ganda: ${digest.duplicateTemplateNames.length} · Clipboard Aman Aktif`}
              {mode === 'group_funneling' &&
                `Jenis Yatim: ${digest.orphanGroupIds.length} · Group Kosong: ${digest.emptyGroupIds.length} · Selisih Hitungan: ${digest.countDriftGroupIds.length}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap lg:flex-nowrap shrink-0">
          {modeFixableCount > 0 && (
            <button
              type="button"
              onClick={handleHealAllMode}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Perbaiki ({modeFixableCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Rincian' : 'Lihat Rincian'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {(Object.keys(PILLAR_META) as DetailTemplateFunnelPillar[]).map(
                (pillarKey) => {
                  const meta = PILLAR_META[pillarKey];
                  const Icon = meta.icon;
                  const count = pillarCountMap[pillarKey];
                  const isActive = activePillar === pillarKey;
                  return (
                    <button
                      key={pillarKey}
                      type="button"
                      onClick={() => setActivePillar(pillarKey)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'border-[#05828e] bg-white dark:bg-slate-900 text-[#05828e] dark:text-teal-300'
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-900/60'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{meta.shortLabel}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          count > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                }
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeFixableCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleFixPillar(activePillar)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Perbaiki Pilar ({activeFixableCount})</span>
                </button>
              )}
              {mode !== 'template_pm' && onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('templatePM')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Template PM</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              {mode !== 'group_funneling' && onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('listNamaGroupFunneling')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Group Funneling</span>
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

          <div className="p-4">
            {visibleIssues.length === 0 ? (
              <div className="py-6 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Tidak ada hambatan terdeteksi pada pilar ini
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden max-h-72 overflow-y-auto">
                {visibleIssues.map((issue) => (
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
                      {issue.canAutoFix ? (
                        <button
                          type="button"
                          onClick={() => handleFixPillar(issue.pillar)}
                          className="px-2.5 py-1 rounded-md bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 text-[#05828e] dark:text-teal-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Perbaiki 1-Klik</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Tinjau Manual</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
