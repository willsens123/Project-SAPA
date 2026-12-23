import { FaqItem, TentangFaqItem, saveTentangFaqList } from '../faqData';
import { IdentitasItem } from '../identitasData';
import { IdentitasChangeLog, KaryawanItem } from '../types';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';

export const AUTH_IDENTITAS_FAQ_UPDATED_EVENT = 'yppln_auth_identitas_faq_updated';

export const DEFAULT_AUTH_DIVISI_OPTIONS = [
  'UMM',
  'MAD',
  'KEU',
  'FUN',
  'PNB',
  'PRO',
  'MED',
  'OPS',
  'EVE',
  'CPR',
  'MRK',
  'CAM',
  'IT',
];

export const NEUTRAL_LOGIN_ERROR_MESSAGE =
  'Kredensial tidak dapat diverifikasi. Periksa kembali nama akun/kode dan password Anda, atau hubungi Super Admin bila akun belum aktif.';

export function emitAuthIdentitasFaqUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_IDENTITAS_FAQ_UPDATED_EVENT));
  }
}

// ---------------------------------------------------------------------------
// 1. Portal Login helpers
// ---------------------------------------------------------------------------

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  recommendation: string;
  meetsRecommended: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return {
      score: 0,
      label: 'Belum diisi',
      recommendation: 'Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.',
      meetsRecommended: false,
    };
  }

  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  else if (/\d/.test(password) && password.length >= 8) score += 1;

  const clamped = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;

  if (password.length < 6) {
    return {
      score: 1,
      label: 'Sangat Lemah',
      recommendation: 'Minimal 6 karakter (disarankan 8+ karakter dengan huruf dan angka).',
      meetsRecommended: false,
    };
  }
  if (clamped <= 2) {
    return {
      score: 2,
      label: 'Cukup',
      recommendation: 'Tambahkan huruf besar atau angka agar kata sandi lebih kuat.',
      meetsRecommended: false,
    };
  }
  if (clamped === 3) {
    return {
      score: 3,
      label: 'Baik',
      recommendation: 'Kombinasi sudah baik. Simbol khusus membuatnya makin kuat.',
      meetsRecommended: true,
    };
  }
  return {
    score: 4,
    label: 'Kuat',
    recommendation: 'Kata sandi memenuhi standar keamanan yang disarankan.',
    meetsRecommended: true,
  };
}

export interface AccountNameValidationResult {
  status: 'empty' | 'invalid' | 'duplicate' | 'ok';
  message: string;
}

export function validateRegistrationAccountName(
  rawValue: string,
  accounts: KaryawanItem[]
): AccountNameValidationResult {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { status: 'empty', message: '' };
  }
  if (/\s/.test(trimmed)) {
    return {
      status: 'invalid',
      message: 'Nama akun tidak boleh mengandung spasi.',
    };
  }
  if (trimmed.length < 3) {
    return {
      status: 'invalid',
      message: 'Nama akun minimal 3 karakter.',
    };
  }
  if (!/^[a-zA-Z0-9._@+-]+$/.test(trimmed)) {
    return {
      status: 'invalid',
      message: 'Gunakan hanya huruf, angka, titik, garis bawah, tanda hubung, atau @.',
    };
  }

  const normalized = trimmed.toLowerCase();
  const collision = accounts.some(
    (acc) =>
      (acc.emailLogin || '').trim().toLowerCase() === normalized ||
      (acc.kodeKaryawan || '').trim().toLowerCase() === normalized
  );
  if (collision) {
    return {
      status: 'duplicate',
      message: `Nama akun "${trimmed}" sudah terdaftar. Silakan gunakan nama lain atau login.`,
    };
  }

  return {
    status: 'ok',
    message: 'Nama akun tersedia.',
  };
}

export function resolveLoginDivisiOptions(customList?: string[] | null): string[] {
  if (!Array.isArray(customList) || customList.length === 0) {
    return DEFAULT_AUTH_DIVISI_OPTIONS;
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];
  customList.forEach((raw) => {
    const code = (raw || '').trim().toUpperCase();
    if (code && !seen.has(code)) {
      seen.add(code);
      cleaned.push(code);
    }
  });
  return cleaned.length > 0 ? cleaned : DEFAULT_AUTH_DIVISI_OPTIONS;
}

export function computeLoginCooldownSeconds(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  if (failedAttempts === 3) return 15;
  if (failedAttempts === 4) return 30;
  return 60;
}

// ---------------------------------------------------------------------------
// 2. Edit Identitas active-draft helpers
// ---------------------------------------------------------------------------

export interface EditIdentitasDraftRow {
  id: string;
  fieldKey: string;
  fieldLabel: string;
  newValue: string;
}

export interface EditIdentitasDraftIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  canAutoFix: boolean;
  fixType?: 'normalize_phone' | 'dedupe_rows';
}

export interface EditIdentitasDraftEvaluation {
  issues: EditIdentitasDraftIssue[];
  blockingIssues: EditIdentitasDraftIssue[];
  readyToSave: boolean;
  autoFixableCount: number;
  dirtyRowCount: number;
  duplicateFieldKeys: string[];
  normalizedPhones: Record<string, string>;
  isoMissingLogCount: number;
}

export function normalizeFieldComparisonValue(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  const text = String(raw).trim();
  return text === '-' ? '' : text;
}

export function normalizeIndonesianPhoneDraft(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '-') return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;

  if (digits.startsWith('62')) {
    return `+${digits}`;
  }
  if (digits.startsWith('0')) {
    return `+62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `+62${digits}`;
  }
  return `+${digits}`;
}

export function isValidEmailDraft(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '-') return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Prioritizes ISO timestamp for accurate chronological sorting before falling
 * back to Indonesian localized timestamp strings.
 */
export function parseIdentitasLogTimestampMs(
  isoTimestamp?: string,
  localizedTimestamp?: string
): number {
  if (isoTimestamp) {
    const isoParsed = Date.parse(isoTimestamp);
    if (!Number.isNaN(isoParsed)) return isoParsed;
  }
  if (!localizedTimestamp) return 0;

  const direct = Date.parse(localizedTimestamp);
  if (!Number.isNaN(direct)) return direct;

  const monthMap: Record<string, number> = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    mei: 4,
    may: 4,
    jun: 5,
    jul: 6,
    agu: 7,
    aug: 7,
    sep: 8,
    okt: 9,
    oct: 9,
    nov: 10,
    des: 11,
    dec: 11,
  };

  const parts = localizedTimestamp
    .toLowerCase()
    .match(/(\d{1,2})\s+([a-z]{3,4})\s+(\d{4})(?:[,\s]+(\d{1,2})[:.](\d{2}))?/);
  if (parts) {
    const day = parseInt(parts[1], 10);
    const mStr = parts[2].slice(0, 3);
    const month = monthMap[mStr] ?? 0;
    const year = parseInt(parts[3], 10);
    const hour = parts[4] ? parseInt(parts[4], 10) : 0;
    const min = parts[5] ? parseInt(parts[5], 10) : 0;
    return new Date(year, month, day, hour, min).getTime();
  }

  return 0;
}

export function evaluateEditIdentitasDraft(params: {
  selectedIdentity: IdentitasItem;
  allIdentitasList: IdentitasItem[];
  fieldRows: EditIdentitasDraftRow[];
  alasan: string;
  changeLogs: IdentitasChangeLog[];
}): EditIdentitasDraftEvaluation {
  const { selectedIdentity, allIdentitasList, fieldRows, alasan, changeLogs } = params;
  const issues: EditIdentitasDraftIssue[] = [];
  const normalizedPhones: Record<string, string> = {};
  const fieldKeyCount = new Map<string, number>();

  let dirtyRowCount = 0;
  const recordMap = selectedIdentity as unknown as Record<string, unknown>;

  fieldRows.forEach((row) => {
    fieldKeyCount.set(row.fieldKey, (fieldKeyCount.get(row.fieldKey) || 0) + 1);
    const oldNorm = normalizeFieldComparisonValue(recordMap[row.fieldKey]);
    const newNorm = normalizeFieldComparisonValue(row.newValue);
    if (oldNorm !== newNorm) {
      dirtyRowCount += 1;
    }

    if (row.fieldKey === 'nomorHandPhone') {
      const trimmed = row.newValue.trim();
      if (trimmed && trimmed !== '-') {
        const digits = trimmed.replace(/\D/g, '');
        if (digits.length < 8 || digits.length > 15) {
          issues.push({
            id: `phone-len-${row.id}`,
            severity: 'critical',
            title: 'Format nomor HP tidak valid',
            description: `"${trimmed}" memiliki ${digits.length} digit (idealnya 8–15 digit).`,
            canAutoFix: false,
          });
        } else {
          const formatted = normalizeIndonesianPhoneDraft(trimmed);
          if (formatted && formatted !== trimmed) {
            normalizedPhones[row.id] = formatted;
            issues.push({
              id: `phone-norm-${row.id}`,
              severity: 'warning',
              title: 'Nomor HP belum berformat +62',
              description: `Dapat dirapikan dari "${trimmed}" menjadi "${formatted}" dalam 1 klik.`,
              canAutoFix: true,
              fixType: 'normalize_phone',
            });
          }

          if (formatted) {
            const cmpDigits = formatted.replace(/\D/g, '');
            const colliding = allIdentitasList.find((other) => {
              if (other.id === selectedIdentity.id) return false;
              const otherFmt = normalizeIndonesianPhoneDraft(other.nomorHandPhone || '');
              return otherFmt && otherFmt.replace(/\D/g, '') === cmpDigits;
            });
            if (colliding) {
              issues.push({
                id: `phone-dup-${row.id}`,
                severity: 'critical',
                title: 'Nomor HP sudah dipakai identitas lain',
                description: `Bentrok dengan ${colliding.namaLengkap} (#${colliding.codeId || colliding.id}).`,
                canAutoFix: false,
              });
            }
          }
        }
      }
    }

    if (row.fieldKey === 'email') {
      const trimmed = row.newValue.trim();
      if (trimmed && trimmed !== '-') {
        if (!isValidEmailDraft(trimmed)) {
          issues.push({
            id: `email-invalid-${row.id}`,
            severity: 'critical',
            title: 'Format email tidak valid',
            description: `"${trimmed}" belum mengikuti format nama@domain.com.`,
            canAutoFix: false,
          });
        } else {
          const lower = trimmed.toLowerCase();
          const colliding = allIdentitasList.find(
            (other) =>
              other.id !== selectedIdentity.id &&
              (other.email || '').trim().toLowerCase() === lower
          );
          if (colliding) {
            issues.push({
              id: `email-dup-${row.id}`,
              severity: 'critical',
              title: 'Email sudah dipakai identitas lain',
              description: `Bentrok dengan ${colliding.namaLengkap} (#${colliding.codeId || colliding.id}).`,
              canAutoFix: false,
            });
          }
        }
      }
    }
  });

  const duplicateFieldKeys: string[] = [];
  fieldKeyCount.forEach((count, key) => {
    if (count > 1) duplicateFieldKeys.push(key);
  });

  if (duplicateFieldKeys.length > 0) {
    issues.push({
      id: 'dup-field-rows',
      severity: 'critical',
      title: 'Ada baris kolom yang ganda',
      description: `${duplicateFieldKeys.length} kolom dipilih lebih dari satu kali pada draf. Rapikan agar riwayat perubahan tidak bertabrakan.`,
      canAutoFix: true,
      fixType: 'dedupe_rows',
    });
  }

  if (dirtyRowCount > 0 && !alasan.trim()) {
    issues.push({
      id: 'missing-reason',
      severity: 'warning',
      title: 'Alasan perubahan belum diisi',
      description: `Terdapat ${dirtyRowCount} kolom yang diubah. Isi alasan sebelum menyimpan ke audit trail.`,
      canAutoFix: false,
    });
  }

  const userLogs = changeLogs.filter((l) => l.identitasId === selectedIdentity.id);
  const isoMissingLogCount = userLogs.filter(
    (l) => !l.isoTimestamp || Number.isNaN(Date.parse(l.isoTimestamp))
  ).length;
  if (isoMissingLogCount > 0) {
    issues.push({
      id: 'legacy-iso-logs',
      severity: 'info',
      title: `${isoMissingLogCount} log lama tanpa stempel waktu ISO`,
      description: 'Pengurutan otomatis memakai tanggal teks sebagai cadangan agar urutan riwayat tetap akurat.',
      canAutoFix: false,
    });
  }

  const blockingIssues = issues.filter((i) => i.severity === 'critical');
  const autoFixableCount = issues.filter((i) => i.canAutoFix).length;
  const readyToSave =
    dirtyRowCount > 0 && alasan.trim().length > 0 && blockingIssues.length === 0;

  return {
    issues,
    blockingIssues,
    readyToSave,
    autoFixableCount,
    dirtyRowCount,
    duplicateFieldKeys,
    normalizedPhones,
    isoMissingLogCount,
  };
}

// ---------------------------------------------------------------------------
// 3. Tentang FAQ hygiene helpers
// ---------------------------------------------------------------------------

export function normalizeTentangCategoryName(raw: string): string {
  return (raw || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function isEmptyTentangKeterangan(val?: string): boolean {
  const text = (val || '').trim();
  return !text || text === '-';
}

export interface TentangFaqHygieneIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'duplicate' | 'casing' | 'empty_keterangan' | 'unused';
  title: string;
  description: string;
  canAutoFix: boolean;
}

export interface TentangFaqHygieneDigest {
  usageCountByKey: Record<string, number>;
  duplicateIds: string[];
  casingDriftIds: string[];
  emptyKeteranganIds: string[];
  unusedIds: string[];
  flaggedIds: string[];
  issues: TentangFaqHygieneIssue[];
  totalIssueCount: number;
  criticalCount: number;
  autoFixableCount: number;
}

export function evaluateTentangFaqHygiene(
  items: TentangFaqItem[],
  faqList: FaqItem[]
): TentangFaqHygieneDigest {
  const usageCountByKey: Record<string, number> = {};
  faqList.forEach((faq) => {
    const key = normalizeTentangCategoryName(faq.tentang);
    if (key) {
      usageCountByKey[key] = (usageCountByKey[key] || 0) + 1;
    }
  });

  const idsByKey = new Map<string, TentangFaqItem[]>();
  const casingDriftIds: string[] = [];
  const emptyKeteranganIds: string[] = [];
  const unusedIds: string[] = [];

  items.forEach((it) => {
    const normalized = normalizeTentangCategoryName(it.tentang);
    const group = idsByKey.get(normalized) || [];
    group.push(it);
    idsByKey.set(normalized, group);

    if (it.tentang !== normalized) {
      casingDriftIds.push(it.id);
    }
    if (isEmptyTentangKeterangan(it.keterangan)) {
      emptyKeteranganIds.push(it.id);
    }
    if ((usageCountByKey[normalized] || 0) === 0) {
      unusedIds.push(it.id);
    }
  });

  const duplicateIds: string[] = [];
  const duplicateNames: string[] = [];
  idsByKey.forEach((group, key) => {
    if (key && group.length > 1) {
      duplicateNames.push(key);
      group.forEach((g) => duplicateIds.push(g.id));
    }
  });

  const issues: TentangFaqHygieneIssue[] = [];

  if (duplicateNames.length > 0) {
    issues.push({
      id: 'tentang-dup',
      severity: 'critical',
      category: 'duplicate',
      title: `${duplicateNames.length} kategori duplikat terdeteksi`,
      description: `Nama ganda setelah perapian: ${duplicateNames.slice(0, 4).join(', ')}${
        duplicateNames.length > 4 ? ` (+${duplicateNames.length - 4})` : ''
      }. Tinjau dan hapus salah satunya secara manual.`,
      canAutoFix: false,
    });
  }

  if (casingDriftIds.length > 0) {
    issues.push({
      id: 'tentang-casing',
      severity: 'warning',
      category: 'casing',
      title: `${casingDriftIds.length} kategori belum rapi huruf/spasi`,
      description:
        'Dapat diselaraskan ke huruf kapital & spasi tunggal secara otomatis dalam 1 klik.',
      canAutoFix: true,
    });
  }

  if (emptyKeteranganIds.length > 0) {
    issues.push({
      id: 'tentang-empty-ket',
      severity: 'info',
      category: 'empty_keterangan',
      title: `${emptyKeteranganIds.length} kategori belum memiliki keterangan`,
      description:
        'Gunakan tombol mata di toolbar untuk menyembunyikan baris kosong atau lengkapi deskripsinya.',
      canAutoFix: false,
    });
  }

  if (unusedIds.length > 0) {
    issues.push({
      id: 'tentang-unused',
      severity: 'info',
      category: 'unused',
      title: `${unusedIds.length} kategori belum dipakai di FAQ mana pun`,
      description:
        'Aman untuk ditinjau apakah masih diperlukan atau perlu diisi pertanyaan FAQ.',
      canAutoFix: false,
    });
  }

  const flaggedSet = new Set<string>([
    ...duplicateIds,
    ...casingDriftIds,
    ...emptyKeteranganIds,
    ...unusedIds,
  ]);

  return {
    usageCountByKey,
    duplicateIds,
    casingDriftIds,
    emptyKeteranganIds,
    unusedIds,
    flaggedIds: Array.from(flaggedSet),
    issues,
    totalIssueCount: issues.length,
    criticalCount: issues.filter((i) => i.severity === 'critical').length,
    autoFixableCount: casingDriftIds.length,
  };
}

export function executeOneClickNormalizeTentangFaq(params: {
  items: TentangFaqItem[];
  onBulkSaveItems?: (updated: TentangFaqItem[]) => void;
}): { normalizedCount: number; updated: TentangFaqItem[] } {
  const { items, onBulkSaveItems } = params;
  let normalizedCount = 0;

  const updated = items.map((it) => {
    const cleanTentang = normalizeTentangCategoryName(it.tentang);
    const rawKet = (it.keterangan || '').trim().replace(/\s+/g, ' ');
    const cleanKet = rawKet || '-';
    const changed = cleanTentang !== it.tentang || cleanKet !== (it.keterangan ?? '-');
    if (changed) normalizedCount += 1;
    return stripUndefinedForFirestore({
      ...it,
      tentang: cleanTentang,
      keterangan: cleanKet,
    });
  });

  if (normalizedCount > 0) {
    if (onBulkSaveItems) {
      onBulkSaveItems(updated);
    } else {
      saveTentangFaqList(updated);
    }
    emitAuthIdentitasFaqUpdated();
  }

  return { normalizedCount, updated };
}
