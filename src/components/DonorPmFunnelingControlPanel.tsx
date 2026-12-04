import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { DonasiOrder } from '../donasiData';
import {
  AppView,
  DharmaPatronRutinItem,
  ListPMItem,
  OrganisasiItem,
  TemplatePMItem,
} from '../types';
import { IdentitasItem } from '../identitasData';
import { SalurOrder } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { JenisGroupFunnelingItem } from '../funnelingData';
import { PelimpahanJasaItemSummary } from '../reportPelimpahanJasaData';
import { dispatchAuditEvent } from '../utils/auditEventBus';
import {
  DONOR_PM_FUNNELING_UPDATED_EVENT,
  buildDonorPmFunnelingAuditDigest,
  executeOneClickActivateDuePM,
  executeOneClickCleanFunnelingBlacklistAndDuplicates,
  executeOneClickEnrollUnfunnelledDonors,
  executeOneClickRunAutoInputSalur,
  executeOneClickSyncAndMarkPelimpahanSent,
  executeOneClickSyncPmConversions,
} from '../utils/donorPmFunnelingAuditHelper';

export type DonorPmFunnelingControlMode = 'donasi' | 'pm' | 'funneling';

interface DonorPmFunnelingControlPanelProps {
  mode: DonorPmFunnelingControlMode;
  donasiOrders?: DonasiOrder[];
  listPMItems?: ListPMItem[];
  salurOrders?: SalurOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  dharmaPatronList?: DharmaPatronRutinItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  templatePMList?: TemplatePMItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
  pelimpahanReportItems?: PelimpahanJasaItemSummary[];
  currentActorName?: string;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onTriggerKwitansiWa?: (order: DonasiOrder) => void;
  onBulkSaveListPMItems?: (itemsToUpdate: ListPMItem[]) => void;
  onAddListPMItems?: (newItems: ListPMItem[]) => void;
  onOpenListPMDetail?: (item: ListPMItem) => void;
  onCreateFunnelingPmCampaign?: (
    targets: {
      id: string;
      nama: string;
      nomorHp?: string;
      codeId?: string;
      identitasId?: string;
    }[]
  ) => void;
  onNavigateToIdentitas?: (identitasId?: string) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
  onDataMutated?: () => void;
}

const formatRp = (val: number) => `Rp${Math.round(val).toLocaleString('id-ID')}`;

export const DonorPmFunnelingControlPanel: React.FC<DonorPmFunnelingControlPanelProps> = ({
  mode,
  donasiOrders = [],
  listPMItems = [],
  salurOrders = [],
  transaksiAjarList = [],
  dharmaPatronList = [],
  identitasList = [],
  organisasiList = [],
  templatePMList = [],
  jenisGroupList,
  pelimpahanReportItems,
  currentActorName = 'Admin SAPA',
  onUpdateDonasiOrders,
  onTriggerKwitansiWa,
  onBulkSaveListPMItems,
  onAddListPMItems,
  onOpenListPMDetail,
  onCreateFunnelingPmCampaign,
  onNavigateToIdentitas,
  onNavigateView,
  onShowToast,
  onDataMutated,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Mode-specific interactive subtabs
  const [donasiTab, setDonasiTab] = useState<'pelimpahan' | 'alokasi'>('pelimpahan');
  const [pmTab, setPmTab] = useState<'due' | 'konversi' | 'auto'>('konversi');
  const [funnelingTab, setFunnelingTab] = useState<'integritas' | 'unfunnelled'>('integritas');

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(DONOR_PM_FUNNELING_UPDATED_EVENT, bump);
    window.addEventListener('pelimpahan_jasa_updated', bump);
    window.addEventListener('funneling_data_changed', bump);
    window.addEventListener('list_pm_updated', bump);
    return () => {
      window.removeEventListener(DONOR_PM_FUNNELING_UPDATED_EVENT, bump);
      window.removeEventListener('pelimpahan_jasa_updated', bump);
      window.removeEventListener('funneling_data_changed', bump);
      window.removeEventListener('list_pm_updated', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildDonorPmFunnelingAuditDigest({
        donasiOrders,
        listPMItems,
        salurOrders,
        transaksiAjarList,
        dharmaPatronList,
        identitasList,
        organisasiList,
        jenisGroupList,
        pelimpahanReportItems,
      }),
    [
      donasiOrders,
      listPMItems,
      salurOrders,
      transaksiAjarList,
      dharmaPatronList,
      identitasList,
      organisasiList,
      jenisGroupList,
      pelimpahanReportItems,
      syncTick,
    ]
  );

  // Auto-select most actionable subtab on first render per mode
  useEffect(() => {
    if (mode === 'pm') {
      if (digest.pmConversionUpgrades.length > 0) setPmTab('konversi');
      else if (digest.pmDueActivationItems.length > 0) setPmTab('due');
      else if (digest.autoInputSalurBacklog.length > 0) setPmTab('auto');
    } else if (mode === 'funneling') {
      if (digest.funnelingIntegrityIssues.length > 0) setFunnelingTab('integritas');
      else if (digest.unfunnelledDonorCandidates.length > 0) setFunnelingTab('unfunnelled');
    }
  }, [
    mode,
    digest.pmConversionUpgrades.length,
    digest.pmDueActivationItems.length,
    digest.autoInputSalurBacklog.length,
    digest.funnelingIntegrityIssues.length,
    digest.unfunnelledDonorCandidates.length,
  ]);

  const q = searchQuery.trim().toLowerCase();

  // ================= 1-CLICK ACTION HANDLERS =================
  const handleSyncPelimpahanBatch = () => {
    const res = executeOneClickSyncAndMarkPelimpahanSent(donasiOrders, onUpdateDonasiOrders);
    if (res.syncedOrdersCount === 0 && res.markedNamesCount === 0) {
      onShowToast?.(
        res.skippedMissingNamesCount > 0
          ? `${res.skippedMissingNamesCount} order Paid belum memiliki nama pelimpahan jasa untuk disinkronkan.`
          : 'Seluruh nama pelimpahan jasa sudah sinkron dan ditandai terkirim.'
      );
      return;
    }
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `sync-pelimpahan-${Date.now()}`,
      recordTitle: `Sinkron Pelimpahan Jasa (${res.syncedOrdersCount} order, ${res.markedNamesCount} nama)`,
      actionType: 'Ubah',
      field: 'Pelimpahan Jasa & Tanggal Unduh Seremoni',
      oldValue: 'Belum Dikirim / Belum Diunduh',
      newValue: `${res.syncedOrdersCount} Sudah Dikirim · ${res.markedNamesCount} Diunduh`,
      alasan: 'Eksekusi perbaikan 1-klik kendali siklus Pelimpahan Jasa',
      author: currentActorName,
    });
    onDataMutated?.();
    onShowToast?.(
      `Sinkronisasi selesai: ${res.syncedOrdersCount} order ditandai Terkirim & ${res.markedNamesCount} nama ditandai Diunduh.`
    );
  };

  const handleActivateDuePMBatch = () => {
    const count = executeOneClickActivateDuePM(
      listPMItems,
      digest.pmDueActivationItems,
      onBulkSaveListPMItems
    );
    if (count === 0) {
      onShowToast?.('Tidak ada proyek List PM jatuh tempo yang menunggu aktivasi.');
      return;
    }
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `pm-activate-${Date.now()}`,
      recordTitle: `Aktivasi PM Jatuh Tempo (${count} proyek)`,
      actionType: 'Ubah',
      field: 'Status Tab List PM',
      oldValue: 'Belum bisa di-PM',
      newValue: 'Sudah bisa di-PM',
      alasan: 'Aktivasi 1-klik proyek List PM yang tanggal mulainya sudah jatuh tempo',
      author: currentActorName,
    });
    onDataMutated?.();
    onShowToast?.(`${count} proyek PM jatuh tempo berhasil diaktifkan ke tab "Sudah bisa di-PM".`);
  };

  const handleSyncPmConversionsBatch = () => {
    const res = executeOneClickSyncPmConversions(
      listPMItems,
      digest.pmConversionUpgrades,
      onBulkSaveListPMItems
    );
    if (res.upgradedRowCount === 0) {
      onShowToast?.('Seluruh konversi 7-hari List PM sudah mutakhir.');
      return;
    }
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `pm-conversion-${Date.now()}`,
      recordTitle: `Sync Konversi 7-Hari (${res.upgradedRowCount} target)`,
      actionType: 'Ubah',
      field: 'Status Keberhasilan PM',
      oldValue: 'Pending / Done Abu-abu',
      newValue: `Done Tosca (${res.upgradedRowCount} target di ${res.updatedPmCount} proyek)`,
      alasan: 'Pencocokan otomatis 1-klik transaksi S-SALUR, A-AJAR, dan D-DONASI dalam 7 hari',
      author: currentActorName,
    });
    onDataMutated?.();
    onShowToast?.(
      `${res.upgradedRowCount} penerima manfaat ditingkatkan ke "Done Tosca" pada ${res.updatedPmCount} proyek PM.`
    );
  };

  const handleRunAutoInputSalurBatch = () => {
    const res = executeOneClickRunAutoInputSalur(
      digest.autoInputSalurBacklog,
      templatePMList,
      onAddListPMItems
    );
    if (res.generatedPmCount === 0) {
      onShowToast?.('Tidak ada antrean resi S-SALUR baru yang memenuhi aturan Auto-Input aktif.');
      return;
    }
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `auto-input-pm-${Date.now()}`,
      recordTitle: `Auto-Input List PM (${res.processedOrderCount} order)`,
      actionType: 'Tambah',
      field: 'Antrean Kirim Resi / Follow-Up PM',
      oldValue: 'Belum masuk List PM',
      newValue: `${res.generatedPmCount} entri List PM dibuat`,
      alasan: 'Penarikan batch 1-klik order S-SALUR ber-resi ke List PM',
      author: currentActorName,
    });
    onDataMutated?.();
    onShowToast?.(
      `${res.generatedPmCount} tugas List PM berhasil dibuat dari ${res.processedOrderCount} order S-SALUR.`
    );
  };

  const handleCleanFunnelingBatch = () => {
    const res = executeOneClickCleanFunnelingBlacklistAndDuplicates(
      digest.funnelingIntegrityIssues
    );
    if (res.removedMembersCount === 0 && res.cleanedGroupsCount === 0) {
      onShowToast?.('Tidak ada anggota Blacklist atau duplikat Unique ID di Group Funneling.');
      return;
    }
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `clean-funneling-${Date.now()}`,
      recordTitle: `Pembersihan Blacklist & Duplikat Funneling`,
      actionType: 'Hapus',
      field: 'Keanggotaan Group Funneling',
      oldValue: 'Terdapat kontak Blacklist / duplikat Unique ID',
      newValue: `${res.removedMembersCount} anggota dihapus · ${res.cleanedGroupsCount} kartu grup dibersihkan`,
      alasan: 'Pembersihan kepatuhan 1-klik sebelum pengiriman jarkom/PM',
      author: currentActorName,
    });
    onDataMutated?.();
    onShowToast?.(
      `Pembersihan selesai: ${res.removedMembersCount} entri bermasalah dikeluarkan dan ${res.cleanedGroupsCount} grup disinkronkan.`
    );
  };

  const handleEnrollUnfunnelledBatch = () => {
    const res = executeOneClickEnrollUnfunnelledDonors(digest.unfunnelledDonorCandidates);
    if (res.enrolledCount === 0) {
      onShowToast?.('Seluruh donatur Paid & Dharma Patron aktif sudah tergabung di Funneling Donasi.');
      return;
    }
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `enroll-funneling-${Date.now()}`,
      recordTitle: `Pendaftaran Donatur ke ${res.targetGroupName}`,
      actionType: 'Tambah',
      field: 'Anggota Group Funneling Donasi',
      oldValue: `${res.enrolledCount} donatur belum terfunnel`,
      newValue: `${res.enrolledCount} donatur masuk ke ${res.targetGroupName}`,
      alasan: 'Tarik otomatis 1-klik donatur Paid & Dharma Patron aktif ke Funneling Donasi',
      author: currentActorName,
    });
    onDataMutated?.();
    onShowToast?.(
      `${res.enrolledCount} donatur berhasil didaftarkan ke "${res.targetGroupName}".`
    );
  };

  // ================= FILTERED ROWS =================
  const filteredPelimpahan = useMemo(() => {
    if (!q) return digest.pelimpahanPendingItems;
    return digest.pelimpahanPendingItems.filter(
      (it) =>
        it.donorName.toLowerCase().includes(q) ||
        it.order.orderNumber.toLowerCase().includes(q) ||
        it.programTitle.toLowerCase().includes(q)
    );
  }, [digest.pelimpahanPendingItems, q]);

  const filteredAlokasi = useMemo(() => {
    if (!q) return digest.allocationIdlePrograms;
    return digest.allocationIdlePrograms.filter((p) =>
      p.eventName.toLowerCase().includes(q)
    );
  }, [digest.allocationIdlePrograms, q]);

  const filteredPmDue = useMemo(() => {
    if (!q) return digest.pmDueActivationItems;
    return digest.pmDueActivationItems.filter((d) =>
      d.item.proyekSapa.toLowerCase().includes(q)
    );
  }, [digest.pmDueActivationItems, q]);

  const filteredPmConversions = useMemo(() => {
    if (!q) return digest.pmConversionUpgrades;
    return digest.pmConversionUpgrades.filter(
      (c) =>
        c.row.nama.toLowerCase().includes(q) ||
        c.pmItem.proyekSapa.toLowerCase().includes(q) ||
        c.matchedTransaction.orderNumber.toLowerCase().includes(q)
    );
  }, [digest.pmConversionUpgrades, q]);

  const filteredAutoSalur = useMemo(() => {
    if (!q) return digest.autoInputSalurBacklog;
    return digest.autoInputSalurBacklog.filter(
      (a) =>
        a.recipientName.toLowerCase().includes(q) ||
        a.order.orderNumber.toLowerCase().includes(q) ||
        a.noResi.toLowerCase().includes(q)
    );
  }, [digest.autoInputSalurBacklog, q]);

  const filteredIntegrity = useMemo(() => {
    if (!q) return digest.funnelingIntegrityIssues;
    return digest.funnelingIntegrityIssues.filter(
      (i) =>
        i.memberName.toLowerCase().includes(q) ||
        i.codeId.toLowerCase().includes(q) ||
        i.reason.toLowerCase().includes(q)
    );
  }, [digest.funnelingIntegrityIssues, q]);

  const filteredUnfunnelled = useMemo(() => {
    if (!q) return digest.unfunnelledDonorCandidates;
    return digest.unfunnelledDonorCandidates.filter(
      (u) =>
        u.nama.toLowerCase().includes(q) ||
        u.codeId.toLowerCase().includes(q) ||
        u.sourceLabel.toLowerCase().includes(q)
    );
  }, [digest.unfunnelledDonorCandidates, q]);

  // ================= MODE HEADER METADATA =================
  const headerConfig = useMemo(() => {
    if (mode === 'donasi') {
      const hasCritical =
        digest.pelimpahanNotSentCount > 0 || digest.undownloadedReportNamesCount > 0;
      return {
        title: 'Kendali Pelimpahan Jasa, E-Kwitansi & Alokasi Donasi',
        issueCount: digest.totalPelimpahanIssues,
        hasCritical,
        icon: HeartHandshake,
        summarySegments: [
          {
            label: `${digest.pelimpahanNotSentCount} pelimpahan belum dikirim`,
            tone:
              digest.pelimpahanNotSentCount > 0
                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                : 'text-slate-600 dark:text-slate-300',
          },
          {
            label: `${digest.undownloadedReportNamesCount} nama belum diunduh`,
            tone:
              digest.undownloadedReportNamesCount > 0
                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                : 'text-slate-600 dark:text-slate-300',
          },
          {
            label: `${digest.kwitansiWaPendingCount} E-Kwitansi WA tertunda`,
            tone: 'text-slate-600 dark:text-slate-300',
          },
          {
            label: `${formatRp(digest.totalIdleAllocationNominal)} belum dialokasikan`,
            tone:
              digest.totalIdleAllocationNominal > 0
                ? 'text-[#008d91] dark:text-teal-400 font-semibold'
                : 'text-slate-600 dark:text-slate-300',
          },
        ],
      };
    }

    if (mode === 'pm') {
      const hasCritical = digest.pmDueActivationItems.length > 0;
      return {
        title: 'Kendali Jadwal List PM, Konversi 7-Hari & Auto-Input Resi',
        issueCount: digest.totalPmIssues,
        hasCritical,
        icon: Send,
        summarySegments: [
          {
            label: `${digest.pmConversionUpgrades.length} konversi siap Done Tosca`,
            tone:
              digest.pmConversionUpgrades.length > 0
                ? 'text-[#008d91] dark:text-teal-400 font-semibold'
                : 'text-slate-600 dark:text-slate-300',
          },
          {
            label: `${digest.pmDueActivationItems.length} proyek PM jatuh tempo`,
            tone:
              digest.pmDueActivationItems.length > 0
                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                : 'text-slate-600 dark:text-slate-300',
          },
          {
            label: `${digest.autoInputSalurBacklog.length} antrean resi S-SALUR siap tarik`,
            tone: 'text-slate-600 dark:text-slate-300',
          },
        ],
      };
    }

    const hasCritical =
      digest.funnelingBlacklistCount > 0 || digest.funnelingDuplicateCount > 0;
    return {
      title: 'Audit Kebersihan Group Funneling & Penarikan Donatur Lunas',
      issueCount: digest.totalFunnelingIssues,
      hasCritical,
      icon: Users,
      summarySegments: [
        {
          label: `${digest.funnelingBlacklistCount} kontak Blacklist di grup`,
          tone:
            digest.funnelingBlacklistCount > 0
              ? 'text-rose-600 dark:text-rose-400 font-semibold'
              : 'text-slate-600 dark:text-slate-300',
        },
        {
          label: `${digest.funnelingDuplicateCount} duplikat Unique ID`,
          tone:
            digest.funnelingDuplicateCount > 0
              ? 'text-amber-600 dark:text-amber-400 font-semibold'
              : 'text-slate-600 dark:text-slate-300',
        },
        {
          label: `${digest.unfunnelledDonorCandidates.length} donatur Paid belum terfunnel`,
          tone:
            digest.unfunnelledDonorCandidates.length > 0
              ? 'text-[#008d91] dark:text-teal-400 font-semibold'
              : 'text-slate-600 dark:text-slate-300',
        },
      ],
    };
  }, [mode, digest]);

  const HeaderIcon = headerConfig.icon;
  const isClean = headerConfig.issueCount === 0 && (mode !== 'donasi' || digest.allocationIdlePrograms.length === 0);

  return (
    <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Actionable Strip */}
      <div className="px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isClean
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                : headerConfig.hasCritical
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#008d91] dark:text-teal-400'
            }`}
          >
            {isClean ? (
              <CheckCircle2 className="w-4.5 h-4.5" />
            ) : (
              <HeaderIcon className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {headerConfig.title}
            </h3>
            {isClean ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                Seluruh siklus pelimpahan jasa, PM &amp; funneling dalam kondisi bersih.
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {headerConfig.summarySegments.map((seg, idx) => (
                  <React.Fragment key={seg.label}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span className={seg.tone}>{seg.label}</span>
                  </React.Fragment>
                ))}
              </p>
            )}
          </div>
        </div>

        {/* Mode-specific 1-Click Action Buttons + Expand Toggle */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'donasi' && (
            <>
              {(digest.pelimpahanNotSentCount > 0 || digest.undownloadedReportNamesCount > 0) && (
                <button
                  type="button"
                  onClick={handleSyncPelimpahanBatch}
                  className="px-3.5 py-2 rounded-lg bg-[#008d91] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Sinkron &amp; Tandai Terkirim (1-Klik)</span>
                </button>
              )}
              {onNavigateView && digest.allocationIdlePrograms.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateView('itemDonasi')}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#008d91] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Alokasikan S-SALUR</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {mode === 'pm' && (
            <>
              {digest.pmConversionUpgrades.length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncPmConversionsBatch}
                  className="px-3.5 py-2 rounded-lg bg-[#008d91] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    Sync Konversi 7-Hari ({digest.pmConversionUpgrades.length})
                  </span>
                </button>
              )}
              {digest.pmDueActivationItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleActivateDuePMBatch}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    Aktifkan PM Jatuh Tempo ({digest.pmDueActivationItems.length})
                  </span>
                </button>
              )}
              {digest.autoInputSalurBacklog.length > 0 && onAddListPMItems && (
                <button
                  type="button"
                  onClick={handleRunAutoInputSalurBatch}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#008d91] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#008d91]" />
                  <span>
                    Tarik Auto-Input S-SALUR ({digest.autoInputSalurBacklog.length})
                  </span>
                </button>
              )}
            </>
          )}

          {mode === 'funneling' && (
            <>
              {(digest.funnelingBlacklistCount > 0 || digest.funnelingDuplicateCount > 0) && (
                <button
                  type="button"
                  onClick={handleCleanFunnelingBatch}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>
                    Bersihkan Blacklist &amp; Duplikat (
                    {digest.funnelingBlacklistCount + digest.funnelingDuplicateCount})
                  </span>
                </button>
              )}
              {digest.unfunnelledDonorCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={handleEnrollUnfunnelledBatch}
                  className="px-3.5 py-2 rounded-lg bg-[#008d91] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    Tarik Donatur Lunas ke Funneling ({digest.unfunnelledDonorCandidates.length})
                  </span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Rincian' : 'Rincian Audit'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Audit Detail Table */}
      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-4 sm:px-5 py-4 space-y-3">
          {/* Segmented Tabs + Quick Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {mode === 'donasi' && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start">
                <button
                  type="button"
                  onClick={() => setDonasiTab('pelimpahan')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    donasiTab === 'pelimpahan'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Pelimpahan &amp; Kwitansi ({digest.pelimpahanPendingItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDonasiTab('alokasi')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    donasiTab === 'alokasi'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Saldo Alokasi S-SALUR ({digest.allocationIdlePrograms.length})
                </button>
              </div>
            )}

            {mode === 'pm' && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start flex-wrap">
                <button
                  type="button"
                  onClick={() => setPmTab('konversi')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    pmTab === 'konversi'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Konversi 7-Hari ({digest.pmConversionUpgrades.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPmTab('due')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    pmTab === 'due'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  PM Jatuh Tempo ({digest.pmDueActivationItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPmTab('auto')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    pmTab === 'auto'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Antrean Auto-Input ({digest.autoInputSalurBacklog.length})
                </button>
              </div>
            )}

            {mode === 'funneling' && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start">
                <button
                  type="button"
                  onClick={() => setFunnelingTab('integritas')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    funnelingTab === 'integritas'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Blacklist, Duplikat &amp; HP ({digest.funnelingIntegrityIssues.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFunnelingTab('unfunnelled')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    funnelingTab === 'unfunnelled'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Donatur Belum Terfunnel ({digest.unfunnelledDonorCandidates.length})
                </button>
              </div>
            )}

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Saring nama, order, atau kode..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:border-[#008d91]"
              />
            </div>
          </div>

          {/* Detail Content Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {mode === 'donasi' && donasiTab === 'pelimpahan' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Order / Donatur</th>
                    <th className="py-2.5 px-3 font-semibold">Program</th>
                    <th className="py-2.5 px-3 font-semibold">Temuan Hambatan</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Nominal</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPelimpahan.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Seluruh order D-DONASI Paid sudah sinkron pelimpahan jasa dan E-Kwitansinya.
                      </td>
                    </tr>
                  ) : (
                    filteredPelimpahan.slice(0, 12).map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {row.donorName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {row.order.orderNumber} · {row.order.date}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          <div>{row.programTitle}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.names.length > 0
                              ? `${row.names.length} nama: ${row.names.slice(0, 2).join(', ')}${
                                  row.names.length > 2 ? '…' : ''
                                }`
                              : 'Belum ada nama pelimpahan'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            {row.issueLabels.join(' · ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {formatRp(row.nominal)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {onTriggerKwitansiWa && !row.kwitansiWaSent ? (
                            <button
                              type="button"
                              onClick={() => onTriggerKwitansiWa(row.order)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-[11px] font-semibold text-[#008d91] dark:text-teal-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>Kirim Kwitansi WA</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Siap Sinkron Batch</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'donasi' && donasiTab === 'alokasi' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Program Donasi</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Dana Terkumpul</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Teralokasi S-SALUR</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Saldo Mengendap</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Serapan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAlokasi.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada saldo donasi mengendap yang menunggu alokasi ke S-SALUR.
                      </td>
                    </tr>
                  ) : (
                    filteredAlokasi.map((prog) => (
                      <tr key={prog.eventId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                          {prog.eventName}
                          {prog.draftAllocationCount > 0 && (
                            <span className="ml-2 text-[11px] font-normal text-amber-600 dark:text-amber-400">
                              · {prog.draftAllocationCount} draft tertunda
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatRp(prog.collectedNominal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatRp(prog.allocatedNominal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#008d91] dark:text-teal-400">
                          {formatRp(prog.idleNominal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {prog.allocationRatePct}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'pm' && pmTab === 'konversi' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Penerima Manfaat &amp; Proyek PM</th>
                    <th className="py-2.5 px-3 font-semibold">Transaksi Terdeteksi (≤ 7 Hari)</th>
                    <th className="py-2.5 px-3 font-semibold">Status Saat Ini</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPmConversions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada konversi 7-hari tertunda; seluruh keberhasilan PM sudah tercatat.
                      </td>
                    </tr>
                  ) : (
                    filteredPmConversions.slice(0, 12).map((conv) => (
                      <tr key={conv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {conv.row.nama}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {conv.pmItem.proyekSapa} · {conv.row.itemTitle || '-'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#008d91] dark:text-teal-400">
                            {conv.matchedTransaction.source} · {conv.matchedTransaction.orderNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {conv.matchedTransaction.txDate} ({conv.matchedTransaction.daysAfterPM} hari setelah PM)
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-amber-700 dark:text-amber-400">
                          {conv.row.status === 'done_gray' ? 'Done Abu-abu' : 'Pending'} → Siap Done Tosca
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {onOpenListPMDetail ? (
                            <button
                              type="button"
                              onClick={() => onOpenListPMDetail(conv.pmItem)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                            >
                              Lihat Proyek PM
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'pm' && pmTab === 'due' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Proyek List PM</th>
                    <th className="py-2.5 px-3 font-semibold">Tanggal Mulai PM</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Jumlah Target</th>
                    <th className="py-2.5 px-3 font-semibold">Status Tab</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPmDue.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Tidak ada proyek List PM jatuh tempo yang tertahan di tab Belum bisa di-PM.
                      </td>
                    </tr>
                  ) : (
                    filteredPmDue.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                          {d.item.proyekSapa} · {d.item.proyekKode}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {d.tanggalMulaiPM} (Jatuh Tempo)
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {d.recipientCount} orang
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                          Belum bisa di-PM → Siap diaktifkan
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'pm' && pmTab === 'auto' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Order S-SALUR &amp; Penerima</th>
                    <th className="py-2.5 px-3 font-semibold">Nomor Resi</th>
                    <th className="py-2.5 px-3 font-semibold">Aturan Auto-Input Terpicu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAutoSalur.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Seluruh order S-SALUR ber-resi sudah masuk antrean List PM.
                      </td>
                    </tr>
                  ) : (
                    filteredAutoSalur.slice(0, 12).map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {a.recipientName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {a.order.orderNumber} · {a.order.date}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[#008d91] dark:text-teal-400 font-semibold">
                          {a.noResi}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          {a.matchedRules.map((r) => r.namaAturan).join(' · ')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'funneling' && funnelingTab === 'integritas' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Anggota / Code ID</th>
                    <th className="py-2.5 px-3 font-semibold">Group Funneling</th>
                    <th className="py-2.5 px-3 font-semibold">Temuan Integritas</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredIntegrity.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Tidak ditemukan anggota Blacklist, duplikat Unique ID, atau kontak HP kosong.
                      </td>
                    </tr>
                  ) : (
                    filteredIntegrity.map((issue) => (
                      <tr key={issue.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {issue.memberName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {issue.codeId || '-'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          {issue.groupNames.length > 0 ? issue.groupNames.join(', ') : '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              issue.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{issue.reason}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {onNavigateToIdentitas && issue.identitasId ? (
                            <button
                              type="button"
                              onClick={() => onNavigateToIdentitas(issue.identitasId)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                            >
                              Buka Identitas
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'funneling' && funnelingTab === 'unfunnelled' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                    <th className="py-2.5 px-3 font-semibold">Donatur / Code ID</th>
                    <th className="py-2.5 px-3 font-semibold">Sumber</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Kontribusi</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUnfunnelled.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-5 px-3 text-center text-slate-500 dark:text-slate-400">
                        Seluruh donatur Paid &amp; Dharma Patron aktif sudah tergabung di Group Funneling.
                      </td>
                    </tr>
                  ) : (
                    filteredUnfunnelled.slice(0, 12).map((cand) => (
                      <tr key={cand.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {cand.nama}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {cand.codeId} · Target: {cand.targetGroupName}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          {cand.sourceLabel} ({cand.orderCount}x)
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {formatRp(cand.totalNominal)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {onCreateFunnelingPmCampaign ? (
                            <button
                              type="button"
                              onClick={() =>
                                onCreateFunnelingPmCampaign([
                                  {
                                    id: cand.identitasId || cand.id,
                                    nama: cand.nama,
                                    nomorHp: cand.nomorHp,
                                    codeId: cand.codeId,
                                    identitasId: cand.identitasId,
                                  },
                                ])
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-[11px] font-semibold text-[#008d91] dark:text-teal-400 cursor-pointer whitespace-nowrap"
                            >
                              Kirim PM
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
