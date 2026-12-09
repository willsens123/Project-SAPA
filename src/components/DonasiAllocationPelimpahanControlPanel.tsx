import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Link2,
  PackageCheck,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AppView, MutasiItem, TemplatePMItem } from '../types';
import { DonasiOrder, INITIAL_DONASI_ORDERS } from '../donasiData';
import { ItemDonasiEvent } from '../itemDonasiData';
import { SubJenisItemDonasiItem } from '../subJenisDonasiData';
import { ViaTransaksiDonasiItem } from '../viaDonasiData';
import { SalurOrder, SalurProduct } from '../salurData';
import { IdentitasItem } from '../identitasData';
import { CoaAccount } from '../accountingData';
import { PosPemasukanGroup } from '../posPemasukanData';
import {
  DONASI_ALLOCATION_AUDIT_UPDATED_EVENT,
  buildDonasiAllocationPelimpahanDigest,
  executeOneClickAssignSubJenisDonasiPos,
  executeOneClickAutoLinkDonasiMutasi,
  executeOneClickCleanPelimpahanDuplicatesAndBadges,
  executeOneClickCloseOverdueDonasiEvents,
  executeOneClickEnableOnlineViaKirimResi,
  executeOneClickFillDonasiCoaAndPos,
  executeOneClickFinalizeAndLinkAlokasi,
  executeOneClickMapMissingDonasiTemplates,
  executeOneClickRecalculateDonasiTotals,
  executeOneClickReconcilePelimpahanCarousel,
  executeOneClickSyncAlokasiRecipientIdentitas,
} from '../utils/donasiAllocationPelimpahanAuditHelper';

export type DonasiControlPanelMode =
  | 'transaksi'
  | 'item'
  | 'alokasi'
  | 'template'
  | 'pelimpahan'
  | 'sub_jenis';

type TabKey = 'p1' | 'p2' | 'p3' | 'p4';

interface DonasiAllocationPelimpahanControlPanelProps {
  mode: DonasiControlPanelMode;
  donasiOrders?: DonasiOrder[];
  mutasiItems?: MutasiItem[];
  salurOrders?: SalurOrder[];
  salurProducts?: SalurProduct[];
  identitasList?: IdentitasItem[];
  coaList?: CoaAccount[];
  posPemasukanList?: PosPemasukanGroup[];
  templatePMList?: TemplatePMItem[];
  itemDonasiEvents?: ItemDonasiEvent[];
  subJenisDonasiList?: SubJenisItemDonasiItem[];
  viaDonasiList?: ViaTransaksiDonasiItem[];
  currentActorName?: string;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateSalurProducts?: (updated: SalurProduct[]) => void;
  onUpdateSubJenisDonasi?: (updated: SubJenisItemDonasiItem[]) => void;
  onUpdateViaDonasiList?: (updated: ViaTransaksiDonasiItem[]) => void;
  onOpenConnectMutasiForOrder?: (order: DonasiOrder) => void;
  onOpenAlokasiForProgram?: (evt: ItemDonasiEvent) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: DonasiControlPanelMode): TabKey {
  if (mode === 'transaksi') return 'p1';
  if (mode === 'alokasi') return 'p3';
  if (mode === 'pelimpahan') return 'p4';
  return 'p2';
}

export const DonasiAllocationPelimpahanControlPanel: React.FC<
  DonasiAllocationPelimpahanControlPanelProps
> = ({
  mode,
  donasiOrders = INITIAL_DONASI_ORDERS,
  mutasiItems = [],
  salurOrders = [],
  salurProducts = [],
  identitasList = [],
  coaList = [],
  posPemasukanList = [],
  templatePMList = [],
  itemDonasiEvents,
  subJenisDonasiList,
  viaDonasiList,
  currentActorName = 'Admin Donasi',
  onUpdateDonasiOrders,
  onUpdateMutasiItems,
  onUpdateSalurOrders,
  onUpdateSalurProducts,
  onUpdateSubJenisDonasi,
  onUpdateViaDonasiList,
  onOpenConnectMutasiForOrder,
  onOpenAlokasiForProgram,
  onNavigateView,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>(() => getDefaultTab(mode));
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    setActiveTab(getDefaultTab(mode));
  }, [mode]);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(DONASI_ALLOCATION_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener('pelimpahan_jasa_updated', bump);
    window.addEventListener('report_pelimpahan_carousel_updated', bump);
    window.addEventListener('stok_salur_updated', bump);
    return () => {
      window.removeEventListener(DONASI_ALLOCATION_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener('pelimpahan_jasa_updated', bump);
      window.removeEventListener('report_pelimpahan_carousel_updated', bump);
      window.removeEventListener('stok_salur_updated', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildDonasiAllocationPelimpahanDigest({
        donasiOrders,
        mutasiItems,
        salurOrders,
        salurProducts,
        identitasList,
        coaList,
        posPemasukanList,
        templatePMList,
        itemDonasiEvents,
        subJenisDonasiList,
        viaDonasiList,
      }),
    [
      donasiOrders,
      mutasiItems,
      salurOrders,
      salurProducts,
      identitasList,
      coaList,
      posPemasukanList,
      templatePMList,
      itemDonasiEvents,
      subJenisDonasiList,
      viaDonasiList,
      syncTick,
    ]
  );

  const q = searchQuery.toLowerCase().trim();

  const filteredMissingCoa = useMemo(
    () =>
      digest.ordersMissingCoa.filter(
        (x) =>
          !q ||
          x.order.orderNumber.toLowerCase().includes(q) ||
          x.order.customerId.toLowerCase().includes(q) ||
          x.sampleItemName.toLowerCase().includes(q)
      ),
    [digest.ordersMissingCoa, q]
  );

  const filteredMutasiCandidates = useMemo(
    () =>
      digest.mutasiCrCandidates.filter(
        (c) =>
          !q ||
          c.order.orderNumber.toLowerCase().includes(q) ||
          c.donorName.toLowerCase().includes(q) ||
          c.mutasi.keteranganBank.toLowerCase().includes(q)
      ),
    [digest.mutasiCrCandidates, q]
  );

  const filteredNominalDrifts = useMemo(
    () =>
      digest.nominalDriftOrders.filter(
        (d) =>
          !q ||
          d.order.orderNumber.toLowerCase().includes(q) ||
          d.order.customerId.toLowerCase().includes(q)
      ),
    [digest.nominalDriftOrders, q]
  );

  const filteredUnmappedTemplates = useMemo(
    () =>
      digest.unmappedTemplatePrograms.filter(
        (g) =>
          !q ||
          g.event.name.toLowerCase().includes(q) ||
          g.event.subtitle.toLowerCase().includes(q)
      ),
    [digest.unmappedTemplatePrograms, q]
  );

  const filteredSubJenisMissing = useMemo(
    () =>
      digest.subJenisMissingPos.filter(
        (sj) =>
          !q ||
          sj.namaSubJenis.toLowerCase().includes(q) ||
          sj.kode.toLowerCase().includes(q)
      ),
    [digest.subJenisMissingPos, q]
  );

  const filteredOverdueEvents = useMemo(
    () =>
      digest.overdueOngoingEvents.filter(
        (o) =>
          !q ||
          o.event.name.toLowerCase().includes(q) ||
          o.event.subtitle.toLowerCase().includes(q)
      ),
    [digest.overdueOngoingEvents, q]
  );

  const filteredIdleBalances = useMemo(
    () =>
      digest.idleProgramBalances.filter(
        (b) =>
          !q ||
          b.event.name.toLowerCase().includes(q) ||
          b.event.subtitle.toLowerCase().includes(q)
      ),
    [digest.idleProgramBalances, q]
  );

  const filteredAlokasiIntegrity = useMemo(
    () =>
      digest.alokasiIntegrityIssues.filter(
        (a) =>
          !q ||
          a.record.alokasiNumber.toLowerCase().includes(q) ||
          a.record.itemDonasiName.toLowerCase().includes(q) ||
          a.record.penerima.nama.toLowerCase().includes(q)
      ),
    [digest.alokasiIntegrityIssues, q]
  );

  const filteredDuplicateGroups = useMemo(
    () =>
      digest.pelimpahanDuplicateGroups.filter(
        (g) =>
          !q ||
          g.itemName.toLowerCase().includes(q) ||
          g.duplicateExactNames.some((n) => n.toLowerCase().includes(q)) ||
          g.similarPairs.some(
            ([a, b]) => a.toLowerCase().includes(q) || b.toLowerCase().includes(q)
          )
      ),
    [digest.pelimpahanDuplicateGroups, q]
  );

  const filteredBadgeMismatches = useMemo(
    () =>
      digest.pelimpahanBadgeMismatches.filter(
        (b) =>
          !q ||
          b.order.orderNumber.toLowerCase().includes(q) ||
          b.donorName.toLowerCase().includes(q)
      ),
    [digest.pelimpahanBadgeMismatches, q]
  );

  const filteredCarouselMismatches = useMemo(
    () =>
      digest.carouselCountMismatches.filter(
        (c) => !q || c.card.title.toLowerCase().includes(q)
      ),
    [digest.carouselCountMismatches, q]
  );

  const handleBatchCoaAndPos = () => {
    const res = executeOneClickFillDonasiCoaAndPos(
      donasiOrders,
      coaList,
      posPemasukanList,
      onUpdateDonasiOrders,
      currentActorName
    );
    onShowToast?.(
      res.updatedOrdersCount > 0
        ? `${res.updatedOrdersCount} transaksi (${res.updatedItemsCount} item) dilengkapi COA & Pos Pemasukan.`
        : 'Seluruh item D-DONASI sudah memiliki COA & Pos Pemasukan.'
    );
  };

  const handleBatchRecalcTotals = () => {
    const res = executeOneClickRecalculateDonasiTotals(
      donasiOrders,
      onUpdateDonasiOrders,
      currentActorName
    );
    onShowToast?.(
      res.updatedOrdersCount > 0
        ? `${res.updatedOrdersCount} total dana transaksi D-DONASI diselaraskan.`
        : 'Tidak ada selisih total dana pada transaksi D-DONASI.'
    );
  };

  const handleBatchMutasiCr = () => {
    const res = executeOneClickAutoLinkDonasiMutasi(
      digest.mutasiCrCandidates,
      mutasiItems,
      onUpdateMutasiItems,
      currentActorName
    );
    onShowToast?.(
      res.linkedCount > 0
        ? `${res.linkedCount} transaksi D-DONASI berhasil ditautkan otomatis ke Mutasi Kredit.`
        : 'Belum ada kandidat Mutasi Kredit baru untuk ditautkan.'
    );
  };

  const handleBatchEnableOnlineViaResi = () => {
    const list = viaDonasiList || [];
    const res = executeOneClickEnableOnlineViaKirimResi(
      list,
      onUpdateViaDonasiList,
      currentActorName
    );
    onShowToast?.(
      res.updatedCount > 0
        ? `${res.updatedCount} kanal Online D-DONASI diaktifkan kirim resi otomatis.`
        : 'Semua kanal Online sudah mengaktifkan kirim resi.'
    );
  };

  const handleBatchMapTemplates = () => {
    const res = executeOneClickMapMissingDonasiTemplates(
      digest.unmappedTemplatePrograms,
      currentActorName
    );
    onShowToast?.(
      res.mappedCount > 0
        ? `${res.mappedCount} program D-DONASI otomatis dipetakan ke Template Tanda Terima.`
        : 'Seluruh program D-DONASI sudah terhubung template.'
    );
  };

  const handleBatchSubJenisPos = () => {
    const res = executeOneClickAssignSubJenisDonasiPos(
      subJenisDonasiList || [],
      posPemasukanList,
      onUpdateSubJenisDonasi,
      currentActorName
    );
    onShowToast?.(
      res.updatedCount > 0
        ? `${res.updatedCount} sub-jenis D-DONASI berhasil ditetapkan Pos Pemasukannya.`
        : 'Semua sub-jenis D-DONASI sudah memiliki Pos Pemasukan.'
    );
  };

  const handleBatchCloseOverdue = () => {
    const res = executeOneClickCloseOverdueDonasiEvents(
      digest.overdueOngoingEvents,
      currentActorName
    );
    onShowToast?.(
      res.closedCount > 0
        ? `${res.closedCount} program donasi yang melewati rentang tanggal ditutup ke Berakhir.`
        : 'Tidak ada program Ongoing yang melewati periode.'
    );
  };

  const handleBatchFinalizeAlokasi = () => {
    const res = executeOneClickFinalizeAndLinkAlokasi(
      digest.alokasiIntegrityIssues,
      salurOrders,
      onUpdateSalurOrders,
      salurProducts,
      onUpdateSalurProducts,
      currentActorName
    );
    onShowToast?.(
      res.finalizedCount > 0
        ? `${res.finalizedCount} riwayat alokasi difinalisasi & ${res.createdSalurOrderCount} order S-SALUR dibuat.`
        : 'Seluruh riwayat alokasi sudah terhubung ke order S-SALUR.'
    );
  };

  const handleBatchSyncAlokasiIdentitas = () => {
    const res = executeOneClickSyncAlokasiRecipientIdentitas(
      digest.alokasiIntegrityIssues,
      identitasList,
      currentActorName
    );
    onShowToast?.(
      res.syncedCount > 0
        ? `${res.syncedCount} data penerima alokasi dilengkapi dari Identitas.`
        : 'Tidak ada data penerima yang perlu dilengkapi dari Identitas.'
    );
  };

  const handleBatchCleanPelimpahan = () => {
    const res = executeOneClickCleanPelimpahanDuplicatesAndBadges(
      donasiOrders,
      onUpdateDonasiOrders,
      currentActorName
    );
    onShowToast?.(
      res.cleanedOrdersCount + res.cleanedReportGroupsCount > 0
        ? `Dibersihkan: ${res.cleanedOrdersCount} order badge nama & ${res.cleanedReportGroupsCount} grup report pelimpahan.`
        : 'Daftar nama pelimpahan jasa & badge sudah rapi.'
    );
  };

  const handleBatchReconcileCarousel = () => {
    const res = executeOneClickReconcilePelimpahanCarousel(
      donasiOrders,
      currentActorName
    );
    onShowToast?.(
      res.updatedCardsCount > 0
        ? `${res.updatedCardsCount} kartu statistik Report Pelimpahan Jasa diselaraskan.`
        : 'Statistik kartu seremoni sudah selaras dengan daftar nama.'
    );
  };

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'p1', label: 'Transaksi & COA', count: digest.pillar1IssueCount },
    { key: 'p2', label: 'Program & Template', count: digest.pillar2IssueCount },
    { key: 'p3', label: 'Alokasi S-SALUR', count: digest.pillar3IssueCount },
    { key: 'p4', label: 'Pelimpahan & Seremoni', count: digest.pillar4IssueCount },
  ];

  return (
    <section
      aria-label="Kendali Transaksi D-DONASI, Alokasi & Pelimpahan Jasa"
      className="mb-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Kendali Transaksi D-DONASI, Alokasi &amp; Pelimpahan Jasa
              </h3>
              <span
                className={`text-xs font-semibold font-mono tabular-nums ${
                  digest.totalAllIssues > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.totalAllIssues > 0
                  ? `${digest.totalAllIssues} temuan operasional`
                  : 'Semua selaras'}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <span>{digest.ordersMissingCoa.length} COA kosong</span>
              <span aria-hidden="true">·</span>
              <span>{digest.mutasiCrCandidates.length} mutasi CR siap</span>
              <span aria-hidden="true">·</span>
              <span>
                {digest.unmappedTemplatePrograms.length} tanpa template /{' '}
                {digest.subJenisMissingPos.length} sub-jenis Pos
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Rp{digest.totalIdleBalanceNominal.toLocaleString('id-ID')} dana siap alokasi
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {digest.pelimpahanDuplicateGroups.length +
                  digest.pelimpahanBadgeMismatches.length}{' '}
                seremoni perlu rapi
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'transaksi' && digest.ordersMissingCoa.length > 0 && (
            <button
              type="button"
              onClick={handleBatchCoaAndPos}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Lengkapi COA ({digest.ordersMissingCoa.length})</span>
            </button>
          )}
          {mode === 'transaksi' && digest.mutasiCrCandidates.length > 0 && (
            <button
              type="button"
              onClick={handleBatchMutasiCr}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Taut Mutasi CR ({digest.mutasiCrCandidates.length})</span>
            </button>
          )}
          {(mode === 'item' || mode === 'template') &&
            digest.unmappedTemplatePrograms.length > 0 && (
              <button
                type="button"
                onClick={handleBatchMapTemplates}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  Petakan Template ({digest.unmappedTemplatePrograms.length})
                </span>
              </button>
            )}
          {(mode === 'sub_jenis' || mode === 'item') &&
            digest.subJenisMissingPos.length > 0 && (
              <button
                type="button"
                onClick={handleBatchSubJenisPos}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Isi Pos Sub-Jenis ({digest.subJenisMissingPos.length})</span>
              </button>
            )}
          {mode === 'alokasi' && digest.draftOrMissingOrderAlokasiCount > 0 && (
            <button
              type="button"
              onClick={handleBatchFinalizeAlokasi}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>
                Finalisasi Alokasi ({digest.draftOrMissingOrderAlokasiCount})
              </span>
            </button>
          )}
          {mode === 'pelimpahan' &&
            (digest.pelimpahanDuplicateGroups.length > 0 ||
              digest.pelimpahanBadgeMismatches.length > 0) && (
              <button
                type="button"
                onClick={handleBatchCleanPelimpahan}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Rapikan Nama &amp; Badge</span>
              </button>
            )}
          {mode === 'pelimpahan' && digest.carouselCountMismatches.length > 0 && (
            <button
              type="button"
              onClick={handleBatchReconcileCarousel}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Selaraskan Counter ({digest.carouselCountMismatches.length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Detail' : 'Detail & Aksi'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-4 sm:px-5 py-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-[#05828e] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        isActive
                          ? 'text-teal-100'
                          : tab.count > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari transaksi / program / nama..."
                  className="pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-hidden focus:border-[#05828e] w-56"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {onNavigateView && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {mode !== 'transaksi' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('transaksiDonasi')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Transaksi</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'item' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('itemDonasi')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Item D-DONASI</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'alokasi' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('alokasiDonasiSalur')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Alokasi S-SALUR</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'template' && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateView('templateTandaTerimaDonasi')
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Template</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'pelimpahan' && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateView('reportNamaPelimpahanJasaDonasi')
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Pelimpahan</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {activeTab === 'p1' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {digest.ordersMissingCoa.length} transaksi tanpa COA/Pos ·{' '}
                  {digest.nominalDriftOrders.length} selisih totalDana ·{' '}
                  {digest.mutasiCrCandidates.length} kandidat mutasi CR ·{' '}
                  {digest.onlineViaWithoutResi.length} kanal online nonaktif kirim resi
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {digest.ordersMissingCoa.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchCoaAndPos}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Lengkapi Semua COA &amp; Pos ({digest.totalItemsMissingCoaCount} item)
                    </button>
                  )}
                  {digest.nominalDriftOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchRecalcTotals}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Sinkronkan Total Dana ({digest.nominalDriftOrders.length})
                    </button>
                  )}
                  {digest.mutasiCrCandidates.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchMutasiCr}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Auto-Taut Mutasi Kredit ({digest.mutasiCrCandidates.length})
                    </button>
                  )}
                  {digest.onlineViaWithoutResi.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchEnableOnlineViaResi}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Aktifkan Resi Kanal Online ({digest.onlineViaWithoutResi.length})
                    </button>
                  )}
                </div>
              </div>

              {digest.pillar1IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Seluruh transaksi D-DONASI sudah lengkap COA/Pos, nominal seimbang, dan terhubung Mutasi Kredit.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredMissingCoa.map((row) => (
                    <div
                      key={`coa-${row.order.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {row.order.orderNumber} · {row.order.customerId}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                          {row.missingItemCount}/{row.totalItemsCount} item belum memiliki COA/Pos ({row.sampleItemName})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = executeOneClickFillDonasiCoaAndPos(
                            donasiOrders.map((o) => o),
                            coaList,
                            posPemasukanList,
                            onUpdateDonasiOrders,
                            currentActorName
                          );
                          onShowToast?.(
                            `${res.updatedOrdersCount} transaksi dilengkapi COA & Pos Pemasukan.`
                          );
                        }}
                        className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Isi COA 1-Klik
                      </button>
                    </div>
                  ))}

                  {filteredNominalDrifts.map((row) => (
                    <div
                      key={`drift-${row.order.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {row.order.orderNumber} · {row.order.customerId}
                        </p>
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                          Tercatat Rp{row.recordedNominal.toLocaleString('id-ID')} vs Rincian Item Rp
                          {row.expectedNominal.toLocaleString('id-ID')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchRecalcTotals}
                        className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Samakan Nominal
                      </button>
                    </div>
                  ))}

                  {filteredMutasiCandidates.map((cand) => (
                    <div
                      key={`mut-${cand.order.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {cand.order.orderNumber} · {cand.donorName}
                        </p>
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                          Rp{cand.orderNominal.toLocaleString('id-ID')} · {cand.matchReason} (Skor {cand.matchScore}%) · {cand.mutasi.keteranganBank}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const res = executeOneClickAutoLinkDonasiMutasi(
                              [cand],
                              mutasiItems,
                              onUpdateMutasiItems,
                              currentActorName
                            );
                            onShowToast?.(
                              res.linkedCount > 0
                                ? `${cand.order.orderNumber} tertaut ke Mutasi Kredit.`
                                : 'Transaksi sudah tertaut.'
                            );
                          }}
                          className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Taut 1-Klik
                        </button>
                        {onOpenConnectMutasiForOrder && (
                          <button
                            type="button"
                            onClick={() => onOpenConnectMutasiForOrder(cand.order)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Pilih Manual
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {digest.onlineViaWithoutResi.map((via) => (
                    <div
                      key={`via-${via.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Via {via.namaVia} ({via.jenisVia})
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Kanal Online namun opsi Kirim Resi otomatis masih nonaktif
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchEnableOnlineViaResi}
                        className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Aktifkan Kirim Resi
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'p2' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {digest.unmappedTemplatePrograms.length} program tanpa template Tanda Terima ·{' '}
                  {digest.subJenisMissingPos.length} sub-jenis tanpa Pos Pemasukan ·{' '}
                  {digest.overdueOngoingEvents.length} program Ongoing melewati periode
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {digest.unmappedTemplatePrograms.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchMapTemplates}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Petakan Semua Template ({digest.unmappedTemplatePrograms.length})
                    </button>
                  )}
                  {digest.subJenisMissingPos.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchSubJenisPos}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Lengkapi Pos Sub-Jenis ({digest.subJenisMissingPos.length})
                    </button>
                  )}
                  {digest.overdueOngoingEvents.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchCloseOverdue}
                      className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Tutup Program Lewat Periode ({digest.overdueOngoingEvents.length})
                    </button>
                  )}
                </div>
              </div>

              {digest.pillar2IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Semua program donasi memiliki pemetaan template tanda terima, Pos sub-jenis, dan status periode yang valid.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredUnmappedTemplates.map((gap) => (
                    <div
                      key={`tpl-${gap.event.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {gap.event.name} · {gap.event.subtitle}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          Belum memiliki template tanda terima · Saran:{' '}
                          {gap.recommendedTemplate?.namaTemplate || 'Pilih Template PM'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = executeOneClickMapMissingDonasiTemplates(
                            [gap],
                            currentActorName
                          );
                          onShowToast?.(
                            res.mappedCount > 0
                              ? `${gap.event.name} dipetakan ke ${gap.recommendedTemplate?.namaTemplate}.`
                              : 'Tidak ada template tersedia untuk dipetakan.'
                          );
                        }}
                        className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Petakan 1-Klik
                      </button>
                    </div>
                  ))}

                  {filteredSubJenisMissing.map((sj) => (
                    <div
                      key={`sj-${sj.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Sub-Jenis: {sj.namaSubJenis} ({sj.kode})
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Kolom Pos Pemasukan masih kosong (&apos;-&apos;)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchSubJenisPos}
                        className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Isi Pos Pemasukan
                      </button>
                    </div>
                  ))}

                  {filteredOverdueEvents.map((ov) => (
                    <div
                      key={`ov-${ov.event.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {ov.event.name} · {ov.event.tanggalRange}
                        </p>
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                          Status masih Ongoing meski tanggal akhir ({ov.endDateIso}) telah lewat
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = executeOneClickCloseOverdueDonasiEvents(
                            [ov],
                            currentActorName
                          );
                          onShowToast?.(
                            res.closedCount > 0
                              ? `Status ${ov.event.name} ditutup menjadi Berakhir.`
                              : 'Status sudah Berakhir.'
                          );
                        }}
                        className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Tutup ke Berakhir
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'p3' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {digest.idleProgramBalances.length} program dengan saldo mengendap (Rp
                  {digest.totalIdleBalanceNominal.toLocaleString('id-ID')}) ·{' '}
                  {digest.draftOrMissingOrderAlokasiCount} draft/belum masuk S-SALUR ·{' '}
                  {digest.recipientGapAlokasiCount} penerima kurang lengkap
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {digest.draftOrMissingOrderAlokasiCount > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchFinalizeAlokasi}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Finalisasi &amp; Buat Order S-SALUR ({digest.draftOrMissingOrderAlokasiCount})
                    </button>
                  )}
                  {digest.recipientGapAlokasiCount > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchSyncAlokasiIdentitas}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Lengkapi Penerima dari Identitas ({digest.recipientGapAlokasiCount})
                    </button>
                  )}
                </div>
              </div>

              {digest.pillar3IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Seluruh dana program sudah dialokasikan dengan baik dan seluruh riwayat alokasi terhubung ke Transaksi S-SALUR.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredIdleBalances.map((bal) => (
                    <div
                      key={`idle-${bal.event.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {bal.event.name} · {bal.event.subtitle}
                        </p>
                        <p className="text-[11px] text-[#05828e] dark:text-teal-400 font-mono tabular-nums">
                          Terkumpul Rp{bal.collectedNominal.toLocaleString('id-ID')} · Teralokasi Rp
                          {bal.allocatedNominal.toLocaleString('id-ID')} ({bal.allocationPct}%) · Saldo Siap Alokasi Rp
                          {bal.idleNominal.toLocaleString('id-ID')}
                        </p>
                      </div>
                      {onOpenAlokasiForProgram ? (
                        <button
                          type="button"
                          onClick={() => onOpenAlokasiForProgram(bal.event)}
                          className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                        >
                          Alokasi Barang S-SALUR
                        </button>
                      ) : (
                        onNavigateView && (
                          <button
                            type="button"
                            onClick={() => onNavigateView('alokasiDonasiSalur')}
                            className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                          >
                            Buka Form Alokasi
                          </button>
                        )
                      )}
                    </div>
                  ))}

                  {filteredAlokasiIntegrity.map((aud) => (
                    <div
                      key={`alk-${aud.record.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {aud.record.alokasiNumber} · {aud.record.itemDonasiName} → {aud.record.penerima.nama}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                          {aud.issueLabels.join(' · ')}
                          {aud.shortageSummary ? ` (${aud.shortageSummary})` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(aud.issues.includes('draft') ||
                          aud.issues.includes('missing_salur_order')) && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = executeOneClickFinalizeAndLinkAlokasi(
                                [aud],
                                salurOrders,
                                onUpdateSalurOrders,
                                salurProducts,
                                onUpdateSalurProducts,
                                currentActorName
                              );
                              onShowToast?.(
                                `${aud.record.alokasiNumber} difinalisasi (${res.createdSalurOrderCount} order S-SALUR dibuat).`
                              );
                            }}
                            className="px-2.5 py-1 rounded-md bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Buat Order S-SALUR
                          </button>
                        )}
                        {aud.issues.includes('incomplete_recipient') &&
                          aud.matchedIdentitas && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = executeOneClickSyncAlokasiRecipientIdentitas(
                                  [aud],
                                  identitasList,
                                  currentActorName
                                );
                                onShowToast?.(
                                  res.syncedCount > 0
                                    ? `Kontak penerima ${aud.record.penerima.nama} dilengkapi.`
                                    : 'Kontak sudah lengkap.'
                                );
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Lengkapi Kontak
                            </button>
                          )}
                        {aud.issues.includes('insufficient_stock') && onNavigateView && (
                          <button
                            type="button"
                            onClick={() => onNavigateView('stokItemSalur')}
                            className="px-2.5 py-1 rounded-md border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Cek Stok Gudang
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'p4' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {digest.pelimpahanDuplicateGroups.length} grup nama duplikat/mirip ·{' '}
                  {digest.pelimpahanBadgeMismatches.length} order selisih badge +N Nama ·{' '}
                  {digest.carouselCountMismatches.length} kartu statistik report seremoni tidak sinkron
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(digest.pelimpahanBadgeMismatches.length > 0 ||
                    digest.pelimpahanDuplicateGroups.length > 0) && (
                    <button
                      type="button"
                      onClick={handleBatchCleanPelimpahan}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Rapikan Duplikat &amp; Badge Nama
                    </button>
                  )}
                  {digest.carouselCountMismatches.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchReconcileCarousel}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Rekonsiliasi Kartu Seremoni ({digest.carouselCountMismatches.length})
                    </button>
                  )}
                </div>
              </div>

              {digest.pillar4IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Daftar nama pelimpahan jasa, badge transaksi, dan penghitung unduhan seremoni sudah bersih &amp; sinkron.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredDuplicateGroups.map((grp) => (
                    <div
                      key={`dup-${grp.itemId}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Program {grp.itemName}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {grp.duplicateExactNames.length > 0 &&
                            `Duplikat persis: ${grp.duplicateExactNames.slice(0, 3).join(', ')}`}
                          {grp.duplicateExactNames.length > 0 && grp.similarPairs.length > 0 && ' · '}
                          {grp.similarPairs.length > 0 &&
                            `Nama mirip: ${grp.similarPairs
                              .slice(0, 2)
                              .map(([a, b]) => `${a} / ${b}`)
                              .join(', ')}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchCleanPelimpahan}
                        className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Bersihkan Duplikat
                      </button>
                    </div>
                  ))}

                  {filteredBadgeMismatches.map((bm) => (
                    <div
                      key={`bm-${bm.order.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {bm.order.orderNumber} · {bm.donorName}
                        </p>
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                          Badge saat ini [{bm.currentBadges.join(', ')}] → seharusnya [{bm.expectedBadges.join(', ')}]
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchCleanPelimpahan}
                        className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Selaraskan Badge
                      </button>
                    </div>
                  ))}

                  {filteredCarouselMismatches.map((cm) => (
                    <div
                      key={`car-${cm.card.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Kartu Seremoni: {cm.card.title}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                          Kartu tampil {cm.card.jumlahDownloaded} unduh (+{cm.card.jumlahBelumDownload} baru) · Data aktual {cm.actualDownloaded} unduh (+{cm.actualPending} baru)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchReconcileCarousel}
                        className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Sinkron Counter
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
