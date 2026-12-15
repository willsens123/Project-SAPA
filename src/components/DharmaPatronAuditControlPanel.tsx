import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitMerge,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppView,
  DharmaPatronRutinItem,
  JenisPerubahanDharmaPatronItem,
  MutasiItem,
  OrganisasiItem,
} from '../types';
import { IdentitasItem } from '../identitasData';
import { DonasiOrder } from '../donasiData';
import { WhatsappBillingTone } from '../utils/patronWhatsappHelper';
import {
  DHARMA_PATRON_AUDIT_UPDATED_EVENT,
  buildDharmaPatronAuditDigest,
  executeOneClickHealBillingComplianceAndMaster,
  executeOneClickHealPatronContactsAndBlacklist,
  executeOneClickReconcilePatronMutasiAndDonasi,
  executeOneClickSyncPatronPiutangAndPemutihan,
} from '../utils/dharmaPatronAuditHelper';

export type DharmaPatronAuditPanelMode = 'rutin' | 'jenis_perubahan' | 'donasi';

type AuditTabKey = 'kontak_wa' | 'piutang_pemutihan' | 'rekonsiliasi' | 'wa_master';

interface DharmaPatronAuditControlPanelProps {
  mode: DharmaPatronAuditPanelMode;
  patrons: DharmaPatronRutinItem[];
  donasiOrders: DonasiOrder[];
  mutasiItems: MutasiItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  jenisPerubahanList?: JenisPerubahanDharmaPatronItem[];
  isPrivacyMasked?: boolean;
  currentActorName?: string;
  onUpdatePatrons?: (updated: DharmaPatronRutinItem[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdateJenisPerubahan?: (updated: JenisPerubahanDharmaPatronItem[]) => void;
  onLaunchWhatsappBilling?: (
    patrons: DharmaPatronRutinItem[],
    toneOverride?: Record<string, WhatsappBillingTone>
  ) => void;
  onEditPatron?: (patron: DharmaPatronRutinItem) => void;
  onEditDonasiPatron?: (patron: DharmaPatronRutinItem) => void;
  onOpenSummaryPatron?: (patron: DharmaPatronRutinItem) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: DharmaPatronAuditPanelMode): AuditTabKey {
  switch (mode) {
    case 'rutin':
      return 'piutang_pemutihan';
    case 'jenis_perubahan':
      return 'wa_master';
    case 'donasi':
      return 'rekonsiliasi';
  }
}

function getModeHeading(mode: DharmaPatronAuditPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'rutin':
      return {
        title: 'Audit Integritas Dharma Patron, Kontak WA & Sinkronisasi Piutang',
        subtitle:
          'Deteksi dini nomor HP kosong/format WA, entitas blacklist aktif, selisih piutang realtime, pemutihan & mutasi CR',
      };
    case 'jenis_perubahan':
      return {
        title: 'Kendali Master Jenis Perubahan Donasi & Sinkronisasi Komitmen',
        subtitle:
          'Validasi kelengkapan jenis perubahan komitmen, status berhenti/pemutihan patron, dan kepatuhan riwayat tagihan',
      };
    case 'donasi':
      return {
        title: 'Audit Rekonsiliasi Transaksi D-DONASI Patron & Mutasi Bank CR',
        subtitle:
          'Pencocokan mutasi bank masuk ke komitmen Dharma Patron, kelengkapan COA 49997, dan pelimpahan jasa',
      };
  }
}

function formatRp(val: number, masked?: boolean): string {
  if (masked) return '••••••••';
  return `Rp${Math.abs(Math.round(val || 0)).toLocaleString('id-ID')}`;
}

export const DharmaPatronAuditControlPanel: React.FC<
  DharmaPatronAuditControlPanelProps
> = ({
  mode,
  patrons,
  donasiOrders,
  mutasiItems,
  identitasList = [],
  organisasiList = [],
  jenisPerubahanList = [],
  isPrivacyMasked = false,
  currentActorName = 'Tim Dharma Patron YPPLN',
  onUpdatePatrons,
  onUpdateDonasiOrders,
  onUpdateMutasiItems,
  onUpdateJenisPerubahan,
  onLaunchWhatsappBilling,
  onEditPatron,
  onEditDonasiPatron,
  onOpenSummaryPatron,
  onNavigateView,
  onShowToast,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(
    mode === 'jenis_perubahan'
  );
  const [activeTab, setActiveTab] = useState<AuditTabKey>(() =>
    getDefaultTab(mode)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    const handleSync = () => setSyncTick((t) => t + 1);
    window.addEventListener(DHARMA_PATRON_AUDIT_UPDATED_EVENT, handleSync);
    return () => {
      window.removeEventListener(DHARMA_PATRON_AUDIT_UPDATED_EVENT, handleSync);
    };
  }, []);

  const digest = useMemo(() => {
    void syncTick;
    return buildDharmaPatronAuditDigest({
      patrons,
      donasiOrders,
      mutasiItems,
      identitasList,
      organisasiList,
      jenisPerubahanList,
    });
  }, [
    patrons,
    donasiOrders,
    mutasiItems,
    identitasList,
    organisasiList,
    jenisPerubahanList,
    syncTick,
  ]);

  const heading = getModeHeading(mode);

  const patronById = useMemo(() => {
    const map = new Map<string, DharmaPatronRutinItem>();
    patrons.forEach((p) => map.set(p.id, p));
    return map;
  }, [patrons]);

  const q = searchQuery.trim().toLowerCase();

  const filteredContact = useMemo(
    () =>
      digest.contactIssues.filter(
        (i) =>
          !q ||
          i.title.toLowerCase().includes(q) ||
          i.reason.toLowerCase().includes(q) ||
          i.noDonatur.toLowerCase().includes(q)
      ),
    [digest.contactIssues, q]
  );

  const filteredPiutang = useMemo(
    () =>
      digest.piutangIssues.filter(
        (i) =>
          !q ||
          i.title.toLowerCase().includes(q) ||
          i.reason.toLowerCase().includes(q) ||
          i.noDonatur.toLowerCase().includes(q)
      ),
    [digest.piutangIssues, q]
  );

  const filteredReconcile = useMemo(
    () =>
      digest.reconciliationIssues.filter(
        (i) =>
          !q ||
          i.title.toLowerCase().includes(q) ||
          i.reason.toLowerCase().includes(q)
      ),
    [digest.reconciliationIssues, q]
  );

  const filteredWaMaster = useMemo(
    () =>
      digest.billingComplianceIssues.filter(
        (i) =>
          !q ||
          i.title.toLowerCase().includes(q) ||
          i.reason.toLowerCase().includes(q) ||
          (i.noDonatur || '').toLowerCase().includes(q)
      ),
    [digest.billingComplianceIssues, q]
  );

  const handleHealAll = () => {
    let totalFixed = 0;
    if (digest.contactIssues.some((i) => i.canAutoFix) && onUpdatePatrons) {
      const r1 = executeOneClickHealPatronContactsAndBlacklist({
        issues: digest.contactIssues,
        patrons,
        onUpdatePatrons,
        actorName: currentActorName,
      });
      totalFixed +=
        r1.phoneFilledCount +
        r1.phoneNormalizedCount +
        r1.blacklistSecuredCount +
        r1.metadataFixedCount;
    }
    if (digest.piutangIssues.some((i) => i.canAutoFix) && onUpdatePatrons) {
      const r2 = executeOneClickSyncPatronPiutangAndPemutihan({
        issues: digest.piutangIssues,
        patrons,
        donasiOrders,
        mutasiItems,
        onUpdatePatrons,
        actorName: currentActorName,
      });
      totalFixed +=
        r2.piutangSyncedCount +
        r2.pemutihanFixedCount +
        r2.berhentiLockedCount +
        r2.metadataFixedCount;
    }
    if (digest.reconciliationIssues.some((i) => i.canAutoFix)) {
      const r3 = executeOneClickReconcilePatronMutasiAndDonasi({
        issues: digest.reconciliationIssues,
        patrons,
        donasiOrders,
        mutasiItems,
        onUpdatePatrons,
        onUpdateDonasiOrders,
        onUpdateMutasiItems,
        actorName: currentActorName,
      });
      totalFixed +=
        r3.mutasiMatchedCount +
        r3.coaFixedCount +
        r3.badgeSyncedCount +
        r3.pelimpahanSyncedCount;
    }
    if (digest.billingComplianceIssues.some((i) => i.canAutoFix)) {
      const r4 = executeOneClickHealBillingComplianceAndMaster({
        issues: digest.billingComplianceIssues,
        patrons,
        jenisPerubahanList,
        onUpdatePatrons,
        onUpdateJenisPerubahan,
        actorName: currentActorName,
      });
      totalFixed +=
        r4.waHistorySyncedCount +
        r4.promiseEscalatedCount +
        r4.masterSeededCount;
    }
    onShowToast?.(
      totalFixed > 0
        ? `${totalFixed} pembaruan audit Dharma Patron berhasil diterapkan.`
        : 'Seluruh item yang dapat diperbaiki otomatis sudah bersih.'
    );
  };

  const handleHealActiveTab = () => {
    if (activeTab === 'kontak_wa') {
      const r = executeOneClickHealPatronContactsAndBlacklist({
        issues: digest.contactIssues,
        patrons,
        onUpdatePatrons,
        actorName: currentActorName,
      });
      onShowToast?.(
        `Kontak & Blacklist: ${r.phoneFilledCount} HP ditarik, ${r.phoneNormalizedCount} dinormalisasi, ${r.blacklistSecuredCount} diamankan, ${r.metadataFixedCount} atribut lengkap.`
      );
    } else if (activeTab === 'piutang_pemutihan') {
      const r = executeOneClickSyncPatronPiutangAndPemutihan({
        issues: digest.piutangIssues,
        patrons,
        donasiOrders,
        mutasiItems,
        onUpdatePatrons,
        actorName: currentActorName,
      });
      onShowToast?.(
        `Piutang & Pemutihan: ${r.piutangSyncedCount} piutang disinkronkan, ${r.pemutihanFixedCount} pemutihan, ${r.berhentiLockedCount} status berhenti dikunci.`
      );
    } else if (activeTab === 'rekonsiliasi') {
      const r = executeOneClickReconcilePatronMutasiAndDonasi({
        issues: digest.reconciliationIssues,
        patrons,
        donasiOrders,
        mutasiItems,
        onUpdatePatrons,
        onUpdateDonasiOrders,
        onUpdateMutasiItems,
        actorName: currentActorName,
      });
      onShowToast?.(
        `Rekonsiliasi D-DONASI & Mutasi: ${r.mutasiMatchedCount} mutasi CR dicatat, ${r.coaFixedCount} COA 49997, ${r.badgeSyncedCount} status lunas, ${r.pelimpahanSyncedCount} pelimpahan jasa.`
      );
    } else {
      const r = executeOneClickHealBillingComplianceAndMaster({
        issues: digest.billingComplianceIssues,
        patrons,
        jenisPerubahanList,
        onUpdatePatrons,
        onUpdateJenisPerubahan,
        actorName: currentActorName,
      });
      onShowToast?.(
        `Kepatuhan WA & Master: ${r.waHistorySyncedCount} riwayat WA sinkron, ${r.promiseEscalatedCount} janji bayar dieskalasi, ${r.masterSeededCount} master perubahan ditambahkan.`
      );
    }
  };

  const tabFixableCount =
    activeTab === 'kontak_wa'
      ? digest.contactIssues.filter((i) => i.canAutoFix).length
      : activeTab === 'piutang_pemutihan'
      ? digest.piutangIssues.filter((i) => i.canAutoFix).length
      : activeTab === 'rekonsiliasi'
      ? digest.reconciliationIssues.filter((i) => i.canAutoFix).length
      : digest.billingComplianceIssues.filter((i) => i.canAutoFix).length;

  const renderSeverityLabel = (sev: 'kritis' | 'peringatan' | 'info') => {
    if (sev === 'kritis') {
      return (
        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
          Kritis
        </span>
      );
    }
    if (sev === 'peringatan') {
      return (
        <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
          Peringatan
        </span>
      );
    }
    return (
      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
        Info
      </span>
    );
  };

  return (
    <section
      aria-label="Kendali Audit Dharma Patron Rutin, Penagihan WA dan Piutang"
      className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden mb-4"
    >
      {/* Compact Header Bar */}
      <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                {heading.title}
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                <strong
                  className={
                    digest.pillar1IssueCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {digest.pillar1IssueCount} kontak &amp; blacklist
                </strong>
                <span aria-hidden="true">·</span>
                <strong
                  className={
                    digest.pillar2IssueCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {digest.pillar2IssueCount} piutang &amp; pemutihan
                </strong>
                <span aria-hidden="true">·</span>
                <strong
                  className={
                    digest.pillar3IssueCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {digest.pillar3IssueCount} rekonsiliasi D-DONASI
                </strong>
                <span aria-hidden="true">·</span>
                <strong
                  className={
                    digest.pillar4IssueCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {digest.pillar4IssueCount} WA &amp; master
                </strong>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {heading.subtitle}
            </p>
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={handleHealAll}
              className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                Perbaiki Semua ({digest.autoFixableCount})
              </span>
            </button>
          )}

          {onNavigateView && mode !== 'rutin' && (
            <button
              type="button"
              onClick={() => onNavigateView('listDharmaPatronRutin')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>List Patron</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          {onNavigateView && mode !== 'jenis_perubahan' && (
            <button
              type="button"
              onClick={() => onNavigateView('jenisPerubahanDharmaPatron')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Jenis Perubahan</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Ringkas' : 'Rincian Audit'}</span>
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
          {/* 4-Metric Summary Band */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('kontak_wa')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'kontak_wa'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Kesiapan Kontak WA</span>
                <Phone className="w-4 h-4 text-[#05828e] dark:text-teal-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {digest.waContactReadinessPct}% siap
                </span>
                <span className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {digest.pillar1IssueCount} temuan
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Normalisasi nomor HP, identitas &amp; blacklist
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('piutang_pemutihan')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'piutang_pemutihan'
                  ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Selisih Piutang &amp; Pemutihan</span>
                <Wallet className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  {formatRp(digest.totalPiutangDriftNominal, isPrivacyMasked)}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {digest.pillar2IssueCount} item
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Drift saldo tersimpan, pemutihan &amp; berhenti
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('rekonsiliasi')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'rekonsiliasi'
                  ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Mutasi CR ↔ D-DONASI</span>
                <GitMerge className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRp(digest.totalUnreconciledMutasiNominal, isPrivacyMasked)}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {digest.pillar3IssueCount} temuan
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Mutasi cocok, COA 49997 &amp; pelimpahan jasa
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('wa_master')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'wa_master'
                  ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Kepatuhan WA &amp; Master</span>
                <MessageCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {digest.overduePromiseCount} lewat janji
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {digest.overdueUnbilledCount} blm ditagih
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Tenggat transfer, riwayat WA &amp; master perubahan
              </div>
            </button>
          </div>

          {/* Segmented Tabs + Search + Per-Tab 1-Click Heal */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('kontak_wa')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                  activeTab === 'kontak_wa'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Kontak &amp; Blacklist ({digest.pillar1IssueCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('piutang_pemutihan')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                  activeTab === 'piutang_pemutihan'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Piutang &amp; Pemutihan ({digest.pillar2IssueCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rekonsiliasi')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                  activeTab === 'rekonsiliasi'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Mutasi CR &amp; D-DONASI ({digest.pillar3IssueCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('wa_master')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                  activeTab === 'wa_master'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                WA &amp; Master Perubahan ({digest.pillar4IssueCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, ID donatur, atau temuan..."
                  className="pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:border-[#05828e] w-56"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {tabFixableCount > 0 && (
                <button
                  type="button"
                  onClick={handleHealActiveTab}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span className="font-mono tabular-nums">
                    Perbaiki Tab Ini ({tabFixableCount})
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Tab Issue List */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[320px] overflow-y-auto">
            {activeTab === 'kontak_wa' && (
              <>
                {filteredContact.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Seluruh kontak WhatsApp, tautan identitas &amp; proteksi blacklist sudah bersih
                    </p>
                  </div>
                ) : (
                  filteredContact.map((iss) => {
                    const patron = patronById.get(iss.patronId);
                    return (
                      <div
                        key={iss.id}
                        className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {renderSeverityLabel(iss.severity)}
                            <span className="font-mono text-xs font-semibold text-[#05828e] dark:text-teal-400">
                              {iss.noDonatur || '-'}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {iss.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {iss.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {iss.canAutoFix && onUpdatePatrons && (
                            <button
                              type="button"
                              onClick={() => {
                                executeOneClickHealPatronContactsAndBlacklist({
                                  issues: [iss],
                                  patrons,
                                  onUpdatePatrons,
                                  actorName: currentActorName,
                                });
                                onShowToast?.(`Kontak ${iss.namaDonatur} diperbaiki 1-klik.`);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              Perbaiki 1-Klik
                            </button>
                          )}
                          {patron && onEditPatron && (
                            <button
                              type="button"
                              onClick={() => onEditPatron(patron)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                            >
                              Ubah Profil
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}

            {activeTab === 'piutang_pemutihan' && (
              <>
                {filteredPiutang.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Seluruh saldo piutang tersimpan, periode pemutihan &amp; status berhenti sudah sinkron
                    </p>
                  </div>
                ) : (
                  filteredPiutang.map((iss) => {
                    const patron = patronById.get(iss.patronId);
                    return (
                      <div
                        key={iss.id}
                        className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {renderSeverityLabel(iss.severity)}
                            <span className="font-mono text-xs font-semibold text-[#05828e] dark:text-teal-400">
                              {iss.noDonatur || '-'}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {iss.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {iss.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {iss.canAutoFix && onUpdatePatrons && (
                            <button
                              type="button"
                              onClick={() => {
                                executeOneClickSyncPatronPiutangAndPemutihan({
                                  issues: [iss],
                                  patrons,
                                  donasiOrders,
                                  mutasiItems,
                                  onUpdatePatrons,
                                  actorName: currentActorName,
                                });
                                onShowToast?.(`Piutang ${iss.namaDonatur} disinkronkan 1-klik.`);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              Sinkron 1-Klik
                            </button>
                          )}
                          {patron && onEditDonasiPatron && (
                            <button
                              type="button"
                              onClick={() => onEditDonasiPatron(patron)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                            >
                              Edit Donasi
                            </button>
                          )}
                          {patron && onOpenSummaryPatron && (
                            <button
                              type="button"
                              onClick={() => onOpenSummaryPatron(patron)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                            >
                              Summary
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}

            {activeTab === 'rekonsiliasi' && (
              <>
                {filteredReconcile.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Seluruh transaksi D-DONASI Patron, mutasi CR &amp; pelimpahan jasa sudah selaras
                    </p>
                  </div>
                ) : (
                  filteredReconcile.map((iss) => (
                    <div
                      key={iss.id}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {renderSeverityLabel(iss.severity)}
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {iss.title}
                          </span>
                          {iss.amount > 0 && (
                            <span className="text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatRp(iss.amount, isPrivacyMasked)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {iss.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => {
                              executeOneClickReconcilePatronMutasiAndDonasi({
                                issues: [iss],
                                patrons,
                                donasiOrders,
                                mutasiItems,
                                onUpdatePatrons,
                                onUpdateDonasiOrders,
                                onUpdateMutasiItems,
                                actorName: currentActorName,
                              });
                              onShowToast?.('Rekonsiliasi D-DONASI & Mutasi CR berhasil diterapkan.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Rekonsiliasi 1-Klik
                          </button>
                        )}
                        {onNavigateView && mode !== 'donasi' && (
                          <button
                            type="button"
                            onClick={() => onNavigateView('transaksiDonasi')}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                          >
                            Buka D-DONASI
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'wa_master' && (
              <>
                {filteredWaMaster.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Kepatuhan penagihan WA, janji bayar &amp; master jenis perubahan dalam kondisi lengkap
                    </p>
                  </div>
                ) : (
                  filteredWaMaster.map((iss) => {
                    const patron = iss.patronId
                      ? patronById.get(iss.patronId)
                      : undefined;
                    return (
                      <div
                        key={iss.id}
                        className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {renderSeverityLabel(iss.severity)}
                            {iss.noDonatur && (
                              <span className="font-mono text-xs font-semibold text-[#05828e] dark:text-teal-400">
                                {iss.noDonatur}
                              </span>
                            )}
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {iss.title}
                            </span>
                            {iss.amount > 0 && (
                              <span className="text-xs font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                {formatRp(iss.amount, isPrivacyMasked)}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {iss.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {iss.canAutoFix && (
                            <button
                              type="button"
                              onClick={() => {
                                executeOneClickHealBillingComplianceAndMaster({
                                  issues: [iss],
                                  patrons,
                                  jenisPerubahanList,
                                  onUpdatePatrons,
                                  onUpdateJenisPerubahan,
                                  actorName: currentActorName,
                                });
                                onShowToast?.('Perbaikan kepatuhan & master berhasil diterapkan.');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                            >
                              Perbaiki 1-Klik
                            </button>
                          )}
                          {patron && onLaunchWhatsappBilling && (
                            <button
                              type="button"
                              onClick={() =>
                                onLaunchWhatsappBilling(
                                  [patron],
                                  iss.recommendedTone
                                    ? { [patron.id]: iss.recommendedTone }
                                    : undefined
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Tagih WA</span>
                            </button>
                          )}
                          {!patron && onNavigateView && mode !== 'jenis_perubahan' && (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigateView('jenisPerubahanDharmaPatron')
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                            >
                              Master Perubahan
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
