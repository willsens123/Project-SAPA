import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Megaphone,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import {
  AppView,
  KontenPromosiItem,
  Project,
  TemplatePMItem,
} from '../types';
import { SalurOrder, SalurProduct } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { ViaTransaksiSalurItem } from '../viaSalurData';
import { PromoSalurItem } from '../promoSalurData';
import { GudangLocationData, StokSalurItem } from '../stokSalurData';
import { ChatAutoLogItem, ChatAutoRule } from '../chatAutoSalurData';
import { ResiItem } from '../resiData';
import {
  PosChatStockPromoIssue,
  PosChatStockPromoPillar,
  StockFormDraftContext,
  buildPosChatStockPromoGovernanceDigest,
  executeOneClickHealAllPosChatStockPromo,
  executeOneClickHealChatAuto,
  executeOneClickHealKontenPromosi,
  executeOneClickHealPosKasir,
  subscribePosChatStockPromoEvents,
} from '../utils/posChatStockPromoGovernanceHelper';

export type PosChatStockPromoPanelMode = PosChatStockPromoPillar;

interface PosChatStockPromoControlPanelProps {
  mode: PosChatStockPromoPanelMode;
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  kontenPromosiList?: KontenPromosiItem[];
  viaList?: ViaTransaksiSalurItem[];
  promoList?: PromoSalurItem[];
  projects?: Project[];
  gudangList?: GudangLocationData[];
  stokItems?: StokSalurItem[];
  chatAutoRules?: ChatAutoRule[];
  chatAutoLogs?: ChatAutoLogItem[];
  resiList?: ResiItem[];
  templates?: TemplatePMItem[];
  stockFormDraft?: StockFormDraftContext;
  currentAdminName?: string;
  onUpdateKontenPromosiList?: (updated: KontenPromosiItem[]) => void;
  onApplyStockDraftFix?: (fixActionKey: string) => void;
  onRefreshExternalData?: () => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const PILLAR_META: Record<
  PosChatStockPromoPillar,
  {
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  pos_kasir: {
    label: 'Sesi Kasir, Preset & Rekonsiliasi POS',
    shortLabel: 'POS Kasir',
    icon: ShoppingCart,
  },
  chat_auto: {
    label: 'Kebersihan Aturan, Master Live & Log Chat Auto',
    shortLabel: 'Chat Auto',
    icon: MessageSquareText,
  },
  stock_form: {
    label: 'Validasi Pra-Simpan Form Stock In/Out',
    shortLabel: 'Form Stok',
    icon: Boxes,
  },
  konten_promosi: {
    label: 'Akurasi KPI, Jadwal & Kewajaran Metrik Promosi',
    shortLabel: 'Promosi',
    icon: Megaphone,
  },
};

export const PosChatStockPromoControlPanel: React.FC<
  PosChatStockPromoControlPanelProps
> = ({
  mode,
  salurItems,
  salurOrders,
  donasiOrders,
  transaksiAjarList,
  kontenPromosiList,
  viaList,
  promoList,
  projects,
  gudangList,
  stokItems,
  chatAutoRules,
  chatAutoLogs,
  resiList,
  templates,
  stockFormDraft,
  currentAdminName = 'Admin YPPLN',
  onUpdateKontenPromosiList,
  onApplyStockDraftFix,
  onRefreshExternalData,
  onNavigateView,
  onShowToast,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activePillar, setActivePillar] =
    useState<PosChatStockPromoPillar>(mode);
  const [syncTick, setSyncTick] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  useEffect(() => {
    setActivePillar(mode);
  }, [mode]);

  useEffect(() => {
    return subscribePosChatStockPromoEvents(() => {
      setSyncTick((prev) => prev + 1);
    });
  }, []);

  const digest = useMemo(
    () =>
      buildPosChatStockPromoGovernanceDigest({
        salurItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        kontenPromosiList,
        viaList,
        promoList,
        projects,
        gudangList,
        stokItems,
        chatAutoRules,
        chatAutoLogs,
        resiList,
        templates,
        stockFormDraft,
      }),
    [
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      kontenPromosiList,
      viaList,
      promoList,
      projects,
      gudangList,
      stokItems,
      chatAutoRules,
      chatAutoLogs,
      resiList,
      templates,
      stockFormDraft,
      syncTick,
    ]
  );

  const visibleIssues = useMemo<PosChatStockPromoIssue[]>(() => {
    if (activePillar === 'pos_kasir') return digest.posKasirIssues;
    if (activePillar === 'chat_auto') return digest.chatAutoIssues;
    if (activePillar === 'stock_form') return digest.stockFormIssues;
    return digest.kontenPromosiIssues;
  }, [activePillar, digest]);

  const pillarCountMap: Record<PosChatStockPromoPillar, number> = {
    pos_kasir: digest.pillar1IssueCount,
    chat_auto: digest.pillar2IssueCount,
    stock_form: digest.pillar3IssueCount,
    konten_promosi: digest.pillar4IssueCount,
  };

  const activeFixableCount = visibleIssues.filter((i) => i.canAutoFix).length;

  const notify = (msg: string) => {
    setLastFeedback(msg);
    onShowToast?.(msg);
    onRefreshExternalData?.();
    setSyncTick((prev) => prev + 1);
  };

  const handleFixSingleOrPillar = (
    pillar: PosChatStockPromoPillar,
    fixActionKey?: string
  ) => {
    if (pillar === 'stock_form') {
      if (fixActionKey && onApplyStockDraftFix) {
        onApplyStockDraftFix(fixActionKey);
        notify('Perbaikan pra-simpan diterapkan pada form Stock In/Out.');
      } else {
        const fixableKeys = digest.stockFormIssues
          .filter((i) => i.canAutoFix && i.fixActionKey)
          .map((i) => i.fixActionKey!);
        fixableKeys.forEach((k) => onApplyStockDraftFix?.(k));
        notify(`${fixableKeys.length} koreksi pra-simpan diterapkan ke form.`);
      }
      return;
    }

    if (pillar === 'pos_kasir') {
      const r = executeOneClickHealPosKasir({
        salurOrders,
        viaList,
        promoList,
        gudangList,
        actorName: currentAdminName,
      });
      notify(
        `POS Kasir dirapikan: preset ${r.presetSynced ? 'sinkron' : 'tetap'}, ${r.historyPruned} riwayat dibersihkan, ${r.stockBackfilled} log stok dibuat.`
      );
      return;
    }

    if (pillar === 'chat_auto') {
      const r = executeOneClickHealChatAuto({
        viaList,
        resiList,
        syncToListPm: false,
        actorName: currentAdminName,
      });
      notify(
        `Chat Auto dirapikan: ${r.datesNormalized} tanggal, ${r.backlogsCleared} antrean nonaktif, ${r.viaIdsPruned} ID via, ${r.logsCleaned} log, ${r.orphanLogsSkipped} resi yatim.`
      );
      return;
    }

    const r = executeOneClickHealKontenPromosi({
      items: kontenPromosiList,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      onUpdateItems: onUpdateKontenPromosiList,
      actorName: currentAdminName,
    });
    notify(
      `Konten Promosi dirapikan: ${r.timesNormalized} jam tayang dinormalkan, ${r.txCountsSynced} hitungan transaksi disinkronkan.`
    );
  };

  const handleHealAll = () => {
    if (stockFormDraft) {
      const fixableKeys = digest.stockFormIssues
        .filter((i) => i.canAutoFix && i.fixActionKey)
        .map((i) => i.fixActionKey!);
      fixableKeys.forEach((k) => onApplyStockDraftFix?.(k));
    }
    const r = executeOneClickHealAllPosChatStockPromo({
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      kontenPromosiList,
      viaList,
      promoList,
      gudangList,
      resiList,
      onUpdateKontenPromosiList,
      actorName: currentAdminName,
    });
    notify(
      `Perbaikan selesai: ${r.posFixed} POS Kasir, ${r.chatFixed} Chat Auto, ${r.promoFixed} Konten Promosi.`
    );
  };

  const ModeIcon = PILLAR_META[mode].icon;

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              digest.criticalCount > 0
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : digest.totalIssueCount > 0
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {digest.totalIssueCount === 0 ? (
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
                  digest.criticalCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : digest.totalIssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.totalIssueCount === 0
                  ? 'AMAN'
                  : `${digest.totalIssueCount} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              POS: {digest.pillar1IssueCount} · Chat Auto:{' '}
              {digest.pillar2IssueCount} · Form Stok:{' '}
              {digest.pillar3IssueCount} · Promosi: {digest.pillar4IssueCount}
              {digest.criticalCount > 0
                ? ` · ${digest.criticalCount} kritis`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap lg:flex-nowrap shrink-0">
          {digest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={handleHealAll}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Perbaiki Semua ({digest.autoFixableCount})</span>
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
              {(Object.keys(PILLAR_META) as PosChatStockPromoPillar[]).map(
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
                  onClick={() => handleFixSingleOrPillar(activePillar)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Perbaiki Pilar ({activeFixableCount})</span>
                </button>
              )}
              {mode !== 'konten_promosi' && onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('kontenPromosi')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Promosi</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              {mode !== 'stock_form' && onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('formStockInOutSalur')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Form Stok</span>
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
                  Seluruh pemeriksaan diperbarui otomatis lewat event lintas modul.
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
                      {issue.canAutoFix ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleFixSingleOrPillar(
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
