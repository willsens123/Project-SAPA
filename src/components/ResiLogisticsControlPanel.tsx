import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  GitMerge,
  Link2,
  MessageCircle,
  PackageCheck,
  ShieldAlert,
  Truck,
  Wallet,
} from 'lucide-react';
import { ResiItem } from '../resiData';
import { SalurOrder } from '../salurData';
import {
  PendingWaResiItem,
  ResiLogisticsDigest,
  UnlinkedResiCandidateMatch,
} from '../utils/resiLogisticsSlaHelper';
import { formatDisplayKodeTransaksi } from '../utils/kodeTransaksiHelper';

export type ResiTableIssueFilter = 'ALL' | 'UNLINKED' | 'PENDING_WA';

interface ResiLogisticsControlPanelProps {
  digest: ResiLogisticsDigest;
  isMasked?: boolean;
  activeTableFilter: ResiTableIssueFilter;
  onChangeTableFilter: (filter: ResiTableIssueFilter) => void;
  onInputResiForOrder: (order: SalurOrder) => void;
  onNavigateToTransaksiSalur?: () => void;
  onLinkResiToOrder: (resi: ResiItem, order: SalurOrder) => void;
  onBatchLinkHighConfidence: (matches: UnlinkedResiCandidateMatch[]) => void;
  onOpenManualLinkModal: (resi: ResiItem) => void;
  onSendWaResi: (item: PendingWaResiItem) => void;
  onNavigateToComplaint?: () => void;
  onSelectCourierDropPoint?: (dropPointLabel: string) => void;
}

const formatRupiah = (val: number, masked?: boolean): string => {
  if (masked) return '••••••••';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(Math.round(val || 0));
  return `${sign}Rp${abs.toLocaleString('id-ID')}`;
};

export const ResiLogisticsControlPanel: React.FC<
  ResiLogisticsControlPanelProps
> = ({
  digest,
  isMasked = false,
  activeTableFilter,
  onChangeTableFilter,
  onInputResiForOrder,
  onNavigateToTransaksiSalur,
  onLinkResiToOrder,
  onBatchLinkHighConfidence,
  onOpenManualLinkModal,
  onSendWaResi,
  onNavigateToComplaint,
  onSelectCourierDropPoint,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<
    'sla' | 'matching' | 'wa_audit' | 'couriers'
  >(() => {
    if (digest.pendingResiCount > 0) return 'sla';
    if (digest.unlinkedResiCount > 0) return 'matching';
    return 'wa_audit';
  });

  const {
    pendingShipmentOrders,
    slaBreachCount,
    slaWarningCount,
    allUnlinkedResi,
    highConfMatches,
    pendingWaQueue,
    ongkirDiscrepancies,
    openShippingComplaints,
    courierSummaries,
    pendingResiCount,
    unlinkedResiCount,
    highConfLinkCount,
    pendingWaCount,
    netOngkirVarianceRp,
    deficitOngkirCount,
    totalFreightCostRp,
  } = digest;

  return (
    <section
      aria-label="Kendali Pengiriman Resi dan SLA Logistik S-SALUR"
      className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Truck className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                Kendali Pengiriman Resi &amp; SLA Logistik S-SALUR
              </h2>
              <span className="text-[11px] font-semibold font-mono tabular-nums text-[#05828e] dark:text-teal-400">
                {pendingResiCount} menunggu resi · {unlinkedResiCount} resi mengambang · {pendingWaCount} antrean WA
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Deteksi hambatan pengiriman order lunas, tautan otomatis resi mengambang 1-klik, kirim resi WA, dan audit selisih ongkir.
            </p>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeTableFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => onChangeTableFilter('ALL')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-xs font-semibold text-[#05828e] dark:text-teal-300 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Reset Filter Tabel</span>
            </button>
          )}

          {highConfLinkCount > 0 && (
            <button
              type="button"
              onClick={() => onBatchLinkHighConfidence(highConfMatches)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                Hubungkan {highConfLinkCount} Kandidat Kuat
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <span>{isExpanded ? 'Lipat' : 'Buka Panel'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
        {/* KPI 1 */}
        <button
          type="button"
          onClick={() => {
            setIsExpanded(true);
            setActiveTab('sla');
          }}
          className="text-left p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Order Lunas Belum Resi</span>
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {pendingResiCount}
            </span>
            <span className="text-xs font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
              {slaBreachCount > 0 ? `${slaBreachCount} terlambat SLA` : `${slaWarningCount} perhatian`}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Ambang wajar kirim ≤ 2 hari setelah order lunas
          </p>
        </button>

        {/* KPI 2 */}
        <button
          type="button"
          onClick={() => {
            setIsExpanded(true);
            setActiveTab('matching');
            onChangeTableFilter(activeTableFilter === 'UNLINKED' ? 'ALL' : 'UNLINKED');
          }}
          className="text-left p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Resi Mengambang</span>
            <Link2 className="w-3.5 h-3.5 text-[#05828e] dark:text-teal-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {unlinkedResiCount}
            </span>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#05828e] dark:text-teal-400">
              {highConfLinkCount} siap 1-klik
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {activeTableFilter === 'UNLINKED'
              ? 'Tabel disaring ke resi tanpa kode order'
              : 'Klik untuk cocokkan & saring tabel'}
          </p>
        </button>

        {/* KPI 3 */}
        <button
          type="button"
          onClick={() => {
            setIsExpanded(true);
            setActiveTab('wa_audit');
            onChangeTableFilter(activeTableFilter === 'PENDING_WA' ? 'ALL' : 'PENDING_WA');
          }}
          className="text-left p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Belum Kirim Resi WA</span>
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {pendingWaCount}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              antrean penerima
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {activeTableFilter === 'PENDING_WA'
              ? 'Tabel disaring ke resi belum kirim WA'
              : 'Kirim nomor resi & catat otomatis List PM'}
          </p>
        </button>

        {/* KPI 4 */}
        <button
          type="button"
          onClick={() => {
            setIsExpanded(true);
            setActiveTab('wa_audit');
          }}
          className="text-left p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Audit Tarif &amp; Komplain</span>
            <Wallet className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-lg font-extrabold font-mono tabular-nums ${
                netOngkirVarianceRp < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatRupiah(netOngkirVarianceRp, isMasked)}
            </span>
            <span className="text-xs font-mono tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
              {openShippingComplaints.length} komplain
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {deficitOngkirCount > 0
              ? `${deficitOngkirCount} tarif kurir > ongkir order`
              : `Total beban tarif ${formatRupiah(totalFreightCostRp, isMasked)}`}
          </p>
        </button>
      </div>

      {isExpanded && (
        <div className="flex flex-col">
          {/* Segmented Tab Switcher + Quick Table Scope Filter */}
          <div className="px-4 py-3 sm:px-5 bg-slate-50/60 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('sla')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'sla'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Menunggu Resi &amp; SLA ({pendingShipmentOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('matching')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'matching'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Cocokkan Resi ({allUnlinkedResi.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('wa_audit')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'wa_audit'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Antrean WA &amp; Tarif ({pendingWaQueue.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('couriers')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'couriers'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Kinerja Agen &amp; Ekspedisi ({courierSummaries.length})
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs shrink-0">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                Saring Tabel:
              </span>
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'UNLINKED', label: `Mengambang (${unlinkedResiCount})` },
                  { id: 'PENDING_WA', label: `Belum WA (${pendingWaCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTableFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold font-mono tabular-nums transition-colors cursor-pointer border ${
                    activeTableFilter === opt.id
                      ? 'border-[#05828e] bg-teal-50 dark:bg-teal-950/50 text-[#05828e] dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab 1: Menunggu Resi & SLA */}
          {activeTab === 'sla' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
              {pendingShipmentOrders.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Semua transaksi S-SALUR lunas sudah memiliki nomor resi
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Tidak ada antrean pengiriman tertahan yang melampaui SLA saat ini.
                  </p>
                </div>
              ) : (
                pendingShipmentOrders.map((item) => {
                  const { order } = item;
                  const recipient = isMasked
                    ? '••••••••'
                    : order.alamat?.recipientName || order.customerCode;
                  const slaLabel =
                    item.slaStatus === 'breach'
                      ? `Terlambat SLA · ${item.ageDays} hari`
                      : item.slaStatus === 'warning'
                      ? `Perhatian · ${item.ageDays} hari`
                      : `Terkendali · ${item.ageDays} hari`;

                  return (
                    <div
                      key={order.id}
                      className="px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                            {recipient}
                          </span>
                          <span className="text-xs font-mono font-semibold text-[#05828e] dark:text-teal-400">
                            {formatDisplayKodeTransaksi('S', order)}
                          </span>
                          <span
                            className={`text-xs font-bold font-mono tabular-nums ${
                              item.slaStatus === 'breach'
                                ? 'text-rose-600 dark:text-rose-400'
                                : item.slaStatus === 'warning'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {slaLabel}
                          </span>
                          {item.hasOpenComplaint && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              <ShieldAlert className="w-3 h-3" />
                              <span>Komplain Aktif</span>
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums">
                          <span>Tgl {item.orderDateDisplay}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">
                            {order.ekspedisi?.name || 'Ekspedisi belum dipilih'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.isMutasiVerified ? 'Mutasi Lunas' : 'Status Paid'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.hasPrintedLabel ? 'Alamat Sudah Print' : 'Alamat Belum Print'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans truncate max-w-[220px]">
                            {isMasked ? '••••••' : order.alamat?.cityProvince || '-'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInputResiForOrder(order)}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Input Resi</span>
                        </button>
                        {onNavigateToTransaksiSalur && (
                          <button
                            type="button"
                            onClick={onNavigateToTransaksiSalur}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Buka Order</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 2: Cocokkan Resi Mengambang */}
          {activeTab === 'matching' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
              {allUnlinkedResi.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <PackageCheck className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Seluruh manifest resi sudah terhubung ke Kode Transaksi S-SALUR
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Tidak ada resi mengambang yang membutuhkan penautan manual atau otomatis.
                  </p>
                </div>
              ) : (
                allUnlinkedResi.map((match) => {
                  const { resi, candidateOrder, confidence, matchReasons, orderAlreadyHasResi } =
                    match;
                  return (
                    <div
                      key={resi.id}
                      className="px-4 py-3 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                            {isMasked ? '••••••••' : resi.nama}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {isMasked ? '••••••••••' : resi.resi}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {resi.ekspedisi} · {formatRupiah(resi.tarif, isMasked)}
                          </span>
                        </div>

                        {candidateOrder ? (
                          <div className="mt-1 text-[11px] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                match.isHighConfidence
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              Kandidat {confidence}% cocok
                            </span>
                            <span className="font-mono font-semibold text-[#05828e] dark:text-teal-400">
                              {candidateOrder.orderNumber}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              ({candidateOrder.alamat?.recipientName})
                            </span>
                            {matchReasons.length > 0 && (
                              <span className="text-slate-500 dark:text-slate-400">
                                · {matchReasons.join(' · ')}
                              </span>
                            )}
                            {orderAlreadyHasResi && (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                · Order sudah punya resi lain
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Belum ditemukan kandidat order S-SALUR yang cocok otomatis. Gunakan pilih order manual.
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {candidateOrder && (
                          <button
                            type="button"
                            onClick={() => onLinkResiToOrder(resi, candidateOrder)}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <GitMerge className="w-3.5 h-3.5" />
                            <span>Hubungkan &amp; Sinkronkan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenManualLinkModal(resi)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Pilih Order Manual
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 3: Antrean WA & Audit Selisih Tarif + Komplain */}
          {activeTab === 'wa_audit' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
              {/* Left 7 cols: Antrean Kirim Resi WA */}
              <div className="xl:col-span-7 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-4 py-2.5 sm:px-5 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>Antrean Kirim Resi via WhatsApp ({pendingWaQueue.length})</span>
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    Otomatis catat ke riwayat List PM
                  </span>
                </div>
                {pendingWaQueue.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Seluruh resi terbit sudah dikirim notifikasi WhatsApp
                    </p>
                  </div>
                ) : (
                  pendingWaQueue.slice(0, 10).map((wa) => (
                    <div
                      key={wa.id}
                      className="px-4 py-2.5 sm:px-5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {isMasked ? '••••••••' : wa.recipientName}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {isMasked ? '••••••••••' : wa.noResi}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {wa.ekspedisi}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5">
                          <span>Order {wa.kodeTransaksi}</span>
                          <span aria-hidden="true">·</span>
                          <span>{wa.dateDisplay}</span>
                          {!wa.hasPhoneOnRecord && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans text-amber-600 dark:text-amber-400">
                                Isi nomor HP di modal WA
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSendWaResi(wa)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Kirim Resi WA</span>
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Right 5 cols: Audit Ongkir & Komplain Pengiriman */}
              <div className="xl:col-span-5 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-4 py-2.5 sm:px-5 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>Audit Selisih Ongkir &amp; Komplain</span>
                  {onNavigateToComplaint && openShippingComplaints.length > 0 && (
                    <button
                      type="button"
                      onClick={onNavigateToComplaint}
                      className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Menu Komplain
                    </button>
                  )}
                </div>

                {ongkirDiscrepancies.length === 0 && openShippingComplaints.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Tidak ada selisih ongkir signifikan atau komplain pengiriman terbuka
                    </p>
                  </div>
                ) : (
                  <>
                    {ongkirDiscrepancies.slice(0, 5).map((diff) => (
                      <div
                        key={diff.id}
                        className="px-4 py-2.5 sm:px-5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {isMasked ? '••••••••' : diff.resi.nama} ·{' '}
                            <span className="font-mono text-[#05828e] dark:text-teal-400">
                              {diff.order.orderNumber}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            Ongkir order {formatRupiah(diff.collectedOngkirRp, isMasked)} vs Tarif{' '}
                            {formatRupiah(diff.actualTarifRp, isMasked)}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            diff.varianceRp < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {diff.varianceRp > 0 ? '+' : ''}
                          {formatRupiah(diff.varianceRp, isMasked)}
                        </span>
                      </div>
                    ))}

                    {openShippingComplaints.slice(0, 4).map((sc) => (
                      <div
                        key={sc.complaint.id}
                        className="px-4 py-2.5 sm:px-5 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {sc.complaint.nama} ({sc.complaint.status || 'Open'})
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {sc.matchReason} · {sc.complaint.komplain}
                          </p>
                        </div>
                        {onNavigateToComplaint && (
                          <button
                            type="button"
                            onClick={onNavigateToComplaint}
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] shrink-0 cursor-pointer"
                          >
                            Tindak
                          </button>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Kinerja Agen & Ekspedisi */}
          {activeTab === 'couriers' && (
            <div className="overflow-x-auto max-h-[340px]">
              {courierSummaries.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data pengiriman ekspedisi untuk dievaluasi.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                      <th className="py-2.5 px-4 sm:px-5">Drop Point / Agen</th>
                      <th className="py-2.5 px-3 text-center">Paket</th>
                      <th className="py-2.5 px-3 text-right">Total Berat</th>
                      <th className="py-2.5 px-3 text-right">Total Tarif</th>
                      <th className="py-2.5 px-3 text-right">Rata-rata / Kg</th>
                      <th className="py-2.5 px-3 text-center">Tautan Order</th>
                      <th className="py-2.5 px-3 text-center">Belum WA</th>
                      <th className="py-2.5 px-4 sm:px-5 text-center">Komplain</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {courierSummaries.map((row) => (
                      <tr
                        key={row.key}
                        onClick={() => onSelectCourierDropPoint?.(row.label)}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-4 sm:px-5 font-sans">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {row.label}
                          </div>
                          {row.agenPicName && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.agenPicName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-800 dark:text-slate-100">
                          {row.paketCount}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                          {row.totalBeratKg.toFixed(2)} kg
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-800 dark:text-slate-100">
                          {formatRupiah(row.totalTarifRp, isMasked)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-300">
                          {formatRupiah(row.avgTarifPerKg, isMasked)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`font-semibold ${
                              row.unlinkedCount > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {row.linkedRatePercent}% ({row.linkedCount}/{row.paketCount})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center text-slate-700 dark:text-slate-200">
                          {row.pendingWaCount}
                        </td>
                        <td className="py-2.5 px-4 sm:px-5 text-center">
                          <span
                            className={`font-semibold ${
                              row.openComplaintCount > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {row.openComplaintCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
