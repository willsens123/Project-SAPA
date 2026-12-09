import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  MapPin,
  Printer,
  RefreshCw,
  ShieldAlert,
  Warehouse,
} from 'lucide-react';
import {
  InventoryModalPrintAuditDigest,
  INVENTORY_MODAL_AUDIT_UPDATED_EVENT,
  MODAL_SALUR_UPDATED_EVENT,
  buildInventoryModalPrintAuditDigest,
  executeOneClickAutoLinkModalMutasi,
  executeOneClickMergeDuplicateStokItems,
  executeOneClickNormalizeLocationsAndLogs,
  executeOneClickNormalizePercetakanContacts,
  executeOneClickRecordDonePrintToModal,
  executeOneClickSchedulePendingRoyalties,
  executeOneClickSyncModalStockAndTotals,
  executeOneClickSyncStokHeaderAndGudang,
} from '../utils/inventoryModalPrintAuditHelper';
import {
  ONGOING_SALUR_UPDATED_EVENT,
  createOneClickReprintCard,
  executeOneClickWarehouseTransfer,
  receiveFinishedPrintToStockOneClick,
} from '../utils/printProcurementProjectionHelper';
import { SalurOrder, SalurProduct } from '../salurData';
import {
  GudangLocationData,
  LokasiStokItemSalur,
  StockInOutSalurRecord,
  StokSalurItem,
} from '../stokSalurData';
import { ModalSalurItem } from '../modalSalurData';
import { OngoingItemSalurCard } from '../ongoingItemSalurData';
import { PercetakanSalurItem } from '../percetakanSalurData';
import { MutasiItem } from '../types';

export type InventoryModalPanelMode =
  | 'stok'
  | 'lokasi'
  | 'stock_io'
  | 'modal'
  | 'cetak'
  | 'percetakan';

type PanelTabKey = 'gudang_lokasi' | 'stock_io' | 'modal_mutasi' | 'cetak_vendor';

interface InventoryModalPrintControlPanelProps {
  mode: InventoryModalPanelMode;
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  stokItems?: StokSalurItem[];
  gudangList?: GudangLocationData[];
  lokasiList?: LokasiStokItemSalur[];
  stockIoRecords?: StockInOutSalurRecord[];
  modalItems?: ModalSalurItem[];
  ongoingCards?: OngoingItemSalurCard[];
  percetakanList?: PercetakanSalurItem[];
  mutasiItems?: MutasiItem[];
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onShowToast?: (msg: string) => void;
  onRefreshParentData?: () => void;
  onNavigateToStok?: () => void;
  onNavigateToLokasi?: () => void;
  onNavigateToStockInOut?: () => void;
  onNavigateToModal?: () => void;
  onNavigateToOngoing?: () => void;
  onNavigateToPercetakan?: () => void;
  onOpenAttachMutasiForModalItem?: (item: ModalSalurItem, year?: string) => void;
}

function getDefaultTabForMode(mode: InventoryModalPanelMode): PanelTabKey {
  if (mode === 'stok' || mode === 'lokasi') return 'gudang_lokasi';
  if (mode === 'stock_io') return 'stock_io';
  if (mode === 'modal') return 'modal_mutasi';
  return 'cetak_vendor';
}

export const InventoryModalPrintControlPanel: React.FC<
  InventoryModalPrintControlPanelProps
> = ({
  mode,
  salurItems,
  salurOrders,
  stokItems,
  gudangList,
  lokasiList,
  stockIoRecords,
  modalItems,
  ongoingCards,
  percetakanList,
  mutasiItems,
  onUpdateMutasiItems,
  onShowToast,
  onRefreshParentData,
  onNavigateToStok,
  onNavigateToLokasi,
  onNavigateToStockInOut,
  onNavigateToModal,
  onNavigateToOngoing,
  onNavigateToPercetakan,
  onOpenAttachMutasiForModalItem,
}) => {
  const [activeTab, setActiveTab] = useState<PanelTabKey>(() =>
    getDefaultTabForMode(mode)
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [syncTick, setSyncTick] = useState<number>(0);

  useEffect(() => {
    setActiveTab(getDefaultTabForMode(mode));
  }, [mode]);

  useEffect(() => {
    const bump = () => setSyncTick((prev) => prev + 1);
    window.addEventListener(INVENTORY_MODAL_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener(MODAL_SALUR_UPDATED_EVENT, bump);
    window.addEventListener('stok_salur_updated', bump);
    window.addEventListener('stock_in_out_updated', bump);
    window.addEventListener(ONGOING_SALUR_UPDATED_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(INVENTORY_MODAL_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener(MODAL_SALUR_UPDATED_EVENT, bump);
      window.removeEventListener('stok_salur_updated', bump);
      window.removeEventListener('stock_in_out_updated', bump);
      window.removeEventListener(ONGOING_SALUR_UPDATED_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const digest: InventoryModalPrintAuditDigest = useMemo(
    () =>
      buildInventoryModalPrintAuditDigest({
        salurProducts: salurItems,
        salurOrders,
        stokItems,
        gudangList,
        lokasiList,
        stockIoRecords,
        modalItems,
        ongoingCards,
        percetakanList,
        mutasiItems,
      }),
    [
      salurItems,
      salurOrders,
      stokItems,
      gudangList,
      lokasiList,
      stockIoRecords,
      modalItems,
      ongoingCards,
      percetakanList,
      mutasiItems,
      syncTick,
    ]
  );

  // Auto-open on initial render if the focused pillar has critical mismatches
  useEffect(() => {
    const tabHasCritical =
      (activeTab === 'gudang_lokasi' &&
        (digest.duplicateStokGroups.length > 0 ||
          digest.headerContainerDrifts.length > 0 ||
          digest.unregisteredLocationCount > 0)) ||
      (activeTab === 'stock_io' && digest.stockIoAnomalies.length > 0) ||
      (activeTab === 'modal_mutasi' &&
        (digest.modalStockDrifts.length > 0 ||
          digest.modalMutasiCandidates.length > 0 ||
          digest.doneMissingModals.length > 0)) ||
      (activeTab === 'cetak_vendor' &&
        (digest.doneMissingModals.length > 0 ||
          digest.percetakanProfileGaps.length > 0));
    if (tabHasCritical) {
      setIsExpanded(true);
    }
  }, [
    mode,
    digest.duplicateStokGroups.length,
    digest.headerContainerDrifts.length,
    digest.unregisteredLocationCount,
    digest.stockIoAnomalies.length,
    digest.modalStockDrifts.length,
    digest.modalMutasiCandidates.length,
    digest.doneMissingModals.length,
    digest.percetakanProfileGaps.length,
  ]);

  const notifyRefresh = () => {
    setSyncTick((p) => p + 1);
    onRefreshParentData?.();
  };

  const handleMergeDuplicates = () => {
    const res = executeOneClickMergeDuplicateStokItems(salurItems);
    notifyRefresh();
    if (res.removedDuplicateRows > 0) {
      onShowToast?.(
        `${res.removedDuplicateRows} baris stok duplikat digabung rapi ke ${res.mergedGroupsCount} item utama`
      );
    } else {
      onShowToast?.('Tidak ada duplikasi stok item yang perlu digabung');
    }
  };

  const handleSyncHeaders = () => {
    const res = executeOneClickSyncStokHeaderAndGudang(salurItems);
    notifyRefresh();
    onShowToast?.(
      `${res.syncedStokItemsCount} header stok & ${res.syncedGudangCount} lokasi gudang disinkronkan dengan kontainer aktual`
    );
  };

  const handleNormalizeLocations = () => {
    const res = executeOneClickNormalizeLocationsAndLogs(salurItems);
    notifyRefresh();
    onShowToast?.(
      `${res.normalizedCount} referensi lokasi/item dirapikan dan ${res.registeredLocationsCount} lokasi baru didaftarkan`
    );
  };

  const handleSyncModalTotals = () => {
    const res = executeOneClickSyncModalStockAndTotals(
      salurItems,
      salurOrders,
      mutasiItems
    );
    notifyRefresh();
    onShowToast?.(
      `${res.syncedStockCount} stok Modal disamakan dengan gudang · ${res.recalculatedCount} total varian direkalkulasi`
    );
  };

  const handleAutoLinkModalMutasi = (
    subset = digest.modalMutasiCandidates
  ) => {
    const res = executeOneClickAutoLinkModalMutasi(
      subset,
      mutasiItems || [],
      onUpdateMutasiItems
    );
    notifyRefresh();
    if (res.linkedCount > 0) {
      onShowToast?.(
        `${res.linkedCount} grup Modal/Royalti (Rp${Math.round(
          res.linkedNominalRp
        ).toLocaleString('id-ID')}) berhasil ditautkan ke Mutasi Bank Debit`
      );
    }
  };

  const handleScheduleRoyalties = () => {
    const res = executeOneClickSchedulePendingRoyalties();
    notifyRefresh();
    if (res.scheduledCount > 0) {
      onShowToast?.(
        `${res.scheduledCount} jadwal pembayaran royalti ditetapkan ke ${res.targetDateLabel}`
      );
    }
  };

  const handleRecordDoneToModal = (subset = digest.doneMissingModals) => {
    const res = executeOneClickRecordDonePrintToModal(subset, salurItems);
    notifyRefresh();
    if (res.recordedCount > 0) {
      onShowToast?.(
        `${res.recordedCount} hasil cetak selesai berhasil dicatat ke Modal Item S-SALUR`
      );
    }
  };

  const handleNormalizePercetakan = () => {
    const res = executeOneClickNormalizePercetakanContacts();
    notifyRefresh();
    if (res.updatedCount > 0) {
      onShowToast?.(
        `${res.updatedCount} format kontak master percetakan berhasil dirapikan`
      );
    }
  };

  const modeTitle =
    mode === 'lokasi'
      ? 'Kendali Master Lokasi & Integritas Gudang'
      : mode === 'stock_io'
      ? 'Kendali Audit Stock In/Out & Keselarasan Lokasi'
      : mode === 'modal'
      ? 'Kendali Modal Item, Varian Royalti & Rekonsiliasi Mutasi Debit'
      : mode === 'percetakan'
      ? 'Kendali Vendor Percetakan & Kesiapan Cetak Ulang'
      : mode === 'cetak'
      ? 'Jembatan Cetak Ulang, Modal Item & Master Percetakan'
      : 'Kendali Integritas Stok Gudang, Lokasi & Modal Item';

  const focusedCount =
    activeTab === 'gudang_lokasi'
      ? digest.totalPillar1Count
      : activeTab === 'stock_io'
      ? digest.totalPillar2Count
      : activeTab === 'modal_mutasi'
      ? digest.totalPillar3Count
      : digest.totalPillar4Count;

  const hasUrgent = digest.totalAllIssues > 0;

  return (
    <section
      aria-label={modeTitle}
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden"
    >
      {/* Header Strip */}
      <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              focusedCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {mode === 'lokasi' ? (
              <MapPin className="w-4.5 h-4.5" />
            ) : mode === 'stock_io' ? (
              <ArrowLeftRight className="w-4.5 h-4.5" />
            ) : mode === 'modal' ? (
              <CreditCard className="w-4.5 h-4.5" />
            ) : mode === 'cetak' || mode === 'percetakan' ? (
              <Printer className="w-4.5 h-4.5" />
            ) : (
              <Boxes className="w-4.5 h-4.5" />
            )}
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {modeTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  hasUrgent
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-[#05828e] dark:text-teal-400'
                }
              >
                {digest.totalAllIssues} temuan lintas gudang-modal-cetak
              </strong>
              <span aria-hidden="true">·</span>
              <span>{digest.duplicateStokGroups.length} duplikat stok</span>
              <span aria-hidden="true">·</span>
              <span>{digest.headerContainerDrifts.length} selisih kontainer</span>
              <span aria-hidden="true">·</span>
              <span>{digest.modalMutasiCandidates.length} mutasi debit siap taut</span>
              <span aria-hidden="true">·</span>
              <span>{digest.doneMissingModals.length} cetak selesai belum di Modal</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented Pillar Switcher */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
            {[
              {
                id: 'gudang_lokasi' as PanelTabKey,
                label: `Gudang & Lokasi (${digest.totalPillar1Count})`,
              },
              {
                id: 'stock_io' as PanelTabKey,
                label: `Stock In/Out (${digest.totalPillar2Count})`,
              },
              {
                id: 'modal_mutasi' as PanelTabKey,
                label: `Modal & Mutasi (${digest.totalPillar3Count})`,
              },
              {
                id: 'cetak_vendor' as PanelTabKey,
                label: `Cetak & Vendor (${digest.totalPillar4Count})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setIsExpanded(true);
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>{isExpanded ? 'Tutup' : 'Rincian'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Operational Grid */}
      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Quick 1-Click Batch Action Bar for Active Tab */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'gudang_lokasi' && (
                <>
                  {digest.duplicateStokGroups.length > 0 && (
                    <button
                      type="button"
                      onClick={handleMergeDuplicates}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        Gabung {digest.duplicateStokGroups.length} Duplikat Stok
                      </span>
                    </button>
                  )}
                  {digest.headerContainerDrifts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSyncHeaders}
                      className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <span>
                        Sinkron {digest.headerContainerDrifts.length} Header &amp; Gudang
                      </span>
                    </button>
                  )}
                  {(digest.normalizeableLocationCount > 0 ||
                    digest.unregisteredLocationCount > 0) && (
                    <button
                      type="button"
                      onClick={handleNormalizeLocations}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Rapikan &amp; Daftarkan Lokasi (
                      {digest.normalizeableLocationCount +
                        digest.unregisteredLocationCount}
                      )
                    </button>
                  )}
                </>
              )}

              {activeTab === 'stock_io' && digest.fixableStockIoCount > 0 && (
                <button
                  type="button"
                  onClick={handleNormalizeLocations}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Selaraskan {digest.fixableStockIoCount} Referensi Item &amp; Lokasi
                </button>
              )}

              {activeTab === 'modal_mutasi' && (
                <>
                  {(digest.modalStockDrifts.length > 0 ||
                    digest.modalVariantDrifts.length > 0) && (
                    <button
                      type="button"
                      onClick={handleSyncModalTotals}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Sinkron Stok Gudang &amp; Varian Modal (
                      {digest.modalStockDrifts.length +
                        digest.modalVariantDrifts.length}
                      )
                    </button>
                  )}
                  {digest.modalMutasiCandidates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleAutoLinkModalMutasi()}
                      className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Auto-Konek {digest.modalMutasiCandidates.length} Mutasi Debit
                    </button>
                  )}
                  {digest.modalMissingScheduleCount > 0 && (
                    <button
                      type="button"
                      onClick={handleScheduleRoyalties}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Jadwalkan {digest.modalMissingScheduleCount} Royalti (+14 Hari)
                    </button>
                  )}
                </>
              )}

              {activeTab === 'cetak_vendor' && (
                <>
                  {digest.doneMissingModals.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleRecordDoneToModal()}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Catat {digest.doneMissingModals.length} Cetak Selesai ke Modal
                    </button>
                  )}
                  {digest.normalizablePercetakanPhoneCount > 0 && (
                    <button
                      type="button"
                      onClick={handleNormalizePercetakan}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Rapikan {digest.normalizablePercetakanPhoneCount} Telepon Vendor
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Cross-Module Shortcuts */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {mode !== 'stok' && onNavigateToStok && (
                <button
                  type="button"
                  onClick={onNavigateToStok}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#05828e] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Stok Item</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {mode !== 'lokasi' && onNavigateToLokasi && (
                <button
                  type="button"
                  onClick={onNavigateToLokasi}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#05828e] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Lokasi Stok</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {mode !== 'stock_io' && onNavigateToStockInOut && (
                <button
                  type="button"
                  onClick={onNavigateToStockInOut}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#05828e] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Stock In/Out</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {mode !== 'modal' && onNavigateToModal && (
                <button
                  type="button"
                  onClick={onNavigateToModal}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#05828e] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Modal Item</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {mode !== 'cetak' && onNavigateToOngoing && (
                <button
                  type="button"
                  onClick={onNavigateToOngoing}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#05828e] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Ongoing Cetak</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {mode !== 'percetakan' && onNavigateToPercetakan && (
                <button
                  type="button"
                  onClick={onNavigateToPercetakan}
                  className="text-slate-600 dark:text-slate-400 hover:text-[#05828e] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Percetakan</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* TAB 1: GUDANG & LOKASI */}
          {activeTab === 'gudang_lokasi' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {digest.totalPillar1Count === 0 &&
              digest.printDigest.warehouseImbalances.length === 0 ? (
                <div className="py-6 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Tidak ada duplikat item, selisih kontainer, maupun lokasi gudang yang bermasalah.
                  </span>
                </div>
              ) : (
                <>
                  {digest.duplicateStokGroups.map((dup) => (
                    <div
                      key={dup.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Kritis
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            Duplikat Item: {dup.displayTitle}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {dup.totalRowsCount} baris → {dup.mergedStockTotal} pcs ({dup.mergedContainerCount} kontainer)
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {dup.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleMergeDuplicates}
                        className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Gabung Duplikat
                      </button>
                    </div>
                  ))}

                  {digest.headerContainerDrifts.map((hdr) => (
                    <div
                      key={hdr.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              hdr.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {hdr.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {hdr.stokItem.namaItem}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Header {hdr.headerStok} / Kontainer {hdr.containerSum} pcs
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {hdr.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncHeaders}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Sinkron Total
                      </button>
                    </div>
                  ))}

                  {digest.locationAnomalies.map((loc) => (
                    <div
                      key={loc.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              loc.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {loc.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {loc.rawLocationName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {loc.sources.join(', ')} ({loc.occurrencesCount} catatan)
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {loc.reason}
                        </p>
                      </div>
                      {loc.anomalyType !== 'empty_warehouse' ? (
                        <button
                          type="button"
                          onClick={handleNormalizeLocations}
                          className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {loc.anomalyType === 'unregistered_location'
                            ? 'Daftarkan Lokasi'
                            : 'Normalkan Nama'}
                        </button>
                      ) : (
                        onNavigateToStockInOut && (
                          <button
                            type="button"
                            onClick={onNavigateToStockInOut}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-[#05828e] cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Alokasi Stok
                          </button>
                        )
                      )}
                    </div>
                  ))}

                  {digest.printDigest.warehouseImbalances.map((imb) => (
                    <div
                      key={imb.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                            <Warehouse className="w-3.5 h-3.5" />
                            Ketimpangan Kontainer
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {imb.namaItem}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {imb.sourceContainer} ({imb.sourceStock}) → {imb.targetContainer} ({imb.targetStock})
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {imb.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          executeOneClickWarehouseTransfer(imb);
                          notifyRefresh();
                          onShowToast?.(
                            `Berhasil memindahkan ${imb.recommendedTransferQty} pcs "${imb.namaItem}" dari ${imb.sourceContainer} ke ${imb.targetContainer}`
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-semibold font-mono tabular-nums cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Pindah {imb.recommendedTransferQty} pcs
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* TAB 2: STOCK IN/OUT */}
          {activeTab === 'stock_io' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {digest.stockIoAnomalies.length === 0 ? (
                <div className="py-6 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Seluruh log Stock In/Out ({digest.stockIoRecords.length} entri) selaras dengan Master Item, Master Lokasi, dan referensi Order.
                  </span>
                </div>
              ) : (
                digest.stockIoAnomalies.slice(0, 12).map((anom) => (
                  <div
                    key={anom.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            anom.severity === 'kritis'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {anom.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                          {anom.record.namaItem}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {anom.record.tanggal} · {anom.record.jenisPerubahan} · {anom.record.jumlah} pcs
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {anom.reason}
                      </p>
                    </div>
                    {(anom.anomalyType === 'item_title_drift' ||
                      anom.anomalyType === 'location_casing_drift') && (
                      <button
                        type="button"
                        onClick={handleNormalizeLocations}
                        className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Selaraskan Log
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: MODAL & MUTASI */}
          {activeTab === 'modal_mutasi' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {digest.totalPillar3Count === 0 ? (
                <div className="py-6 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Seluruh stok Modal Item, sub-varian royalti, dan koneksi Mutasi Bank Debit sudah sinkron dan lunas.
                  </span>
                </div>
              ) : (
                <>
                  {digest.modalStockDrifts.map((drift) => (
                    <div
                      key={drift.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              drift.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            Selisih Stok Modal
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {drift.modalItem.title}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Modal {drift.modalStok} pcs → Gudang {drift.liveGudangStok} pcs
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {drift.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncModalTotals}
                        className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Sinkron Stok Modal
                      </button>
                    </div>
                  ))}

                  {digest.modalVariantDrifts.map((vd) => (
                    <div
                      key={vd.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Selisih Varian
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {vd.modalItem.title}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          {vd.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncModalTotals}
                        className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-teal-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Rekalkulasi Varian
                      </button>
                    </div>
                  ))}

                  {digest.modalMutasiCandidates.map((cand) => (
                    <div
                      key={cand.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[#05828e] dark:text-teal-400">
                            Kandidat Mutasi Debit ({cand.matchScore}%)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {cand.modalItem.title} ({cand.yearGroup.tahun})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Rp{cand.targetAmount.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {cand.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAutoLinkModalMutasi([cand])}
                        className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Tautkan 1-Klik
                      </button>
                    </div>
                  ))}

                  {digest.modalUnlinkedPendings.map((pend) => (
                    <div
                      key={pend.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              pend.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {pend.severity === 'kritis' ? 'Belum Lunas Mutasi' : 'Menunggu Mutasi'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {pend.modalItem.title} ({pend.yearGroup.tahun})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Rp{pend.unpaidAmount.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {pend.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {!pend.hasSchedule && (
                          <button
                            type="button"
                            onClick={handleScheduleRoyalties}
                            className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Jadwalkan
                          </button>
                        )}
                        {onOpenAttachMutasiForModalItem && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenAttachMutasiForModalItem(
                                pend.modalItem,
                                pend.yearGroup.tahun
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 cursor-pointer whitespace-nowrap"
                          >
                            Pilih Mutasi
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* TAB 4: CETAK ULANG & VENDOR PERCETAKAN */}
          {activeTab === 'cetak_vendor' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {digest.totalPillar4Count === 0 ? (
                <div className="py-6 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Seluruh rencana cetak ulang, pencatatan modal hasil cetak, dan profil master percetakan sudah lengkap.
                  </span>
                </div>
              ) : (
                <>
                  {digest.doneMissingModals.map((miss) => (
                    <div
                      key={miss.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Cetak Selesai Belum Masuk Modal
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {miss.card.namaItem}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {miss.estimatedQty.toLocaleString('id-ID')} eks · Est. Rp
                            {miss.estimatedPrintCostRp.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {miss.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRecordDoneToModal([miss])}
                        className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Catat ke Modal
                      </button>
                    </div>
                  ))}

                  {digest.printDigest.unreceivedDoneCards.map((alert) => (
                    <div
                      key={alert.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            Selesai Cetak Siap Masuk Gudang
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {alert.card.namaItem}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {alert.expectedPrintQty.toLocaleString('id-ID')} eks
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {alert.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          receiveFinishedPrintToStockOneClick(alert.card);
                          notifyRefresh();
                          onShowToast?.(
                            `${alert.expectedPrintQty.toLocaleString(
                              'id-ID'
                            )} eks "${alert.card.namaItem}" dicatat masuk ke gudang`
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-teal-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Catat Stok Masuk
                      </button>
                    </div>
                  ))}

                  {digest.printDigest.reprintRecommendations
                    .filter((r) => !r.activeOngoingCard)
                    .slice(0, 6)
                    .map((rec) => (
                      <div
                        key={rec.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={`font-semibold ${
                                rec.riskStatus === 'habis' || rec.riskStatus === 'kritis'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              Stok Kritis ({rec.currentStock} pcs · {rec.daysOfSupply} hari)
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                              {rec.title}
                            </span>
                            {rec.suggestedPercetakan && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-500">
                                  Vendor: {rec.suggestedPercetakan.namaPercetakan}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            Rekomendasi cetak {rec.recommendedPrintQty.toLocaleString('id-ID')} eks (est. modal Rp
                            {rec.estimatedCapitalNeededRp.toLocaleString('id-ID')})
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const res = createOneClickReprintCard(rec);
                            notifyRefresh();
                            onShowToast?.(
                              res.alreadyExisted
                                ? `Kartu cetak "${rec.title}" sudah aktif di papan Ongoing`
                                : `Usulan cetak "${rec.title}" (${res.card.targetEksemplar?.toLocaleString(
                                    'id-ID'
                                  )} eks) diajukan ke Ongoing`
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Ajukan Cetak 1-Klik
                        </button>
                      </div>
                    ))}

                  {digest.percetakanProfileGaps.map((gap) => (
                    <div
                      key={gap.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              gap.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {gap.severity === 'kritis'
                              ? 'Profil Vendor Kurang'
                              : 'Format Kontak'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {gap.percetakan.namaPercetakan}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {gap.reason}
                        </p>
                      </div>
                      {gap.hasUnformattedPhone ? (
                        <button
                          type="button"
                          onClick={handleNormalizePercetakan}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Rapikan Telepon
                        </button>
                      ) : (
                        onNavigateToPercetakan && (
                          <button
                            type="button"
                            onClick={onNavigateToPercetakan}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Lengkapi Vendor
                          </button>
                        )
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
