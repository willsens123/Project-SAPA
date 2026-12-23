import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  Info,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  EditIdentitasDraftEvaluation,
  TentangFaqHygieneDigest,
} from '../utils/authIdentitasFaqGovernanceHelper';

interface EditIdentitasModeProps {
  mode: 'editIdentitas';
  evaluation: EditIdentitasDraftEvaluation;
  onNormalizePhones: () => void;
  onDedupeRows: () => void;
  onResetDraft: () => void;
}

interface TentangFaqModeProps {
  mode: 'tentangFaq';
  digest: TentangFaqHygieneDigest;
  onlyFlaggedActive: boolean;
  onToggleOnlyFlagged: () => void;
  onNormalizeFormatting: () => void;
}

type AuthIdentitasFaqControlPanelProps = EditIdentitasModeProps | TentangFaqModeProps;

export const AuthIdentitasFaqControlPanel: React.FC<AuthIdentitasFaqControlPanelProps> = (
  props
) => {
  const [expanded, setExpanded] = useState(false);

  if (props.mode === 'editIdentitas') {
    const { evaluation, onNormalizePhones, onDedupeRows, onResetDraft } = props;
    const hasPhoneFix = Object.keys(evaluation.normalizedPhones).length > 0;
    const hasDupRows = evaluation.duplicateFieldKeys.length > 0;
    const hasBlocking = evaluation.blockingIssues.length > 0;
    const issueCount = evaluation.issues.length;

    const statusTone = hasBlocking
      ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
      : evaluation.readyToSave
      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
      : issueCount > 0
      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300';

    const statusLabel = hasBlocking
      ? `${evaluation.blockingIssues.length} PENGHALANG`
      : evaluation.readyToSave
      ? 'SIAP SIMPAN'
      : issueCount > 0
      ? `${issueCount} PERHATIAN`
      : 'BELUM DIUBAH';

    return (
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${statusTone}`}
            >
              {hasBlocking ? (
                <AlertTriangle className="w-4 h-4" />
              ) : evaluation.readyToSave ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  Validasi Draf Edit Identitas
                </h3>
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    hasBlocking
                      ? 'text-rose-600 dark:text-rose-400'
                      : evaluation.readyToSave
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : issueCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {statusLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Kolom diubah: {evaluation.dirtyRowCount} · Baris ganda:{' '}
                {evaluation.duplicateFieldKeys.length} · Log lama non-ISO:{' '}
                {evaluation.isoMissingLogCount}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {hasPhoneFix && (
              <button
                type="button"
                onClick={onNormalizePhones}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Normalisasi No. HP</span>
              </button>
            )}
            {hasDupRows && (
              <button
                type="button"
                onClick={onDedupeRows}
                className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Baris Duplikat</span>
              </button>
            )}
            {evaluation.dirtyRowCount > 0 && (
              <button
                type="button"
                onClick={onResetDraft}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Draf</span>
              </button>
            )}
            {issueCount > 0 && (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{expanded ? 'Tutup' : `Rincian (${issueCount})`}</span>
                {expanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>

        {(expanded || hasBlocking) && issueCount > 0 && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
            {evaluation.issues.map((issue) => (
              <div
                key={issue.id}
                className="flex items-start gap-2.5 text-xs rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2"
              >
                {issue.severity === 'critical' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                ) : issue.severity === 'warning' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {issue.title}:
                  </span>{' '}
                  <span className="text-slate-600 dark:text-slate-300">
                    {issue.description}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // mode === 'tentangFaq'
  const { digest, onlyFlaggedActive, onToggleOnlyFlagged, onNormalizeFormatting } = props;
  const hasCritical = digest.criticalCount > 0;
  const hasIssues = digest.totalIssueCount > 0;

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-3.5 space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              hasCritical
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : hasIssues
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {hasIssues ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Kendali Kebersihan Kategori Tentang FAQ
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  hasCritical
                    ? 'text-rose-600 dark:text-rose-400'
                    : hasIssues
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {hasIssues ? `${digest.totalIssueCount} temuan` : 'AMAN'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Duplikat: {digest.duplicateIds.length} · Format: {digest.casingDriftIds.length} ·
              Keterangan &apos;-&apos;: {digest.emptyKeteranganIds.length} · Belum dipakai:{' '}
              {digest.unusedIds.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {digest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={onNormalizeFormatting}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Rapikan Format ({digest.autoFixableCount})</span>
            </button>
          )}
          {digest.flaggedIds.length > 0 && (
            <button
              type="button"
              onClick={onToggleOnlyFlagged}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                onlyFlaggedActive
                  ? 'border-[#05828e] bg-teal-50 dark:bg-teal-950/50 text-[#05828e] dark:text-[#2dd4bf]'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#05828e]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                {onlyFlaggedActive
                  ? 'Tampilkan Semua'
                  : `Saring Bermasalah (${digest.flaggedIds.length})`}
              </span>
            </button>
          )}
          {hasIssues && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{expanded ? 'Tutup' : `Rincian (${digest.totalIssueCount})`}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && hasIssues && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {digest.issues.map((issue) => (
            <div
              key={issue.id}
              className="flex items-start gap-2.5 text-xs rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2"
            >
              {issue.severity === 'critical' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              ) : issue.severity === 'warning' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {issue.title}:
                </span>{' '}
                <span className="text-slate-600 dark:text-slate-300">
                  {issue.description}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
