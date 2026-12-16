import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Mic,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { IdentitasItem } from '../identitasData';
import { ItemAjarEvent } from '../itemAjarData';
import { JenisAcaraItemAjarItem } from '../jenisAcaraAjarData';
import { PengisiAcaraItemAjarItem } from '../pengisiAcaraAjarData';
import { PosPemasukanGroup } from '../posPemasukanData';
import { PosPemasukanSubJenisMapping } from '../posPemasukanSubJenisData';
import { SubJenisItemAjarItem } from '../subJenisAjarData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { AppView, KaryawanItem, ProjectItem, VolunteerAJarItem } from '../types';
import {
  AJAR_MASTER_GOVERNANCE_UPDATED_EVENT,
  AjarMasterGovernanceIssue,
  AjarMasterPillar,
  buildAjarMasterGovernanceDigest,
  executeOneClickHealItemAjarCatalog,
  executeOneClickHealKepanitiaanAndParticipantLinks,
  executeOneClickHealPengisiAcaraMaster,
  executeOneClickHealSubJenisAndJenisAcara,
} from '../utils/ajarMasterGovernanceAuditHelper';
import { AJAR_SSEBAR_AUDIT_UPDATED_EVENT } from '../utils/ajarSSebarAuditHelper';

export type AjarMasterPanelMode =
  | 'sub_jenis'
  | 'jenis_acara'
  | 'pengisi_acara'
  | 'item_ajar';

interface AjarMasterGovernancePanelProps {
  mode: AjarMasterPanelMode;
  subJenisAjarList?: SubJenisItemAjarItem[];
  jenisAcaraAjarList?: JenisAcaraItemAjarItem[];
  pengisiAcaraAjarList?: PengisiAcaraItemAjarItem[];
  events?: ItemAjarEvent[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  transaksiAjarList?: TransaksiAjarItem[];
  identitasList?: IdentitasItem[];
  karyawanList?: KaryawanItem[];
  volunteerAJarList?: VolunteerAJarItem[];
  projects?: ProjectItem[];
  currentActorName?: string;
  onUpdateSubJenisAjarList?: (updated: SubJenisItemAjarItem[]) => void;
  onUpdateJenisAcaraAjarList?: (updated: JenisAcaraItemAjarItem[]) => void;
  onUpdatePengisiAcaraAjarList?: (updated: PengisiAcaraItemAjarItem[]) => void;
  onEventsUpdated?: (updated: ItemAjarEvent[]) => void;
  onUpdatePosPemasukanSubJenisList?: (
    updated: PosPemasukanSubJenisMapping[]
  ) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const MODE_META: Record<
  AjarMasterPanelMode,
  {
    title: string;
    subtitle: string;
    defaultPillar: AjarMasterPillar | 'all';
  }
> = {
  sub_jenis: {
    title: 'Kendali Master Sub-Jenis & Pemetaan Pos A-AJAR',
    subtitle:
      'Audit kode sub-jenis, keselarasan Pos Pemasukan per Sub-Jenis, serta sinkronisasi terhadap katalog acara aktif.',
    defaultPillar: 'sub_jenis_jenis_acara',
  },
  jenis_acara: {
    title: 'Kendali Master Jenis Acara & Kategori A-AJAR',
    subtitle:
      'Deteksi dini kode placeholder (?), Pos Pemasukan belum terpetakan, duplikasi, dan kategori acara yang belum terdaftar.',
    defaultPillar: 'sub_jenis_jenis_acara',
  },
  pengisi_acara: {
    title: 'Kendali Master Pengisi Acara & Kesiapan Narasumber',
    subtitle:
      'Pantau kelengkapan peran narasumber, moderator, dan fasilitator Dharma beserta kesiapan relawan A-AJAR.',
    defaultPillar: 'pengisi_acara',
  },
  item_ajar: {
    title: 'Kendali Katalog Item Ajar, Kurikulum & Kepanitiaan',
    subtitle:
      'Validasi variabel sesi, referensi tahun acara, deskripsi paket peserta, serta penyeimbangan jabatan kepanitiaan.',
    defaultPillar: 'all',
  },
};

const PILLAR_LABELS: Record<AjarMasterPillar, string> = {
  sub_jenis_jenis_acara: 'Sub-Jenis & Jenis',
  item_ajar_catalog: 'Katalog & Kurikulum',
  pengisi_acara: 'Pengisi Acara',
  kepanitiaan_peserta: 'Kepanitiaan & Peserta',
};

export const AjarMasterGovernancePanel: React.FC<
  AjarMasterGovernancePanelProps
> = ({
  mode,
  subJenisAjarList,
  jenisAcaraAjarList,
  pengisiAcaraAjarList,
  events,
  posPemasukanList,
  posPemasukanSubJenisList,
  transaksiAjarList,
  identitasList,
  karyawanList,
  volunteerAJarList,
  projects,
  currentActorName = 'Admin Master A-AJAR',
  onUpdateSubJenisAjarList,
  onUpdateJenisAcaraAjarList,
  onUpdatePengisiAcaraAjarList,
  onEventsUpdated,
  onUpdatePosPemasukanSubJenisList,
  onUpdateTransaksiAjar,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activePillar, setActivePillar] = useState<AjarMasterPillar | 'all'>(
    MODE_META[mode].defaultPillar
  );

  useEffect(() => {
    setActivePillar(MODE_META[mode].defaultPillar);
  }, [mode]);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(AJAR_MASTER_GOVERNANCE_UPDATED_EVENT, bump);
    window.addEventListener(AJAR_SSEBAR_AUDIT_UPDATED_EVENT, bump);
    return () => {
      window.removeEventListener(AJAR_MASTER_GOVERNANCE_UPDATED_EVENT, bump);
      window.removeEventListener(AJAR_SSEBAR_AUDIT_UPDATED_EVENT, bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildAjarMasterGovernanceDigest({
        subJenisAjarList,
        jenisAcaraAjarList,
        pengisiAcaraAjarList,
        events,
        posPemasukanList,
        posPemasukanSubJenisList,
        transaksiAjarList,
        identitasList,
        karyawanList,
        volunteerAJarList,
        projects,
      }),
    [
      subJenisAjarList,
      jenisAcaraAjarList,
      pengisiAcaraAjarList,
      events,
      posPemasukanList,
      posPemasukanSubJenisList,
      transaksiAjarList,
      identitasList,
      karyawanList,
      volunteerAJarList,
      projects,
      syncTick,
    ]
  );

  const visibleIssues = useMemo(() => {
    let base: AjarMasterGovernanceIssue[];
    if (activePillar === 'sub_jenis_jenis_acara') {
      base = digest.subJenisJenisAcaraIssues;
    } else if (activePillar === 'item_ajar_catalog') {
      base = digest.itemAjarCatalogIssues;
    } else if (activePillar === 'pengisi_acara') {
      base = digest.pengisiAcaraIssues;
    } else if (activePillar === 'kepanitiaan_peserta') {
      base = digest.kepanitiaanPesertaIssues;
    } else {
      base = digest.allIssues;
    }

    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.targetLabel.toLowerCase().includes(q)
    );
  }, [digest, activePillar, searchQuery]);

  const modeScopedCount = useMemo(() => {
    if (mode === 'sub_jenis' || mode === 'jenis_acara') {
      return digest.subJenisJenisAcaraIssues.length;
    }
    if (mode === 'pengisi_acara') {
      return digest.pengisiAcaraIssues.length;
    }
    return (
      digest.itemAjarCatalogIssues.length + digest.kepanitiaanPesertaIssues.length
    );
  }, [digest, mode]);

  const handleHealSubJenisAndJenis = () => {
    const r = executeOneClickHealSubJenisAndJenisAcara({
      subJenisAjarList: subJenisAjarList || [],
      jenisAcaraAjarList: jenisAcaraAjarList || [],
      events,
      posPemasukanList,
      posPemasukanSubJenisList,
      onUpdateSubJenisAjarList,
      onUpdateJenisAcaraAjarList,
      onUpdatePosPemasukanSubJenisList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Sub-Jenis & Jenis Acara dirapikan: ${r.subJenisPosMapped} pos sub-jenis, ${r.jenisAcaraFixed} kode/pos jenis acara, ${r.jenisAcaraAdded} kategori baru, ${r.posMappingsSynced} mapping Pos.`
    );
  };

  const handleHealCatalog = () => {
    const r = executeOneClickHealItemAjarCatalog({
      events,
      subJenisAjarList,
      projects,
      onEventsUpdated,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Katalog Item Ajar dirapikan: ${r.legacyVariablesFixed} tahun variabel, ${r.curriculumVarsFilled} kurikulum, ${r.metadataLinked} tautan divisi/proyek, ${r.childDescriptionsEnriched} deskripsi sub-item.`
    );
  };

  const handleHealPengisi = () => {
    const r = executeOneClickHealPengisiAcaraMaster({
      pengisiAcaraAjarList: pengisiAcaraAjarList || [],
      onUpdatePengisiAcaraAjarList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Master Pengisi Acara dirapikan: ${r.descriptionsFilled} keterangan diisi, ${r.duplicatesMerged} duplikat, ${r.coreRolesAdded} peran inti ditambahkan.`
    );
  };

  const handleHealKepanitiaan = () => {
    const r = executeOneClickHealKepanitiaanAndParticipantLinks({
      events,
      identitasList,
      volunteerAJarList,
      transaksiAjarList,
      onUpdateTransaksiAjar,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Kepanitiaan & Peserta diselaraskan: ${r.eventsRebalanced} acara diseimbangkan, ${r.rolesRedistributed} peran didistribusi, ${r.coreDivisionsAdded} divisi inti, ${r.transaksiAligned} transaksi.`
    );
  };

  const meta = MODE_META[mode];

  return (
    <div className="mb-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
      {/* Header Strip */}
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              modeScopedCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {mode === 'pengisi_acara' ? (
              <Mic className="w-5 h-5" />
            ) : mode === 'item_ajar' ? (
              <BookOpen className="w-5 h-5" />
            ) : (
              <Layers className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
              {meta.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {meta.subtitle}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono tabular-nums font-semibold">
                {digest.subJenisJenisAcaraIssues.length} Sub-Jenis &amp; Jenis
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.itemAjarCatalogIssues.length} Katalog Item Ajar
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.pengisiAcaraIssues.length} Pengisi Acara
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.kepanitiaanPesertaIssues.length} Kepanitiaan &amp; Transaksi
              </span>
              {digest.criticalCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {digest.criticalCount} kritis
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 1-Click Action Buttons + Expand Toggle */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(mode === 'sub_jenis' || mode === 'jenis_acara' || mode === 'item_ajar') &&
            digest.subJenisJenisAcaraIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealSubJenisAndJenis}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  Rapikan Sub-Jenis &amp; Jenis (
                  {digest.subJenisJenisAcaraIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          {mode === 'item_ajar' &&
            digest.itemAjarCatalogIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealCatalog}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  Lengkapi Katalog (
                  {digest.itemAjarCatalogIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          {(mode === 'pengisi_acara' || mode === 'item_ajar') &&
            digest.pengisiAcaraIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealPengisi}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>
                  Standarisasi Pengisi (
                  {digest.pengisiAcaraIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          {mode === 'item_ajar' &&
            digest.kepanitiaanPesertaIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealKepanitiaan}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  Seimbangkan Panitia (
                  {digest.kepanitiaanPesertaIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Rincian' : `Lihat Rincian (${digest.totalIssueCount})`}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Issue Workbench */}
      {isExpanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-5 py-4 bg-slate-50/60 dark:bg-slate-950/40 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Segmented Pillar Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActivePillar('all')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activePillar === 'all'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Semua ({digest.totalIssueCount})
              </button>
              <button
                type="button"
                onClick={() => setActivePillar('sub_jenis_jenis_acara')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activePillar === 'sub_jenis_jenis_acara'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Sub-Jenis &amp; Jenis ({digest.subJenisJenisAcaraIssues.length})
              </button>
              <button
                type="button"
                onClick={() => setActivePillar('item_ajar_catalog')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activePillar === 'item_ajar_catalog'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Katalog Item Ajar ({digest.itemAjarCatalogIssues.length})
              </button>
              <button
                type="button"
                onClick={() => setActivePillar('pengisi_acara')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activePillar === 'pengisi_acara'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Pengisi Acara ({digest.pengisiAcaraIssues.length})
              </button>
              <button
                type="button"
                onClick={() => setActivePillar('kepanitiaan_peserta')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activePillar === 'kepanitiaan_peserta'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Kepanitiaan &amp; Transaksi ({digest.kepanitiaanPesertaIssues.length})
              </button>
            </div>

            {/* Search Input */}
            <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 w-full md:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari acara, kode, posisi..."
                className="bg-transparent text-xs text-slate-700 dark:text-slate-200 outline-hidden w-full"
              />
            </div>
          </div>

          {/* Issue Rows */}
          {visibleIssues.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                Seluruh konfigurasi pada filter ini berada dalam kondisi nominal dan selaras.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {visibleIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {issue.severity === 'CRITICAL' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          issue.severity === 'HIGH'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400'
                        }`}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span
                          className={`font-mono font-bold ${
                            issue.severity === 'CRITICAL'
                              ? 'text-rose-600 dark:text-rose-400'
                              : issue.severity === 'HIGH'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {issue.severity}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          {PILLAR_LABELS[issue.pillar]}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {issue.targetLabel}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                        {issue.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {issue.description} — {issue.recommendation}
                      </p>
                    </div>
                  </div>

                  {issue.canAutoFix && (
                    <button
                      type="button"
                      onClick={() => {
                        if (issue.pillar === 'sub_jenis_jenis_acara') {
                          handleHealSubJenisAndJenis();
                        } else if (issue.pillar === 'item_ajar_catalog') {
                          handleHealCatalog();
                        } else if (issue.pillar === 'pengisi_acara') {
                          handleHealPengisi();
                        } else {
                          handleHealKepanitiaan();
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Perbaiki 1-Klik
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Cross-Module Navigation Shortcuts */}
          {onNavigateView && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                Ringkasan: {digest.summary.mappedSubJenisPosCount}/{digest.summary.totalSubJenis} sub-jenis ber-Pos · {digest.summary.totalItemAjarEvents} acara · {digest.summary.totalPengisiRoles} peran pengisi · {digest.summary.balancedKepanitiaanEventsCount}/{digest.summary.totalItemAjarEvents} panitia seimbang
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {mode !== 'sub_jenis' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('subJenisItemAjar')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-slate-700 dark:text-slate-200 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Sub-Jenis A-AJAR</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'jenis_acara' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('jenisAcaraItemAjar')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-slate-700 dark:text-slate-200 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Jenis Acara</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'pengisi_acara' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('pengisiAcaraItemAjar')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-slate-700 dark:text-slate-200 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Pengisi Acara</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {mode !== 'item_ajar' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('itemAjar')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Item A-AJAR</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
