import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitMerge,
  Link2,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { IdentitasItem } from '../identitasData';
import {
  AppView,
  DharmaPatronRutinItem,
  DuplicatePair,
  JenisPanggilanItem,
  ListPMItem,
  MengenalYpplnItem,
  MergeSessionRecord,
  OrganisasiItem,
  PekerjaanItem,
  TriyanaItem,
} from '../types';
import { DonasiOrder } from '../donasiData';
import { SalurOrder } from '../salurData';
import {
  MASTER_IDENTITAS_ORG_UPDATED_EVENT,
  buildMasterIdentitasOrgDigest,
  executeOneClickLinkAndSyncOrganisasiPic,
  executeOneClickNormalizeIdentitasContactsAndRegions,
  executeOneClickSyncMissingMasterReferences,
  executeOneClickSyncPostMergeOrganisasiAndCodes,
} from '../utils/masterIdentitasOrgAuditHelper';

export type MasterIdentitasOrgControlMode =
  | 'identitas'
  | 'merge'
  | 'organisasi'
  | 'jenis_panggilan'
  | 'triyana'
  | 'pekerjaan'
  | 'mengenal_yppln';

type TabKey = 'p1' | 'p2' | 'p3' | 'p4';

interface MasterIdentitasOrgControlPanelProps {
  mode: MasterIdentitasOrgControlMode;
  identitasList?: IdentitasItem[];
  duplicatePairs?: DuplicatePair[];
  organisasiList?: OrganisasiItem[];
  mergeSessionRecords?: MergeSessionRecord[];
  jenisPanggilanList?: JenisPanggilanItem[];
  triyanaList?: TriyanaItem[];
  pekerjaanList?: PekerjaanItem[];
  mengenalYpplnList?: MengenalYpplnItem[];
  listPMList?: ListPMItem[];
  donasiOrders?: DonasiOrder[];
  salurOrders?: SalurOrder[];
  dharmaPatronList?: DharmaPatronRutinItem[];
  currentActorName?: string;
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void;
  onBulkSaveOrganisasi?: (updated: OrganisasiItem[]) => void;
  onUpdateJenisPanggilan?: (updated: JenisPanggilanItem[]) => void;
  onUpdateTriyana?: (updated: TriyanaItem[]) => void;
  onUpdatePekerjaan?: (updated: PekerjaanItem[]) => void;
  onUpdateMengenalYppln?: (updated: MengenalYpplnItem[]) => void;
  onMergePairsBatch?: (pairs: DuplicatePair[]) => void;
  onEditIdentitas?: (item: IdentitasItem) => void;
  onEditOrganisasi?: (item: OrganisasiItem) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: MasterIdentitasOrgControlMode): TabKey {
  if (mode === 'identitas') return 'p1';
  if (mode === 'merge') return 'p2';
  if (mode === 'organisasi') return 'p3';
  return 'p4';
}

export const MasterIdentitasOrgControlPanel: React.FC<
  MasterIdentitasOrgControlPanelProps
> = ({
  mode,
  identitasList = [],
  duplicatePairs = [],
  organisasiList = [],
  mergeSessionRecords = [],
  jenisPanggilanList = [],
  triyanaList = [],
  pekerjaanList = [],
  mengenalYpplnList = [],
  listPMList = [],
  donasiOrders = [],
  salurOrders = [],
  dharmaPatronList = [],
  currentActorName = 'Admin Identitas',
  onBulkSaveIdentitas,
  onBulkSaveOrganisasi,
  onUpdateJenisPanggilan,
  onUpdateTriyana,
  onUpdatePekerjaan,
  onUpdateMengenalYppln,
  onMergePairsBatch,
  onEditIdentitas,
  onEditOrganisasi,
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
    window.addEventListener(MASTER_IDENTITAS_ORG_UPDATED_EVENT, bump);
    window.addEventListener('identitas-updated', bump);
    window.addEventListener('organisasi-updated', bump);
    return () => {
      window.removeEventListener(MASTER_IDENTITAS_ORG_UPDATED_EVENT, bump);
      window.removeEventListener('identitas-updated', bump);
      window.removeEventListener('organisasi-updated', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildMasterIdentitasOrgDigest({
        identitasList,
        duplicatePairs,
        organisasiList,
        mergeSessionRecords,
        jenisPanggilanList,
        triyanaList,
        pekerjaanList,
        mengenalYpplnList,
        listPMList,
        donasiOrders,
        salurOrders,
        dharmaPatronList,
      }),
    [
      identitasList,
      duplicatePairs,
      organisasiList,
      mergeSessionRecords,
      jenisPanggilanList,
      triyanaList,
      pekerjaanList,
      mengenalYpplnList,
      listPMList,
      donasiOrders,
      salurOrders,
      dharmaPatronList,
      syncTick,
    ]
  );

  const q = searchQuery.toLowerCase().trim();

  const filteredIdentitasIssues = useMemo(
    () =>
      digest.identitasContactIssues.filter(
        (x) =>
          !q ||
          x.item.namaLengkap.toLowerCase().includes(q) ||
          (x.item.codeId || '').toLowerCase().includes(q) ||
          (x.item.nomorHandPhone || '').toLowerCase().includes(q)
      ),
    [digest.identitasContactIssues, q]
  );

  const filteredExactPairs = useMemo(
    () =>
      digest.exactOrHighConfidencePairs.filter(
        (p) =>
          !q ||
          p.item1.namaLengkap.toLowerCase().includes(q) ||
          p.item2.namaLengkap.toLowerCase().includes(q) ||
          (p.item1.codeId || '').toLowerCase().includes(q) ||
          (p.item2.codeId || '').toLowerCase().includes(q)
      ),
    [digest.exactOrHighConfidencePairs, q]
  );

  const filteredFuzzyPairs = useMemo(
    () =>
      digest.fuzzyReviewPairs.filter(
        (p) =>
          !q ||
          p.item1.namaLengkap.toLowerCase().includes(q) ||
          p.item2.namaLengkap.toLowerCase().includes(q) ||
          (p.item1.codeId || '').toLowerCase().includes(q) ||
          (p.item2.codeId || '').toLowerCase().includes(q)
      ),
    [digest.fuzzyReviewPairs, q]
  );

  const filteredOrgIssues = useMemo(
    () =>
      digest.organisasiPicIssues.filter(
        (x) =>
          !q ||
          x.org.namaOrg.toLowerCase().includes(q) ||
          (x.org.picOrgNama || '').toLowerCase().includes(q) ||
          (x.org.kota || '').toLowerCase().includes(q)
      ),
    [digest.organisasiPicIssues, q]
  );

  const filteredMissingRefs = useMemo(
    () =>
      digest.missingReferenceValues.filter(
        (r) =>
          !q ||
          r.value.toLowerCase().includes(q) ||
          r.categoryLabel.toLowerCase().includes(q) ||
          r.sampleSourceName.toLowerCase().includes(q)
      ),
    [digest.missingReferenceValues, q]
  );

  const handleBatchNormalizeIdentitas = () => {
    const res = executeOneClickNormalizeIdentitasContactsAndRegions(
      identitasList,
      onBulkSaveIdentitas,
      { listPMList, donasiOrders, salurOrders, dharmaPatronList },
      currentActorName
    );
    onShowToast?.(
      res.updatedCount > 0
        ? `${res.updatedCount} profil Identitas (${res.updatedFieldsCount} atribut) berhasil dinormalisasi.`
        : 'Seluruh profil Identitas sudah lengkap dan standar.'
    );
  };

  const handleBatchAutoMergeExact = () => {
    if (digest.exactOrHighConfidencePairs.length === 0) {
      onShowToast?.('Tidak ada pasangan duplikat eksak atau skor ≥95% saat ini.');
      return;
    }
    if (onMergePairsBatch) {
      onMergePairsBatch(digest.exactOrHighConfidencePairs);
    } else {
      onNavigateView?.('mergeDuplicates');
    }
  };

  const handleBatchSyncPostMerge = () => {
    const res = executeOneClickSyncPostMergeOrganisasiAndCodes(
      organisasiList,
      identitasList,
      mergeSessionRecords,
      onBulkSaveOrganisasi,
      onBulkSaveIdentitas,
      currentActorName
    );
    onShowToast?.(
      res.fixedOrgCount + res.fixedCodeCount > 0
        ? `Dipulihkan: ${res.fixedOrgCount} PIC organisasi pasca-merge & ${res.fixedCodeCount} Code ID ganda.`
        : 'Tidak ada referensi usang atau Code ID ganda.'
    );
  };

  const handleBatchLinkOrgPic = () => {
    const res = executeOneClickLinkAndSyncOrganisasiPic(
      organisasiList,
      identitasList,
      onBulkSaveOrganisasi,
      onBulkSaveIdentitas,
      currentActorName
    );
    onShowToast?.(
      res.updatedOrgCount + res.updatedIdentitasCount > 0
        ? `${res.updatedOrgCount} organisasi & ${res.updatedIdentitasCount} profil Identitas disinkronkan.`
        : 'Seluruh Organisasi sudah terhubung ke PIC Identitas yang valid.'
    );
  };

  const handleBatchSyncRefs = () => {
    const res = executeOneClickSyncMissingMasterReferences({
      missingValues: digest.missingReferenceValues,
      jenisPanggilanList,
      triyanaList,
      pekerjaanList,
      mengenalYpplnList,
      onUpdateJenisPanggilan,
      onUpdateTriyana,
      onUpdatePekerjaan,
      onUpdateMengenalYppln,
      actorName: currentActorName,
    });
    onShowToast?.(
      res.addedCount + res.dedupedCount > 0 || res.primarySet
        ? `${res.addedCount} referensi baru didaftarkan & ${res.dedupedCount} duplikat dibersihkan.`
        : 'Seluruh tabel Master Referensi sudah sinkron.'
    );
  };

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'p1', label: 'Identitas & Kontak', count: digest.pillar1IssueCount },
    { key: 'p2', label: 'Duplikat & Merge', count: digest.pillar2IssueCount },
    { key: 'p3', label: 'Organisasi & PIC', count: digest.pillar3IssueCount },
    { key: 'p4', label: 'Referensi CRM', count: digest.pillar4IssueCount },
  ];

  return (
    <section
      aria-label="Kendali Master Identitas, Duplikat, Merge & Organisasi"
      className="mb-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Users className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Kendali Master Identitas, Duplikat, Merge &amp; Organisasi
              </h3>
              <span
                className={`text-xs font-semibold font-mono tabular-nums ${
                  digest.totalAllIssues > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.totalAllIssues > 0
                  ? `${digest.totalAllIssues} temuan data induk`
                  : 'Semua selaras'}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <span>{digest.identitasContactIssues.length} profil kontak/alamat</span>
              <span aria-hidden="true">·</span>
              <span>
                {digest.exactOrHighConfidencePairs.length} duplikat eksak /{' '}
                {digest.fuzzyReviewPairs.length} perlu tinjau
              </span>
              <span aria-hidden="true">·</span>
              <span>{digest.organisasiPicIssues.length} org/PIC belum sinkron</span>
              <span aria-hidden="true">·</span>
              <span>{digest.missingReferenceValues.length} nilai referensi belum terdaftar</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'identitas' && digest.identitasContactIssues.length > 0 && (
            <button
              type="button"
              onClick={handleBatchNormalizeIdentitas}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Rapikan Kontak ({digest.identitasContactIssues.length})</span>
            </button>
          )}
          {(mode === 'identitas' || mode === 'merge') &&
            digest.exactOrHighConfidencePairs.length > 0 && (
              <button
                type="button"
                onClick={handleBatchAutoMergeExact}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>
                  Auto-Merge Eksak ({digest.exactOrHighConfidencePairs.length})
                </span>
              </button>
            )}
          {mode === 'merge' && digest.postMergeOrphanRefs.length > 0 && (
            <button
              type="button"
              onClick={handleBatchSyncPostMerge}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Pulihkan Referensi ({digest.postMergeOrphanRefs.length})</span>
            </button>
          )}
          {mode === 'organisasi' && digest.organisasiPicIssues.length > 0 && (
            <button
              type="button"
              onClick={handleBatchLinkOrgPic}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Taut &amp; Sinkron PIC ({digest.organisasiPicIssues.length})</span>
            </button>
          )}
          {(mode === 'jenis_panggilan' ||
            mode === 'triyana' ||
            mode === 'pekerjaan' ||
            mode === 'mengenal_yppln') &&
            (digest.missingReferenceValues.length > 0 ||
              digest.hasMissingPrimaryJenisPanggilan ||
              digest.duplicateMasterEntriesCount > 0) && (
              <button
                type="button"
                onClick={handleBatchSyncRefs}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  Sinkron Referensi (
                  {digest.missingReferenceValues.length +
                    digest.duplicateMasterEntriesCount +
                    (digest.hasMissingPrimaryJenisPanggilan ? 1 : 0)}
                  )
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
                  placeholder="Cari nama / code ID / org..."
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
                  {mode !== 'identitas' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('identitas')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Identitas</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'merge' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('mergeDuplicates')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Merge Duplikat</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'organisasi' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('organisasi')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Organisasi</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'jenis_panggilan' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('jenisPanggilan')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Panggilan</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'triyana' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('triyana')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Triyana</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'pekerjaan' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('pekerjaan')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Pekerjaan</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {mode !== 'mengenal_yppln' && (
                    <button
                      type="button"
                      onClick={() => onNavigateView('mengenalYppln')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Mengenal YPPLN</span>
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
                  {digest.phoneIssueCount} format HP/kosong ·{' '}
                  {digest.addressOrRegionIssueCount} alamat/wilayah belum lengkap ·{' '}
                  {digest.codeOrAvatarOrContactSyncCount} Code ID / avatar / histori kontak
                </p>
                {digest.identitasContactIssues.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBatchNormalizeIdentitas}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Normalisasi Semua Profil ({digest.identitasContactIssues.length})
                  </button>
                )}
              </div>

              {digest.pillar1IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Seluruh profil Master Identitas sudah memiliki Code ID, nomor telepon standar +62, dan alamat utama yang rapi.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredIdentitasIssues.map((row) => (
                    <div
                      key={`id-${row.item.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {row.item.codeId || 'Tanpa Kode'} · {row.item.namaLengkap}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {row.issues.join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const singleRes =
                              executeOneClickNormalizeIdentitasContactsAndRegions(
                                identitasList,
                                onBulkSaveIdentitas,
                                {
                                  listPMList,
                                  donasiOrders,
                                  salurOrders,
                                  dharmaPatronList,
                                },
                                currentActorName
                              );
                            onShowToast?.(
                              singleRes.updatedCount > 0
                                ? `${singleRes.updatedCount} profil dinormalisasi.`
                                : 'Profil ini memerlukan pengisian manual.'
                            );
                          }}
                          className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Perbaiki 1-Klik
                        </button>
                        {onEditIdentitas && (
                          <button
                            type="button"
                            onClick={() => onEditIdentitas(row.item)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Edit Profil
                          </button>
                        )}
                      </div>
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
                  {digest.exactOrHighConfidencePairs.length} duplikat eksak/skor ≥95% ·{' '}
                  {digest.fuzzyReviewPairs.length} pasangan fuzzy perlu tinjau ·{' '}
                  {digest.postMergeOrphanRefs.length} referensi pasca-merge / Code ID ganda
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {digest.exactOrHighConfidencePairs.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchAutoMergeExact}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Auto-Merge Eksak ({digest.exactOrHighConfidencePairs.length})
                    </button>
                  )}
                  {digest.postMergeOrphanRefs.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchSyncPostMerge}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Pulihkan Referensi ({digest.postMergeOrphanRefs.length})
                    </button>
                  )}
                </div>
              </div>

              {digest.pillar2IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Tidak ada antrean duplikat aktif maupun referensi pasca-merge yang tertinggal.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredExactPairs.map((pair) => (
                    <div
                      key={`ex-${pair.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {pair.item1.codeId || '-'} {pair.item1.namaLengkap} ↔{' '}
                          {pair.item2.codeId || '-'} {pair.item2.namaLengkap}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                          Skor {pair.similarityScore ?? 100}% · {pair.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (onMergePairsBatch) {
                            onMergePairsBatch([pair]);
                          } else {
                            onNavigateView?.('mergeDuplicates');
                          }
                        }}
                        className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Merge 1-Klik
                      </button>
                    </div>
                  ))}

                  {filteredFuzzyPairs.map((pair) => (
                    <div
                      key={`fz-${pair.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {pair.item1.codeId || '-'} {pair.item1.namaLengkap} ·{' '}
                          {pair.item2.codeId || '-'} {pair.item2.namaLengkap}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Smart Match {pair.similarityScore ?? 85}% · {pair.reason}
                        </p>
                      </div>
                      {onNavigateView && (
                        <button
                          type="button"
                          onClick={() => onNavigateView('mergeDuplicates')}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                        >
                          Tinjau di Merge
                        </button>
                      )}
                    </div>
                  ))}

                  {digest.postMergeOrphanRefs.map((ref) => (
                    <div
                      key={ref.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {ref.label}
                        </p>
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          {ref.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleBatchSyncPostMerge}
                        className="px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Pulihkan 1-Klik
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
                  {digest.orgsMissingPicCount} org tanpa PIC ID ·{' '}
                  {digest.orgsStalePicCount} data PIC usang ·{' '}
                  {digest.orgsPlaceholderOrGapCount} placeholder/wilayah/HP perlu rapi
                </p>
                {digest.organisasiPicIssues.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBatchLinkOrgPic}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Tautkan &amp; Sinkron Semua ({digest.organisasiPicIssues.length})
                  </button>
                )}
              </div>

              {digest.pillar3IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Seluruh Organisasi terhubung ke PIC Identitas valid dengan data kontak yang selaras.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredOrgIssues.map((row) => (
                    <div
                      key={`org-${row.org.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {row.org.namaOrg} ({row.org.kota || 'Kota -'})
                          </p>
                        </div>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {row.issues.join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(row.hasMissingPic || row.hasStalePicInfo) && (
                          <button
                            type="button"
                            onClick={handleBatchLinkOrgPic}
                            className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Sinkron PIC
                          </button>
                        )}
                        {onEditOrganisasi && (
                          <button
                            type="button"
                            onClick={() => onEditOrganisasi(row.org)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Edit Org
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
                  {digest.missingReferenceValues.length} nilai referensi belum terdaftar ·{' '}
                  {digest.duplicateMasterEntriesCount} duplikat entri tabel ·{' '}
                  {digest.hasMissingPrimaryJenisPanggilan
                    ? 'Primary Jenis Panggilan belum disetel'
                    : 'Primary Jenis Panggilan aktif'}
                </p>
                {digest.pillar4IssueCount > 0 && (
                  <button
                    type="button"
                    onClick={handleBatchSyncRefs}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Daftarkan &amp; Rapikan Semua ({digest.pillar4IssueCount})
                  </button>
                )}
              </div>

              {digest.pillar4IssueCount === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Seluruh nilai Jenis Panggilan, Triyana, Pekerjaan, dan Mengenal YPPLN terdaftar rapi tanpa duplikat.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {filteredMissingRefs.map((ref, idx) => (
                    <div
                      key={`ref-${ref.category}-${ref.value}-${idx}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {ref.categoryLabel}: &ldquo;{ref.value}&rdquo;
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                          Dipakai {ref.usedByCount} kali (contoh: {ref.sampleSourceName}) · belum masuk tabel master
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = executeOneClickSyncMissingMasterReferences({
                            missingValues: [ref],
                            jenisPanggilanList,
                            triyanaList,
                            pekerjaanList,
                            mengenalYpplnList,
                            onUpdateJenisPanggilan,
                            onUpdateTriyana,
                            onUpdatePekerjaan,
                            onUpdateMengenalYppln,
                            actorName: currentActorName,
                          });
                          onShowToast?.(
                            res.addedCount > 0
                              ? `"${ref.value}" didaftarkan ke tabel ${ref.categoryLabel}.`
                              : 'Referensi sudah terdaftar.'
                          );
                        }}
                        className="px-2.5 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Daftarkan 1-Klik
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
