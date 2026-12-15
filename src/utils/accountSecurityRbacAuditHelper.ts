import { AccountItem } from '../accountData';
import {
  AuditAnomalyJobReport,
  CentralAuditLogEntry,
  DivisionAccessRule,
  KaryawanItem,
  LoginActivityRecord,
  MergeSessionRecord,
  PermissionKey,
  RbacPolicyConfig,
  UserRole,
} from '../types';
import {
  DEFAULT_DIVISION_RULES,
  normalizeRbacConfig,
  resolveEffectiveRole,
} from './rbacManager';
import { hashPassword, isHashedPassword } from './passwordHash';
import {
  formatAuditTimestamp,
  loadCentralAuditLogs,
  saveCentralAuditLogs,
  dispatchAuditEvent,
} from './auditEventBus';
import {
  MAX_LOGIN_ACTIVITY_RECORDS,
  saveLocalLoginActivityLogs,
} from './loginActivityHelper';
import {
  auditAnomalyWorker,
  getLogEpoch,
  saveAnomalyStatusOverride,
} from './auditAnomalyDetector';

export const ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT =
  'yppln_account_security_audit_updated_v1';

export function emitAccountSecurityAuditUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT));
  } catch {
    // Ignore non-browser environments
  }
}

export type SecurityAuditPillar = 'credential' | 'rbac' | 'session' | 'audit';
export type SecurityIssueSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface AccountSecurityAuditIssue {
  id: string;
  pillar: SecurityAuditPillar;
  issueType: string;
  severity: SecurityIssueSeverity;
  title: string;
  description: string;
  recommendation: string;
  canAutoFix: boolean;
  targetType: 'account' | 'karyawan' | 'rbac' | 'session' | 'audit_log' | 'anomaly';
  targetId: string;
  targetLabel: string;
  divisionCode?: string;
}

export interface AccountSecurityRbacAuditDigest {
  credentialIssues: AccountSecurityAuditIssue[];
  rbacIssues: AccountSecurityAuditIssue[];
  sessionIssues: AccountSecurityAuditIssue[];
  auditIssues: AccountSecurityAuditIssue[];
  allIssues: AccountSecurityAuditIssue[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  highCount: number;
  autoFixableCount: number;
  stats: {
    totalServiceAccounts: number;
    activeServiceAccounts: number;
    weakPasswordCount: number;
    totalMembers: number;
    activeMembers: number;
    hashedMemberCount: number;
    activeSessionsCount: number;
    unresolvedAnomaliesCount: number;
    totalAuditLogsCount: number;
  };
}

const WEAK_PASSWORD_SET = new Set([
  '',
  '1234',
  '12345',
  '123456',
  '12345678',
  'password',
  'password123',
  'admin',
  'admin123',
  'qwerty',
  'yppln123',
  'sapa123',
]);

const SENSITIVE_RESTRICTED_PERMS: PermissionKey[] = [
  'deleteData',
  'manageAccountsAndRoles',
  'undoMerge',
];

const STALE_SESSION_DAYS = 7;
const STALE_SESSION_MS = STALE_SESSION_DAYS * 24 * 60 * 60 * 1000;
const AUDIT_CLOUD_WARNING_THRESHOLD = 460;
const AUDIT_CLOUD_SAFE_TARGET = 420;

export function generateStrongServicePassword(length: number = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const getRand = (max: number): number => {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars: string[] = [
    upper[getRand(upper.length)],
    lower[getRand(lower.length)],
    digits[getRand(digits.length)],
    symbols[getRand(symbols.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(all[getRand(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRand(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function isWeakServicePassword(password?: string): boolean {
  const raw = (password || '').trim();
  if (!raw || raw.length < 8) return true;
  if (WEAK_PASSWORD_SET.has(raw.toLowerCase())) return true;
  const hasLetter = /[a-zA-Z]/.test(raw);
  const hasDigit = /\d/.test(raw);
  return !hasLetter || !hasDigit;
}

function normalizeNameToken(val?: string): string {
  return (val || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingMemberForHolder(
  holderText: string,
  members: KaryawanItem[]
): KaryawanItem | undefined {
  const normHolder = normalizeNameToken(holderText);
  if (!normHolder) return undefined;

  return members.find((m) => {
    const full = normalizeNameToken(m.namaLengkap);
    const nick = normalizeNameToken(m.namaPanggilan);
    if (full && (normHolder.includes(full) || full.includes(normHolder))) {
      return true;
    }
    if (nick && nick.length >= 3 && normHolder.includes(nick)) {
      return true;
    }
    return false;
  });
}

function severityRank(sev: SecurityIssueSeverity): number {
  switch (sev) {
    case 'CRITICAL':
      return 0;
    case 'HIGH':
      return 1;
    case 'MEDIUM':
      return 2;
    case 'LOW':
      return 3;
  }
}

export function buildAccountSecurityRbacAuditDigest(params: {
  accountList?: AccountItem[];
  karyawanList?: KaryawanItem[];
  rbacConfig?: RbacPolicyConfig | null;
  loginActivityLogs?: LoginActivityRecord[];
  centralAuditLogs?: CentralAuditLogEntry[];
  mergeSessionRecords?: MergeSessionRecord[];
  anomalyReport?: AuditAnomalyJobReport;
  currentSessionId?: string;
}): AccountSecurityRbacAuditDigest {
  const {
    accountList = [],
    karyawanList = [],
    rbacConfig,
    loginActivityLogs = [],
    centralAuditLogs = [],
    mergeSessionRecords = [],
    anomalyReport,
    currentSessionId = '',
  } = params;

  const credentialIssues: AccountSecurityAuditIssue[] = [];
  const rbacIssues: AccountSecurityAuditIssue[] = [];
  const sessionIssues: AccountSecurityAuditIssue[] = [];
  const auditIssues: AccountSecurityAuditIssue[] = [];

  const nowMs = Date.now();
  const memberById = new Map(karyawanList.map((m) => [m.id, m]));

  // PILAR 1: Kredensial Akun Layanan & Pemegang PIC
  let weakPasswordCount = 0;

  accountList.forEach((acc) => {
    const divCode = (acc.divisi || 'UMM').trim().toUpperCase();
    const label = `${acc.jenisAccount || 'Akun'} · ${acc.namaAccount || acc.id}`;

    if (acc.aktif && isWeakServicePassword(acc.password)) {
      weakPasswordCount += 1;
      credentialIssues.push({
        id: `cred-weak-pwd-${acc.id}`,
        pillar: 'credential',
        issueType: 'weak_service_password',
        severity: 'HIGH',
        title: `Password akun layanan lemah: ${acc.namaAccount}`,
        description: `Akun aktif ${acc.jenisAccount} (${divCode}) memakai sandi lemah/pendek (< 8 karakter atau pola umum).`,
        recommendation: 'Rotasi otomatis ke sandi acak kuat 14 karakter (CSPRNG).',
        canAutoFix: true,
        targetType: 'account',
        targetId: acc.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    }

    const holderStr = (acc.pemegang || '').trim();
    const matchedMember = findMatchingMemberForHolder(holderStr, karyawanList);
    if (acc.aktif && (!holderStr || holderStr === '-')) {
      credentialIssues.push({
        id: `cred-blank-holder-${acc.id}`,
        pillar: 'credential',
        issueType: 'blank_service_holder',
        severity: 'HIGH',
        title: `Pemegang PIC akun layanan kosong: ${acc.namaAccount}`,
        description: `Akun aktif divisi ${divCode} belum memiliki penanggung jawab (PIC) yang tercatat.`,
        recommendation: `Tetapkan Kepala Divisi/anggota aktif ${divCode} sebagai pemegang PIC.`,
        canAutoFix: karyawanList.some((m) => m.aktif),
        targetType: 'account',
        targetId: acc.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    } else if (acc.aktif && matchedMember && !matchedMember.aktif) {
      credentialIssues.push({
        id: `cred-inactive-holder-${acc.id}`,
        pillar: 'credential',
        issueType: 'inactive_service_holder',
        severity: 'CRITICAL',
        title: `Akun layanan masih dipegang anggota nonaktif: ${matchedMember.namaLengkap}`,
        description: `${acc.namaAccount} (${divCode}) masih tercatat dipegang oleh ${matchedMember.namaLengkap} yang berstatus Tidak Aktif.`,
        recommendation: `Alihkan PIC ke Kepala Divisi atau admin aktif ${divCode}.`,
        canAutoFix: karyawanList.some((m) => m.aktif),
        targetType: 'account',
        targetId: acc.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    }

    if (!acc.aktif && !(acc.alasanTidakAktif || '').trim()) {
      credentialIssues.push({
        id: `cred-inactive-reason-${acc.id}`,
        pillar: 'credential',
        issueType: 'missing_inactive_reason',
        severity: 'LOW',
        title: `Alasan nonaktif akun belum diisi: ${acc.namaAccount}`,
        description: `Akun layanan nonaktif belum memiliki catatan alasan penonaktifan untuk audit.`,
        recommendation: 'Isi alasan arsip keamanan standar secara otomatis.',
        canAutoFix: true,
        targetType: 'account',
        targetId: acc.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    }

    const link = (acc.linkLogin || '').trim();
    if (acc.aktif && (link.startsWith('http://') || !link)) {
      credentialIssues.push({
        id: `cred-insecure-link-${acc.id}`,
        pillar: 'credential',
        issueType: 'insecure_or_missing_login_link',
        severity: 'MEDIUM',
        title: `Tautan login tidak aman/kosong: ${acc.namaAccount}`,
        description: link
          ? `Tautan login (${link}) masih menggunakan protokol HTTP tidak terenkripsi.`
          : 'Tautan portal login belum diisi pada akun layanan aktif.',
        recommendation: 'Tingkatkan ke HTTPS atau isi portal domain resmi.',
        canAutoFix: true,
        targetType: 'account',
        targetId: acc.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    }
  });

  const serviceAccMap = new Map<string, AccountItem[]>();
  accountList.forEach((acc) => {
    const key = `${(acc.jenisAccount || '').trim().toLowerCase()}::${(acc.namaAccount || '').trim().toLowerCase()}`;
    if (!key || key === '::') return;
    const arr = serviceAccMap.get(key) || [];
    arr.push(acc);
    serviceAccMap.set(key, arr);
  });
  serviceAccMap.forEach((group) => {
    if (group.length > 1) {
      const first = group[0];
      credentialIssues.push({
        id: `cred-dup-service-${first.id}`,
        pillar: 'credential',
        issueType: 'duplicate_service_account',
        severity: 'MEDIUM',
        title: `Duplikasi entri akun layanan: ${first.namaAccount} (${group.length}x)`,
        description: `Terdapat ${group.length} entri akun ${first.jenisAccount} dengan identitas sama (${group.map((g) => g.divisi).join(', ')}).`,
        recommendation: 'Tinjau dan gabungkan atau nonaktifkan entri ganda di List Account.',
        canAutoFix: false,
        targetType: 'account',
        targetId: first.id,
        targetLabel: `${first.jenisAccount} · ${first.namaAccount}`,
        divisionCode: first.divisi,
      });
    }
  });

  const loginEmailBuckets = new Map<string, KaryawanItem[]>();
  let hashedMemberCount = 0;

  karyawanList.forEach((m) => {
    const divCode = (m.divisi || 'UMM').trim().toUpperCase();
    const label = `${m.kodeKaryawan || '-'} · ${m.namaLengkap}`;

    if (m.password && isHashedPassword(m.password)) {
      hashedMemberCount += 1;
    } else if (m.password && m.password.trim()) {
      credentialIssues.push({
        id: `cred-plaintext-member-${m.id}`,
        pillar: 'credential',
        issueType: 'plaintext_member_password',
        severity: 'CRITICAL',
        title: `Password anggota masih plaintext: ${m.namaLengkap}`,
        description: `Akun login internal (${m.kodeKaryawan}) belum ter-hash SHA-256 salted.`,
        recommendation: 'Migrasi hash SHA-256 salted 1-klik tanpa mengubah password asli pengguna.',
        canAutoFix: true,
        targetType: 'karyawan',
        targetId: m.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    }

    if (m.aktif && m.tanggalBerhenti && m.tanggalBerhenti.trim() && m.tanggalBerhenti.trim() !== '-') {
      credentialIssues.push({
        id: `cred-terminated-active-${m.id}`,
        pillar: 'credential',
        issueType: 'terminated_member_still_active',
        severity: 'CRITICAL',
        title: `Anggota sudah berhenti masih aktif login: ${m.namaLengkap}`,
        description: `Tanggal berhenti tercatat (${m.tanggalBerhenti}), namun status akun masih Aktif.`,
        recommendation: 'Nonaktifkan status login anggota secara otomatis.',
        canAutoFix: true,
        targetType: 'karyawan',
        targetId: m.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    }

    const emailKey = (m.emailLogin || '').trim().toLowerCase();
    if (m.aktif && !emailKey) {
      credentialIssues.push({
        id: `cred-empty-login-${m.id}`,
        pillar: 'credential',
        issueType: 'empty_member_login',
        severity: 'HIGH',
        title: `Username/email login kosong: ${m.namaLengkap}`,
        description: `Anggota aktif belum memiliki email/username login yang terisi.`,
        recommendation: 'Hasilkan ID login unik berbasis nama & kode karyawan.',
        canAutoFix: true,
        targetType: 'karyawan',
        targetId: m.id,
        targetLabel: label,
        divisionCode: divCode,
      });
    } else if (emailKey) {
      const bucket = loginEmailBuckets.get(emailKey) || [];
      bucket.push(m);
      loginEmailBuckets.set(emailKey, bucket);
    }
  });

  loginEmailBuckets.forEach((bucket, loginVal) => {
    const activeBucket = bucket.filter((b) => b.aktif);
    if (activeBucket.length > 1) {
      activeBucket.slice(1).forEach((dup) => {
        credentialIssues.push({
          id: `cred-dup-login-${dup.id}`,
          pillar: 'credential',
          issueType: 'duplicate_member_login',
          severity: 'CRITICAL',
          title: `Username login ganda (${loginVal}): ${dup.namaLengkap}`,
          description: `Dipakai bersamaan oleh ${activeBucket.map((x) => x.namaLengkap).join(', ')}.`,
          recommendation: 'Berikan akhiran kode karyawan unik agar login tidak bertabrakan.',
          canAutoFix: true,
          targetType: 'karyawan',
          targetId: dup.id,
          targetLabel: `${dup.kodeKaryawan} · ${dup.namaLengkap}`,
          divisionCode: dup.divisi,
        });
      });
    }
  });

  // PILAR 2: Kepatuhan RBAC Role & Matriks Divisi
  const normalizedPolicy = normalizeRbacConfig(rbacConfig);
  if (!rbacConfig || !rbacConfig.rolePermissions || !rbacConfig.divisionRules) {
    rbacIssues.push({
      id: 'rbac-uninitialized-policy',
      pillar: 'rbac',
      issueType: 'uninitialized_rbac_policy',
      severity: 'HIGH',
      title: 'Konfigurasi RBAC belum ternormalisasi penuh',
      description: 'Matriks role/divisi belum tersinkronisasi dengan skema RBAC terbaru.',
      recommendation: 'Normalisasi & kunci kebijakan standar Super Admin 1-klik.',
      canAutoFix: true,
      targetType: 'rbac',
      targetId: 'rbac_permissions',
      targetLabel: 'Kebijakan RBAC Global',
    });
  } else {
    const sa = normalizedPolicy.rolePermissions.super_admin;
    if (!sa.viewHome || !sa.viewAuditLog || !sa.manageAnomalies || !sa.manageAccountsAndRoles) {
      rbacIssues.push({
        id: 'rbac-super-admin-locked',
        pillar: 'rbac',
        issueType: 'super_admin_safety_missing',
        severity: 'CRITICAL',
        title: 'Hak keselamatan Super Admin ada yang nonaktif',
        description: 'Super Admin kehilangan izin inti manajemen akun/audit/beranda.',
        recommendation: 'Pulihkan hak keselamatan wajib Super Admin.',
        canAutoFix: true,
        targetType: 'rbac',
        targetId: 'rbac_permissions',
        targetLabel: 'Role Super Admin',
      });
    }
  }

  const usedDivisions = new Set<string>();
  karyawanList.forEach((m) => {
    const d = (m.divisi || '').trim().toUpperCase();
    if (d) usedDivisions.add(d);
  });
  accountList.forEach((a) => {
    const d = (a.divisi || '').trim().toUpperCase();
    if (d) usedDivisions.add(d);
  });

  usedDivisions.forEach((divCode) => {
    if (!normalizedPolicy.divisionRules[divCode]) {
      rbacIssues.push({
        id: `rbac-unregistered-div-${divCode}`,
        pillar: 'rbac',
        issueType: 'unregistered_division_rule',
        severity: 'HIGH',
        title: `Divisi "${divCode}" belum terdaftar di aturan RBAC`,
        description: `Terdapat anggota/akun di divisi ${divCode}, namun aturan akses divisinya belum terkonfigurasi.`,
        recommendation: `Daftarkan aturan modul default untuk Divisi ${divCode}.`,
        canAutoFix: true,
        targetType: 'rbac',
        targetId: `div-${divCode}`,
        targetLabel: `Divisi ${divCode}`,
        divisionCode: divCode,
      });
    }
  });

  let activeSuperAdminCount = 0;
  karyawanList.forEach((m) => {
    const effRole = resolveEffectiveRole(m);
    if (m.aktif && effRole === 'super_admin') {
      activeSuperAdminCount += 1;
    }

    if (!m.role) {
      rbacIssues.push({
        id: `rbac-implicit-role-${m.id}`,
        pillar: 'rbac',
        issueType: 'missing_explicit_role',
        severity: 'MEDIUM',
        title: `Role eksplisit belum ditetapkan: ${m.namaLengkap}`,
        description: `Anggota masih mengandalkan fallback role lama (${effRole}).`,
        recommendation: `Tetapkan role eksplisit "${effRole}" pada profil anggota.`,
        canAutoFix: true,
        targetType: 'karyawan',
        targetId: m.id,
        targetLabel: `${m.kodeKaryawan} · ${m.namaLengkap}`,
        divisionCode: m.divisi,
      });
    }

    if (m.customPermissions) {
      const riskyGranted = SENSITIVE_RESTRICTED_PERMS.filter(
        (perm) => m.customPermissions?.[perm] === true
      );
      if (riskyGranted.length > 0 && (!m.aktif || effRole === 'viewer')) {
        rbacIssues.push({
          id: `rbac-risky-override-${m.id}`,
          pillar: 'rbac',
          issueType: 'risky_custom_permission_override',
          severity: 'CRITICAL',
          title: `Override hak sensitif berisiko pada ${m.namaLengkap} (${!m.aktif ? 'Nonaktif' : 'Viewer'})`,
          description: `Memiliki override izin sensitif (${riskyGranted.join(', ')}) di luar batas role ${effRole}.`,
          recommendation: 'Cabut override izin sensitif secara otomatis.',
          canAutoFix: true,
          targetType: 'karyawan',
          targetId: m.id,
          targetLabel: `${m.kodeKaryawan} · ${m.namaLengkap}`,
          divisionCode: m.divisi,
        });
      }
    }
  });

  if (karyawanList.length > 0 && activeSuperAdminCount === 0) {
    rbacIssues.push({
      id: 'rbac-no-active-super-admin',
      pillar: 'rbac',
      issueType: 'zero_active_super_admin',
      severity: 'CRITICAL',
      title: 'Tidak ada Super Admin aktif di sistem',
      description: 'Risiko terkunci: tidak ada akun aktif dengan role super_admin.',
      recommendation: 'Aktifkan/pulihkan role Super Admin untuk pengelola utama.',
      canAutoFix: true,
      targetType: 'rbac',
      targetId: 'super-admin-recovery',
      targetLabel: 'Pemulihan Super Admin',
    });
  }

  // PILAR 3: Pengawasan Aktivitas Login & Sesi Perangkat
  const activeSessions = loginActivityLogs.filter((s) => s.status === 'active');
  const activeSessionsByUserDevice = new Map<string, LoginActivityRecord[]>();
  const activeSessionsByUser = new Map<string, LoginActivityRecord[]>();

  activeSessions.forEach((sess) => {
    const member = memberById.get(sess.userId);
    const label = `${sess.namaLengkap} · ${sess.deviceLabel}`;

    if (member && !member.aktif) {
      sessionIssues.push({
        id: `sess-inactive-member-${sess.id}`,
        pillar: 'session',
        issueType: 'inactive_member_active_session',
        severity: 'CRITICAL',
        title: `Sesi masih aktif untuk anggota nonaktif: ${sess.namaLengkap}`,
        description: `Perangkat "${sess.deviceLabel}" masih berstatus active meskipun akun anggota sudah nonaktif.`,
        recommendation: 'Putus (revoke) sesi perangkat seketika.',
        canAutoFix: true,
        targetType: 'session',
        targetId: sess.id,
        targetLabel: label,
        divisionCode: sess.divisi,
      });
    }

    const lastActiveMs = Date.parse(sess.lastActiveAt || sess.loginAt || '');
    const isCurrent = Boolean(currentSessionId && sess.sessionId === currentSessionId);
    if (!isCurrent && !isNaN(lastActiveMs) && nowMs - lastActiveMs > STALE_SESSION_MS) {
      const daysIdle = Math.floor((nowMs - lastActiveMs) / (24 * 60 * 60 * 1000));
      sessionIssues.push({
        id: `sess-stale-${sess.id}`,
        pillar: 'session',
        issueType: 'stale_multi_device_session',
        severity: 'HIGH',
        title: `Sesi idle > ${STALE_SESSION_DAYS} hari masih aktif: ${sess.namaLengkap}`,
        description: `Perangkat "${sess.deviceLabel}" tidak aktif selama ${daysIdle} hari namun belum logout.`,
        recommendation: 'Putus sesi perangkat usang otomatis.',
        canAutoFix: true,
        targetType: 'session',
        targetId: sess.id,
        targetLabel: label,
        divisionCode: sess.divisi,
      });
    }

    if (member) {
      const actualRole = resolveEffectiveRole(member);
      const actualDiv = (member.divisi || 'UMM').trim().toUpperCase();
      if (sess.role !== actualRole || (sess.divisi || '').toUpperCase() !== actualDiv) {
        sessionIssues.push({
          id: `sess-drift-${sess.id}`,
          pillar: 'session',
          issueType: 'outdated_session_role_or_divisi',
          severity: 'MEDIUM',
          title: `Metadata role/divisi sesi tidak sinkron: ${sess.namaLengkap}`,
          description: `Sesi mencatat ${sess.role}/${sess.divisi}, sedangkan profil anggota saat ini ${actualRole}/${actualDiv}.`,
          recommendation: 'Sinkronkan snapshot role & divisi sesi dengan profil terbaru.',
          canAutoFix: true,
          targetType: 'session',
          targetId: sess.id,
          targetLabel: label,
          divisionCode: actualDiv,
        });
      }
    }

    const deviceKey = `${sess.userId}::${(sess.deviceLabel || '').toLowerCase()}`;
    const devArr = activeSessionsByUserDevice.get(deviceKey) || [];
    devArr.push(sess);
    activeSessionsByUserDevice.set(deviceKey, devArr);

    const userArr = activeSessionsByUser.get(sess.userId) || [];
    userArr.push(sess);
    activeSessionsByUser.set(sess.userId, userArr);
  });

  activeSessionsByUserDevice.forEach((arr) => {
    if (arr.length <= 1) return;
    const sorted = [...arr].sort((a, b) => {
      if (currentSessionId && a.sessionId === currentSessionId) return -1;
      if (currentSessionId && b.sessionId === currentSessionId) return 1;
      return Date.parse(b.lastActiveAt || b.loginAt) - Date.parse(a.lastActiveAt || a.loginAt);
    });
    sorted.slice(1).forEach((dupSess) => {
      if (currentSessionId && dupSess.sessionId === currentSessionId) return;
      sessionIssues.push({
        id: `sess-dup-device-${dupSess.id}`,
        pillar: 'session',
        issueType: 'duplicate_device_active_session',
        severity: 'MEDIUM',
        title: `Sesi ganda di perangkat sama: ${dupSess.namaLengkap}`,
        description: `Terdapat ${arr.length} sesi aktif di "${dupSess.deviceLabel}". Sesi lama berisiko membebani sinkronisasi.`,
        recommendation: 'Pertahankan sesi terbaru dan putus sesi duplikat lama.',
        canAutoFix: true,
        targetType: 'session',
        targetId: dupSess.id,
        targetLabel: `${dupSess.namaLengkap} · ${dupSess.deviceLabel}`,
        divisionCode: dupSess.divisi,
      });
    });
  });

  activeSessionsByUser.forEach((arr) => {
    const distinctDevices = new Set(arr.map((a) => a.deviceLabel));
    if (distinctDevices.size > 3) {
      const newest = arr[0];
      sessionIssues.push({
        id: `sess-multidev-${newest.userId}`,
        pillar: 'session',
        issueType: 'excessive_multi_device_login',
        severity: 'MEDIUM',
        title: `${newest.namaLengkap} aktif di ${distinctDevices.size} perangkat berbeda`,
        description: `Terdeteksi login paralel pada ${Array.from(distinctDevices).join(', ')}.`,
        recommendation: 'Tinjau daftar perangkat pada tab Aktivitas Login & Sesi.',
        canAutoFix: false,
        targetType: 'session',
        targetId: newest.id,
        targetLabel: `${newest.namaLengkap} (${distinctDevices.size} perangkat)`,
        divisionCode: newest.divisi,
      });
    }
  });

  // PILAR 4: Integritas Audit Log Terpusat & Anomali Keamanan
  const activeFlags = (anomalyReport?.flags || []).filter((f) => f.status === 'ACTIVE');
  activeFlags.forEach((flag) => {
    const authorsLabel =
      Array.from(
        new Set((flag.matchingLogs || []).map((l) => l.author).filter(Boolean))
      ).join(', ') || 'admin';
    auditIssues.push({
      id: `audit-anomaly-${flag.id}`,
      pillar: 'audit',
      issueType: 'active_security_anomaly',
      severity: flag.severity === 'HIGH' ? 'CRITICAL' : 'HIGH',
      title: `Anomali aktif: ${flag.recordTitle} (${flag.field})`,
      description: `${flag.changeCount}x perubahan dalam ${flag.windowDays} hari oleh ${authorsLabel}.`,
      recommendation: 'Tandai dalam investigasi/selesai (simulasi) & jalankan pindai ulang.',
      canAutoFix: true,
      targetType: 'anomaly',
      targetId: flag.id,
      targetLabel: `${flag.recordId} · ${flag.recordTitle}`,
    });
  });

  const existingMergeAuditIds = new Set(
    centralAuditLogs
      .map(
        (l) =>
          l.metadata?.mergeRecordId ||
          (l.id.startsWith('audit-merge-') ? l.id.replace('audit-merge-', '') : '')
      )
      .filter(Boolean)
  );
  mergeSessionRecords.forEach((rec) => {
    if (!existingMergeAuditIds.has(rec.id)) {
      auditIssues.push({
        id: `audit-missing-merge-${rec.id}`,
        pillar: 'audit',
        issueType: 'missing_merge_audit_trail',
        severity: 'HIGH',
        title: `Jejak audit sesi merge belum tercatat: ${rec.primaryName}`,
        description: `Penggabungan dengan ${rec.secondaryName} (${rec.similarityScore}%) belum ada di histori Audit Log pusat.`,
        recommendation: 'Pulihkan (backfill) entri audit merge secara otomatis tanpa field undefined.',
        canAutoFix: true,
        targetType: 'audit_log',
        targetId: rec.id,
        targetLabel: `${rec.primaryCodeId} ${rec.primaryName}`,
      });
    }
  });

  const seenAuditIds = new Set<string>();
  let dupAuditCount = 0;
  let malformedAuditCount = 0;
  centralAuditLogs.forEach((entry) => {
    if (seenAuditIds.has(entry.id)) {
      dupAuditCount += 1;
    } else {
      seenAuditIds.add(entry.id);
    }
    const epoch = getLogEpoch(entry);
    if (!epoch || !(entry.author || '').trim() || !(entry.recordId || '').trim()) {
      malformedAuditCount += 1;
    }
  });

  if (dupAuditCount > 0) {
    auditIssues.push({
      id: 'audit-dup-ids',
      pillar: 'audit',
      issueType: 'duplicate_audit_log_id',
      severity: 'MEDIUM',
      title: `${dupAuditCount} entri Audit Log memiliki ID duplikat`,
      description: 'ID audit ganda dapat mengganggu pengurutan kronologis & sinkronisasi Firestore.',
      recommendation: 'Deduplikasi entri Audit Log secara otomatis.',
      canAutoFix: true,
      targetType: 'audit_log',
      targetId: 'dup-audit-ids',
      targetLabel: 'Deduplikasi Audit Log',
    });
  }

  if (malformedAuditCount > 0) {
    auditIssues.push({
      id: 'audit-malformed-entries',
      pillar: 'audit',
      issueType: 'malformed_audit_timestamp_or_author',
      severity: 'MEDIUM',
      title: `${malformedAuditCount} entri Audit Log kekurangan timestamp/aktor/ID`,
      description: 'Terdapat entri audit tanpa isoTimestamp valid, author, atau recordId.',
      recommendation: 'Lengkapi metadata standar entri audit otomatis.',
      canAutoFix: true,
      targetType: 'audit_log',
      targetId: 'malformed-audit-entries',
      targetLabel: 'Normalisasi Metadata Audit',
    });
  }

  if (centralAuditLogs.length > AUDIT_CLOUD_WARNING_THRESHOLD) {
    auditIssues.push({
      id: 'audit-capacity-warning',
      pillar: 'audit',
      issueType: 'cloud_audit_capacity_warning',
      severity: 'LOW',
      title: `Kapasitas Audit Log mendekati batas cloud (${centralAuditLogs.length}/500)`,
      description: `Penyimpanan dokumen cloud dibatasi 500 entri. Saat ini terisi ${centralAuditLogs.length} entri.`,
      recommendation: `Pangkas aman ke ${AUDIT_CLOUD_SAFE_TARGET} entri terbaru agar sinkronisasi cloud tetap lancar.`,
      canAutoFix: true,
      targetType: 'audit_log',
      targetId: 'capacity-trim',
      targetLabel: 'Optimasi Kapasitas Cloud Audit',
    });
  }

  const sortIssues = (list: AccountSecurityAuditIssue[]) =>
    [...list].sort((a, b) => severityRank(a.severity) - severityRank(b.severity));

  const sortedCred = sortIssues(credentialIssues);
  const sortedRbac = sortIssues(rbacIssues);
  const sortedSession = sortIssues(sessionIssues);
  const sortedAudit = sortIssues(auditIssues);
  const allIssues = sortIssues([...sortedCred, ...sortedRbac, ...sortedSession, ...sortedAudit]);

  return {
    credentialIssues: sortedCred,
    rbacIssues: sortedRbac,
    sessionIssues: sortedSession,
    auditIssues: sortedAudit,
    allIssues,
    pillar1IssueCount: sortedCred.length,
    pillar2IssueCount: sortedRbac.length,
    pillar3IssueCount: sortedSession.length,
    pillar4IssueCount: sortedAudit.length,
    totalIssueCount: allIssues.length,
    criticalCount: allIssues.filter((i) => i.severity === 'CRITICAL').length,
    highCount: allIssues.filter((i) => i.severity === 'HIGH').length,
    autoFixableCount: allIssues.filter((i) => i.canAutoFix).length,
    stats: {
      totalServiceAccounts: accountList.length,
      activeServiceAccounts: accountList.filter((a) => a.aktif).length,
      weakPasswordCount,
      totalMembers: karyawanList.length,
      activeMembers: karyawanList.filter((m) => m.aktif).length,
      hashedMemberCount,
      activeSessionsCount: activeSessions.length,
      unresolvedAnomaliesCount: activeFlags.length,
      totalAuditLogsCount: centralAuditLogs.length,
    },
  };
}

// 1-CLICK EXECUTORS
export async function executeOneClickHealAccountCredentialsAndHolders(params: {
  issues: AccountSecurityAuditIssue[];
  accountList: AccountItem[];
  karyawanList: KaryawanItem[];
  onUpdateAccounts?: (updated: AccountItem[]) => void;
  onUpdateKaryawan?: (updated: KaryawanItem[]) => void;
  actorName?: string;
}): Promise<{
  rotatedServicePasswords: number;
  reassignedHolders: number;
  inactiveReasonFilled: number;
  linksUpgraded: number;
  memberPasswordsHashed: number;
  terminatedMembersLocked: number;
  loginsNormalized: number;
}> {
  const {
    issues,
    accountList,
    karyawanList,
    onUpdateAccounts,
    onUpdateKaryawan,
    actorName = 'Super Admin Keamanan',
  } = params;

  const targetAccountIds = new Set(
    issues.filter((i) => i.targetType === 'account' && i.canAutoFix).map((i) => i.targetId)
  );
  const targetMemberIds = new Set(
    issues.filter((i) => i.targetType === 'karyawan' && i.canAutoFix).map((i) => i.targetId)
  );

  let rotatedServicePasswords = 0;
  let reassignedHolders = 0;
  let inactiveReasonFilled = 0;
  let linksUpgraded = 0;
  let memberPasswordsHashed = 0;
  let terminatedMembersLocked = 0;
  let loginsNormalized = 0;

  const usedLogins = new Set<string>();
  karyawanList.forEach((m) => {
    if (!targetMemberIds.has(m.id) && (m.emailLogin || '').trim()) {
      usedLogins.add(m.emailLogin.trim().toLowerCase());
    }
  });

  const nextKaryawan = await Promise.all(
    karyawanList.map(async (m) => {
      if (!targetMemberIds.has(m.id)) return m;
      const updated = { ...m };
      let changed = false;

      if (
        updated.aktif &&
        updated.tanggalBerhenti &&
        updated.tanggalBerhenti.trim() &&
        updated.tanggalBerhenti.trim() !== '-'
      ) {
        updated.aktif = false;
        terminatedMembersLocked += 1;
        changed = true;
      }

      if (updated.password && !isHashedPassword(updated.password)) {
        updated.password = await hashPassword(updated.password);
        memberPasswordsHashed += 1;
        changed = true;
      }

      const currentLogin = (updated.emailLogin || '').trim().toLowerCase();
      if (updated.aktif && (!currentLogin || usedLogins.has(currentLogin))) {
        const slug = (updated.namaPanggilan || updated.namaLengkap || 'anggota')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
        let candidate = `${slug || 'user'}.${updated.kodeKaryawan || updated.id.slice(-4)}`.toLowerCase();
        while (usedLogins.has(candidate)) {
          candidate = `${candidate}_${Math.floor(10 + Math.random() * 89)}`;
        }
        updated.emailLogin = candidate;
        usedLogins.add(candidate);
        loginsNormalized += 1;
        changed = true;
      } else if (currentLogin) {
        usedLogins.add(currentLogin);
      }

      return changed ? updated : m;
    })
  );

  const activeMembers = nextKaryawan.filter((m) => m.aktif);

  const nextAccounts = accountList.map((acc) => {
    if (!targetAccountIds.has(acc.id)) return acc;
    const updated = { ...acc };
    let changed = false;
    const divCode = (updated.divisi || 'UMM').trim().toUpperCase();

    if (updated.aktif && isWeakServicePassword(updated.password)) {
      updated.password = generateStrongServicePassword(14);
      rotatedServicePasswords += 1;
      changed = true;
    }

    const holderStr = (updated.pemegang || '').trim();
    const matchedMember = findMatchingMemberForHolder(holderStr, nextKaryawan);
    if (updated.aktif && (!holderStr || holderStr === '-' || (matchedMember && !matchedMember.aktif))) {
      const candidatePic =
        activeMembers.find(
          (m) =>
            (m.divisi || '').trim().toUpperCase() === divCode &&
            (m.role === 'kepala_divisi' || m.role === 'super_admin')
        ) ||
        activeMembers.find((m) => (m.divisi || '').trim().toUpperCase() === divCode) ||
        activeMembers.find((m) => m.role === 'super_admin') ||
        activeMembers[0];

      if (candidatePic) {
        const nick = candidatePic.namaPanggilan ? ` (${candidatePic.namaPanggilan})` : '';
        updated.pemegang = `${candidatePic.namaLengkap}${nick}`;
        reassignedHolders += 1;
        changed = true;
      }
    }

    if (!updated.aktif && !(updated.alasanTidakAktif || '').trim()) {
      updated.alasanTidakAktif = 'Akun layanan dinonaktifkan (arsip audit keamanan)';
      inactiveReasonFilled += 1;
      changed = true;
    }

    const link = (updated.linkLogin || '').trim();
    if (updated.aktif && link.startsWith('http://')) {
      updated.linkLogin = `https://${link.slice('http://'.length)}`;
      linksUpgraded += 1;
      changed = true;
    } else if (updated.aktif && !link) {
      const domainMatch = (updated.namaAccount || '').match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
      updated.linkLogin = domainMatch ? `https://${domainMatch[1]}` : 'https://accounts.google.com';
      linksUpgraded += 1;
      changed = true;
    }

    return changed ? updated : acc;
  });

  if (
    memberPasswordsHashed + terminatedMembersLocked + loginsNormalized > 0 &&
    onUpdateKaryawan
  ) {
    onUpdateKaryawan(nextKaryawan);
  }
  if (
    rotatedServicePasswords + reassignedHolders + inactiveReasonFilled + linksUpgraded > 0 &&
    onUpdateAccounts
  ) {
    onUpdateAccounts(nextAccounts);
  }

  const totalFixed =
    rotatedServicePasswords +
    reassignedHolders +
    inactiveReasonFilled +
    linksUpgraded +
    memberPasswordsHashed +
    terminatedMembersLocked +
    loginsNormalized;

  if (totalFixed > 0) {
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'SEC-CRED-HEAL',
      recordTitle: 'Higiene Kredensial Akun & Pemegang',
      actionType: 'Ubah',
      field: 'Kredensial & PIC Akun',
      oldValue: `${totalFixed} temuan kredensial/pemegang`,
      newValue: `${rotatedServicePasswords} rotasi sandi · ${memberPasswordsHashed} hash SHA-256 · ${reassignedHolders} PIC dialihkan`,
      alasan: `Perbaikan otomatis 1-klik Pilar 1 Keamanan Akun oleh ${actorName}`,
      author: actorName,
    });
    emitAccountSecurityAuditUpdated();
  }

  return {
    rotatedServicePasswords,
    reassignedHolders,
    inactiveReasonFilled,
    linksUpgraded,
    memberPasswordsHashed,
    terminatedMembersLocked,
    loginsNormalized,
  };
}

export function executeOneClickHealRbacCompliance(params: {
  issues: AccountSecurityAuditIssue[];
  rbacConfig?: RbacPolicyConfig | null;
  karyawanList: KaryawanItem[];
  accountList: AccountItem[];
  onUpdateRbacConfig?: (next: RbacPolicyConfig) => void;
  onUpdateKaryawan?: (updated: KaryawanItem[]) => void;
  actorName?: string;
}): {
  policyNormalized: boolean;
  divisionsRegistered: number;
  memberRolesAssigned: number;
  riskyOverridesStripped: number;
  superAdminRestored: boolean;
} {
  const {
    issues,
    rbacConfig,
    karyawanList,
    accountList,
    onUpdateRbacConfig,
    onUpdateKaryawan,
    actorName = 'Super Admin RBAC',
  } = params;

  const targetRbacIds = new Set(
    issues.filter((i) => i.pillar === 'rbac' && i.canAutoFix).map((i) => i.targetId)
  );

  let policy = normalizeRbacConfig(rbacConfig);
  let policyNormalized = false;
  let divisionsRegistered = 0;

  if (targetRbacIds.has('rbac_permissions')) {
    policy = {
      ...policy,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
      rolePermissions: {
        ...policy.rolePermissions,
        super_admin: {
          ...policy.rolePermissions.super_admin,
          viewHome: true,
          viewAuditLog: true,
          manageAnomalies: true,
          manageAccountsAndRoles: true,
        },
      },
    };
    policyNormalized = true;
  }

  const allDivs = new Set<string>();
  karyawanList.forEach((m) => {
    const d = (m.divisi || '').trim().toUpperCase();
    if (d) allDivs.add(d);
  });
  accountList.forEach((a) => {
    const d = (a.divisi || '').trim().toUpperCase();
    if (d) allDivs.add(d);
  });

  const nextDivisionRules: Record<string, DivisionAccessRule> = {
    ...policy.divisionRules,
  };

  allDivs.forEach((divCode) => {
    if (!nextDivisionRules[divCode] && targetRbacIds.has(`div-${divCode}`)) {
      const preset = DEFAULT_DIVISION_RULES[divCode];
      nextDivisionRules[divCode] = preset
        ? { ...preset, allowedModules: [...preset.allowedModules] }
        : {
            divisiKode: divCode,
            label: `Divisi ${divCode}`,
            allowedModules: [
              'viewHome',
              'viewIdentitas',
              'editIdentitas',
              'viewAuditLog',
              'manageProjects',
            ],
            restrictToOwnDivisionProjects: false,
          };
      divisionsRegistered += 1;
    }
  });

  if (divisionsRegistered > 0) {
    policy = {
      ...policy,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
      divisionRules: nextDivisionRules,
    };
    policyNormalized = true;
  }

  let memberRolesAssigned = 0;
  let riskyOverridesStripped = 0;
  let superAdminRestored = false;

  let nextKaryawan = karyawanList.map((m) => {
    let updated = { ...m };
    let changed = false;

    if (!updated.role && targetRbacIds.has(m.id)) {
      updated.role = resolveEffectiveRole(updated);
      memberRolesAssigned += 1;
      changed = true;
    }

    const effRole = resolveEffectiveRole(updated);
    if (
      updated.customPermissions &&
      targetRbacIds.has(m.id) &&
      (!updated.aktif || effRole === 'viewer')
    ) {
      const nextCustom = { ...updated.customPermissions };
      let strippedAny = false;
      SENSITIVE_RESTRICTED_PERMS.forEach((perm) => {
        if (nextCustom[perm] === true) {
          delete nextCustom[perm];
          strippedAny = true;
        }
      });
      if (strippedAny) {
        if (Object.keys(nextCustom).length === 0) {
          const { customPermissions: _drop, ...rest } = updated;
          updated = rest;
        } else {
          updated.customPermissions = nextCustom;
        }
        riskyOverridesStripped += 1;
        changed = true;
      }
    }

    return changed ? updated : m;
  });

  const hasActiveSuper = nextKaryawan.some(
    (m) => m.aktif && resolveEffectiveRole(m) === 'super_admin'
  );
  if (!hasActiveSuper && targetRbacIds.has('super-admin-recovery')) {
    const recoveryCandidate =
      nextKaryawan.find((m) => m.id === 'karyawan-1' || m.kodeKaryawan === '00031') ||
      nextKaryawan.find((m) => m.aktif) ||
      nextKaryawan[0];
    if (recoveryCandidate) {
      nextKaryawan = nextKaryawan.map((m) =>
        m.id === recoveryCandidate.id
          ? { ...m, aktif: true, role: 'super_admin' as UserRole }
          : m
      );
      superAdminRestored = true;
    }
  }

  if (policyNormalized && onUpdateRbacConfig) {
    onUpdateRbacConfig(policy);
  }
  if (
    (memberRolesAssigned > 0 || riskyOverridesStripped > 0 || superAdminRestored) &&
    onUpdateKaryawan
  ) {
    onUpdateKaryawan(nextKaryawan);
  }

  if (
    policyNormalized ||
    memberRolesAssigned > 0 ||
    riskyOverridesStripped > 0 ||
    superAdminRestored
  ) {
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'SEC-RBAC-HEAL',
      recordTitle: 'Kepatuhan Kebijakan RBAC & Divisi',
      actionType: 'Ubah',
      field: 'Hak Akses Role & Divisi',
      oldValue: 'Policy/Role belum selaras',
      newValue: `${divisionsRegistered} divisi didaftarkan · ${memberRolesAssigned} role eksplisit · ${riskyOverridesStripped} override dicabut`,
      alasan: `Penyelarasan otomatis 1-klik Pilar 2 RBAC oleh ${actorName}`,
      author: actorName,
    });
    emitAccountSecurityAuditUpdated();
  }

  return {
    policyNormalized,
    divisionsRegistered,
    memberRolesAssigned,
    riskyOverridesStripped,
    superAdminRestored,
  };
}

export function executeOneClickHealLoginSessions(params: {
  issues: AccountSecurityAuditIssue[];
  loginActivityLogs: LoginActivityRecord[];
  karyawanList: KaryawanItem[];
  currentSessionId?: string;
  onUpdateLoginActivityLogs?: (updated: LoginActivityRecord[]) => void;
  actorName?: string;
}): {
  inactiveSessionsRevoked: number;
  staleSessionsRevoked: number;
  duplicateSessionsRevoked: number;
  metadataSyncedCount: number;
} {
  const {
    issues,
    loginActivityLogs,
    karyawanList,
    currentSessionId = '',
    onUpdateLoginActivityLogs,
    actorName = 'Super Admin Sesi',
  } = params;

  const targetSessionIssues = new Map<string, string[]>();
  issues
    .filter((i) => i.pillar === 'session' && i.canAutoFix)
    .forEach((i) => {
      const prev = targetSessionIssues.get(i.targetId) || [];
      prev.push(i.issueType);
      targetSessionIssues.set(i.targetId, prev);
    });

  const memberById = new Map(karyawanList.map((m) => [m.id, m]));
  const nowIso = new Date().toISOString();

  let inactiveSessionsRevoked = 0;
  let staleSessionsRevoked = 0;
  let duplicateSessionsRevoked = 0;
  let metadataSyncedCount = 0;

  const nextLogs = loginActivityLogs
    .map((sess) => {
      const issueTypes = targetSessionIssues.get(sess.id);
      if (!issueTypes || issueTypes.length === 0) return sess;

      const updated = { ...sess };
      const isCurrent = Boolean(currentSessionId && sess.sessionId === currentSessionId);

      if (
        updated.status === 'active' &&
        (issueTypes.includes('inactive_member_active_session') ||
          (!isCurrent &&
            (issueTypes.includes('stale_multi_device_session') ||
              issueTypes.includes('duplicate_device_active_session'))))
      ) {
        updated.status = 'revoked';
        updated.logoutAt = nowIso;
        updated.lastActiveAt = nowIso;
        updated.revokedBy = actorName;

        if (issueTypes.includes('inactive_member_active_session')) {
          inactiveSessionsRevoked += 1;
        } else if (issueTypes.includes('stale_multi_device_session')) {
          staleSessionsRevoked += 1;
        } else {
          duplicateSessionsRevoked += 1;
        }
      }

      if (issueTypes.includes('outdated_session_role_or_divisi')) {
        const member = memberById.get(sess.userId);
        if (member) {
          updated.role = resolveEffectiveRole(member);
          updated.divisi = (member.divisi || 'UMM').trim().toUpperCase();
          metadataSyncedCount += 1;
        }
      }

      return updated;
    })
    .slice(0, MAX_LOGIN_ACTIVITY_RECORDS);

  const totalChanged =
    inactiveSessionsRevoked +
    staleSessionsRevoked +
    duplicateSessionsRevoked +
    metadataSyncedCount;

  if (totalChanged > 0) {
    saveLocalLoginActivityLogs(nextLogs);
    onUpdateLoginActivityLogs?.(nextLogs);

    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'SEC-SESSION-HEAL',
      recordTitle: 'Pengawasan Sesi & Aktivitas Login',
      actionType: 'Hapus',
      field: 'Sesi Aktif Lintas Perangkat',
      oldValue: `${inactiveSessionsRevoked + staleSessionsRevoked + duplicateSessionsRevoked} sesi berisiko aktif`,
      newValue: `${inactiveSessionsRevoked} nonaktif diputus · ${staleSessionsRevoked} stale diputus · ${duplicateSessionsRevoked} duplikat diputus`,
      alasan: `Pembersihan otomatis 1-klik Pilar 3 Sesi Login oleh ${actorName}`,
      author: actorName,
    });
    emitAccountSecurityAuditUpdated();
  }

  return {
    inactiveSessionsRevoked,
    staleSessionsRevoked,
    duplicateSessionsRevoked,
    metadataSyncedCount,
  };
}

export function executeOneClickHealAuditLogAndAnomalies(params: {
  issues: AccountSecurityAuditIssue[];
  centralAuditLogs: CentralAuditLogEntry[];
  mergeSessionRecords?: MergeSessionRecord[];
  anomalyReport?: AuditAnomalyJobReport;
  onUpdateCentralAuditLogs?: (updated: CentralAuditLogEntry[]) => void;
  onTriggerAnomalyScan?: () => void;
  actorName?: string;
}): {
  mergeLogsBackfilled: number;
  duplicatesRemoved: number;
  malformedNormalized: number;
  capacityTrimmed: number;
  anomaliesAutoMarked: number;
  anomaliesRescanned: number;
} {
  const {
    issues,
    centralAuditLogs,
    mergeSessionRecords = [],
    anomalyReport,
    onUpdateCentralAuditLogs,
    onTriggerAnomalyScan,
    actorName = 'Auditor Sistem YPPLN',
  } = params;

  const targetAuditIssues = issues.filter((i) => i.pillar === 'audit' && i.canAutoFix);
  const targetAnomalyIds = new Set(
    targetAuditIssues.filter((i) => i.targetType === 'anomaly').map((i) => i.targetId)
  );
  const targetMergeIds = new Set(
    targetAuditIssues
      .filter((i) => i.issueType === 'missing_merge_audit_trail')
      .map((i) => i.targetId)
  );
  const fixDuplicates = targetAuditIssues.some((i) => i.issueType === 'duplicate_audit_log_id');
  const fixMalformed = targetAuditIssues.some(
    (i) => i.issueType === 'malformed_audit_timestamp_or_author'
  );
  const fixCapacity = targetAuditIssues.some((i) => i.issueType === 'cloud_audit_capacity_warning');

  let mergeLogsBackfilled = 0;
  let duplicatesRemoved = 0;
  let malformedNormalized = 0;
  let capacityTrimmed = 0;
  let anomaliesAutoMarked = 0;
  let anomaliesRescanned = 0;

  let nextLogs = [...(centralAuditLogs.length > 0 ? centralAuditLogs : loadCentralAuditLogs())];

  if (fixDuplicates) {
    const seen = new Set<string>();
    const deduped: CentralAuditLogEntry[] = [];
    nextLogs.forEach((entry) => {
      if (seen.has(entry.id)) {
        duplicatesRemoved += 1;
      } else {
        seen.add(entry.id);
        deduped.push(entry);
      }
    });
    nextLogs = deduped;
  }

  if (fixMalformed) {
    const fallbackIso = new Date().toISOString();
    nextLogs = nextLogs.map((entry) => {
      const epoch = getLogEpoch(entry);
      const missingAuthor = !(entry.author || '').trim();
      const missingRecordId = !(entry.recordId || '').trim();
      if (!epoch || missingAuthor || missingRecordId) {
        malformedNormalized += 1;
        return {
          ...entry,
          isoTimestamp: epoch > 0 ? entry.isoTimestamp : fallbackIso,
          timestamp: entry.timestamp || formatAuditTimestamp(new Date()),
          author: missingAuthor ? actorName : entry.author,
          recordId: missingRecordId ? entry.id : entry.recordId,
        };
      }
      return entry;
    });
  }

  if (targetMergeIds.size > 0 && mergeSessionRecords.length > 0) {
    const existingIds = new Set(nextLogs.map((l) => l.id));
    mergeSessionRecords.forEach((rec) => {
      if (!targetMergeIds.has(rec.id)) return;
      const expectedId = `audit-merge-${rec.id}`;
      if (existingIds.has(expectedId)) return;

      const td = rec.transferredData;
      const primaryLabel = `${rec.primaryCodeId || '-'} ${rec.primaryName}`.trim();
      const secondaryLabel = `${rec.secondaryCodeId || '-'} ${rec.secondaryName}`.trim();
      const { rollbackSnapshot: _omittedSnap, ...cleanMergeRec } = rec;

      const backfilledEntry: CentralAuditLogEntry = {
        id: expectedId,
        timestamp: formatAuditTimestamp(new Date(rec.mergedAt || Date.now())),
        isoTimestamp: rec.mergedAt || new Date().toISOString(),
        module: 'IDENTITAS',
        recordId:
          rec.primaryCodeId && rec.primaryCodeId !== '-' ? rec.primaryCodeId : rec.primaryId,
        recordTitle: rec.primaryName,
        actionType: 'Merge',
        field: 'Sinkronisasi Jejak Merge',
        oldValue: `${secondaryLabel} (${rec.similarityScore}%)`,
        newValue: `${primaryLabel} (+${td.totalDataPointsMoved} data)`,
        alasan: rec.reason || 'Rekonsiliasi jejak audit sesi merge',
        author: actorName,
        metadata: {
          codeId:
            rec.primaryCodeId && rec.primaryCodeId !== '-' ? rec.primaryCodeId : rec.primaryId,
          mergeRecordId: rec.id,
          mergeSessionRecord: cleanMergeRec,
          secondaryId: rec.secondaryId,
          secondaryCodeId: rec.secondaryCodeId,
          secondaryName: rec.secondaryName,
          similarityScore: rec.similarityScore,
          matchType: rec.matchType,
          mergeMethod: rec.method,
          transferredTotal: td.totalDataPointsMoved,
        },
      };
      nextLogs = [backfilledEntry, ...nextLogs];
      existingIds.add(expectedId);
      mergeLogsBackfilled += 1;
    });
  }

  if (fixCapacity && nextLogs.length > AUDIT_CLOUD_SAFE_TARGET) {
    const beforeLen = nextLogs.length;
    nextLogs = nextLogs.slice(0, AUDIT_CLOUD_SAFE_TARGET);
    capacityTrimmed = beforeLen - nextLogs.length;
  }

  if (targetAnomalyIds.size > 0 && anomalyReport?.flags) {
    anomalyReport.flags.forEach((flag) => {
      if (flag.status === 'ACTIVE' && targetAnomalyIds.has(flag.id)) {
        const isSim = flag.matchingLogs?.some((l) => l.metadata?.isSimulatedAnomaly);
        saveAnomalyStatusOverride(
          flag.id,
          isSim ? 'DISMISSED' : 'INVESTIGATED',
          isSim
            ? `Uji coba simulasi ditandai selesai via Kendali Audit 1-Klik oleh ${actorName}`
            : `Ditandai dalam investigasi keamanan 1-klik oleh ${actorName}`,
          actorName
        );
        anomaliesAutoMarked += 1;
      }
    });
  }

  if (mergeLogsBackfilled + duplicatesRemoved + malformedNormalized + capacityTrimmed > 0) {
    saveCentralAuditLogs(nextLogs);
    onUpdateCentralAuditLogs?.(nextLogs);
  }

  if (anomaliesAutoMarked > 0 || targetAuditIssues.length > 0) {
    auditAnomalyWorker.runScan();
    onTriggerAnomalyScan?.();
    anomaliesRescanned = 1;
  }

  emitAccountSecurityAuditUpdated();

  return {
    mergeLogsBackfilled,
    duplicatesRemoved,
    malformedNormalized,
    capacityTrimmed,
    anomaliesAutoMarked,
    anomaliesRescanned,
  };
}
