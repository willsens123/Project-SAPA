import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderTree,
  Layers,
  Package,
  Scale,
  Search,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { CoaAccount } from '../accountingData';
import { PosPemasukanGroup } from '../posPemasukanData';
import { PosPemasukanSubJenisMapping } from '../posPemasukanSubJenisData';
import { SalurOrder, SalurProduct } from '../salurData';
import {
  AppView,
  JenisItemSalurItem,
  JenisKategoriItemSalurItem,
  KategoriItemSalurItem,
  SubJenisItemSalurItem,
} from '../types';
import {
  SALUR_MASTER_GOVERNANCE_UPDATED_EVENT,
  SalurMasterGovernanceIssue,
  SalurMasterPillar,
  buildSalurMasterGovernanceDigest,
  executeOneClickHealJenisSubJenisAndPos,
  executeOneClickHealKategoriAndJenisKategori,
  executeOneClickHealSalurCatalogAndDuplicates,
  executeOneClickHealSalurCoaAndPosAlignment,
} from '../utils/salurMasterGovernanceAuditHelper';

export type SalurMasterPanelMode =
  | 'item_salur'
  | 'jenis_item'
  | 'sub_jenis_item'
  | 'kategori_item'
  | 'jenis_kategori';

interface SalurMasterGovernancePanelProps {
  mode: SalurMasterPanelMode;
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  jenisItemList?: JenisItemSalurItem[];
  subJenisItemList?: SubJenisItemSalurItem[];
  jenisKategoriList?: JenisKategoriItemSalurItem[];
  kategoriItemList?: KategoriItemSalurItem[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  coaList?: CoaAccount[];
  currentActorName?: string;
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateJenisItemList?: (updated: JenisItemSalurItem[]) => void;
  onUpdateSubJenisItemList?: (updated: SubJenisItemSalurItem[]) => void;
  onUpdateJenisKategoriList?: (updated: JenisKategoriItemSalurItem[]) => void;
  onUpdateKategoriItemList?: (updated: KategoriItemSalurItem[]) => void;
  onUpdatePosPemasukanSubJenisList?: (
    updated: PosPemasukanSubJenisMapping[]
  ) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const MODE_META: Record<
  SalurMasterPanelMode,
  {
    title: string;
    subtitle: string;
    defaultPillar: SalurMasterPillar | 'all';
  }
> = {
  item_salur: {
    title: 'Kendali Master Item S-SALUR, SKU, Taksonomi & COA',
    subtitle:
      'Deteksi dini duplikasi SKU/judul, berat kirim kosong, kategori belum terdaftar, serta bentrok akun COA pendapatan.',
    defaultPillar: 'all',
  },
  jenis_item: {
    title: 'Kendali Master Jenis Item & Relasi Sub-Jenis S-SALUR',
    subtitle:
      'Validasi kode jenis, kelengkapan anak sub-jenis, serta kesiapan pemetaan Pos Pemasukan S-SALUR.',
    defaultPillar: 'jenis_subjenis_pos',
  },
  sub_jenis_item: {
    title: 'Kendali Master Sub-Jenis Item & Pemetaan Pos Pemasukan',
    subtitle:
      'Pantau sub-jenis tanpa induk Jenis, kode duplikat, dan sub-jenis yang belum terpetakan ke Pos Pemasukan.',
    defaultPillar: 'jenis_subjenis_pos',
  },
  kategori_item: {
    title: 'Kendali Master Kategori Item & Tag Katalog S-SALUR',
    subtitle:
      'Sinkronisasi kategori anak, pengisian kode kategori kosong, serta pendaftaran otomatis tag kategori produk.',
    defaultPillar: 'kategori_taksonomi',
  },
  jenis_kategori: {
    title: 'Kendali Master Jenis Kategori & Kebersihan Taksonomi',
    subtitle:
      'Pembersihan artefak label (seperti "Isi?"), pengisian jenis kategori kosong ("Bahasa"), dan struktur primer.',
    defaultPillar: 'kategori_taksonomi',
  },
};

const PILLAR_LABELS: Record<SalurMasterPillar, string> = {
  jenis_subjenis_pos: 'Jenis & Sub-Jenis',
  kategori_taksonomi: 'Kategori & Jenis Kat.',
  katalog_sku_berat: 'Katalog, SKU & Berat',
  coa_relasi_salur: 'COA & Pos Salur',
};

export const SalurMasterGovernancePanel: React.FC<
  SalurMasterGovernancePanelProps
> = ({
  mode,
  salurItems,
  salurOrders,
  jenisItemList,
  subJenisItemList,
  jenisKategoriList,
  kategoriItemList,
  posPemasukanList,
  posPemasukanSubJenisList,
  coaList,
  currentActorName = 'Admin Master S-SALUR',
  onUpdateSalurItems,
  onUpdateSalurOrders,
  onUpdateJenisItemList,
  onUpdateSubJenisItemList,
  onUpdateJenisKategoriList,
  onUpdateKategoriItemList,
  onUpdatePosPemasukanSubJenisList,
  onUpdateCoaList,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [activePillar, setActivePillar] = useState<SalurMasterPillar | 'all'>(
    MODE_META[mode].defaultPillar
  );

  useEffect(() => {
    setActivePillar(MODE_META[mode].defaultPillar);
  }, [mode]);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(SALUR_MASTER_GOVERNANCE_UPDATED_EVENT, bump);
    return () => {
      window.removeEventListener(SALUR_MASTER_GOVERNANCE_UPDATED_EVENT, bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildSalurMasterGovernanceDigest({
        salurItems,
        jenisItemList,
        subJenisItemList,
        jenisKategoriList,
        kategoriItemList,
        posPemasukanList,
        posPemasukanSubJenisList,
        coaList,
      }),
    [
      salurItems,
      jenisItemList,
      subJenisItemList,
      jenisKategoriList,
      kategoriItemList,
      posPemasukanList,
      posPemasukanSubJenisList,
      coaList,
      syncTick,
    ]
  );

  const visibleIssues = useMemo(() => {
    let base: SalurMasterGovernanceIssue[];
    if (activePillar === 'jenis_subjenis_pos') {
      base = digest.jenisSubJenisPosIssues;
    } else if (activePillar === 'kategori_taksonomi') {
      base = digest.kategoriTaksonomiIssues;
    } else if (activePillar === 'katalog_sku_berat') {
      base = digest.katalogSkuBeratIssues;
    } else if (activePillar === 'coa_relasi_salur') {
      base = digest.coaRelasiIssues;
    } else {
      base = digest.allIssues;
    }

    return base.filter((issue) => {
      if (
        onlyCritical &&
        issue.severity !== 'CRITICAL' &&
        issue.severity !== 'HIGH'
      ) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.description.toLowerCase().includes(q) ||
        issue.targetLabel.toLowerCase().includes(q)
      );
    });
  }, [digest, activePillar, onlyCritical, searchQuery]);

  const modeScopedCount = useMemo(() => {
    if (mode === 'jenis_item' || mode === 'sub_jenis_item') {
      return digest.jenisSubJenisPosIssues.length;
    }
    if (mode === 'kategori_item' || mode === 'jenis_kategori') {
      return digest.kategoriTaksonomiIssues.length;
    }
    return digest.totalIssueCount;
  }, [digest, mode]);

  const handleHealJenisSubJenis = () => {
    const r = executeOneClickHealJenisSubJenisAndPos({
      jenisItemList,
      subJenisItemList,
      salurItems,
      posPemasukanList,
      posPemasukanSubJenisList,
      onUpdateJenisItemList,
      onUpdateSubJenisItemList,
      onUpdatePosPemasukanSubJenisList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Jenis & Sub-Jenis S-SALUR dirapikan: ${r.jenisFixed} jenis, ${r.subJenisFixed} sub-jenis, ${r.subJenisRegistered} terdaftar baru, ${r.posMappingsAdded} Pos Pemasukan dipetakan.`
    );
  };

  const handleHealKategori = () => {
    const r = executeOneClickHealKategoriAndJenisKategori({
      jenisKategoriList,
      kategoriItemList,
      salurItems,
      onUpdateJenisKategoriList,
      onUpdateKategoriItemList,
      onUpdateSalurItems,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Taksonomi Kategori S-SALUR diselaraskan: ${r.jenisKategoriCleaned} label dibersihkan, ${r.defaultKategoriesSeeded} opsi kategori diisi, ${r.productTagsRegistered} tag produk didaftarkan.`
    );
  };

  const handleHealCatalog = () => {
    const r = executeOneClickHealSalurCatalogAndDuplicates({
      salurItems,
      salurOrders,
      onUpdateSalurItems,
      onUpdateSalurOrders,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Katalog Item S-SALUR dirapikan: ${r.duplicatesConsolidated} duplikat dikonsolidasi, ${r.subJenisAndCodesFilled} sub-jenis/SKU, ${r.weightsAndDivisionsFilled} berat & divisi dilengkapi.`
    );
  };

  const handleHealCoa = () => {
    const r = executeOneClickHealSalurCoaAndPosAlignment({
      salurItems,
      coaList,
      posPemasukanList,
      posPemasukanSubJenisList,
      onUpdateSalurItems,
      onUpdateCoaList,
      onUpdatePosPemasukanSubJenisList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `COA & Pos S-SALUR disinkronkan: ${r.coaCollisionsResolved} bentrok COA diurai, ${r.coaAccountsSynced} akun baru, ${r.posRefsRepaired} Pos diperbaiki.`
    );
  };

  const runHealerForPillar = (pillar: SalurMasterPillar) => {
    if (pillar === 'jenis_subjenis_pos') handleHealJenisSubJenis();
    else if (pillar === 'kategori_taksonomi') handleHealKategori();
    else if (pillar === 'katalog_sku_berat') handleHealCatalog();
    else handleHealCoa();
  };

  const meta = MODE_META[mode];

  return (
    <div className="mb-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              modeScopedCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {mode === 'item_salur' ? (
              <Package className="w-5 h-5" />
            ) : mode === 'kategori_item' || mode === 'jenis_kategori' ? (
              <Tag className="w-5 h-5" />
            ) : (
              <FolderTree className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {meta.title}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold ${
                  digest.healthScorePct >= 90
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : digest.healthScorePct >= 70
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                }`}
              >
                {digest.healthScorePct >= 90 ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertTriangle className="w-3 h-3" />
                )}
                Skor {digest.healthScorePct}%
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {meta.subtitle}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono tabular-nums font-semibold">
                {digest.jenisSubJenisPosIssues.length} Jenis &amp; Pos
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.kategoriTaksonomiIssues.length} Kategori
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.katalogSkuBeratIssues.length} SKU &amp; Berat
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {digest.coaRelasiIssues.length} COA &amp; Relasi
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(mode === 'jenis_item' ||
            mode === 'sub_jenis_item' ||
            mode === 'item_salur') &&
            digest.jenisSubJenisPosIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealJenisSubJenis}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  Rapikan Jenis &amp; Pos (
                  {digest.jenisSubJenisPosIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          {(mode === 'kategori_item' ||
            mode === 'jenis_kategori' ||
            mode === 'item_salur') &&
            digest.kategoriTaksonomiIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealKategori}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>
                  Rapikan Kategori (
                  {digest.kategoriTaksonomiIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          {mode === 'item_salur' &&
            digest.katalogSkuBeratIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealCatalog}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  Lengkapi Katalog &amp; SKU (
                  {digest.katalogSkuBeratIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          {mode === 'item_salur' &&
            digest.coaRelasiIssues.some((i) => i.canAutoFix) && (
              <button
                type="button"
                onClick={handleHealCoa}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>
                  Sinkronkan COA (
                  {digest.coaRelasiIssues.filter((i) => i.canAutoFix).length})
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>
              {isExpanded
                ? 'Tutup Rincian'
                : `Lihat Rincian (${digest.totalIssueCount})`}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-5 py-4 bg-slate-50/60 dark:bg-slate-950/40 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActivePillar('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activePillar === 'all'
                    ? 'bg-[#05828e] text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Semua ({digest.totalIssueCount})
              </button>
              {(Object.keys(PILLAR_LABELS) as SalurMasterPillar[]).map(
                (pillarKey) => {
                  const count =
                    pillarKey === 'jenis_subjenis_pos'
                      ? digest.jenisSubJenisPosIssues.length
                      : pillarKey === 'kategori_taksonomi'
                        ? digest.kategoriTaksonomiIssues.length
                        : pillarKey === 'katalog_sku_berat'
                          ? digest.katalogSkuBeratIssues.length
                          : digest.coaRelasiIssues.length;
                  return (
                    <button
                      key={pillarKey}
                      type="button"
                      onClick={() => setActivePillar(pillarKey)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                        activePillar === pillarKey
                          ? 'bg-[#05828e] text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {PILLAR_LABELS[pillarKey]} ({count})
                    </button>
                  );
                }
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyCritical((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  onlyCritical
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Prioritas Tinggi ({digest.criticalCount})
              </button>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari temuan master..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#05828e]"
                />
              </div>
            </div>
          </div>

          {visibleIssues.length === 0 ? (
            <div className="py-5 px-4 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Seluruh data induk pada cakupan ini sudah bersih, konsisten, dan tersinkron.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
              {visibleIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {issue.severity === 'CRITICAL' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                          <ShieldAlert className="w-3 h-3" />
                          KRITIS
                        </span>
                      ) : issue.severity === 'HIGH' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          TINGGI
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                          PERHATIAN
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                        {PILLAR_LABELS[issue.pillar]}
                      </span>
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {issue.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {issue.description}
                    </p>
                    <p className="text-[11px] text-[#05828e] dark:text-teal-400 font-medium">
                      Saran: {issue.recommendation}
                    </p>
                  </div>

                  {issue.canAutoFix && (
                    <button
                      type="button"
                      onClick={() => runHealerForPillar(issue.pillar)}
                      className="px-3 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-[#05828e] dark:text-teal-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Perbaiki 1-Klik
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {onNavigateView && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Navigasi cepat antar Master S-SALUR:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { view: 'itemSalur', label: 'Item S-SALUR' },
                    { view: 'jenisItemSalur', label: 'Jenis Item' },
                    { view: 'subJenisItemSalur', label: 'Sub-Jenis Item' },
                    { view: 'kategoriItemSalur', label: 'Kategori Item' },
                    { view: 'jenisKategoriItemSalur', label: 'Jenis Kategori' },
                    { view: 'posPemasukanSubJenis', label: 'Pos per Sub-Jenis' },
                  ] as { view: AppView; label: string }[]
                ).map((nav) => (
                  <button
                    key={nav.view}
                    type="button"
                    onClick={() => onNavigateView(nav.view)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#05828e] text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>{nav.label}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
