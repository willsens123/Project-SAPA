import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  HeartHandshake,
  Receipt,
  RefreshCw,
  Scale,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { CoaAccount, JournalEntry } from '../accountingData';
import { PelimpahanJasaItemSummary } from '../reportPelimpahanJasaData';
import { AppView, JenisProyekItem, PengeluaranItem, ProjectItem } from '../types';
import {
  ExpenseFormDraftContext,
  FinanceMeritIssue,
  FinanceMeritPillar,
  buildFinanceJournalExpenseMeritDigest,
  executeOneClickHealAllFinanceMerit,
  executeOneClickHealCoa,
  executeOneClickNormalizePelimpahanItem,
  executeOneClickRegisterGhostCoaAccounts,
  subscribeFinanceMeritEvents,
} from '../utils/financeJournalExpenseMeritGovernanceHelper';

interface FinanceJournalExpenseMeritControlPanelProps {
  mode: FinanceMeritPillar;
  coaList?: CoaAccount[];
  computedCoaBalances?: Array<
    CoaAccount & { currentDebet?: number; currentKredit?: number }
  >;
  journalEntries?: JournalEntry[];
  existingExpenses?: PengeluaranItem[];
  expenseDraft?: ExpenseFormDraftContext;
  projects?: ProjectItem[];
  jenisProyekList?: JenisProyekItem[];
  pelimpahanItem?: PelimpahanJasaItemSummary;
  currentAdminName?: string;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onApplyExpenseDraftFix?: (fixActionKey: string) => void;
  onUpdatePelimpahanItem?: (updated: PelimpahanJasaItemSummary) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const PILLAR_META: Record<
  FinanceMeritPillar,
  {
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  coa_balance: {
    label: 'Neraca Saldo Awal, Header & Integritas COA',
    shortLabel: 'COA',
    icon: Scale,
  },
  journal_consolidation: {
    label: 'Akun Bayangan, Sumber & Keseimbangan Jurnal',
    shortLabel: 'Jurnal',
    icon: FileSpreadsheet,
  },
  expense_form: {
    label: 'Validasi Pra-Simpan Form Pengeluaran',
    shortLabel: 'Pengeluaran',
    icon: Receipt,
  },
  pelimpahan_jasa: {
    label: 'Kebersihan Nama & Keamanan Ekspor Pelimpahan Jasa',
    shortLabel: 'Pelimpahan',
    icon: HeartHandshake,
  },
};

export const FinanceJournalExpenseMeritControlPanel: React.FC<
  FinanceJournalExpenseMeritControlPanelProps
> = ({
  mode,
  coaList = [],
  computedCoaBalances = [],
  journalEntries = [],
  existingExpenses = [],
  expenseDraft,
  projects = [],
  jenisProyekList = [],
  pelimpahanItem,
  currentAdminName = 'Admin YPPLN',
  onUpdateCoaList,
  onApplyExpenseDraftFix,
  onUpdatePelimpahanItem,
  onNavigateView,
  onShowToast,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activePillar, setActivePillar] = useState<FinanceMeritPillar>(mode);
  const [syncTick, setSyncTick] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  useEffect(() => {
    setActivePillar(mode);
  }, [mode]);

  useEffect(() => {
    return subscribeFinanceMeritEvents(() => {
      setSyncTick((prev) => prev + 1);
    });
  }, []);

  const digest = useMemo(
    () =>
      buildFinanceJournalExpenseMeritDigest({
        coaList,
        computedCoaBalances,
        journalEntries,
        existingExpenses,
        expenseDraft,
        projects,
        jenisProyekList,
        pelimpahanItem,
      }),
    [
      coaList,
      computedCoaBalances,
      journalEntries,
      existingExpenses,
      expenseDraft,
      projects,
      jenisProyekList,
      pelimpahanItem,
      syncTick,
    ]
  );

  const visibleIssues = useMemo<FinanceMeritIssue[]>(() => {
    if (activePillar === 'coa_balance') return digest.coaIssues;
    if (activePillar === 'journal_consolidation') return digest.journalIssues;
    if (activePillar === 'expense_form') return digest.expenseFormIssues;
    return digest.pelimpahanIssues;
  }, [activePillar, digest]);

  const pillarCountMap: Record<FinanceMeritPillar, number> = {
    coa_balance: digest.pillar1IssueCount,
    journal_consolidation: digest.pillar2IssueCount,
    expense_form: digest.pillar3IssueCount,
    pelimpahan_jasa: digest.pillar4IssueCount,
  };

  const activeIssuesForMode =
    mode === 'coa_balance'
      ? digest.coaIssues
      : mode === 'journal_consolidation'
      ? digest.journalIssues
      : mode === 'expense_form'
      ? digest.expenseFormIssues
      : digest.pelimpahanIssues;

  const activeFixableCount = visibleIssues.filter((i) => i.canAutoFix).length;
  const modeFixableCount = activeIssuesForMode.filter((i) => i.canAutoFix).length;

  const notify = (msg: string) => {
    setLastFeedback(msg);
    onShowToast?.(msg);
    setSyncTick((prev) => prev + 1);
  };

  const handleFixPillarOrSingle = (
    pillar: FinanceMeritPillar,
    fixActionKey?: string
  ) => {
    if (pillar === 'expense_form') {
      if (fixActionKey && onApplyExpenseDraftFix) {
        onApplyExpenseDraftFix(fixActionKey);
        notify('Perbaikan pra-simpan diterapkan pada Form Pengeluaran.');
      } else {
        const keys = digest.expenseFormIssues
          .filter((i) => i.canAutoFix && i.fixActionKey)
          .map((i) => i.fixActionKey!);
        keys.forEach((k) => onApplyExpenseDraftFix?.(k));
        notify(`${keys.length} perbaikan pra-simpan diterapkan ke form.`);
      }
      return;
    }

    if (pillar === 'pelimpahan_jasa') {
      if (!pelimpahanItem || !onUpdatePelimpahanItem) return;
      const r = executeOneClickNormalizePelimpahanItem({
        item: pelimpahanItem,
        onUpdateItem: onUpdatePelimpahanItem,
        actorName: currentAdminName,
      });
      notify(
        `Pelimpahan Jasa dirapikan: ${r.trimmedCount} spasi, ${r.mergedDuplicates} duplikat digabung, ${r.prunedKeys} kunci tanggal yatim dibersihkan.`
      );
      return;
    }

    if (pillar === 'coa_balance') {
      if (!onUpdateCoaList) {
        notify('Akses pembaruan Master COA belum tersedia pada tampilan ini.');
        return;
      }
      const r = executeOneClickHealCoa({
        coaList,
        onUpdateCoaList,
        actorName: currentAdminName,
      });
      notify(
        `COA dirapikan: ${r.headerZeroed} saldo header dinolkan, ${r.dualSidedFixed} akun dua sisi dinormalkan.`
      );
      return;
    }

    if (!onUpdateCoaList) {
      notify(
        'Buka halaman Chart of Accounts (COA) untuk mendaftarkan kode akun bayangan.'
      );
      return;
    }
    const r = executeOneClickRegisterGhostCoaAccounts({
      coaList,
      ghostAccounts: digest.ghostAccounts,
      onUpdateCoaList,
      actorName: currentAdminName,
    });
    notify(`${r.addedCount} kode akun bayangan berhasil didaftarkan ke COA.`);
  };

  const handleHealAllMode = () => {
    if (mode === 'expense_form' || mode === 'pelimpahan_jasa') {
      handleFixPillarOrSingle(mode);
      return;
    }
    if (!onUpdateCoaList) {
      handleFixPillarOrSingle(mode);
      return;
    }
    const r = executeOneClickHealAllFinanceMerit({
      coaList,
      journalEntries,
      onUpdateCoaList,
      actorName: currentAdminName,
    });
    notify(
      `Perbaikan selesai: ${r.coaFixed} COA dirapikan, ${r.ghostRegistered} akun bayangan didaftarkan.`
    );
  };

  const ModeIcon = PILLAR_META[mode].icon;

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden mb-4">
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              digest.criticalCount > 0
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
              {mode === 'coa_balance' &&
                `Saldo Awal Db Rp ${Math.round(
                  digest.coaOpeningBalanceSummary.totalDebet
                ).toLocaleString('id-ID')} · Kr Rp ${Math.round(
                  digest.coaOpeningBalanceSummary.totalKredit
                ).toLocaleString('id-ID')}`}
              {mode === 'journal_consolidation' &&
                `Akun Bayangan: ${digest.ghostAccounts.length} · Tak Seimbang: ${digest.unbalancedEntryIds.length} · Sumber Tak Dikenal: ${digest.unknownSourceEntryIds.length}`}
              {mode === 'expense_form' &&
                `Nomor Unik Disarankan: #${digest.suggestedNextExpenseNo} · Temuan Draft: ${digest.pillar3IssueCount}`}
              {mode === 'pelimpahan_jasa' &&
                `Temuan Nama & Riwayat Unduh: ${digest.pillar4IssueCount}`}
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
              {(Object.keys(PILLAR_META) as FinanceMeritPillar[])
                .filter((k) => {
                  if (k === 'pelimpahan_jasa') return Boolean(pelimpahanItem);
                  if (k === 'expense_form') return Boolean(expenseDraft) || existingExpenses.length > 0;
                  if (k === 'journal_consolidation') return journalEntries.length > 0;
                  return coaList.length > 0;
                })
                .map((pillarKey) => {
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
                })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeFixableCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleFixPillarOrSingle(activePillar)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Perbaiki Pilar ({activeFixableCount})</span>
                </button>
              )}
              {mode !== 'coa_balance' && onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('coa')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Master COA</span>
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
                          onClick={() =>
                            handleFixPillarOrSingle(
                              issue.pillar,
                              issue.fixActionKey
                            )
                          }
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
