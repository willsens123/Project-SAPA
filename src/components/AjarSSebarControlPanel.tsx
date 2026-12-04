import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  GraduationCap,
  Link2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { IdentitasItem } from '../identitasData';
import { ItemAjarEvent } from '../itemAjarData';
import { SalurProduct } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  MutasiItem,
  ProjectItem,
  VolunteerAJarItem,
  VolunteerSSebarItem,
} from '../types';
import {
  AJAR_SSEBAR_AUDIT_UPDATED_EVENT,
  AjarSSebarAuditDigest,
  buildAjarSSebarAuditDigest,
  executeOneClickAutoConnectAjarMutasi,
  executeOneClickCleanKepanitiaanDuplicates,
  executeOneClickCompleteHangingJobAdvances,
  executeOneClickResolveInactiveJobConflicts,
  executeOneClickSyncAjarPaidFromMutasi,
  executeOneClickSyncEventStatuses,
  executeOneClickSyncVolunteersWithIdentitas,
} from '../utils/ajarSSebarAuditHelper';
import { JOURNAL_AUDIT_UPDATED_EVENT } from '../utils/reconciliationJournalAuditHelper';

export type AjarSSebarControlMode =
  | 'event_ajar'
  | 'transaksi_ajar'
  | 'relawan_ajar'
  | 'relawan_ssebar'
  | 'job_advance_salur';

interface AjarSSebarControlPanelProps {
  mode: AjarSSebarControlMode;
  events?: ItemAjarEvent[];
  projects?: ProjectItem[];
  transaksiAjarList?: TransaksiAjarItem[];
  mutasiItems?: MutasiItem[];
  identitasList?: IdentitasItem[];
  salurItems?: SalurProduct[];
  volunteerAJarList?: VolunteerAJarItem[];
  volunteerSSebarList?: VolunteerSSebarItem[];
  currentActorName?: string;
  onEventsUpdated?: (updated: ItemAjarEvent[]) => void;
  onOpenKepanitiaanModal?: (evt: ItemAjarEvent) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onOpenSayPaidModal?: (tx: TransaksiAjarItem) => void;
  onOpenConnectMutasiModal?: (tx: TransaksiAjarItem) => void;
  onOpenInvoiceModal?: (tx: TransaksiAjarItem) => void;
  onOpenSertifikatModal?: (tx: TransaksiAjarItem) => void;
  onBulkSaveVolunteers?: (updated: VolunteerSSebarItem[]) => void;
  onSaveVolunteerItem?: (item: VolunteerSSebarItem) => void;
  onOpenVolunteerCvModal?: (item: VolunteerSSebarItem) => void;
  onOpenVolunteerEditModal?: (item: VolunteerSSebarItem) => void;
  onOpenBookAAjakListModal?: (product: SalurProduct) => void;
  onShowToast?: (msg: string) => void;
  onDataMutated?: () => void;
}

const formatRp = (val: number) => `Rp${Math.round(val).toLocaleString('id-ID')}`;

export const AjarSSebarControlPanel: React.FC<AjarSSebarControlPanelProps> = ({
  mode,
  events,
  projects = [],
  transaksiAjarList = [],
  mutasiItems = [],
  identitasList = [],
  salurItems = [],
  volunteerAJarList = [],
  volunteerSSebarList = [],
  currentActorName = 'Admin Operasional',
  onEventsUpdated,
  onOpenKepanitiaanModal,
  onUpdateTransaksiAjar,
  onUpdateMutasiItems,
  onOpenSayPaidModal,
  onOpenConnectMutasiModal,
  onOpenInvoiceModal,
  onOpenSertifikatModal,
  onBulkSaveVolunteers,
  onSaveVolunteerItem,
  onOpenVolunteerCvModal,
  onOpenVolunteerEditModal,
  onOpenBookAAjakListModal,
  onShowToast,
  onDataMutated,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [eventTab, setEventTab] = useState<'status' | 'kepanitiaan'>('status');
  const [txTab, setTxTab] = useState<'mutasi' | 'unpaid'>('mutasi');
  const [volTab, setVolTab] = useState<'all' | 'identitas' | 'cv_skill'>('all');
  const [jobTab, setJobTab] = useState<'hanging' | 'inactive' | 'incomplete'>('hanging');

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(AJAR_SSEBAR_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener(JOURNAL_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener('sapa_aajak_updated', bump);
    window.addEventListener('stok_salur_updated', bump);
    return () => {
      window.removeEventListener(AJAR_SSEBAR_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener(JOURNAL_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener('sapa_aajak_updated', bump);
      window.removeEventListener('stok_salur_updated', bump);
    };
  }, []);

  const digest: AjarSSebarAuditDigest = useMemo(
    () =>
      buildAjarSSebarAuditDigest({
        events,
        projects,
        transaksiAjarList,
        mutasiItems,
        identitasList,
        salurItems,
        volunteerAJarList,
        volunteerSSebarList,
      }),
    [
      events,
      projects,
      transaksiAjarList,
      mutasiItems,
      identitasList,
      salurItems,
      volunteerAJarList,
      volunteerSSebarList,
      syncTick,
    ]
  );

  // Auto-select most relevant subtab when data shifts
  useEffect(() => {
    if (mode === 'event_ajar') {
      if (digest.eventStatusDrifts.length > 0) setEventTab('status');
      else if (digest.kepanitiaanIssues.length > 0) setEventTab('kepanitiaan');
    } else if (mode === 'transaksi_ajar') {
      const mutasiRelated = digest.ajarTxIssues.filter(
        (i) => i.issueType === 'unlinked_mutasi' || i.issueType === 'paid_mismatch_no_saypaid'
      );
      if (mutasiRelated.length > 0) setTxTab('mutasi');
      else setTxTab('unpaid');
    } else if (mode === 'job_advance_salur') {
      if (digest.hangingJobAdvanceCount > 0) setJobTab('hanging');
      else if (digest.inactiveHelperActiveJobCount > 0) setJobTab('inactive');
      else if (digest.incompleteHelperCount > 0) setJobTab('incomplete');
    }
  }, [
    mode,
    digest.eventStatusDrifts.length,
    digest.kepanitiaanIssues.length,
    digest.ajarTxIssues.length,
    digest.hangingJobAdvanceCount,
    digest.inactiveHelperActiveJobCount,
    digest.incompleteHelperCount,
  ]);

  const activeIssueCount = useMemo(() => {
    if (mode === 'event_ajar') {
      return digest.eventStatusDrifts.length + digest.kepanitiaanIssues.length;
    }
    if (mode === 'transaksi_ajar') {
      return digest.ajarTxIssues.length;
    }
    if (mode === 'relawan_ajar') {
      return digest.volunteerAjarIssues.length;
    }
    if (mode === 'relawan_ssebar') {
      return digest.volunteerSSebarIssues.length;
    }
    return digest.jobAdvanceIssues.length;
  }, [mode, digest]);

  const panelMeta = useMemo(() => {
    if (mode === 'event_ajar') {
      return {
        title: 'Kendali Event & Kepanitiaan A-AJAR',
        subtitle:
          activeIssueCount > 0
            ? `${digest.eventStatusDrifts.length} status tidak selaras · ${digest.kepanitiaanIssues.length} struktur panitia perlu ditinjau`
            : 'Semua status Event A-AJAR & struktur kepanitiaan selaras dengan Proyek SAPA',
        icon: CalendarCheck2,
      };
    }
    if (mode === 'transaksi_ajar') {
      return {
        title: 'Audit Pembayaran & Kesiapan Peserta A-AJAR',
        subtitle:
          activeIssueCount > 0
            ? `${digest.ajarUnlinkedWithCandidateCount} mutasi siap dikonek · ${digest.ajarUnpaidCount} belum bayar · ${digest.ajarIncompleteContactCount} kontak peserta kosong`
            : 'Seluruh transaksi A-AJAR telah terverifikasi mutasi & siap untuk invoice / e-sertifikat',
        icon: GraduationCap,
      };
    }
    if (mode === 'relawan_ajar') {
      return {
        title: 'Kesehatan Database Relawan A-AJAK A-JAR',
        subtitle:
          activeIssueCount > 0
            ? `${activeIssueCount} profil relawan belum lengkap CV, kontak, skill, atau tautan Identitas`
            : 'Seluruh data relawan A-AJAR lengkap dan tertaut dengan master Identitas',
        icon: Users,
      };
    }
    if (mode === 'relawan_ssebar') {
      return {
        title: 'Kesehatan Database Relawan A-AJAK S-SEBAR',
        subtitle:
          activeIssueCount > 0
            ? `${activeIssueCount} profil relawan memiliki kelengkapan CV, kontak, skill, atau tautan Identitas tertunda`
            : 'Seluruh data relawan & matriks skill S-SEBAR lengkap dan sinkron',
        icon: UserCheck,
      };
    }
    return {
      title: 'Kendali Job Advance & Tim A-AJAK Item S-SEBAR',
      subtitle:
        activeIssueCount > 0
          ? `${digest.hangingJobAdvanceCount} tugas menggantung · ${digest.inactiveHelperActiveJobCount} relawan nonaktif memegang tugas · ${digest.incompleteHelperCount} baris belum lengkap`
          : 'Seluruh penugasan Job Advance di katalog Item S-SEBAR berjalan tertib tanpa hambatan',
      icon: Briefcase,
    };
  }, [mode, activeIssueCount, digest]);

  const HeaderIcon = panelMeta.icon;
  const q = searchQuery.trim().toLowerCase();

  // Mode-specific 1-click handlers
  const handleSyncEvents = () => {
    const res = executeOneClickSyncEventStatuses(
      digest.events,
      projects,
      onEventsUpdated,
      currentActorName
    );
    if (res.syncedCount > 0) {
      onShowToast?.(`${res.syncedCount} status Event A-AJAR disinkronkan.`);
      onDataMutated?.();
    } else {
      onShowToast?.('Seluruh status Event A-AJAR sudah selaras.');
    }
  };

  const handleCleanKepanitiaan = () => {
    const res = executeOneClickCleanKepanitiaanDuplicates(digest.events, currentActorName);
    if (res.cleanedEventsCount > 0) {
      onShowToast?.(
        `${res.removedDuplicateSlots} duplikasi slot panitia di ${res.cleanedEventsCount} event dirapikan.`
      );
      onDataMutated?.();
    } else {
      onShowToast?.('Tidak ada duplikasi ID pada node kepanitiaan.');
    }
  };

  const handleAutoConnectMutasiAjar = () => {
    const res = executeOneClickAutoConnectAjarMutasi(
      transaksiAjarList,
      mutasiItems,
      onUpdateMutasiItems,
      currentActorName
    );
    if (res.matchedCount > 0) {
      onShowToast?.(
        `${res.matchedCount} transaksi A-AJAR (${formatRp(res.matchedNominal)}) terhubung otomatis ke Mutasi Bank.`
      );
      onDataMutated?.();
    } else {
      onShowToast?.('Belum ada kandidat mutasi baru dengan kecocokan tinggi untuk A-AJAR.');
    }
  };

  const handleSyncPaidFromMutasiAjar = () => {
    const res = executeOneClickSyncAjarPaidFromMutasi(
      transaksiAjarList,
      mutasiItems,
      onUpdateTransaksiAjar,
      currentActorName
    );
    if (res.syncedCount > 0) {
      onShowToast?.(`${res.syncedCount} transaksi A-AJAR disinkronkan menjadi Paid + Say Paid.`);
      onDataMutated?.();
    } else {
      onShowToast?.('Tidak ada selisih status Paid terhadap mutasi terhubung.');
    }
  };

  const handleCompleteHangingJobs = () => {
    const res = executeOneClickCompleteHangingJobAdvances(
      digest.jobAdvanceIssues,
      salurItems,
      currentActorName
    );
    if (res.completedCount > 0) {
      onShowToast?.(
        `${res.completedCount} penugasan Job Advance S-SEBAR ditandai selesai hari ini.`
      );
      onDataMutated?.();
    } else {
      onShowToast?.('Tidak ada penugasan Job Advance menggantung.');
    }
  };

  const handleResolveInactiveConflicts = (
    resolveMode: 'reactivate_volunteers' | 'close_job_rows'
  ) => {
    const res = executeOneClickResolveInactiveJobConflicts(
      resolveMode,
      digest.jobAdvanceIssues,
      volunteerSSebarList,
      onBulkSaveVolunteers,
      salurItems,
      currentActorName
    );
    if (res.resolvedCount > 0) {
      onShowToast?.(
        resolveMode === 'reactivate_volunteers'
          ? `${res.resolvedCount} relawan diaktifkan kembali agar sinkron dengan tugas aktif.`
          : `${res.resolvedCount} penugasan milik relawan nonaktif telah ditutup.`
      );
      onDataMutated?.();
    }
  };

  const handleSyncVolunteersIdentitas = (scope: 'ajar' | 'ssebar') => {
    const list = scope === 'ajar' ? volunteerAJarList : volunteerSSebarList;
    const res = executeOneClickSyncVolunteersWithIdentitas(
      list,
      identitasList,
      scope,
      onBulkSaveVolunteers,
      currentActorName
    );
    if (res.syncedCount > 0) {
      onShowToast?.(
        `${res.syncedCount} profil relawan ${scope === 'ajar' ? 'A-JAR' : 'S-SEBAR'} ditautkan ke Identitas & kontak.`
      );
      onDataMutated?.();
    } else {
      onShowToast?.('Semua relawan yang cocok sudah tertaut ke Identitas & kontak.');
    }
  };

  // Filtered lists inside expanded view
  const filteredEventDrifts = useMemo(() => {
    if (!q) return digest.eventStatusDrifts;
    return digest.eventStatusDrifts.filter(
      (d) =>
        d.event.name.toLowerCase().includes(q) ||
        d.event.subtitle.toLowerCase().includes(q) ||
        d.reason.toLowerCase().includes(q)
    );
  }, [digest.eventStatusDrifts, q]);

  const filteredKepanitiaanIssues = useMemo(() => {
    if (!q) return digest.kepanitiaanIssues;
    return digest.kepanitiaanIssues.filter(
      (k) =>
        k.event.name.toLowerCase().includes(q) ||
        k.summary.toLowerCase().includes(q)
    );
  }, [digest.kepanitiaanIssues, q]);

  const filteredAjarTxIssues = useMemo(() => {
    const byTab = digest.ajarTxIssues.filter((i) =>
      txTab === 'mutasi'
        ? i.issueType === 'unlinked_mutasi' || i.issueType === 'paid_mismatch_no_saypaid'
        : i.issueType === 'unpaid_overdue' || i.issueType === 'incomplete_participant_contact'
    );
    if (!q) return byTab;
    return byTab.filter(
      (i) =>
        i.tx.orderNumber.toLowerCase().includes(q) ||
        i.tx.customerId.toLowerCase().includes(q) ||
        i.tx.eventName.toLowerCase().includes(q) ||
        i.reason.toLowerCase().includes(q)
    );
  }, [digest.ajarTxIssues, txTab, q]);

  const currentVolunteerIssues = useMemo(() => {
    const base =
      mode === 'relawan_ajar' ? digest.volunteerAjarIssues : digest.volunteerSSebarIssues;
    const byTab = base.filter((v) => {
      if (volTab === 'identitas') return v.unlinkedIdentitas || v.missingPhone || v.inactiveWhileHoldingJob;
      if (volTab === 'cv_skill') return v.missingCv || v.missingSkill;
      return true;
    });
    if (!q) return byTab;
    return byTab.filter(
      (v) =>
        v.volunteer.nama.toLowerCase().includes(q) ||
        v.volunteer.kode.toLowerCase().includes(q) ||
        v.summary.toLowerCase().includes(q)
    );
  }, [mode, digest.volunteerAjarIssues, digest.volunteerSSebarIssues, volTab, q]);

  const filteredJobIssues = useMemo(() => {
    const targetType =
      jobTab === 'hanging'
        ? 'hanging_assignment'
        : jobTab === 'inactive'
        ? 'inactive_volunteer_active_job'
        : 'incomplete_helper';
    const byTab = digest.jobAdvanceIssues.filter((j) => j.issueType === targetType);
    if (!q) return byTab;
    return byTab.filter(
      (j) =>
        j.itemTitle.toLowerCase().includes(q) ||
        j.helperDisplayName.toLowerCase().includes(q) ||
        (j.helper.jobAdvance || '').toLowerCase().includes(q)
    );
  }, [digest.jobAdvanceIssues, jobTab, q]);

  return (
    <section
      aria-label={panelMeta.title}
      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden mb-4"
    >
      {/* Header Bar */}
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              activeIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <HeaderIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 tracking-tight">
                {panelMeta.title}
              </h3>
              <span
                className={`font-mono tabular-nums text-[11px] font-bold px-2 py-0.5 rounded border ${
                  activeIssueCount > 0
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {activeIssueCount > 0 ? `${activeIssueCount} TEMUAN` : 'TERKENDALI'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              {panelMeta.subtitle}
            </p>
          </div>
        </div>

        {/* Mode-specific 1-click toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'event_ajar' && (
            <>
              {digest.eventStatusDrifts.length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncEvents}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sinkron Status Event ({digest.eventStatusDrifts.length})</span>
                </button>
              )}
              {digest.kepanitiaanDuplicateCleanableCount > 0 && (
                <button
                  type="button"
                  onClick={handleCleanKepanitiaan}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Bersih Duplikat Panitia ({digest.kepanitiaanDuplicateCleanableCount})</span>
                </button>
              )}
            </>
          )}

          {mode === 'transaksi_ajar' && (
            <>
              {digest.ajarUnlinkedWithCandidateCount > 0 && (
                <button
                  type="button"
                  onClick={handleAutoConnectMutasiAjar}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Auto-Konek Mutasi ({digest.ajarUnlinkedWithCandidateCount})</span>
                </button>
              )}
              {digest.ajarPaidReadyToSyncFromMutasiCount > 0 && (
                <button
                  type="button"
                  onClick={handleSyncPaidFromMutasiAjar}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Sinkron Paid ({digest.ajarPaidReadyToSyncFromMutasiCount})</span>
                </button>
              )}
            </>
          )}

          {(mode === 'relawan_ajar' || mode === 'relawan_ssebar') && (
            <button
              type="button"
              onClick={() =>
                handleSyncVolunteersIdentitas(mode === 'relawan_ajar' ? 'ajar' : 'ssebar')
              }
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sinkron Identitas &amp; Kontak</span>
            </button>
          )}

          {mode === 'job_advance_salur' && (
            <>
              {digest.hangingJobAdvanceCount > 0 && (
                <button
                  type="button"
                  onClick={handleCompleteHangingJobs}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tandai Selesai Batch ({digest.hangingJobAdvanceCount})</span>
                </button>
              )}
              {digest.inactiveHelperActiveJobCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleResolveInactiveConflicts('reactivate_volunteers')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Aktifkan Relawan ({digest.inactiveHelperActiveJobCount})</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{isExpanded ? 'Tutup Rincian' : 'Tinjau Rincian'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Summary KPI Strip (Always visible, flat 1px cells) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-700 border-b border-slate-200 dark:border-slate-700">
        {mode === 'event_ajar' && (
          <>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Status Event Drift</span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                {digest.eventStatusDrifts.length}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Kepanitiaan Perlu Tinjau</span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                {digest.kepanitiaanIssues.length}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Total Event Terpantau</span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                {digest.events.length}
              </span>
            </div>
          </>
        )}

        {mode === 'transaksi_ajar' && (
          <>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Mutasi Siap Auto-Konek</span>
              <span className="font-mono tabular-nums text-sm font-bold text-[#05828e] dark:text-teal-400">
                {digest.ajarUnlinkedWithCandidateCount}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Belum Bayar / Tertahan</span>
              <span className="font-mono tabular-nums text-sm font-bold text-amber-600 dark:text-amber-400">
                {digest.ajarUnpaidCount}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Kontak Invoice/Sertifikat Kosong</span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                {digest.ajarIncompleteContactCount}
              </span>
            </div>
          </>
        )}

        {(mode === 'relawan_ajar' || mode === 'relawan_ssebar') && (
          <>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Profil Bermasalah</span>
              <span className="font-mono tabular-nums text-sm font-bold text-amber-600 dark:text-amber-400">
                {activeIssueCount}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Belum Ada CV</span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                {(mode === 'relawan_ajar'
                  ? digest.volunteerAjarIssues
                  : digest.volunteerSSebarIssues
                ).filter((v) => v.missingCv).length}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Siap Sinkron Identitas</span>
              <span className="font-mono tabular-nums text-sm font-bold text-[#05828e] dark:text-teal-400">
                {(mode === 'relawan_ajar'
                  ? digest.volunteerAjarIssues
                  : digest.volunteerSSebarIssues
                ).filter((v) => v.unlinkedIdentitas && v.matchedIdentitas).length}
              </span>
            </div>
          </>
        )}

        {mode === 'job_advance_salur' && (
          <>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Job Advance Menggantung</span>
              <span className="font-mono tabular-nums text-sm font-bold text-amber-600 dark:text-amber-400">
                {digest.hangingJobAdvanceCount}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Relawan Nonaktif Pegang Tugas</span>
              <span className="font-mono tabular-nums text-sm font-bold text-rose-600 dark:text-rose-400">
                {digest.inactiveHelperActiveJobCount}
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Baris Helper Belum Lengkap</span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-100">
                {digest.incompleteHelperCount}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Expanded Detail Drawer */}
      {isExpanded && (
        <div className="p-4 space-y-3 bg-white dark:bg-slate-900">
          {/* Subtabs & search bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {mode === 'event_ajar' && (
                <>
                  <button
                    type="button"
                    onClick={() => setEventTab('status')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      eventTab === 'status'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Status Event ({digest.eventStatusDrifts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventTab('kepanitiaan')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      eventTab === 'kepanitiaan'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Struktur Kepanitiaan ({digest.kepanitiaanIssues.length})
                  </button>
                </>
              )}

              {mode === 'transaksi_ajar' && (
                <>
                  <button
                    type="button"
                    onClick={() => setTxTab('mutasi')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      txTab === 'mutasi'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Mutasi &amp; Paid (
                    {
                      digest.ajarTxIssues.filter(
                        (i) =>
                          i.issueType === 'unlinked_mutasi' ||
                          i.issueType === 'paid_mismatch_no_saypaid'
                      ).length
                    }
                    )
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxTab('unpaid')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      txTab === 'unpaid'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Unpaid &amp; Kontak Peserta (
                    {
                      digest.ajarTxIssues.filter(
                        (i) =>
                          i.issueType === 'unpaid_overdue' ||
                          i.issueType === 'incomplete_participant_contact'
                      ).length
                    }
                    )
                  </button>
                </>
              )}

              {(mode === 'relawan_ajar' || mode === 'relawan_ssebar') && (
                <>
                  <button
                    type="button"
                    onClick={() => setVolTab('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      volTab === 'all'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Semua Temuan
                  </button>
                  <button
                    type="button"
                    onClick={() => setVolTab('identitas')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      volTab === 'identitas'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Identitas &amp; Status
                  </button>
                  <button
                    type="button"
                    onClick={() => setVolTab('cv_skill')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      volTab === 'cv_skill'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    CV &amp; Matriks Skill
                  </button>
                </>
              )}

              {mode === 'job_advance_salur' && (
                <>
                  <button
                    type="button"
                    onClick={() => setJobTab('hanging')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      jobTab === 'hanging'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Tugas Menggantung ({digest.hangingJobAdvanceCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJobTab('inactive')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      jobTab === 'inactive'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Konflik Relawan Nonaktif ({digest.inactiveHelperActiveJobCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJobTab('incomplete')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      jobTab === 'incomplete'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Data Helper Kosong ({digest.incompleteHelperCount})
                  </button>
                </>
              )}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Saring temuan..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#05828e]"
              />
            </div>
          </div>

          {/* Detail rows */}
          <div className="divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
            {mode === 'event_ajar' &&
              eventTab === 'status' &&
              (filteredEventDrifts.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada perbedaan status antara Event A-AJAR dan Proyek SAPA.
                </div>
              ) : (
                filteredEventDrifts.map((item) => (
                  <div
                    key={item.event.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.event.name}
                        </span>
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded">
                          {item.currentStatus} &rarr; {item.expectedStatus}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.reason} · {item.event.tanggalRange}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSyncEvents}
                      className="px-2.5 py-1 rounded border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      Sinkronkan
                    </button>
                  </div>
                ))
              ))}

            {mode === 'event_ajar' &&
              eventTab === 'kepanitiaan' &&
              (filteredKepanitiaanIssues.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Struktur kepanitiaan seluruh event sudah bersih dan bebas duplikasi.
                </div>
              ) : (
                filteredKepanitiaanIssues.map((item) => (
                  <div
                    key={item.event.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.event.name}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            item.severity === 'kritis'
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {item.severity.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.summary}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.duplicateIdsInNodeCount > 0 && (
                        <button
                          type="button"
                          onClick={handleCleanKepanitiaan}
                          className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Rapikan Duplikat
                        </button>
                      )}
                      {onOpenKepanitiaanModal && (
                        <button
                          type="button"
                          onClick={() => onOpenKepanitiaanModal(item.event)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Atur Panitia
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ))}

            {mode === 'transaksi_ajar' &&
              (filteredAjarTxIssues.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada temuan pada tab ini.
                </div>
              ) : (
                filteredAjarTxIssues.map((item, idx) => (
                  <div
                    key={`${item.tx.id}-${item.issueType}-${idx}`}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#05828e] dark:text-teal-400">
                          {item.tx.orderNumber}
                        </span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {item.tx.customerId}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                          {item.tx.totalDana}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.tx.eventName} · {item.reason}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.issueType === 'unlinked_mutasi' &&
                        item.bestMutasiCandidate && (
                          <button
                            type="button"
                            onClick={handleAutoConnectMutasiAjar}
                            className="px-2.5 py-1 rounded bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Auto-Konek
                          </button>
                        )}
                      {item.issueType === 'unlinked_mutasi' &&
                        onOpenConnectMutasiModal && (
                          <button
                            type="button"
                            onClick={() => onOpenConnectMutasiModal(item.tx)}
                            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                          >
                            Pilih Mutasi
                          </button>
                        )}
                      {item.issueType === 'unpaid_overdue' && onOpenSayPaidModal && (
                        <button
                          type="button"
                          onClick={() => onOpenSayPaidModal(item.tx)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>Say Paid</span>
                        </button>
                      )}
                      {onOpenInvoiceModal && (
                        <button
                          type="button"
                          onClick={() => onOpenInvoiceModal(item.tx)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Invoice</span>
                        </button>
                      )}
                      {onOpenSertifikatModal && (
                        <button
                          type="button"
                          onClick={() => onOpenSertifikatModal(item.tx)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Award className="w-3 h-3" />
                          <span>Sertifikat</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ))}

            {(mode === 'relawan_ajar' || mode === 'relawan_ssebar') &&
              (currentVolunteerIssues.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Seluruh profil relawan pada filter ini sudah lengkap dan rapi.
                </div>
              ) : (
                currentVolunteerIssues.map((item) => (
                  <div
                    key={`${item.scope}-${item.volunteer.id}`}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#05828e] dark:text-teal-400">
                          {item.volunteer.kode}
                        </span>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.volunteer.nama}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.volunteer.status} · {item.volunteer.isAktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.summary}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.inactiveWhileHoldingJob && onSaveVolunteerItem && (
                        <button
                          type="button"
                          onClick={() => {
                            onSaveVolunteerItem({ ...item.volunteer, isAktif: true });
                            onShowToast?.(`${item.volunteer.nama} diaktifkan kembali.`);
                          }}
                          className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Aktifkan Relawan
                        </button>
                      )}
                      {item.missingCv && onOpenVolunteerCvModal && (
                        <button
                          type="button"
                          onClick={() => onOpenVolunteerCvModal(item.volunteer)}
                          className="px-2.5 py-1 rounded border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Isi Link CV
                        </button>
                      )}
                      {onOpenVolunteerEditModal && (
                        <button
                          type="button"
                          onClick={() => onOpenVolunteerEditModal(item.volunteer)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Lengkapi Profil
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ))}

            {mode === 'job_advance_salur' &&
              (filteredJobIssues.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada hambatan Job Advance pada kategori ini.
                </div>
              ) : (
                filteredJobIssues.map((item, idx) => (
                  <div
                    key={`${item.itemId}-${item.helper.id}-${idx}`}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.itemTitle}
                        </span>
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                          {item.helper.jobAdvance || 'Belum pilih job'} · {item.helperDisplayName}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.reason}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.issueType === 'hanging_assignment' && (
                        <button
                          type="button"
                          onClick={() => {
                            const res = executeOneClickCompleteHangingJobAdvances(
                              [item],
                              salurItems,
                              currentActorName
                            );
                            if (res.completedCount > 0) {
                              onShowToast?.(
                                `Tugas "${item.helper.jobAdvance}" pada ${item.itemTitle} ditandai selesai.`
                              );
                              onDataMutated?.();
                            }
                          }}
                          className="px-2.5 py-1 rounded bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Tandai Selesai
                        </button>
                      )}
                      {item.issueType === 'inactive_volunteer_active_job' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              executeOneClickResolveInactiveJobConflicts(
                                'reactivate_volunteers',
                                [item],
                                volunteerSSebarList,
                                onBulkSaveVolunteers,
                                salurItems,
                                currentActorName
                              )
                            }
                            className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Aktifkan Relawan
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              executeOneClickResolveInactiveJobConflicts(
                                'close_job_rows',
                                [item],
                                volunteerSSebarList,
                                onBulkSaveVolunteers,
                                salurItems,
                                currentActorName
                              )
                            }
                            className="px-2.5 py-1 rounded border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold cursor-pointer"
                          >
                            Lepas Tugas
                          </button>
                        </>
                      )}
                      {item.salurProduct && onOpenBookAAjakListModal && (
                        <button
                          type="button"
                          onClick={() => onOpenBookAAjakListModal(item.salurProduct!)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Lihat Tim A-AJAK
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ))}
          </div>

          {activeIssueCount > 0 && (
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <span className="inline-flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                <span>Setiap eksekusi 1-klik otomatis tercatat di Log Audit &amp; tersinkron lintas modul.</span>
              </span>
              <span className="font-mono tabular-nums">
                {activeIssueCount} total temuan
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
