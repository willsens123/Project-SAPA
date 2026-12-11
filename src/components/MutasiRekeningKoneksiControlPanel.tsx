import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  GitMerge,
  Landmark,
  Link2,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppView,
  MutasiItem,
  OrganisasiItem,
  PengeluaranItem,
  RekeningItem,
} from '../types';
import { KumpulanRekeningItem } from '../kumpulanRekeningData';
import { IdentitasItem } from '../identitasData';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  MUTASI_REKENING_KONEKSI_UPDATED_EVENT,
  MutasiIntegrityIssueItem,
  MutasiRekeningKoneksiDigest,
  RincianDiscrepancyIssueItem,
  TwoWaySyncIssueItem,
  buildMutasiRekeningKoneksiDigest,
  executeOneClickCleanMutasiIntegrity,
  executeOneClickFixRekeningAndKumpulan,
  executeOneClickFixRincianAndFee,
  executeOneClickTwoWaySync,
  getKumpulanRekeningFromStorage,
  getPengeluaranFromStorage,
  loadDonasiOrdersFromStorage,
  loadMutasiBankFromStorage,
  loadRekeningBankFromStorage,
  loadSalurOrdersFromStorage,
  loadTransaksiAjarFromStorage,
} from '../utils/mutasiRekeningKoneksiAuditHelper';

export type MutasiControlPanelMode =
  | 'rekening'
  | 'mutasi'
  | 'rincian'
  | 'rekonsiliasi'
  | 'kumpulan_rekening';

type PillarTabKey = 'rekening' | 'mutasi' | 'rincian' | 'sinkron';

interface MutasiRekeningKoneksiControlPanelProps {
  mode: MutasiControlPanelMode;
  rekeningList?: RekeningItem[];
  kumpulanRekeningList?: KumpulanRekeningItem[];
  mutasiItems?: MutasiItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  pengeluaranList?: PengeluaranItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  currentActorName?: string;
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  onUpdateKumpulanRekeningList?: (updated: KumpulanRekeningItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  onSelectBankFilter?: (bankName: string) => void;
  onOpenConnectModal?: (mutasi: MutasiItem) => void;
  onEditMutasi?: (mutasi: MutasiItem) => void;
  onEditRekening?: (rekening: RekeningItem) => void;
  onEditKumpulanRekening?: (item: KumpulanRekeningItem) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: MutasiControlPanelMode): PillarTabKey {
  switch (mode) {
    case 'rekening':
    case 'kumpulan_rekening':
      return 'rekening';
    case 'mutasi':
      return 'mutasi';
    case 'rincian':
      return 'rincian';
    case 'rekonsiliasi':
      return 'sinkron';
  }
}

function getHeaderCopy(mode: MutasiControlPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'rekening':
      return {
        title: 'Kendali Rekening Yayasan & Deteksi Akun Mutasi Baru',
        subtitle:
          'Daftarkan otomatis bank yang muncul di mutasi, lengkapi nomor rekening/kode bank, dan pantau kesiapan rekanan',
      };
    case 'kumpulan_rekening':
      return {
        title: 'Kendali Kumpulan Rekening Rekanan & Tautan Identitas',
        subtitle:
          'Deteksi duplikasi nomor rekening, perbarui nama dari master Identitas/Organisasi, dan sinkronkan kepemilikan rekening',
      };
    case 'mutasi':
      return {
        title: 'Kendali Kebersihan Mutasi Bank & Kesinambungan Saldo',
        subtitle:
          'Deteksi dini entri mutasi duplikat, ketidakselarasan arah CR/DB terhadap teks bank, dan drift saldo berjalan',
      };
    case 'rincian':
      return {
        title: 'Kendali Rincian Alokasi, Biaya Layanan Fee & Tautan Yatim',
        subtitle:
          'Catat selisih kecil biaya admin bank/marketplace 1-klik, normalkan tanda +/-, dan bersihkan tautan ganda atau yatim',
      };
    case 'rekonsiliasi':
      return {
        title: 'Kendali Sinkronisasi Dua Arah Mutasi ↔ Transaksi Operasional',
        subtitle:
          'Pastikan status lunas & referensi mutasiId sinkron dua arah antara Mutasi Bank, S-SALUR, D-DONASI, A-AJAR, dan Pengeluaran',
      };
  }
}

function formatRp(val: number): string {
  return `Rp${Math.round(Math.abs(val)).toLocaleString('id-ID')}`;
}

export const MutasiRekeningKoneksiControlPanel: React.FC<
  MutasiRekeningKoneksiControlPanelProps
> = ({
  mode,
  rekeningList,
  kumpulanRekeningList,
  mutasiItems,
  salurOrders,
  donasiOrders,
  transaksiAjarList,
  pengeluaranList,
  identitasList,
  organisasiList,
  currentActorName = 'Admin Keuangan',
  onUpdateRekeningList,
  onUpdateKumpulanRekeningList,
  onUpdateMutasiItems,
  onUpdateSalurOrders,
  onUpdateDonasiOrders,
  onUpdateTransaksiAjar,
  onUpdatePengeluaranList,
  onSelectBankFilter,
  onOpenConnectModal,
  onEditMutasi,
  onEditRekening,
  onEditKumpulanRekening,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    const refresh = () => setSyncTick((t) => t + 1);
    window.addEventListener(MUTASI_REKENING_KONEKSI_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(
        MUTASI_REKENING_KONEKSI_UPDATED_EVENT,
        refresh
      );
    };
  }, []);

  const resolvedRekeningList = useMemo(
    () =>
      rekeningList && rekeningList.length > 0
        ? rekeningList
        : loadRekeningBankFromStorage(),
    [rekeningList, syncTick]
  );

  const resolvedKumpulanList = useMemo(
    () =>
      kumpulanRekeningList ?? getKumpulanRekeningFromStorage(),
    [kumpulanRekeningList, syncTick]
  );

  const resolvedMutasiItems = useMemo(
    () => mutasiItems ?? loadMutasiBankFromStorage(),
    [mutasiItems, syncTick]
  );

  const resolvedSalurOrders = useMemo(
    () => salurOrders ?? loadSalurOrdersFromStorage(),
    [salurOrders, syncTick]
  );

  const resolvedDonasiOrders = useMemo(
    () => donasiOrders ?? loadDonasiOrdersFromStorage(),
    [donasiOrders, syncTick]
  );

  const resolvedAjarList = useMemo(
    () => transaksiAjarList ?? loadTransaksiAjarFromStorage(),
    [transaksiAjarList, syncTick]
  );

  const resolvedPengeluaranList = useMemo(
    () => pengeluaranList ?? getPengeluaranFromStorage(),
    [pengeluaranList, syncTick]
  );

  const digest: MutasiRekeningKoneksiDigest = useMemo(
    () =>
      buildMutasiRekeningKoneksiDigest({
        rekeningList: resolvedRekeningList,
        kumpulanRekeningList: resolvedKumpulanList,
        mutasiItems: resolvedMutasiItems,
        salurOrders: resolvedSalurOrders,
        donasiOrders: resolvedDonasiOrders,
        transaksiAjarList: resolvedAjarList,
        pengeluaranList: resolvedPengeluaranList,
        identitasList,
        organisasiList,
      }),
    [
      resolvedRekeningList,
      resolvedKumpulanList,
      resolvedMutasiItems,
      resolvedSalurOrders,
      resolvedDonasiOrders,
      resolvedAjarList,
      resolvedPengeluaranList,
      identitasList,
      organisasiList,
    ]
  );

  const modeCount = useMemo(() => {
    if (mode === 'rekening' || mode === 'kumpulan_rekening') {
      return digest.pillar1IssueCount;
    }
    if (mode === 'mutasi') return digest.pillar2IssueCount;
    if (mode === 'rincian') return digest.pillar3IssueCount;
    return digest.pillar4IssueCount;
  }, [mode, digest]);

  const [isExpanded, setIsExpanded] = useState<boolean>(modeCount > 0);
  const [activeTab, setActiveTab] = useState<PillarTabKey>(() =>
    getDefaultTab(mode)
  );
  const [searchQuery, setSearchQuery] = useState('');

  const { title, subtitle } = getHeaderCopy(mode);

  const handleBatchPillar1 = () => {
    const res = executeOneClickFixRekeningAndKumpulan({
      rekeningList: resolvedRekeningList,
      kumpulanRekeningList: resolvedKumpulanList,
      rekeningIssues: digest.rekeningIssues,
      kumpulanRekeningIssues: digest.kumpulanRekeningIssues,
      onUpdateRekeningList,
      onUpdateKumpulanRekeningList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      res.registeredOrHealedRekeningCount + res.fixedKumpulanCount > 0
        ? `${res.registeredOrHealedRekeningCount} rekening dilengkapi & ${res.fixedKumpulanCount} identitas rekening rekanan ditautkan.`
        : 'Seluruh rekening otomatis sudah lengkap. Sisa temuan memerlukan edit atau hapus duplikat manual.'
    );
  };

  const handleBatchPillar2 = () => {
    const res = executeOneClickCleanMutasiIntegrity({
      mutasiItems: resolvedMutasiItems,
      issues: digest.mutasiIntegrityIssues,
      onUpdateMutasiItems,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      res.removedDuplicateCount +
        res.fixedDirectionCount +
        res.recalculatedBalanceCount >
        0
        ? `Mutasi dirapikan: ${res.removedDuplicateCount} duplikat dihapus, ${res.fixedDirectionCount} arah CR/DB diperbaiki, ${res.recalculatedBalanceCount} saldo disinkronkan.`
        : 'Tidak ada baris mutasi yang dapat diperbaiki otomatis; periksa baris bermasalah secara manual.'
    );
  };

  const handleBatchPillar3 = () => {
    const res = executeOneClickFixRincianAndFee({
      mutasiItems: resolvedMutasiItems,
      issues: digest.rincianDiscrepancyIssues,
      onUpdateMutasiItems,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      res.feeAddedCount + res.signFixedCount + res.cleanedLinkCount > 0
        ? `Rincian diperbaiki: ${res.feeAddedCount} fee dicatat, ${res.signFixedCount} tanda +/- dinormalisasi, ${res.cleanedLinkCount} tautan yatim/ganda dibersihkan.`
        : 'Seluruh penyesuaian otomatis telah diterapkan; selisih besar perlu dipecah melalui modal Hubungkan.'
    );
  };

  const handleBatchPillar4 = () => {
    const res = executeOneClickTwoWaySync({
      mutasiItems: resolvedMutasiItems,
      salurOrders: resolvedSalurOrders,
      donasiOrders: resolvedDonasiOrders,
      transaksiAjarList: resolvedAjarList,
      pengeluaranList: resolvedPengeluaranList,
      issues: digest.twoWaySyncIssues,
      onUpdateMutasiItems,
      onUpdateSalurOrders,
      onUpdateDonasiOrders,
      onUpdateTransaksiAjar,
      onUpdatePengeluaranList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      res.newMutasiLinkedCount + res.syncedOriginCount > 0
        ? `Sinkron 2-arah selesai: ${res.newMutasiLinkedCount} mutasi baru ditautkan & ${res.syncedOriginCount} status/referensi modul diperbarui.`
        : 'Seluruh transaksi yang tertaut sudah sinkron dua arah.'
    );
  };

  const qLower = searchQuery.trim().toLowerCase();

  const filteredPillar1Items = useMemo(() => {
    const rek = digest.rekeningIssues.filter(
      (r) =>
        !qLower ||
        r.bankAccount.toLowerCase().includes(qLower) ||
        r.reason.toLowerCase().includes(qLower)
    );
    const kr = digest.kumpulanRekeningIssues.filter(
      (k) =>
        !qLower ||
        k.item.bank.toLowerCase().includes(qLower) ||
        k.item.nomorRekening.toLowerCase().includes(qLower) ||
        k.item.atasNama.toLowerCase().includes(qLower) ||
        k.reason.toLowerCase().includes(qLower)
    );
    return { rek, kr };
  }, [digest.rekeningIssues, digest.kumpulanRekeningIssues, qLower]);

  const filteredPillar2Items = useMemo(
    () =>
      digest.mutasiIntegrityIssues.filter(
        (m) =>
          !qLower ||
          m.mutasi.bankAccount.toLowerCase().includes(qLower) ||
          m.mutasi.keteranganBank.toLowerCase().includes(qLower) ||
          m.mutasi.date.toLowerCase().includes(qLower) ||
          m.reason.toLowerCase().includes(qLower)
      ),
    [digest.mutasiIntegrityIssues, qLower]
  );

  const filteredPillar3Items = useMemo(
    () =>
      digest.rincianDiscrepancyIssues.filter(
        (r) =>
          !qLower ||
          r.mutasi.bankAccount.toLowerCase().includes(qLower) ||
          r.mutasi.keteranganBank.toLowerCase().includes(qLower) ||
          (r.link?.kode || '').toLowerCase().includes(qLower) ||
          r.reason.toLowerCase().includes(qLower)
      ),
    [digest.rincianDiscrepancyIssues, qLower]
  );

  const filteredPillar4Items = useMemo(
    () =>
      digest.twoWaySyncIssues.filter(
        (t) =>
          !qLower ||
          t.targetKode.toLowerCase().includes(qLower) ||
          t.targetTitle.toLowerCase().includes(qLower) ||
          (t.mutasi?.bankAccount || '').toLowerCase().includes(qLower) ||
          t.reason.toLowerCase().includes(qLower)
      ),
    [digest.twoWaySyncIssues, qLower]
  );

  return (
    <section
      aria-label={title}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden font-['Plus_Jakarta_Sans',sans-serif] mb-4"
    >
      {/* Header Bar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Landmark className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                {title}
              </h3>
              <span
                className={`text-xs font-bold font-mono tabular-nums ${
                  digest.totalIssueCount === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {digest.totalIssueCount === 0
                  ? 'Semua 4 Pilar Sehat'
                  : `${digest.totalIssueCount} temuan aktif`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Quick 1-click contextual CTA right in header */}
          {(mode === 'rekening' || mode === 'kumpulan_rekening') &&
            digest.pillar1IssueCount > 0 && (
              <button
                type="button"
                onClick={handleBatchPillar1}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Lengkapi Rekening ({digest.pillar1IssueCount})</span>
              </button>
            )}

          {mode === 'mutasi' && digest.pillar2IssueCount > 0 && (
            <button
              type="button"
              onClick={handleBatchPillar2}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Rapikan Mutasi ({digest.pillar2IssueCount})</span>
            </button>
          )}

          {mode === 'rincian' && digest.pillar3IssueCount > 0 && (
            <button
              type="button"
              onClick={handleBatchPillar3}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Rapikan Rincian &amp; Fee ({digest.pillar3IssueCount})</span>
            </button>
          )}

          {mode === 'rekonsiliasi' && digest.pillar4IssueCount > 0 && (
            <button
              type="button"
              onClick={handleBatchPillar4}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>Sinkron Dua Arah ({digest.pillar4IssueCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Panel' : 'Rincian 4 Pilar'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* 4-Pillar KPI Selector Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('rekening')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'rekening'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  1. Rekening &amp; Rekanan
                </span>
                <CreditCard className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-xl font-extrabold font-mono tabular-nums ${
                    digest.pillar1IssueCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {digest.pillar1IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  perlu dilengkapi
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {digest.rekeningIssues.length} rekening ·{' '}
                {digest.kumpulanRekeningIssues.length} rekanan
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('mutasi')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'mutasi'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  2. Mutasi &amp; Saldo
                </span>
                <RefreshCw className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-xl font-extrabold font-mono tabular-nums ${
                    digest.pillar2IssueCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {digest.pillar2IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  integritas baris
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {digest.totalMutasiCount} total baris mutasi bank
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('rincian')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'rincian'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  3. Rincian &amp; Fee
                </span>
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-xl font-extrabold font-mono tabular-nums ${
                    digest.pillar3IssueCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {digest.pillar3IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  selisih / tanda
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {digest.connectedMutasiCount} mutasi sudah terinci
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('sinkron')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'sinkron'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  4. Koneksi 2-Arah
                </span>
                <Link2 className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-xl font-extrabold font-mono tabular-nums ${
                    digest.pillar4IssueCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {digest.pillar4IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  belum sinkron
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {digest.reconciliationPct}% terhubung ({formatRp(digest.totalUnreconciledAmount)} terbuka)
              </p>
            </button>
          </div>

          {/* Segmented Tabs + Search + Contextual Batch Action */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 overflow-x-auto">
              {(
                [
                  {
                    id: 'rekening',
                    label: 'Rekening & Rekanan',
                    count: digest.pillar1IssueCount,
                  },
                  {
                    id: 'mutasi',
                    label: 'Mutasi & Saldo',
                    count: digest.pillar2IssueCount,
                  },
                  {
                    id: 'rincian',
                    label: 'Rincian & Fee',
                    count: digest.pillar3IssueCount,
                  },
                  {
                    id: 'sinkron',
                    label: 'Koneksi 2-Arah',
                    count: digest.pillar4IssueCount,
                  },
                ] as { id: PillarTabKey; label: string; count: number }[]
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                      isActive
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Saring bank, kode, alasan..."
                  className="pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#05828e] w-52 sm:w-64"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {activeTab === 'rekening' && digest.pillar1IssueCount > 0 && (
                <button
                  type="button"
                  onClick={handleBatchPillar1}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Perbaiki Semua Rekening</span>
                </button>
              )}

              {activeTab === 'mutasi' && digest.pillar2IssueCount > 0 && (
                <button
                  type="button"
                  onClick={handleBatchPillar2}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Rapikan Mutasi &amp; Saldo</span>
                </button>
              )}

              {activeTab === 'rincian' && digest.pillar3IssueCount > 0 && (
                <button
                  type="button"
                  onClick={handleBatchPillar3}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Selesaikan Rincian &amp; Fee</span>
                </button>
              )}

              {activeTab === 'sinkron' && digest.pillar4IssueCount > 0 && (
                <button
                  type="button"
                  onClick={handleBatchPillar4}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>Sinkronkan Semua 2-Arah</span>
                </button>
              )}
            </div>
          </div>

          {/* Active Tab Table / Feed */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
            {/* TAB 1: REKENING & REKANAN */}
            {activeTab === 'rekening' && (
              <>
                {filteredPillar1Items.rek.length === 0 &&
                filteredPillar1Items.kr.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Master Rekening &amp; Kumpulan Rekening sudah lengkap dan tertaut
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Seluruh akun bank di mutasi terdaftar dan kepemilikan Identitas rekanan valid.
                    </p>
                  </div>
                ) : (
                  <>
                    {filteredPillar1Items.rek.map((iss) => (
                      <div
                        key={iss.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`font-bold ${
                                iss.severity === 'kritis'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {iss.issueType === 'unregistered_bank_in_mutasi'
                                ? 'Bank Belum Terdaftar'
                                : iss.issueType === 'bank_prefix_mismatch'
                                ? 'Prefix Bank Tidak Cocok'
                                : 'Metadata Belum Lengkap'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {iss.bankAccount}
                            </span>
                            {iss.mutasiCount > 0 && (
                              <>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {iss.mutasiCount} mutasi
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {iss.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const res = executeOneClickFixRekeningAndKumpulan({
                                rekeningList: resolvedRekeningList,
                                kumpulanRekeningList: resolvedKumpulanList,
                                rekeningIssues: [iss],
                                kumpulanRekeningIssues: [],
                                onUpdateRekeningList,
                                actorName: currentActorName,
                              });
                              setSyncTick((t) => t + 1);
                              onShowToast?.(
                                res.registeredOrHealedRekeningCount > 0
                                  ? `Rekening "${iss.bankAccount}" berhasil dilengkapi 1-klik.`
                                  : 'Rekening sudah diperbarui.'
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {iss.issueType === 'unregistered_bank_in_mutasi'
                              ? 'Daftarkan 1-Klik'
                              : 'Lengkapi 1-Klik'}
                          </button>

                          {iss.rekening && onEditRekening && (
                            <button
                              type="button"
                              onClick={() => onEditRekening(iss.rekening!)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Edit
                            </button>
                          )}

                          {!iss.rekening && onNavigateView && mode !== 'rekening' && (
                            <button
                              type="button"
                              onClick={() => onNavigateView('rekening')}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <span>Buka Rekening</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {filteredPillar1Items.kr.map((iss) => (
                      <div
                        key={iss.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`font-bold ${
                                iss.severity === 'kritis'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {iss.issueType === 'duplicate_nomor_rekening'
                                ? 'Duplikat Nomor Rekening'
                                : iss.issueType === 'unlinked_identitas'
                                ? 'ID Identitas Belum Tertaut'
                                : iss.issueType === 'stale_identitas_name'
                                ? 'Nama Rekanan Berbeda'
                                : 'Data Rekanan Belum Lengkap'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                              {iss.item.bank} {iss.item.nomorRekening}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {iss.item.atasNama}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {iss.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {iss.canAutoFix && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = executeOneClickFixRekeningAndKumpulan({
                                  rekeningList: resolvedRekeningList,
                                  kumpulanRekeningList: resolvedKumpulanList,
                                  rekeningIssues: [],
                                  kumpulanRekeningIssues: [iss],
                                  onUpdateKumpulanRekeningList,
                                  actorName: currentActorName,
                                });
                                setSyncTick((t) => t + 1);
                                onShowToast?.(
                                  res.fixedKumpulanCount > 0
                                    ? `Rekening rekanan "${iss.item.atasNama}" disinkronkan ke master Identitas.`
                                    : 'Tidak ada perubahan.'
                                );
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Tautkan Identitas
                            </button>
                          )}

                          {onEditKumpulanRekening ? (
                            <button
                              type="button"
                              onClick={() => onEditKumpulanRekening(iss.item)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Edit
                            </button>
                          ) : (
                            onNavigateView &&
                            mode !== 'kumpulan_rekening' && (
                              <button
                                type="button"
                                onClick={() => onNavigateView('kumpulanRekening')}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <span>Kumpulan Rekening</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}

            {/* TAB 2: MUTASI & SALDO */}
            {activeTab === 'mutasi' && (
              <>
                {filteredPillar2Items.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Integritas Mutasi Bank &amp; Saldo Berjalan Bersih
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tidak ditemukan baris duplikat, kesalahan arah CR/DB, maupun drift saldo berjalan.
                    </p>
                  </div>
                ) : (
                  filteredPillar2Items.map((iss: MutasiIntegrityIssueItem) => (
                    <div
                      key={iss.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-bold ${
                              iss.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {iss.issueType === 'duplicate_mutasi_row'
                              ? 'Duplikat Mutasi'
                              : iss.issueType === 'cr_db_keyword_mismatch'
                              ? 'Arah CR/DB Terbalik'
                              : iss.issueType === 'running_balance_drift'
                              ? 'Selisih Saldo Berjalan'
                              : 'Nominal / Keterangan Kosong'}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {iss.mutasi.bankAccount}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {iss.mutasi.date} · {iss.mutasi.type}{' '}
                            {formatRp(iss.mutasi.amount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {iss.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = executeOneClickCleanMutasiIntegrity({
                                mutasiItems: resolvedMutasiItems,
                                issues: [iss],
                                onUpdateMutasiItems,
                                actorName: currentActorName,
                              });
                              setSyncTick((t) => t + 1);
                              onShowToast?.(
                                res.removedDuplicateCount > 0
                                  ? 'Baris mutasi duplikat dibersihkan.'
                                  : res.fixedDirectionCount > 0
                                  ? `Arah CR/DB mutasi diperbaiki menjadi ${iss.expectedType}.`
                                  : 'Saldo berjalan baris mutasi diperbarui.'
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {iss.issueType === 'duplicate_mutasi_row'
                              ? 'Hapus Duplikat'
                              : iss.issueType === 'cr_db_keyword_mismatch'
                              ? `Ubah ke ${iss.expectedType}`
                              : 'Sesuaikan Saldo'}
                          </button>
                        )}

                        {onSelectBankFilter && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectBankFilter(iss.mutasi.bankAccount)
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Filter Bank
                          </button>
                        )}

                        {onEditMutasi && (
                          <button
                            type="button"
                            onClick={() => onEditMutasi(iss.mutasi)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            {/* TAB 3: RINCIAN & FEE */}
            {activeTab === 'rincian' && (
              <>
                {filteredPillar3Items.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Seluruh Rincian Mutasi &amp; Biaya Layanan Sudah Seimbang
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tidak ada selisih fee terpendam, tanda DB/CR terbalik, atau tautan yatim.
                    </p>
                  </div>
                ) : (
                  filteredPillar3Items.map((iss: RincianDiscrepancyIssueItem) => (
                    <div
                      key={iss.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-bold ${
                              iss.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {iss.issueType === 'small_fee_discrepancy'
                              ? 'Selisih Biaya Admin / Fee'
                              : iss.issueType === 'wrong_link_sign'
                              ? 'Tanda Nominal Terbalik'
                              : iss.issueType === 'orphan_linked_transaction'
                              ? 'Tautan Yatim'
                              : iss.issueType === 'duplicate_link_across_mutasi'
                              ? 'Tautan Ganda Lintas Mutasi'
                              : 'Selisih Alokasi Besar'}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {iss.mutasi.bankAccount}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {iss.mutasi.date} · {formatRp(iss.mutasi.amount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {iss.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = executeOneClickFixRincianAndFee({
                                mutasiItems: resolvedMutasiItems,
                                issues: [iss],
                                onUpdateMutasiItems,
                                actorName: currentActorName,
                              });
                              setSyncTick((t) => t + 1);
                              onShowToast?.(
                                res.feeAddedCount > 0
                                  ? `Selisih ${formatRp(iss.discrepancyAmount)} dicatat sebagai Fee.`
                                  : res.signFixedCount > 0
                                  ? 'Tanda nominal rincian dinormalisasi.'
                                  : 'Tautan bermasalah dibersihkan.'
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {iss.issueType === 'small_fee_discrepancy'
                              ? `Catat Fee ${formatRp(iss.discrepancyAmount)}`
                              : iss.issueType === 'wrong_link_sign'
                              ? 'Normalkan Tanda'
                              : 'Bersihkan Tautan'}
                          </button>
                        )}

                        {onOpenConnectModal && (
                          <button
                            type="button"
                            onClick={() => onOpenConnectModal(iss.mutasi)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Kelola Rincian
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            {/* TAB 4: KONEKSI 2-ARAH */}
            {activeTab === 'sinkron' && (
              <>
                {filteredPillar4Items.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Koneksi Mutasi Bank &amp; Modul Transaksi Sinkron Dua Arah
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tidak ada ketimpangan status pembayaran maupun referensi mutasiId yang tertinggal.
                    </p>
                  </div>
                ) : (
                  filteredPillar4Items.map((iss: TwoWaySyncIssueItem) => (
                    <div
                      key={iss.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-bold ${
                              iss.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {iss.issueType === 'unlinked_high_conf_mutasi'
                              ? `Kandidat ${iss.suggestion?.score || 0}% Belum Tertaut`
                              : iss.issueType === 'stale_pengeluaran_mutasi_ref'
                              ? 'Referensi Balik Pengeluaran'
                              : 'Status Lunas / Mutasi ID Belum Sinkron'}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold text-[#05828e] dark:text-teal-400 uppercase">
                            {iss.sourceType}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                            {iss.targetKode}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {formatRp(iss.nominal)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const res = executeOneClickTwoWaySync({
                              mutasiItems: resolvedMutasiItems,
                              salurOrders: resolvedSalurOrders,
                              donasiOrders: resolvedDonasiOrders,
                              transaksiAjarList: resolvedAjarList,
                              pengeluaranList: resolvedPengeluaranList,
                              issues: [iss],
                              onUpdateMutasiItems,
                              onUpdateSalurOrders,
                              onUpdateDonasiOrders,
                              onUpdateTransaksiAjar,
                              onUpdatePengeluaranList,
                              actorName: currentActorName,
                            });
                            setSyncTick((t) => t + 1);
                            onShowToast?.(
                              res.newMutasiLinkedCount > 0
                                ? `Mutasi berhasil ditautkan ke ${iss.targetKode} dan disinkronkan.`
                                : `Sinkronisasi 2-arah untuk ${iss.targetKode} selesai.`
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {iss.issueType === 'unlinked_high_conf_mutasi'
                            ? 'Taut & Sinkron 1-Klik'
                            : 'Sinkron 2-Arah'}
                        </button>

                        {iss.mutasi && onOpenConnectModal && (
                          <button
                            type="button"
                            onClick={() => onOpenConnectModal(iss.mutasi!)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Buka Koneksi
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
