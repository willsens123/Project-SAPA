import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  PackageCheck,
  Printer,
  TrendingDown,
  Warehouse,
} from 'lucide-react';
import {
  buildPrintProcurementDigest,
  createOneClickReprintCard,
  executeOneClickWarehouseTransfer,
  ONGOING_SALUR_UPDATED_EVENT,
  PRINT_LEAD_TIME_DAYS,
  PrintPipelineAlert,
  receiveFinishedPrintToStockOneClick,
  resolveCardKendalaOneClick,
  SAFETY_COVERAGE_DAYS,
  StockProjectionSignal,
  WarehouseImbalanceSignal,
} from '../utils/printProcurementProjectionHelper';
import { SalurOrder, SalurProduct } from '../salurData';
import { GudangLocationData, StokSalurItem } from '../stokSalurData';
import { OngoingItemSalurCard, OngoingStage } from '../ongoingItemSalurData';

interface PrintProcurementProjectionPanelProps {
  context: 'stok' | 'ongoing';
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  stokItems?: StokSalurItem[];
  gudangList?: GudangLocationData[];
  ongoingCards?: OngoingItemSalurCard[];
  onShowToast?: (message: string) => void;
  onNavigateToOngoing?: () => void;
  onNavigateToStok?: () => void;
  onNavigateToStockInOut?: () => void;
  onAdvanceCardStage?: (cardId: string, nextStage: OngoingStage) => void;
  onOpenCardDetail?: (card: OngoingItemSalurCard) => void;
  onRefreshParentData?: () => void;
}

type StokPanelTab = 'proyeksi' | 'timpang' | 'antrean';
type OngoingPanelTab = 'semua' | 'stok_masuk' | 'kendala' | 'tenggat';

export const PrintProcurementProjectionPanel: React.FC<
  PrintProcurementProjectionPanelProps
> = ({
  context,
  salurItems,
  salurOrders,
  stokItems,
  gudangList,
  ongoingCards,
  onShowToast,
  onNavigateToOngoing,
  onNavigateToStok,
  onNavigateToStockInOut,
  onAdvanceCardStage,
  onOpenCardDetail,
  onRefreshParentData,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [stokTab, setStokTab] = useState<StokPanelTab>('proyeksi');
  const [ongoingTab, setOngoingTab] = useState<OngoingPanelTab>('semua');
  const [syncTick, setSyncTick] = useState<number>(0);

  useEffect(() => {
    const bump = () => setSyncTick((prev) => prev + 1);
    window.addEventListener('stok_salur_updated', bump);
    window.addEventListener('stock_in_out_updated', bump);
    window.addEventListener(ONGOING_SALUR_UPDATED_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener('stok_salur_updated', bump);
      window.removeEventListener('stock_in_out_updated', bump);
      window.removeEventListener(ONGOING_SALUR_UPDATED_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildPrintProcurementDigest({
        salurProducts: salurItems,
        salurOrders,
        stokItems,
        gudangList,
        ongoingCards,
      }),
    [salurItems, salurOrders, stokItems, gudangList, ongoingCards, syncTick]
  );

  // Auto-select most actionable tab in stok context if critical stock is 0 but imbalances exist
  useEffect(() => {
    if (
      context === 'stok' &&
      stokTab === 'proyeksi' &&
      digest.reprintRecommendations.length === 0 &&
      digest.warehouseImbalances.length > 0
    ) {
      setStokTab('timpang');
    }
  }, [context, digest.reprintRecommendations.length, digest.warehouseImbalances.length, stokTab]);

  const handleTransferOneClick = (sig: WarehouseImbalanceSignal) => {
    executeOneClickWarehouseTransfer(sig);
    setSyncTick((prev) => prev + 1);
    onRefreshParentData?.();
    onShowToast?.(
      `Berhasil memindahkan ${sig.recommendedTransferQty} pcs "${sig.namaItem}" dari ${sig.sourceContainer} (${sig.sourceLokasi}) ke ${sig.targetContainer} (${sig.targetLokasi})`
    );
  };

  const handleCreateReprintOneClick = (sig: StockProjectionSignal) => {
    const res = createOneClickReprintCard(sig);
    setSyncTick((prev) => prev + 1);
    onRefreshParentData?.();
    if (res.alreadyExisted) {
      onShowToast?.(
        `Usulan cetak "${sig.title}" sudah aktif di papan Ongoing (${res.card.kodeItem || 'PNB'})`
      );
    } else {
      onShowToast?.(
        `Kartu cetak ulang "${sig.title}" (${res.card.targetEksemplar?.toLocaleString('id-ID') || sig.recommendedPrintQty} eks) berhasil diajukan ke Ongoing PNB`
      );
    }
  };

  const handleReceivePrintToStockOneClick = (alert: PrintPipelineAlert) => {
    receiveFinishedPrintToStockOneClick(alert.card);
    setSyncTick((prev) => prev + 1);
    onRefreshParentData?.();
    onShowToast?.(
      `Stok masuk ${alert.expectedPrintQty.toLocaleString('id-ID')} eks untuk "${alert.card.namaItem}" dicatat ke Container BDK - 01 (Kantor Bandung)`
    );
  };

  const handleResolveKendalaOneClick = (alert: PrintPipelineAlert) => {
    const updated = resolveCardKendalaOneClick(alert.card.id, alert.firstOpenKendalaId);
    if (updated) {
      setSyncTick((prev) => prev + 1);
      onRefreshParentData?.();
      onShowToast?.(`Kendala pada "${alert.card.namaItem}" ditandai Selesai`);
    }
  };

  const filteredPipelineAlerts = useMemo(() => {
    if (ongoingTab === 'stok_masuk') {
      return digest.pipelineAlerts.filter((a) => a.category === 'unreceived_done');
    }
    if (ongoingTab === 'kendala') {
      return digest.pipelineAlerts.filter((a) => a.category === 'open_blocker');
    }
    if (ongoingTab === 'tenggat') {
      return digest.pipelineAlerts.filter(
        (a) => a.category === 'overdue_or_urgent' || a.category === 'stalled_tasks'
      );
    }
    return digest.pipelineAlerts;
  }, [digest.pipelineAlerts, ongoingTab]);

  if (context === 'ongoing') {
    const highCount = digest.pipelineAlerts.filter((a) => a.severity === 'high').length;
    return (
      <section
        aria-label="Radar Hambatan Pengadaan dan SLA Cetak"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                highCount > 0
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : digest.pipelineAlerts.length > 0
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              <Printer className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Radar Hambatan Pengadaan &amp; SLA Cetak PNB
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                <strong className={highCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#05828e] dark:text-teal-400'}>
                  {digest.pipelineAlerts.length} item perlu tindakan
                </strong>
                <span aria-hidden="true">·</span>
                <span>{digest.unreceivedDoneCards.length} selesai belum masuk stok</span>
                <span aria-hidden="true">·</span>
                <span>{digest.openBlockerCards.length} kendala aktif</span>
                <span aria-hidden="true">·</span>
                <span>{digest.reprintRecommendations.length} katalog stok kritis</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
              {[
                { id: 'semua', label: `Semua (${digest.pipelineAlerts.length})` },
                { id: 'stok_masuk', label: `Stok Masuk (${digest.unreceivedDoneCards.length})` },
                { id: 'kendala', label: `Kendala (${digest.openBlockerCards.length})` },
                { id: 'tenggat', label: `Tenggat & Antrean (${digest.overdueOrUrgentCards.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOngoingTab(t.id as OngoingPanelTab)}
                  className={`px-2.5 py-1 rounded-lg font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                    ongoingTab === t.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {onNavigateToStok && (
              <button
                type="button"
                onClick={onNavigateToStok}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Proyeksi Stok</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
              title={isExpanded ? 'Lipat panel' : 'Buka panel'}
            >
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[320px] overflow-y-auto">
            {filteredPipelineAlerts.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Tidak ada hambatan pengadaan cetak pada kategori ini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Semua kartu produksi berada dalam SLA terbit dan hasil cetak sudah tersinkron dengan stok gudang.
                </p>
              </div>
            ) : (
              filteredPipelineAlerts.slice(0, 8).map((alert) => {
                const isHigh = alert.severity === 'high';
                return (
                  <div
                    key={alert.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                          {alert.card.kodeItem || 'PNB'}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-md">
                          {alert.card.namaItem}
                        </span>
                        <span
                          className={`text-xs font-bold font-mono tabular-nums ${
                            alert.category === 'unreceived_done'
                              ? 'text-[#05828e] dark:text-teal-400'
                              : isHigh
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {alert.headline}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-2xl">
                        {alert.detail}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {alert.category === 'unreceived_done' && (
                        <button
                          type="button"
                          onClick={() => handleReceivePrintToStockOneClick(alert)}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span className="font-mono tabular-nums">
                            Catat Stok +{alert.expectedPrintQty.toLocaleString('id-ID')}
                          </span>
                        </button>
                      )}

                      {alert.category === 'open_blocker' && (
                        <button
                          type="button"
                          onClick={() => handleResolveKendalaOneClick(alert)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Selesaikan Kendala</span>
                        </button>
                      )}

                      {alert.nextStage && onAdvanceCardStage && (
                        <button
                          type="button"
                          onClick={() => onAdvanceCardStage(alert.card.id, alert.nextStage!)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <span>
                            {alert.nextStage === 'not_started'
                              ? 'Aktifkan'
                              : alert.nextStage === 'in_progress'
                              ? 'Mulai Kerjakan'
                              : 'Tandai Selesai'}
                          </span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}

                      {onOpenCardDetail && (
                        <button
                          type="button"
                          onClick={() => onOpenCardDetail(alert.card)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Detail
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    );
  }

  // CONTEXT: 'stok' (Stok Item S-SALUR)
  const criticalOrWarningCount =
    digest.criticalStockItems.length + digest.warningStockItems.length;

  return (
    <section
      aria-label="Kendali Proyeksi Stok dan Pengadaan Cetak S-SALUR"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              digest.criticalStockItems.length > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : digest.warehouseImbalances.length > 0 || criticalOrWarningCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <TrendingDown className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              Proyeksi Stok &amp; Deteksi Dini Pengadaan Cetak S-SALUR
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  digest.criticalStockItems.length > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-[#05828e] dark:text-teal-400'
                }
              >
                {digest.criticalStockItems.length} kritis (≤{PRINT_LEAD_TIME_DAYS}h)
              </strong>
              <span aria-hidden="true">·</span>
              <span>{digest.warningStockItems.length} waspada (≤{SAFETY_COVERAGE_DAYS}h)</span>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  digest.warehouseImbalances.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {digest.warehouseImbalances.length} kontainer timpang
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                Est. modal cetak baru Rp
                {digest.totalEstimatedReprintCapitalRp.toLocaleString('id-ID')}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
            <button
              type="button"
              onClick={() => setStokTab('proyeksi')}
              className={`px-3 py-1.5 rounded-lg font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                stokTab === 'proyeksi'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Proyeksi &amp; Cetak ({digest.reprintRecommendations.length})
            </button>
            <button
              type="button"
              onClick={() => setStokTab('timpang')}
              className={`px-3 py-1.5 rounded-lg font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                stokTab === 'timpang'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Ketimpangan Gudang ({digest.warehouseImbalances.length})
            </button>
            <button
              type="button"
              onClick={() => setStokTab('antrean')}
              className={`px-3 py-1.5 rounded-lg font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                stokTab === 'antrean'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              SLA Antrean Cetak ({digest.pipelineAlerts.length})
            </button>
          </div>

          {onNavigateToOngoing && (
            <button
              type="button"
              onClick={onNavigateToOngoing}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Buka Ongoing</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
            title={isExpanded ? 'Lipat panel proyeksi' : 'Tampilkan panel proyeksi'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expandable Body */}
      {isExpanded && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
          {stokTab === 'proyeksi' ? (
            digest.reprintRecommendations.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Ketahanan seluruh item fisik aman di atas {SAFETY_COVERAGE_DAYS} hari
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Tidak ada item yang memerlukan usulan cetak ulang mendesak saat ini.
                </p>
              </div>
            ) : (
              digest.reprintRecommendations.slice(0, 8).map((item) => {
                const isCrit = item.riskStatus === 'habis' || item.riskStatus === 'kritis';
                const dosLabel =
                  item.currentStock <= 0
                    ? 'Stok Habis (0 hari)'
                    : item.daysOfSupply >= 999
                    ? `Stok rendah (${item.currentStock} pcs)`
                    : `Bertahan ${item.daysOfSupply} hari`;

                return (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {isCrit ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                          {item.title}
                        </span>
                        <span
                          className={`text-xs font-bold font-mono tabular-nums ${
                            isCrit
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {dosLabel}
                        </span>
                        {item.bepKnown && (
                          <span
                            className={`text-[11px] font-semibold ${
                              item.isBep
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.isBep
                              ? '· Sudah BEP'
                              : `· Kurang ${item.selisihBepUnit} eks BEP`}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                        <span>Stok {item.currentStock} pcs</span>
                        <span aria-hidden="true">·</span>
                        <span>Kecepatan ~{item.monthlyDemandUnit} pcs/bln</span>
                        <span aria-hidden="true">·</span>
                        <span>Saran cetak {item.recommendedPrintQty.toLocaleString('id-ID')} eks</span>
                        {item.suggestedPercetakan && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans truncate max-w-[200px]">
                              {item.suggestedPercetakan.namaPercetakan}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.activeOngoingCard ? (
                        <button
                          type="button"
                          onClick={onNavigateToOngoing}
                          className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Dalam Antrean ({item.activeOngoingCard.kodeItem || 'PNB'})</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleCreateReprintOneClick(item)}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span className="font-mono tabular-nums">
                            Ajukan Cetak {item.recommendedPrintQty.toLocaleString('id-ID')}
                          </span>
                        </button>
                      )}

                      {onNavigateToStockInOut && (
                        <button
                          type="button"
                          onClick={onNavigateToStockInOut}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Stock In/Out
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : stokTab === 'timpang' ? (
            digest.warehouseImbalances.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Distribusi stok antar gudang dan kontainer seimbang
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Tidak ada kontainer lokasi aktif yang menipis sementara gudang lain surplus berlebih.
                </p>
              </div>
            ) : (
              digest.warehouseImbalances.slice(0, 8).map((imb) => (
                <div
                  key={imb.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <Warehouse className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                        {imb.namaItem}
                      </span>
                      <span className="text-xs font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {imb.sourceContainer} ({imb.sourceStock} pcs) → {imb.targetContainer} ({imb.targetStock} pcs)
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-2xl">
                      {imb.reason}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTransferOneClick(imb)}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">
                        Transfer {imb.recommendedTransferQty} pcs
                      </span>
                    </button>
                  </div>
                </div>
              ))
            )
          ) : digest.pipelineAlerts.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Antrean pengadaan cetak berjalan lancar
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Tidak ada hambatan kendala maupun hasil cetak yang belum dicatat ke gudang.
              </p>
            </div>
          ) : (
            digest.pipelineAlerts.slice(0, 8).map((alert) => (
              <div
                key={alert.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Layers className="w-3.5 h-3.5 text-[#05828e] dark:text-teal-400 shrink-0" />
                    <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                      {alert.card.kodeItem || 'PNB'}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                      {alert.card.namaItem}
                    </span>
                    <span
                      className={`text-xs font-bold font-mono tabular-nums ${
                        alert.category === 'unreceived_done'
                          ? 'text-[#05828e] dark:text-teal-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {alert.headline}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-2xl">
                    {alert.detail}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {alert.category === 'unreceived_done' && (
                    <button
                      type="button"
                      onClick={() => handleReceivePrintToStockOneClick(alert)}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">
                        Terima Stok +{alert.expectedPrintQty.toLocaleString('id-ID')}
                      </span>
                    </button>
                  )}
                  {onNavigateToOngoing && (
                    <button
                      type="button"
                      onClick={onNavigateToOngoing}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Kelola di Ongoing
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
};
