import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BadgePercent,
  BarChart3,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Search,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react';
import { SalurOrder, SalurProduct } from '../salurData';
import { PromoSalurItem } from '../promoSalurData';
import { BepItemSalurRecord } from '../reportBepSalurData';
import { AppView, MutasiItem, ProjectItem } from '../types';
import {
  BEP_SALUR_UPDATED_EVENT,
  POS_KASIR_PRESET_UPDATED_EVENT,
  PROMO_SALUR_UPDATED_EVENT,
  PosPresetAuditSnapshot,
  SALUR_COMMERCE_AUDIT_UPDATED_EVENT,
  SalurCommerceAuditFinding,
  SalurCommercePillar,
  buildSalurCommerceAuditDigest,
  executeOneClickCloseExpiredPromos,
  executeOneClickConnectModalMutasi,
  executeOneClickFillOrderItemCoa,
  executeOneClickHealPosPreset,
  executeOneClickInitializeModalBatchesForEstimatedSkus,
  executeOneClickNormalizeOrderPromoBreakdown,
  executeOneClickSyncMissingBepRecords,
  executeOneClickSyncPaidOrderStockOut,
  executeOneClickSyncPromoChannelsAndCodes,
  executeOneClickVerifyPaidSalurOrders,
} from '../utils/salurCommerceAuditHelper';

export type SalurCommerceControlMode =
  | 'transaksi'
  | 'pos'
  | 'promo'
  | 'bep'
  | 'valuasi';

interface SalurCommerceControlPanelProps {
  mode: SalurCommerceControlMode;
  salurOrders: SalurOrder[];
  salurProducts?: SalurProduct[];
  mutasiItems?: MutasiItem[];
  projects?: ProjectItem[];
  promoList?: PromoSalurItem[];
  posPresetOverride?: PosPresetAuditSnapshot | null;
  bepRecordsOverride?: BepItemSalurRecord[];
  currentActorName?: string;
  onUpdateOrders?: (updated: SalurOrder[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onPosPresetHealed?: (nextPreset: PosPresetAuditSnapshot) => void;
  onPromosUpdated?: (updatedPromos: PromoSalurItem[]) => void;
  onBepRecordsUpdated?: (updatedRecords: BepItemSalurRecord[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

export const SalurCommerceControlPanel: React.FC<
  SalurCommerceControlPanelProps
> = ({
  mode,
  salurOrders,
  salurProducts,
  mutasiItems = [],
  projects = [],
  promoList,
  posPresetOverride,
  bepRecordsOverride,
  currentActorName = 'Admin S-SALUR',
  onUpdateOrders,
  onUpdateMutasiItems,
  onPosPresetHealed,
  onPromosUpdated,
  onBepRecordsUpdated,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllFindings, setShowAllFindings] = useState(false);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(SALUR_COMMERCE_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener(POS_KASIR_PRESET_UPDATED_EVENT, bump);
    window.addEventListener(PROMO_SALUR_UPDATED_EVENT, bump);
    window.addEventListener(BEP_SALUR_UPDATED_EVENT, bump);
    window.addEventListener('stok_salur_updated', bump);
    window.addEventListener('stock_in_out_updated', bump);
    return () => {
      window.removeEventListener(SALUR_COMMERCE_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener(POS_KASIR_PRESET_UPDATED_EVENT, bump);
      window.removeEventListener(PROMO_SALUR_UPDATED_EVENT, bump);
      window.removeEventListener(BEP_SALUR_UPDATED_EVENT, bump);
      window.removeEventListener('stok_salur_updated', bump);
      window.removeEventListener('stock_in_out_updated', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildSalurCommerceAuditDigest({
        salurOrders,
        salurProducts,
        mutasiItems,
        projects,
        promoList,
        posPresetOverride,
        bepRecordsOverride,
      }),
    [
      salurOrders,
      salurProducts,
      mutasiItems,
      projects,
      promoList,
      posPresetOverride,
      bepRecordsOverride,
      syncTick,
    ]
  );

  const relevantPillar: SalurCommercePillar = useMemo(() => {
    if (mode === 'valuasi') return 'bep';
    return mode;
  }, [mode]);

  const modeSummary = useMemo(() => {
    switch (mode) {
      case 'transaksi': {
        const count = digest.transaksiIssueCount;
        return {
          title: 'Kendali Integritas Transaksi, Stock-Out & COA S-SALUR',
          subtitle:
            count > 0
              ? `${digest.paidMissingStockOutOrders.length} order Paid belum potong stok · ${digest.unverifiedPaidCandidates.length} siap verifikasi Paid · ${digest.ordersMissingCoa.length} belum terisi COA · ${digest.ordersMissingPromoOriginalPrice.length} tanpa harga normal`
              : `Seluruh ${salurOrders.length} pesanan aktif memiliki sinkronisasi Stock-Out, pelunasan, dan pemetaan COA yang lengkap`,
          issueCount: count,
          isCritical:
            digest.paidMissingStockOutOrders.length > 0 ||
            digest.unverifiedPaidCandidates.length > 0,
        };
      }
      case 'pos': {
        const count = digest.posIssueCount;
        return {
          title: 'Kendali Kesiapan Preset & Katalog POS Kasir',
          subtitle:
            count > 0
              ? `${digest.posEmptyContainer ? `Rak "${digest.posPreset?.stockOutContainer}" hanya muat ${digest.posEmptyContainerCatalogRatioPct}% katalog` : 'Kontainer stok siap'} · ${digest.posExpiredPromo ? 'Promo preset berakhir' : 'Promo valid'} · ${digest.posDoneProject ? 'Proyek sudah Done' : 'Proyek aktif'}`
              : `Preset POS (${digest.posPreset?.stockOutContainer || 'AUTO'} · ${digest.posPreset?.promoName || 'Tanpa Promo'}) dalam kondisi optimal dan siap melayani kasir`,
          issueCount: count,
          isCritical: digest.posEmptyContainer || digest.posExpiredPromo,
        };
      }
      case 'promo': {
        const count = digest.promoIssueCount;
        return {
          title: 'Kendali Siklus Tanggal, Kanal & Kuota Promo S-SALUR',
          subtitle:
            count > 0
              ? `${digest.expiredOngoingPromos.length} promo lewat tanggal masih Ongoing · ${digest.channelSyncGapPromos.length} gap kanal/kode · ${digest.nearQuotaPromos.length} kuota >= 80%`
              : 'Seluruh status promo, daftar kanal, kode promo, dan kuota pemakaian dalam kondisi sinkron',
          issueCount: count,
          isCritical: digest.expiredOngoingPromos.length > 0,
        };
      }
      case 'bep': {
        const count =
          digest.missingBepProducts.length + digest.redModalMutasiItems.length;
        return {
          title: 'Kendali Kelengkapan Ledger BEP & Mutasi Modal Royalti',
          subtitle:
            count > 0
              ? `${digest.missingBepProducts.length} item berbayar/terjual belum masuk BEP · ${digest.redModalMutasiItems.length} item modal belum terhubung mutasi debit penuh`
              : 'Seluruh produk berbayar/terjual sudah tercatat pada Report BEP dan mutasi modal sinkron',
          issueCount: count,
          isCritical: digest.missingBepProducts.length > 0,
        };
      }
      case 'valuasi': {
        const count =
          digest.estimatedValuationSkus.length +
          digest.redModalMutasiItems.length;
        return {
          title: 'Kendali Akurasi Batch Modal & HPP Valuasi Stok S-SALUR',
          subtitle:
            count > 0
              ? `${digest.estimatedValuationSkus.length} SKU fisik masih memakai estimasi HPP 40% · ${digest.redModalMutasiItems.length} batch modal berstatus kurang/belum ada mutasi`
              : 'Seluruh SKU fisik memakai rata-rata tertimbang batch modal aktual tanpa fallback estimasi',
          issueCount: count,
          isCritical: digest.estimatedValuationSkus.length > 0,
        };
      }
    }
  }, [mode, digest, salurOrders.length]);

  const handleRunFix = (fixKey?: SalurCommerceAuditFinding['fixKey']) => {
    if (!fixKey) return;
    switch (fixKey) {
      case 'sync_paid_stock_out': {
        const res = executeOneClickSyncPaidOrderStockOut(
          salurOrders,
          currentActorName
        );
        onShowToast?.(
          res.syncedCount > 0
            ? `${res.syncedCount} pesanan Paid berhasil dicatat potong stok keluar.`
            : 'Tidak ada pesanan Paid yang perlu dicatat stock-out.'
        );
        break;
      }
      case 'verify_paid_orders': {
        const res = executeOneClickVerifyPaidSalurOrders(
          salurOrders,
          mutasiItems,
          currentActorName,
          onUpdateOrders,
          onUpdateMutasiItems
        );
        onShowToast?.(
          res.verifiedCount > 0
            ? `${res.verifiedCount} pesanan diverifikasi Paid (${res.mutasiLinkedCount} mutasi CR tertaut).`
            : 'Tidak ada pesanan Belum Bayar yang memenuhi syarat auto-verifikasi.'
        );
        break;
      }
      case 'fill_order_coa': {
        const res = executeOneClickFillOrderItemCoa(
          salurOrders,
          salurProducts,
          currentActorName,
          onUpdateOrders
        );
        onShowToast?.(
          res.updatedOrderCount > 0
            ? `${res.updatedLineCount} baris item di ${res.updatedOrderCount} pesanan dilengkapi akun COA.`
            : 'Semua item pesanan sudah memiliki akun COA.'
        );
        break;
      }
      case 'normalize_order_promo_price': {
        const res = executeOneClickNormalizeOrderPromoBreakdown(
          salurOrders,
          salurProducts,
          currentActorName,
          onUpdateOrders
        );
        onShowToast?.(
          res.updatedOrderCount > 0
            ? `${res.updatedOrderCount} pesanan diskon dilengkapi catatan harga normal.`
            : 'Semua pesanan promo sudah memiliki catatan harga asal.'
        );
        break;
      }
      case 'heal_pos_preset': {
        const res = executeOneClickHealPosPreset(
          projects,
          promoList,
          currentActorName
        );
        if (res.nextPreset && onPosPresetHealed) {
          onPosPresetHealed(res.nextPreset);
        }
        onShowToast?.(
          res.healedFields.length > 0
            ? `Preset POS dipulihkan: ${res.healedFields.join(', ')}.`
            : 'Preset POS sudah dalam konfigurasi sehat.'
        );
        break;
      }
      case 'close_expired_promos': {
        const res = executeOneClickCloseExpiredPromos(
          promoList,
          currentActorName
        );
        if (res.closedCount > 0 && onPromosUpdated) {
          onPromosUpdated(res.updatedPromos);
        }
        onShowToast?.(
          res.closedCount > 0
            ? `${res.closedCount} promo kedaluwarsa ditutup menjadi Berakhir.`
            : 'Tidak ada promo kedaluwarsa yang masih aktif.'
        );
        break;
      }
      case 'sync_promo_channels': {
        const res = executeOneClickSyncPromoChannelsAndCodes(
          promoList,
          currentActorName
        );
        if (res.syncedCount > 0 && onPromosUpdated) {
          onPromosUpdated(res.updatedPromos);
        }
        onShowToast?.(
          res.syncedCount > 0
            ? `${res.syncedCount} promo diselaraskan daftar kanal, kode promo, dan aturan diskonnya.`
            : 'Seluruh kanal & kode promo sudah selaras.'
        );
        break;
      }
      case 'sync_missing_bep': {
        const res = executeOneClickSyncMissingBepRecords(
          salurOrders,
          salurProducts,
          currentActorName
        );
        if (res.addedCount > 0 && onBepRecordsUpdated) {
          onBepRecordsUpdated(res.updatedRecords);
        }
        onShowToast?.(
          res.addedCount > 0
            ? `${res.addedCount} produk berbayar/terjual ditambahkan ke Report BEP.`
            : 'Seluruh produk berbayar sudah ada di Report BEP.'
        );
        break;
      }
      case 'connect_modal_mutasi': {
        const res = executeOneClickConnectModalMutasi(
          mutasiItems,
          currentActorName
        );
        onShowToast?.(
          res.linkedCount > 0
            ? `${res.linkedCount} mutasi debit royalti berhasil ditautkan ke Modal Item.`
            : 'Tidak ada mutasi debit cocok yang siap ditautkan otomatis.'
        );
        break;
      }
      case 'init_modal_batches': {
        const res = executeOneClickInitializeModalBatchesForEstimatedSkus(
          salurOrders,
          salurProducts,
          currentActorName
        );
        onShowToast?.(
          res.initializedCount > 0
            ? `${res.initializedCount} SKU fisik dibuatkan batch Modal Item untuk akurasi valuasi HPP.`
            : 'Seluruh SKU fisik sudah memiliki batch Modal Item.'
        );
        break;
      }
    }
  };

  const scopedFindings = useMemo(() => {
    const base = digest.findings.filter((f) => {
      if (mode === 'valuasi') {
        return (
          f.id === 'finding-valuation-estimated' ||
          f.id === 'finding-modal-red-mutasi' ||
          f.id === 'finding-bep-missing-items'
        );
      }
      return f.pillar === relevantPillar;
    });
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.recordRef.toLowerCase().includes(q)
    );
  }, [digest.findings, mode, relevantPillar, searchQuery]);

  const visibleFindings = showAllFindings
    ? scopedFindings
    : scopedFindings.slice(0, 5);

  const ModeIcon =
    mode === 'transaksi'
      ? ShoppingCart
      : mode === 'pos'
      ? SlidersHorizontal
      : mode === 'promo'
      ? BadgePercent
      : mode === 'bep'
      ? BarChart3
      : Boxes;

  return (
    <section
      aria-label={modeSummary.title}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              modeSummary.issueCount === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                : modeSummary.isCritical
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                : 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {modeSummary.issueCount === 0 ? (
              <CheckCircle2 className="w-4.5 h-4.5" />
            ) : (
              <ModeIcon className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {modeSummary.title}
              </h3>
              <span
                className={`font-mono text-[11px] font-semibold tabular-nums ${
                  modeSummary.issueCount === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : modeSummary.isCritical
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {modeSummary.issueCount === 0
                  ? 'Sinkron'
                  : `${modeSummary.issueCount} temuan`}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 leading-relaxed">
              {modeSummary.subtitle}
            </p>
          </div>
        </div>

        {/* Mode-specific 1-Click Action Buttons + Expand Toggle */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'transaksi' && (
            <>
              {digest.paidMissingStockOutOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRunFix('sync_paid_stock_out')}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>
                    Catat Stock-Out ({digest.paidMissingStockOutOrders.length})
                  </span>
                </button>
              )}
              {digest.unverifiedPaidCandidates.length > 0 && onUpdateOrders && (
                <button
                  type="button"
                  onClick={() => handleRunFix('verify_paid_orders')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    Verifikasi Paid ({digest.unverifiedPaidCandidates.length})
                  </span>
                </button>
              )}
              {digest.ordersMissingCoa.length > 0 && onUpdateOrders && (
                <button
                  type="button"
                  onClick={() => handleRunFix('fill_order_coa')}
                  className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Lengkapi COA ({digest.ordersMissingCoa.length})
                </button>
              )}
              {digest.ordersMissingPromoOriginalPrice.length > 0 &&
                onUpdateOrders && (
                  <button
                    type="button"
                    onClick={() => handleRunFix('normalize_order_promo_price')}
                    className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Catat Harga Asal ({digest.ordersMissingPromoOriginalPrice.length})
                  </button>
                )}
            </>
          )}

          {mode === 'pos' && digest.posIssueCount > 0 && (
            <button
              type="button"
              onClick={() => handleRunFix('heal_pos_preset')}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Pulihkan Preset & Mode AUTO</span>
            </button>
          )}

          {mode === 'promo' && (
            <>
              {digest.expiredOngoingPromos.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRunFix('close_expired_promos')}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Tutup Kedaluwarsa ({digest.expiredOngoingPromos.length})
                </button>
              )}
              {digest.channelSyncGapPromos.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRunFix('sync_promo_channels')}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Selaraskan Kanal ({digest.channelSyncGapPromos.length})
                </button>
              )}
            </>
          )}

          {(mode === 'bep' || mode === 'valuasi') && (
            <>
              {digest.missingBepProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRunFix('sync_missing_bep')}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Tambahkan ke BEP ({digest.missingBepProducts.length})
                </button>
              )}
              {digest.connectableModalMutasiCandidates.some((c) =>
                Boolean(c.matchedMutasi)
              ) && (
                <button
                  type="button"
                  onClick={() => handleRunFix('connect_modal_mutasi')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Tautkan Mutasi Modal (
                  {
                    digest.connectableModalMutasiCandidates.filter((c) =>
                      Boolean(c.matchedMutasi)
                    ).length
                  }
                  )
                </button>
              )}
              {mode === 'valuasi' && digest.estimatedValuationSkus.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRunFix('init_modal_batches')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Buat Batch Modal ({digest.estimatedValuationSkus.length})
                </button>
              )}
            </>
          )}

          {scopedFindings.length > 0 && (
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{isExpanded ? 'Tutup Rincian' : 'Rincian'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Detail Drawer */}
      {isExpanded && scopedFindings.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-3.5 space-y-3 animate-in fade-in duration-150">
          {/* Search + Navigation Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Saring temuan niaga..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#05828e]"
              />
            </div>

            {onNavigateView && (
              <div className="flex flex-wrap items-center gap-1.5">
                {mode !== 'transaksi' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('transaksiSalur')}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Transaksi</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'pos' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('posKasirTransaksiSalur')}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>POS Kasir</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'promo' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('listPromoSSalur')}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Promo</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'bep' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('reportBepSalur')}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Report BEP</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'valuasi' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('reportPenjualanValuasiSalur')}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Valuasi Stok</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Findings List */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {visibleFindings.map((finding) => (
              <div
                key={finding.id}
                className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      finding.severity === 'kritis'
                        ? 'text-rose-500'
                        : 'text-amber-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          finding.severity === 'kritis'
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {finding.category}
                      </span>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {finding.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {finding.description}{' '}
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        [{finding.recordRef}]
                      </span>
                    </p>
                  </div>
                </div>

                {finding.fixKey && finding.actionLabel && (
                  <button
                    type="button"
                    onClick={() => handleRunFix(finding.fixKey)}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-center shrink-0"
                  >
                    {finding.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>

          {scopedFindings.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllFindings((v) => !v)}
              className="text-xs font-semibold text-[#05828e] dark:text-teal-400 hover:underline cursor-pointer"
            >
              {showAllFindings
                ? 'Tampilkan lebih ringkas'
                : `Lihat seluruh ${scopedFindings.length} temuan`}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
