import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  GitMerge,
  HeartHandshake,
  MessageCircle,
  MessageSquare,
  Send,
  SlidersHorizontal,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  DharmaPatronRutinItem,
  PatronCommitmentFollowUp,
} from '../types';
import {
  PatronAutomationDigest,
  PatronMutasiMatchItem,
  getRecommendedToneDisplay,
} from '../utils/patronAutomationHelper';
import { WhatsappBillingTone } from '../utils/patronWhatsappHelper';

export type PatronAutomationTableScope =
  | 'ALL'
  | 'READY_BATCH'
  | 'RETENTION_RISK'
  | 'MUTASI_CANDIDATE';

interface DharmaPatronAutomationPanelProps {
  digest: PatronAutomationDigest;
  isPrivacyMasked?: boolean;
  currentAdminName?: string;
  activeTableScope: PatronAutomationTableScope;
  onChangeTableScope: (scope: PatronAutomationTableScope) => void;
  onLaunchWhatsappBilling: (
    patrons: DharmaPatronRutinItem[],
    toneOverride?: Record<string, WhatsappBillingTone>
  ) => void;
  onConfirmMutasiMatch?: (match: PatronMutasiMatchItem) => void;
  onConfirmAllMutasiMatches?: (matches: PatronMutasiMatchItem[]) => void;
  onKirimPM?: (patronIds: string[]) => void;
  onOpenEditDonasi?: (patron: DharmaPatronRutinItem) => void;
  onSaveCommitmentFollowUp?: (
    patron: DharmaPatronRutinItem,
    followUp: PatronCommitmentFollowUp
  ) => void;
  onShowToast?: (msg: string) => void;
}

const formatRupiah = (val: number, masked?: boolean): string => {
  if (masked) return '••••••••';
  const abs = Math.abs(Math.round(val || 0));
  return `Rp${abs.toLocaleString('id-ID')}`;
};

const COMMITMENT_STATUS_LABELS: Record<
  NonNullable<PatronCommitmentFollowUp['status']>,
  string
> = {
  dijadwalkan: 'Janji Bayar Terjadwal',
  menunggu_transfer: 'Menunggu Konfirmasi Transfer',
  berisiko_putus: 'Berisiko Putus Komitmen',
  stabil: 'Komitmen Stabil',
};

export const DharmaPatronAutomationPanel: React.FC<
  DharmaPatronAutomationPanelProps
> = ({
  digest,
  isPrivacyMasked = false,
  currentAdminName = 'Admin Donasi',
  activeTableScope,
  onChangeTableScope,
  onLaunchWhatsappBilling,
  onConfirmMutasiMatch,
  onConfirmAllMutasiMatches,
  onKirimPM,
  onOpenEditDonasi,
  onSaveCommitmentFollowUp,
  onShowToast,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<'billing' | 'mutasi' | 'retention'>(
    () =>
      digest.mutasiMatches.length > 0 && digest.batchEligiblePatrons.length === 0
        ? 'mutasi'
        : 'billing'
  );
  const [billingFilterMode, setBillingFilterMode] = useState<
    'ready' | 'all' | 'skipped'
  >('ready');
  const [editingFollowUpPatronId, setEditingFollowUpPatronId] = useState<
    string | null
  >(null);
  const [followUpStatus, setFollowUpStatus] =
    useState<NonNullable<PatronCommitmentFollowUp['status']>>('dijadwalkan');
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');

  const {
    billingQueue,
    batchEligibleItems,
    batchEligiblePatrons,
    recommendedToneByPatronId,
    mutasiMatches,
    mutasiMatchTotalNominal,
    retentionRisks,
    highRiskCount,
    billedThisPeriodCount,
    totalQueueCount,
    totalOverdueNominal,
  } = digest;

  const visibleBillingItems = billingQueue.filter((item) => {
    if (billingFilterMode === 'ready') return item.isReadyForBatch;
    if (billingFilterMode === 'skipped') return !item.isReadyForBatch;
    return true;
  });

  const startEditFollowUp = (patron: DharmaPatronRutinItem) => {
    setEditingFollowUpPatronId(patron.id);
    setFollowUpStatus(patron.commitmentFollowUp?.status || 'dijadwalkan');
    setFollowUpDate(patron.commitmentFollowUp?.promisedPayDate || '');
    setFollowUpNote(patron.commitmentFollowUp?.note || '');
  };

  const handleSaveFollowUp = (patron: DharmaPatronRutinItem) => {
    if (!onSaveCommitmentFollowUp) return;
    onSaveCommitmentFollowUp(patron, {
      status: followUpStatus,
      promisedPayDate: followUpDate.trim() || undefined,
      note: followUpNote.trim() || undefined,
      updatedAt: new Date().toISOString(),
      updatedBy: currentAdminName,
    });
    setEditingFollowUpPatronId(null);
    onShowToast?.(
      `Tindak lanjut komitmen untuk ${patron.namaDonatur} tersimpan`
    );
  };

  return (
    <section
      aria-label="Pusat Automasi Tagihan dan Retensi Dharma Patron"
      className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden mb-5"
    >
      {/* Header Bar */}
      <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                Automasi Tagihan &amp; Retensi Dharma Patron
              </h2>
              <span className="text-[11px] font-semibold font-mono tabular-nums text-[#05828e] dark:text-teal-400">
                {batchEligiblePatrons.length} siap tagih · {mutasiMatches.length}{' '}
                mutasi cocok · {retentionRisks.length} risiko retensi
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Prioritas penagihan otomatis, deteksi transfer mutasi CR 1-klik, dan radar pencegahan putus komitmen.
            </p>
          </div>
        </div>

        {/* Quick Action Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeTableScope !== 'ALL' && (
            <button
              type="button"
              onClick={() => onChangeTableScope('ALL')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-xs font-semibold text-[#05828e] dark:text-teal-300 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Reset Filter Antrean</span>
            </button>
          )}

          {mutasiMatches.length > 1 && onConfirmAllMutasiMatches && (
            <button
              type="button"
              onClick={() => onConfirmAllMutasiMatches(mutasiMatches)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                Konfirmasi {mutasiMatches.length} Mutasi
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={batchEligiblePatrons.length === 0}
            onClick={() =>
              onLaunchWhatsappBilling(
                batchEligiblePatrons,
                recommendedToneByPatronId
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="font-mono tabular-nums">
              Tagih Batch Siap Kirim ({batchEligiblePatrons.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? 'Sembunyikan Panel Automasi' : 'Tampilkan Panel Automasi'}
            aria-label={isExpanded ? 'Sembunyikan Panel Automasi' : 'Tampilkan Panel Automasi'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {isExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('billing');
                setBillingFilterMode('ready');
              }}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'billing'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Siap Tagih Batch</span>
                <MessageCircle className="w-4 h-4 text-[#05828e] dark:text-teal-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {batchEligiblePatrons.length} patron
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  dari {totalQueueCount} piutang
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-rose-600 dark:text-rose-400">
                Total piutang: {formatRupiah(totalOverdueNominal, isPrivacyMasked)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('mutasi')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'mutasi'
                  ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Mutasi CR Patron Cocok</span>
                <GitMerge className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {mutasiMatches.length} transfer
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  siap 1-klik lunas
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                Nilai masuk: {formatRupiah(mutasiMatchTotalNominal, isPrivacyMasked)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('retention')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                activeTab === 'retention'
                  ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Radar Retensi &amp; Putus</span>
                <HeartHandshake className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {retentionRisks.length} patron
                </span>
                <span className="text-[11px] font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  {highRiskCount} risiko tinggi
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Tunggakan ≥2 bulan &amp; re-aktivasi
              </div>
            </button>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold">Tertagih Periode Ini</span>
                <Wallet className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {billedThisPeriodCount} patron
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  anti-spam 7 hari aktif
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Menghindari penagihan ganda berdekatan
              </div>
            </div>
          </div>

          {/* Segmented Tab Switcher + Table Sync Control */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('billing')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'billing'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Antrean Tagih ({billingQueue.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('mutasi')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'mutasi'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Cocokkan Mutasi ({mutasiMatches.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('retention')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'retention'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Retensi &amp; Re-aktivasi ({retentionRisks.length})
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {activeTab === 'billing' && (
                <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800/50">
                  <button
                    type="button"
                    onClick={() => setBillingFilterMode('ready')}
                    className={`px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      billingFilterMode === 'ready'
                        ? 'bg-white dark:bg-slate-700 text-[#05828e] dark:text-teal-300 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Siap Tagih ({batchEligibleItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingFilterMode('all')}
                    className={`px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      billingFilterMode === 'all'
                        ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Semua ({billingQueue.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingFilterMode('skipped')}
                    className={`px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      billingFilterMode === 'skipped'
                        ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Tertunda/Dilewati ({billingQueue.length - batchEligibleItems.length})
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const targetScope: PatronAutomationTableScope =
                    activeTab === 'billing'
                      ? 'READY_BATCH'
                      : activeTab === 'mutasi'
                      ? 'MUTASI_CANDIDATE'
                      : 'RETENTION_RISK';
                  onChangeTableScope(
                    activeTableScope === targetScope ? 'ALL' : targetScope
                  );
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  activeTableScope !== 'ALL'
                    ? 'border-[#05828e] bg-teal-50 dark:bg-teal-950/50 text-[#05828e] dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#05828e]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {activeTableScope !== 'ALL'
                    ? 'Tabel Terfilter'
                    : 'Filter Tabel'}
                </span>
              </button>
            </div>
          </div>

          {/* Tab Body */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
            {activeTab === 'billing' && (
              <>
                {visibleBillingItems.length === 0 ? (
                  <div className="px-5 py-9 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {billingFilterMode === 'ready'
                        ? 'Seluruh antrean siap tagih periode ini sudah ditindaklanjuti'
                        : 'Tidak ada antrean penagihan piutang pada filter ini'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Patron yang baru ditagih dalam 7 hari terakhir atau memilih Reminder: No otomatis dipisahkan untuk menjaga kenyamanan donatur.
                    </p>
                  </div>
                ) : (
                  visibleBillingItems.map((item) => {
                    const { patron } = item;
                    const isEditing = editingFollowUpPatronId === patron.id;
                    const toneLabel = getRecommendedToneDisplay(
                      item.recommendedTone
                    );
                    return (
                      <div
                        key={patron.id}
                        className="px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono text-xs font-bold text-[#05828e] dark:text-teal-400">
                                {patron.noDonatur || '-'}
                              </span>
                              <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {patron.namaDonatur}
                              </span>
                              <span className="text-xs font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                {formatRupiah(item.piutangAbs, isPrivacyMasked)}
                              </span>
                              {item.isBlacklisted && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 dark:text-rose-400">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Blacklist</span>
                                </span>
                              )}
                            </div>

                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="font-mono tabular-nums">
                                {item.unpaidCount} bln ({patron.bulanPiutang || '-'})
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Saran nada:{' '}
                                <strong className="text-slate-700 dark:text-slate-300">
                                  {toneLabel}
                                </strong>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {item.hasWhatsappNumber
                                  ? `WA ${item.resolvedPhone}`
                                  : 'Nomor HP belum terisi'}
                              </span>
                              {item.skipReasons.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                    Dilewati batch: {item.skipReasons.join(', ')}
                                  </span>
                                </>
                              )}
                              {patron.commitmentFollowUp?.status && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#05828e] dark:text-teal-400 font-semibold">
                                    {COMMITMENT_STATUS_LABELS[patron.commitmentFollowUp.status]}
                                    {patron.commitmentFollowUp.promisedPayDate
                                      ? ` (${patron.commitmentFollowUp.promisedPayDate})`
                                      : ''}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingFollowUpPatronId(null)
                                  : startEditFollowUp(patron)
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5 text-slate-500" />
                              <span>Catat Komitmen</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onLaunchWhatsappBilling([patron], {
                                  [patron.id]: item.recommendedTone,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>
                                {item.billingStatus.isBilledThisMonth
                                  ? 'Tagih Lagi'
                                  : 'Tagih WA'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                            <select
                              value={followUpStatus}
                              onChange={(e) =>
                                setFollowUpStatus(
                                  e.target.value as NonNullable<
                                    PatronCommitmentFollowUp['status']
                                  >
                                )
                              }
                              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-[#05828e]"
                            >
                              <option value="dijadwalkan">
                                Janji Bayar Terjadwal
                              </option>
                              <option value="menunggu_transfer">
                                Menunggu Transfer
                              </option>
                              <option value="berisiko_putus">
                                Berisiko Putus Komitmen
                              </option>
                              <option value="stabil">Komitmen Stabil</option>
                            </select>

                            <input
                              type="text"
                              value={followUpDate}
                              onChange={(e) => setFollowUpDate(e.target.value)}
                              placeholder="Tgl janji bayar (mis. 05 Des 2021)"
                              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-[#05828e]"
                            />

                            <input
                              type="text"
                              value={followUpNote}
                              onChange={(e) => setFollowUpNote(e.target.value)}
                              placeholder="Catatan respons donatur..."
                              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-[#05828e]"
                            />

                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingFollowUpPatronId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveFollowUp(patron)}
                                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white font-semibold cursor-pointer"
                              >
                                Simpan
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </>
            )}

            {activeTab === 'mutasi' && (
              <>
                {mutasiMatches.length === 0 ? (
                  <div className="px-5 py-9 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Tidak ada mutasi CR mengambang yang cocok dengan profil patron
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Ketika transfer bank masuk (CR) memiliki nama rekening atau nominal kelipatan komitmen patron, saran 1-klik muncul di sini otomatis.
                    </p>
                  </div>
                ) : (
                  mutasiMatches.map((match) => (
                    <div
                      key={match.id}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {match.confidence}% cocok
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {match.patron.noDonatur} {match.patron.namaDonatur}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-mono text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            +{formatRupiah(match.remainingMutasiAmount, isPrivacyMasked)}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            ({match.monthsCoveredCount} bln · {match.monthsLabel})
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {match.mutasi.bankAccount} · {match.mutasi.date}
                          </span>{' '}
                          — {match.mutasi.keteranganBank}
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Alasan: {match.matchReasons.join(' · ')}
                        </div>
                      </div>

                      {onConfirmMutasiMatch && (
                        <button
                          type="button"
                          onClick={() => onConfirmMutasiMatch(match)}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 self-start md:self-auto"
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                          <span>Catat D-DONASI &amp; Lunasi</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'retention' && (
              <>
                {retentionRisks.length === 0 ? (
                  <div className="px-5 py-9 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Seluruh komitmen Dharma Patron berada dalam kondisi retensi sehat
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Belum ditemukan tunggakan beruntun ≥2 bulan atau penurunan respons komunikasi.
                    </p>
                  </div>
                ) : (
                  retentionRisks.map((risk) => {
                    const { patron } = risk;
                    return (
                      <div
                        key={patron.id}
                        className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className={`text-xs font-bold ${
                                risk.riskLevel === 'Tinggi'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : risk.riskLevel === 'Sedang'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-[#05828e] dark:text-teal-400'
                              }`}
                            >
                              Risiko {risk.riskLevel}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {patron.noDonatur} {patron.namaDonatur}
                            </span>
                            {risk.piutangAbs > 0 && (
                              <span className="text-xs font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                                {formatRupiah(risk.piutangAbs, isPrivacyMasked)}
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>{risk.riskReasons.join(' · ')}</span>
                            {patron.bulanPiutang && patron.bulanPiutang !== '-' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Periode: {patron.bulanPiutang}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {onKirimPM && (
                            <button
                              type="button"
                              onClick={() => onKirimPM([patron.id])}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>Kirim PM</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onLaunchWhatsappBilling([patron], {
                                [patron.id]: 'ramah',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WA Ramah</span>
                          </button>

                          {onOpenEditDonasi && (
                            <button
                              type="button"
                              onClick={() => onOpenEditDonasi(patron)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                            >
                              Edit / Pemutihan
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
