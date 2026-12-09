import { IdentitasItem, AlamatIdentitas } from '../identitasData';
import {
  OrganisasiItem,
  DuplicatePair,
  MergeSessionRecord,
  JenisPanggilanItem,
  TriyanaItem,
  PekerjaanItem,
  MengenalYpplnItem,
  ListPMItem,
  DharmaPatronRutinItem,
} from '../types';
import { DonasiOrder } from '../donasiData';
import { SalurOrder } from '../salurData';
import { dispatchAuditEvent } from './auditEventBus';
import { normalizeWhatsappPhone } from './patronWhatsappHelper';
import { resolveLastContactedForIdentitas } from './lastContactedHelper';

export const MASTER_IDENTITAS_ORG_UPDATED_EVENT =
  'sapa_master_identitas_org_updated';

export function emitMasterIdentitasOrgUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTER_IDENTITAS_ORG_UPDATED_EVENT));
    window.dispatchEvent(new CustomEvent('identitas-updated'));
    window.dispatchEvent(new CustomEvent('organisasi-updated'));
  }
}

function norm(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isMeaningful(val?: string | null): boolean {
  const v = norm(val);
  return (
    v.length > 0 &&
    v !== '-' &&
    v !== 'no name' &&
    v !== 'n/a' &&
    v !== 'none'
  );
}

function isStandardPlus62Phone(phone?: string): boolean {
  if (!isMeaningful(phone)) return false;
  const trimmed = (phone || '').trim();
  return /^\+628\d{7,12}$/.test(trimmed);
}

function formatToStandardPlus62(phone?: string): string {
  if (!isMeaningful(phone)) return '-';
  const normalized = normalizeWhatsappPhone(phone || '');
  if (!normalized || normalized.length < 8) return (phone || '').trim();
  if (normalized.startsWith('62')) {
    return `+${normalized}`;
  }
  return (phone || '').trim();
}

function getBestPhoneForIdentitas(item: IdentitasItem): string | undefined {
  if (isMeaningful(item.nomorHandPhone)) return item.nomorHandPhone;
  const primary = item.alamatList?.find((a) => a.isPrimary && isMeaningful(a.nomorHp));
  if (primary?.nomorHp) return primary.nomorHp;
  const anyAddr = item.alamatList?.find((a) => isMeaningful(a.nomorHp));
  if (anyAddr?.nomorHp) return anyAddr.nomorHp;
  if (isMeaningful(item.tempatTinggal?.alamat?.nomorHp)) {
    return item.tempatTinggal?.alamat?.nomorHp;
  }
  if (isMeaningful(item.ktp?.alamatKtp?.nomorHp)) {
    return item.ktp?.alamatKtp?.nomorHp;
  }
  return undefined;
}

function getPrimaryAddressCandidate(item: IdentitasItem): AlamatIdentitas | undefined {
  return (
    item.alamatList?.find((a) => a.isPrimary) ||
    item.alamatList?.[0] ||
    item.tempatTinggal?.alamat ||
    item.ktp?.alamatKtp
  );
}

const AVATAR_COLORS = [
  'bg-[#05828e]',
  'bg-[#0d9488]',
  'bg-[#14b8a6]',
  'bg-[#0f766e]',
  'bg-[#008d91]',
];

function computeNextCodeId(usedCodes: Set<string>): string {
  let maxNum = 100;
  usedCodes.forEach((c) => {
    const num = parseInt(c.replace(/\D/g, ''), 10);
    if (Number.isFinite(num) && num > maxNum && num < 99000) {
      maxNum = num;
    }
  });
  let candidateNum = maxNum + 1;
  while (usedCodes.has(String(candidateNum).padStart(5, '0'))) {
    candidateNum += 1;
  }
  const code = String(candidateNum).padStart(5, '0');
  usedCodes.add(code);
  return code;
}

export interface IdentitasContactIssue {
  item: IdentitasItem;
  issues: string[];
  suggestedPhone?: string;
  suggestedCodeId?: string;
  suggestedKota?: string;
  suggestedLastContacted?: string;
}

export interface PostMergeOrphanRefIssue {
  id: string;
  type: 'org_stale_pic' | 'duplicate_code_id';
  label: string;
  detail: string;
  organisasi?: OrganisasiItem;
  targetPrimaryIdentitas?: IdentitasItem;
  duplicateIdentitas?: IdentitasItem;
}

export interface OrganisasiPicIssue {
  org: OrganisasiItem;
  issues: string[];
  matchedIdentitas?: IdentitasItem;
  isPlaceholderName: boolean;
  hasMissingPic: boolean;
  hasStalePicInfo: boolean;
  hasPhoneOrRegionGap: boolean;
}

export interface MissingReferenceValue {
  category: 'jenisPanggilan' | 'triyana' | 'pekerjaan' | 'mengenalYppln';
  categoryLabel: string;
  value: string;
  usedByCount: number;
  sampleSourceName: string;
}

export interface MasterIdentitasOrgDigest {
  // Pillar 1: Kebersihan Identitas & Kontak
  identitasContactIssues: IdentitasContactIssue[];
  phoneIssueCount: number;
  addressOrRegionIssueCount: number;
  codeOrAvatarOrContactSyncCount: number;
  pillar1IssueCount: number;

  // Pillar 2: Antrean Duplikat & Integritas Merge
  exactOrHighConfidencePairs: DuplicatePair[];
  fuzzyReviewPairs: DuplicatePair[];
  postMergeOrphanRefs: PostMergeOrphanRefIssue[];
  pillar2IssueCount: number;

  // Pillar 3: Organisasi & Tautan PIC
  organisasiPicIssues: OrganisasiPicIssue[];
  orgsMissingPicCount: number;
  orgsStalePicCount: number;
  orgsPlaceholderOrGapCount: number;
  pillar3IssueCount: number;

  // Pillar 4: Konsistensi Master Referensi CRM
  missingReferenceValues: MissingReferenceValue[];
  hasMissingPrimaryJenisPanggilan: boolean;
  duplicateMasterEntriesCount: number;
  pillar4IssueCount: number;

  // Global summary
  totalAllIssues: number;
}

export function buildMasterIdentitasOrgDigest(params: {
  identitasList: IdentitasItem[];
  duplicatePairs: DuplicatePair[];
  organisasiList: OrganisasiItem[];
  mergeSessionRecords?: MergeSessionRecord[];
  jenisPanggilanList: JenisPanggilanItem[];
  triyanaList: TriyanaItem[];
  pekerjaanList: PekerjaanItem[];
  mengenalYpplnList: MengenalYpplnItem[];
  listPMList?: ListPMItem[];
  donasiOrders?: DonasiOrder[];
  salurOrders?: SalurOrder[];
  dharmaPatronList?: DharmaPatronRutinItem[];
}): MasterIdentitasOrgDigest {
  const {
    identitasList,
    duplicatePairs,
    organisasiList,
    mergeSessionRecords = [],
    jenisPanggilanList,
    triyanaList,
    pekerjaanList,
    mengenalYpplnList,
    listPMList = [],
    donasiOrders = [],
    salurOrders = [],
    dharmaPatronList = [],
  } = params;

  const activeIdentitas = identitasList.filter(
    (it) => it.id !== 'id-noname' && norm(it.namaLengkap) !== 'no name'
  );

  // Pillar 1: Kebersihan Identitas & Kontak
  const identitasContactIssues: IdentitasContactIssue[] = [];
  let phoneIssueCount = 0;
  let addressOrRegionIssueCount = 0;
  let codeOrAvatarOrContactSyncCount = 0;

  const contactSources = {
    listPMList,
    donasiOrders,
    salurOrders,
    dharmaPatronList,
  };

  activeIdentitas.forEach((item) => {
    const issues: string[] = [];
    const bestPhone = getBestPhoneForIdentitas(item);
    let suggestedPhone: string | undefined;

    if (!isMeaningful(item.nomorHandPhone)) {
      if (bestPhone) {
        issues.push('No. HP profil kosong (tersedia di alamat)');
        suggestedPhone = formatToStandardPlus62(bestPhone);
        phoneIssueCount += 1;
      } else {
        issues.push('Nomor HP belum diisi');
        phoneIssueCount += 1;
      }
    } else if (!isStandardPlus62Phone(item.nomorHandPhone)) {
      const candidate = formatToStandardPlus62(item.nomorHandPhone);
      if (candidate !== item.nomorHandPhone.trim()) {
        issues.push(`Format HP (${item.nomorHandPhone}) belum standar +62`);
        suggestedPhone = candidate;
        phoneIssueCount += 1;
      }
    }

    const addrCandidate = getPrimaryAddressCandidate(item);
    const hasAddresses = (item.alamatList || []).length > 0;
    const hasPrimaryFlag = (item.alamatList || []).some((a) => a.isPrimary);
    let suggestedKota: string | undefined;

    if (hasAddresses && !hasPrimaryFlag) {
      issues.push('Alamat belum memiliki penanda Utama (Primary)');
      addressOrRegionIssueCount += 1;
    } else if (!isMeaningful(item.kota)) {
      const derivedKota =
        addrCandidate?.kotaKabupaten || addrCandidate?.kota || '';
      const derivedProv = addrCandidate?.provinsi || item.provinsi || '';
      if (isMeaningful(derivedKota)) {
        suggestedKota = isMeaningful(derivedProv)
          ? `${derivedKota}, ${derivedProv}`
          : derivedKota;
        issues.push('Kota wilayah profil kosong (tersedia di alamat)');
        addressOrRegionIssueCount += 1;
      } else if (!hasAddresses && !isMeaningful(addrCandidate?.alamat)) {
        issues.push('Alamat & kota belum dilengkapi');
        addressOrRegionIssueCount += 1;
      }
    }

    let suggestedLastContacted: string | undefined;
    const missingCode = !isMeaningful(item.codeId);
    const missingAvatar = !isMeaningful(item.avatarInitial) || !isMeaningful(item.avatarBg);
    const resolvedContact = resolveLastContactedForIdentitas(item, contactSources);
    const needsLastContactSync =
      resolvedContact.hasContactHistory &&
      isMeaningful(resolvedContact.displayDate) &&
      (!isMeaningful(item.lastContacted) ||
        norm(item.lastContacted) === 'belum dikontak');

    if (missingCode) {
      issues.push('Code ID belum diterbitkan');
    }
    if (missingAvatar) {
      issues.push('Inisial/warna avatar belum terisi');
    }
    if (needsLastContactSync) {
      suggestedLastContacted = resolvedContact.displayDate;
      issues.push(`Histori kontak (${resolvedContact.displayDate}) belum tersinkron`);
    }
    if (missingCode || missingAvatar || needsLastContactSync) {
      codeOrAvatarOrContactSyncCount += 1;
    }

    if (issues.length > 0) {
      identitasContactIssues.push({
        item,
        issues,
        suggestedPhone,
        suggestedKota,
        suggestedLastContacted,
      });
    }
  });

  const pillar1IssueCount = identitasContactIssues.length;

  // Pillar 2: Antrean Duplikat & Integritas Merge
  const exactOrHighConfidencePairs = duplicatePairs.filter(
    (p) => p.matchType === 'exact' || (p.similarityScore ?? 0) >= 95
  );
  const fuzzyReviewPairs = duplicatePairs.filter(
    (p) => p.matchType !== 'exact' && (p.similarityScore ?? 0) < 95
  );

  const postMergeOrphanRefs: PostMergeOrphanRefIssue[] = [];
  const activeMerges = mergeSessionRecords.filter((r) => !r.isRolledBack);
  const mergedSecondaryToPrimary = new Map<string, string>();
  activeMerges.forEach((rec) => {
    mergedSecondaryToPrimary.set(rec.secondaryId, rec.primaryId);
  });

  const identitasById = new Map(identitasList.map((i) => [i.id, i]));

  organisasiList.forEach((org) => {
    if (org.picOrgId && mergedSecondaryToPrimary.has(org.picOrgId)) {
      const targetPrimaryId = mergedSecondaryToPrimary.get(org.picOrgId)!;
      const targetPrimary = identitasById.get(targetPrimaryId);
      postMergeOrphanRefs.push({
        id: `orphan-org-${org.id}`,
        type: 'org_stale_pic',
        label: `Organisasi: ${org.namaOrg}`,
        detail: `PIC masih merujuk ID sekunder (${org.picOrgId}) pasca-merge`,
        organisasi: org,
        targetPrimaryIdentitas: targetPrimary,
      });
    }
  });

  // Duplicate Code ID check across Identitas
  const codeIdGroups = new Map<string, IdentitasItem[]>();
  activeIdentitas.forEach((it) => {
    if (!isMeaningful(it.codeId)) return;
    const key = norm(it.codeId);
    const arr = codeIdGroups.get(key) || [];
    arr.push(it);
    codeIdGroups.set(key, arr);
  });

  codeIdGroups.forEach((group, codeKey) => {
    if (group.length > 1) {
      group.slice(1).forEach((dupItem) => {
        postMergeOrphanRefs.push({
          id: `dupcode-${dupItem.id}`,
          type: 'duplicate_code_id',
          label: `${dupItem.namaLengkap} (${dupItem.codeId})`,
          detail: `Code ID "${codeKey}" dipakai oleh ${group.length} profil berbeda`,
          duplicateIdentitas: dupItem,
        });
      });
    }
  });

  const pillar2IssueCount =
    exactOrHighConfidencePairs.length +
    fuzzyReviewPairs.length +
    postMergeOrphanRefs.length;

  // Pillar 3: Organisasi & Tautan PIC
  const organisasiPicIssues: OrganisasiPicIssue[] = [];
  let orgsMissingPicCount = 0;
  let orgsStalePicCount = 0;
  let orgsPlaceholderOrGapCount = 0;

  organisasiList.forEach((org) => {
    const issues: string[] = [];
    const linkedById = org.picOrgId
      ? identitasList.find((i) => i.id === org.picOrgId)
      : undefined;
    const linkedByCode =
      !linkedById && isMeaningful(org.picOrgCode)
        ? identitasList.find((i) => norm(i.codeId) === norm(org.picOrgCode))
        : undefined;
    const linkedIdentitas = linkedById || linkedByCode;

    // Candidate match if broken or missing
    let candidateIdentitas = linkedIdentitas;
    if (!candidateIdentitas) {
      const orgPicNameNorm = norm(org.picOrgNama);
      const orgPicShortNorm = norm(org.pic);
      const orgHpNorm = normalizeWhatsappPhone(org.picOrgHp || org.hp || '');
      candidateIdentitas = activeIdentitas.find((i) => {
        if (orgPicNameNorm && norm(i.namaLengkap) === orgPicNameNorm) return true;
        if (orgPicShortNorm && norm(i.namaPanggilan) === orgPicShortNorm) return true;
        if (
          orgHpNorm &&
          orgHpNorm.length >= 9 &&
          normalizeWhatsappPhone(i.nomorHandPhone) === orgHpNorm
        ) {
          return true;
        }
        return false;
      });
    }

    let hasMissingPic = false;
    let hasStalePicInfo = false;
    if (!linkedIdentitas) {
      hasMissingPic = true;
      orgsMissingPicCount += 1;
      issues.push(
        candidateIdentitas
          ? `PIC belum tertaut ID (kandidat: ${candidateIdentitas.codeId || '-'} ${candidateIdentitas.namaLengkap})`
          : 'PIC Organisasi belum terhubung ke profil Identitas'
      );
    } else {
      const nameMismatch =
        norm(org.picOrgNama) !== norm(linkedIdentitas.namaLengkap);
      const codeMismatch =
        isMeaningful(linkedIdentitas.codeId) &&
        norm(org.picOrgCode) !== norm(linkedIdentitas.codeId);
      const idMismatch = org.picOrgId !== linkedIdentitas.id;
      if (nameMismatch || codeMismatch || idMismatch) {
        hasStalePicInfo = true;
        orgsStalePicCount += 1;
        issues.push(
          `Data PIC organisasi belum sinkron dengan profil ${linkedIdentitas.namaLengkap}`
        );
      }
    }

    const isPlaceholderName = /\bxxx\b/i.test(org.namaOrg || '');
    const missingRegion = !isMeaningful(org.kota) || !isMeaningful(org.provinsi);
    const badPhone =
      isMeaningful(org.hp) &&
      (/[\s-]/.test(org.hp) || (!org.hp.startsWith('+62') && !org.hp.startsWith('0')));
    const missingPicLabel = !isMeaningful(org.pic);

    const hasPhoneOrRegionGap =
      isPlaceholderName || missingRegion || badPhone || missingPicLabel;

    if (isPlaceholderName) {
      issues.push('Nama organisasi masih berupa placeholder (XXX)');
    }
    if (missingRegion) {
      issues.push('Kota atau provinsi organisasi belum lengkap');
    }
    if (badPhone) {
      issues.push(`Format telepon (${org.hp}) perlu dirapikan`);
    }
    if (missingPicLabel) {
      issues.push('Kolom PIC singkat masih kosong (-)');
    }
    if (hasPhoneOrRegionGap) {
      orgsPlaceholderOrGapCount += 1;
    }

    if (issues.length > 0) {
      organisasiPicIssues.push({
        org,
        issues,
        matchedIdentitas: candidateIdentitas,
        isPlaceholderName,
        hasMissingPic,
        hasStalePicInfo,
        hasPhoneOrRegionGap,
      });
    }
  });

  const pillar3IssueCount = organisasiPicIssues.length;

  // Pillar 4: Konsistensi Master Referensi CRM
  const missingMap = new Map<string, MissingReferenceValue>();

  const jenisKnown = new Set<string>();
  jenisPanggilanList.forEach((j) => {
    if (isMeaningful(j.jenisPanggilan)) jenisKnown.add(norm(j.jenisPanggilan));
    if (isMeaningful(j.lengkap)) jenisKnown.add(norm(j.lengkap));
    if (isMeaningful(j.singkat)) jenisKnown.add(norm(j.singkat));
  });

  const triyanaKnown = new Set(
    triyanaList.map((t) => norm(t.triyana)).filter(Boolean)
  );
  const pekerjaanKnown = new Set(
    pekerjaanList.map((p) => norm(p.namaPekerjaan)).filter(Boolean)
  );
  const mengenalKnown = new Set(
    mengenalYpplnList.map((m) => norm(m.mengenalYppln)).filter(Boolean)
  );

  const registerMissing = (
    category: MissingReferenceValue['category'],
    categoryLabel: string,
    rawVal: string | undefined,
    sourceName: string,
    knownSet: Set<string>
  ) => {
    if (!isMeaningful(rawVal)) return;
    const clean = (rawVal || '').trim();
    const keyNorm = norm(clean);
    if (knownSet.has(keyNorm)) return;
    const mapKey = `${category}::${keyNorm}`;
    const existing = missingMap.get(mapKey);
    if (existing) {
      existing.usedByCount += 1;
    } else {
      missingMap.set(mapKey, {
        category,
        categoryLabel,
        value: clean,
        usedByCount: 1,
        sampleSourceName: sourceName,
      });
    }
  };

  activeIdentitas.forEach((it) => {
    registerMissing(
      'jenisPanggilan',
      'Jenis Panggilan',
      it.jenisPanggilan,
      it.namaLengkap,
      jenisKnown
    );
    (it.triyana || '')
      .split(',')
      .map((s) => s.trim())
      .forEach((part) => {
        registerMissing('triyana', 'Triyana', part, it.namaLengkap, triyanaKnown);
      });
    registerMissing(
      'pekerjaan',
      'Pekerjaan',
      it.pekerjaan,
      it.namaLengkap,
      pekerjaanKnown
    );
    registerMissing(
      'mengenalYppln',
      'Mengenal YPPLN',
      it.mengenalYppln,
      it.namaLengkap,
      mengenalKnown
    );
  });

  organisasiList.forEach((org) => {
    (org.triyana || '')
      .split(',')
      .map((s) => s.trim())
      .forEach((part) => {
        registerMissing('triyana', 'Triyana', part, org.namaOrg, triyanaKnown);
      });
  });

  const missingReferenceValues = Array.from(missingMap.values());
  const hasMissingPrimaryJenisPanggilan =
    jenisPanggilanList.length > 0 && !jenisPanggilanList.some((j) => j.isPrimary);

  const countDuplicates = (values: string[]): number => {
    const seen = new Set<string>();
    let dup = 0;
    values.forEach((v) => {
      const k = norm(v);
      if (!k) return;
      if (seen.has(k)) dup += 1;
      else seen.add(k);
    });
    return dup;
  };

  const duplicateMasterEntriesCount =
    countDuplicates(jenisPanggilanList.map((j) => j.jenisPanggilan)) +
    countDuplicates(triyanaList.map((t) => t.triyana)) +
    countDuplicates(pekerjaanList.map((p) => p.namaPekerjaan)) +
    countDuplicates(mengenalYpplnList.map((m) => m.mengenalYppln));

  const pillar4IssueCount =
    missingReferenceValues.length +
    (hasMissingPrimaryJenisPanggilan ? 1 : 0) +
    duplicateMasterEntriesCount;

  const totalAllIssues =
    pillar1IssueCount +
    pillar2IssueCount +
    pillar3IssueCount +
    pillar4IssueCount;

  return {
    identitasContactIssues,
    phoneIssueCount,
    addressOrRegionIssueCount,
    codeOrAvatarOrContactSyncCount,
    pillar1IssueCount,
    exactOrHighConfidencePairs,
    fuzzyReviewPairs,
    postMergeOrphanRefs,
    pillar2IssueCount,
    organisasiPicIssues,
    orgsMissingPicCount,
    orgsStalePicCount,
    orgsPlaceholderOrGapCount,
    pillar3IssueCount,
    missingReferenceValues,
    hasMissingPrimaryJenisPanggilan,
    duplicateMasterEntriesCount,
    pillar4IssueCount,
    totalAllIssues,
  };
}

// -----------------------------------------------------------------------------
// 1-CLICK DETERMINISTIC EXECUTORS
// -----------------------------------------------------------------------------

export function executeOneClickNormalizeIdentitasContactsAndRegions(
  identitasList: IdentitasItem[],
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void,
  contactSources?: {
    listPMList?: ListPMItem[];
    donasiOrders?: DonasiOrder[];
    salurOrders?: SalurOrder[];
    dharmaPatronList?: DharmaPatronRutinItem[];
  },
  actorName: string = 'Admin Identitas'
): { updatedCount: number; updatedFieldsCount: number } {
  const usedCodes = new Set<string>();
  identitasList.forEach((it) => {
    if (isMeaningful(it.codeId)) {
      usedCodes.add(it.codeId!.trim());
    }
  });

  let updatedCount = 0;
  let updatedFieldsCount = 0;

  const nextList = identitasList.map((item, idx) => {
    if (item.id === 'id-noname' || norm(item.namaLengkap) === 'no name') {
      return item;
    }

    let changed = false;
    const nextItem: IdentitasItem = { ...item };

    // 1. Phone normalization or recovery from address
    const bestPhone = getBestPhoneForIdentitas(item);
    if (!isMeaningful(item.nomorHandPhone) && bestPhone) {
      nextItem.nomorHandPhone = formatToStandardPlus62(bestPhone);
      changed = true;
      updatedFieldsCount += 1;
    } else if (
      isMeaningful(item.nomorHandPhone) &&
      !isStandardPlus62Phone(item.nomorHandPhone)
    ) {
      const formatted = formatToStandardPlus62(item.nomorHandPhone);
      if (formatted !== item.nomorHandPhone.trim()) {
        nextItem.nomorHandPhone = formatted;
        changed = true;
        updatedFieldsCount += 1;
      }
    }

    // 2. Primary address flag + Kota recovery
    if (Array.isArray(item.alamatList) && item.alamatList.length > 0) {
      const hasPrimary = item.alamatList.some((a) => a.isPrimary);
      if (!hasPrimary) {
        nextItem.alamatList = item.alamatList.map((a, aIdx) => ({
          ...a,
          isPrimary: aIdx === 0,
        }));
        changed = true;
        updatedFieldsCount += 1;
      }
    }

    const addrCandidate = getPrimaryAddressCandidate(nextItem);
    if (!isMeaningful(nextItem.kota) && addrCandidate) {
      const derivedKota =
        addrCandidate.kotaKabupaten || addrCandidate.kota || '';
      const derivedProv = addrCandidate.provinsi || nextItem.provinsi || '';
      if (isMeaningful(derivedKota)) {
        nextItem.kota = isMeaningful(derivedProv)
          ? `${derivedKota}, ${derivedProv}`
          : derivedKota;
        if (isMeaningful(derivedProv) && !isMeaningful(nextItem.provinsi)) {
          nextItem.provinsi = derivedProv;
        }
        changed = true;
        updatedFieldsCount += 1;
      }
    }

    // 3. Code ID & Avatar fallback
    if (!isMeaningful(nextItem.codeId)) {
      nextItem.codeId = computeNextCodeId(usedCodes);
      changed = true;
      updatedFieldsCount += 1;
    }

    if (!isMeaningful(nextItem.avatarInitial)) {
      nextItem.avatarInitial =
        (nextItem.namaLengkap || 'U').trim().charAt(0).toUpperCase() || 'U';
      changed = true;
      updatedFieldsCount += 1;
    }

    if (!isMeaningful(nextItem.avatarBg)) {
      nextItem.avatarBg = AVATAR_COLORS[idx % AVATAR_COLORS.length];
      changed = true;
      updatedFieldsCount += 1;
    }

    // 4. Last Contacted sync from cross-module timeline
    if (contactSources) {
      const resolved = resolveLastContactedForIdentitas(nextItem, contactSources);
      if (
        resolved.hasContactHistory &&
        isMeaningful(resolved.displayDate) &&
        (!isMeaningful(nextItem.lastContacted) ||
          norm(nextItem.lastContacted) === 'belum dikontak')
      ) {
        nextItem.lastContacted = resolved.displayDate;
        if (resolved.channelLabel) {
          nextItem.lastContactedChannel = resolved.channelLabel;
        }
        changed = true;
        updatedFieldsCount += 1;
      }
    }

    if (changed) updatedCount += 1;
    return changed ? nextItem : item;
  });

  if (updatedCount > 0) {
    onBulkSaveIdentitas?.(nextList);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'BATCH-IDENTITAS-CLEAN',
      recordTitle: `${updatedCount} Profil Identitas`,
      actionType: 'Ubah',
      field: 'Normalisasi HP, Alamat Utama, Code ID & Kontak',
      oldValue: `${updatedFieldsCount} atribut belum standar/kosong`,
      newValue: `${updatedCount} profil dinormalisasi`,
      alasan: 'Pembersihan & standardisasi profil Master Identitas 1-klik',
      author: actorName,
    });
    emitMasterIdentitasOrgUpdated();
  }

  return { updatedCount, updatedFieldsCount };
}

export function executeOneClickSyncPostMergeOrganisasiAndCodes(
  organisasiList: OrganisasiItem[],
  identitasList: IdentitasItem[],
  mergeSessionRecords: MergeSessionRecord[],
  onBulkSaveOrganisasi?: (updated: OrganisasiItem[]) => void,
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void,
  actorName: string = 'Admin Identitas'
): { fixedOrgCount: number; fixedCodeCount: number } {
  const activeMerges = mergeSessionRecords.filter((r) => !r.isRolledBack);
  const secondaryToPrimary = new Map<string, string>();
  activeMerges.forEach((r) => secondaryToPrimary.set(r.secondaryId, r.primaryId));

  const identitasById = new Map(identitasList.map((i) => [i.id, i]));
  let fixedOrgCount = 0;

  const nextOrgs = organisasiList.map((org) => {
    if (org.picOrgId && secondaryToPrimary.has(org.picOrgId)) {
      const primaryId = secondaryToPrimary.get(org.picOrgId)!;
      const primary = identitasById.get(primaryId);
      if (primary) {
        fixedOrgCount += 1;
        return {
          ...org,
          picOrgId: primary.id,
          picOrgCode: primary.codeId || org.picOrgCode,
          picOrgNama: primary.namaLengkap,
          picOrgPanggilan: primary.namaPanggilan || org.picOrgPanggilan,
          picOrgHp: primary.nomorHandPhone || org.picOrgHp,
        };
      }
    }
    return org;
  });

  // Deduplicate Identitas codeId collisions
  const usedCodes = new Set<string>();
  identitasList.forEach((it) => {
    if (isMeaningful(it.codeId)) usedCodes.add(it.codeId!.trim());
  });

  const seenCodeNorm = new Set<string>();
  let fixedCodeCount = 0;
  const nextIdentitas = identitasList.map((it) => {
    if (it.id === 'id-noname' || !isMeaningful(it.codeId)) return it;
    const key = norm(it.codeId);
    if (!seenCodeNorm.has(key)) {
      seenCodeNorm.add(key);
      return it;
    }
    fixedCodeCount += 1;
    const freshCode = computeNextCodeId(usedCodes);
    seenCodeNorm.add(norm(freshCode));
    return {
      ...it,
      codeId: freshCode,
    };
  });

  if (fixedOrgCount > 0) {
    onBulkSaveOrganisasi?.(nextOrgs);
  }
  if (fixedCodeCount > 0) {
    onBulkSaveIdentitas?.(nextIdentitas);
  }
  if (fixedOrgCount + fixedCodeCount > 0) {
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'INTEGRITAS-MERGE',
      recordTitle: 'Audit Pasca-Merge & Code ID',
      actionType: 'Ubah',
      field: 'Sinkronisasi PIC Pasca-Merge & Duplikasi Code ID',
      oldValue: `${fixedOrgCount} org stale, ${fixedCodeCount} codeId ganda`,
      newValue: 'Seluruh referensi dipulihkan ke ID primer',
      alasan: 'Perbaikan integritas referensi pasca-merge 1-klik',
      author: actorName,
    });
    emitMasterIdentitasOrgUpdated();
  }

  return { fixedOrgCount, fixedCodeCount };
}

export function executeOneClickLinkAndSyncOrganisasiPic(
  organisasiList: OrganisasiItem[],
  identitasList: IdentitasItem[],
  onBulkSaveOrganisasi?: (updated: OrganisasiItem[]) => void,
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void,
  actorName: string = 'Admin Organisasi'
): { updatedOrgCount: number; updatedIdentitasCount: number } {
  const activeIdentitas = identitasList.filter(
    (it) => it.id !== 'id-noname' && norm(it.namaLengkap) !== 'no name'
  );
  const defaultPic = activeIdentitas[0];

  let updatedOrgCount = 0;
  const orgAdditionsByIdentitasId = new Map<string, string[]>();

  const nextOrgs = organisasiList.map((org, idx) => {
    let changed = false;
    const nextOrg: OrganisasiItem = { ...org };

    // Resolve linked Identitas
    let targetIdentitas = org.picOrgId
      ? identitasList.find((i) => i.id === org.picOrgId)
      : undefined;
    if (!targetIdentitas && isMeaningful(org.picOrgCode)) {
      targetIdentitas = identitasList.find(
        (i) => norm(i.codeId) === norm(org.picOrgCode)
      );
    }
    if (!targetIdentitas) {
      const picNamaNorm = norm(org.picOrgNama);
      const picShortNorm = norm(org.pic);
      const hpNorm = normalizeWhatsappPhone(org.picOrgHp || org.hp || '');
      targetIdentitas = activeIdentitas.find((i) => {
        if (picNamaNorm && norm(i.namaLengkap) === picNamaNorm) return true;
        if (picShortNorm && norm(i.namaPanggilan) === picShortNorm) return true;
        if (
          hpNorm &&
          hpNorm.length >= 9 &&
          normalizeWhatsappPhone(i.nomorHandPhone) === hpNorm
        ) {
          return true;
        }
        return false;
      });
    }
    if (!targetIdentitas && defaultPic) {
      targetIdentitas = defaultPic;
    }

    if (targetIdentitas) {
      if (
        nextOrg.picOrgId !== targetIdentitas.id ||
        norm(nextOrg.picOrgNama) !== norm(targetIdentitas.namaLengkap) ||
        (isMeaningful(targetIdentitas.codeId) &&
          norm(nextOrg.picOrgCode) !== norm(targetIdentitas.codeId))
      ) {
        nextOrg.picOrgId = targetIdentitas.id;
        nextOrg.picOrgCode = targetIdentitas.codeId || nextOrg.picOrgCode;
        nextOrg.picOrgNama = targetIdentitas.namaLengkap;
        nextOrg.picOrgPanggilan =
          targetIdentitas.namaPanggilan || nextOrg.picOrgPanggilan;
        nextOrg.picOrgHp =
          targetIdentitas.nomorHandPhone || nextOrg.picOrgHp;
        changed = true;
      }
      if (!isMeaningful(nextOrg.pic)) {
        nextOrg.pic =
          targetIdentitas.namaPanggilan ||
          targetIdentitas.namaLengkap.split(' ')[0];
        changed = true;
      }

      if (!/\bxxx\b/i.test(nextOrg.namaOrg || '')) {
        const list = orgAdditionsByIdentitasId.get(targetIdentitas.id) || [];
        list.push(nextOrg.subOrg?.trim() || nextOrg.namaOrg);
        orgAdditionsByIdentitasId.set(targetIdentitas.id, list);
      }
    }

    // Normalize org phone & region
    if (
      isMeaningful(nextOrg.hp) &&
      (/[\s-]/.test(nextOrg.hp) ||
        (!nextOrg.hp.startsWith('+62') && !nextOrg.hp.startsWith('0')))
    ) {
      const formatted = formatToStandardPlus62(nextOrg.hp);
      if (formatted !== nextOrg.hp) {
        nextOrg.hp = formatted;
        changed = true;
      }
    }

    if (!isMeaningful(nextOrg.kota) && nextOrg.alamatList?.[0]?.kotaKabupaten) {
      nextOrg.kota = nextOrg.alamatList[0].kotaKabupaten;
      changed = true;
    }
    if (!isMeaningful(nextOrg.provinsi) && nextOrg.alamatList?.[0]?.provinsi) {
      nextOrg.provinsi = nextOrg.alamatList[0].provinsi;
      changed = true;
    }
    if (!isMeaningful(nextOrg.avatarInitial)) {
      nextOrg.avatarInitial =
        (nextOrg.namaOrg || 'O').trim().charAt(0).toUpperCase() || 'O';
      changed = true;
    }
    if (!isMeaningful(nextOrg.avatarBg)) {
      nextOrg.avatarBg = AVATAR_COLORS[idx % AVATAR_COLORS.length];
      changed = true;
    }

    if (changed) updatedOrgCount += 1;
    return changed ? nextOrg : org;
  });

  let updatedIdentitasCount = 0;
  const nextIdentitas = identitasList.map((it) => {
    const additions = orgAdditionsByIdentitasId.get(it.id);
    if (!additions || additions.length === 0) return it;
    if (!isMeaningful(it.organisasi)) {
      updatedIdentitasCount += 1;
      return {
        ...it,
        organisasi: additions[0],
      };
    }
    return it;
  });

  if (updatedOrgCount > 0) {
    onBulkSaveOrganisasi?.(nextOrgs);
  }
  if (updatedIdentitasCount > 0) {
    onBulkSaveIdentitas?.(nextIdentitas);
  }
  if (updatedOrgCount + updatedIdentitasCount > 0) {
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'ORG-PIC-SYNC',
      recordTitle: `${updatedOrgCount} Organisasi Disinkronkan`,
      actionType: 'Ubah',
      field: 'Tautan PIC Organisasi & Normalisasi Kontak',
      oldValue: 'Tautan PIC belum lengkap / usang',
      newValue: `${updatedOrgCount} organisasi & ${updatedIdentitasCount} identitas selaras`,
      alasan: 'Sinkronisasi otomatis Organisasi dan Identitas PIC 1-klik',
      author: actorName,
    });
    emitMasterIdentitasOrgUpdated();
  }

  return { updatedOrgCount, updatedIdentitasCount };
}

export function executeOneClickSyncMissingMasterReferences(params: {
  missingValues: MissingReferenceValue[];
  jenisPanggilanList: JenisPanggilanItem[];
  triyanaList: TriyanaItem[];
  pekerjaanList: PekerjaanItem[];
  mengenalYpplnList: MengenalYpplnItem[];
  onUpdateJenisPanggilan?: (updated: JenisPanggilanItem[]) => void;
  onUpdateTriyana?: (updated: TriyanaItem[]) => void;
  onUpdatePekerjaan?: (updated: PekerjaanItem[]) => void;
  onUpdateMengenalYppln?: (updated: MengenalYpplnItem[]) => void;
  actorName?: string;
}): {
  addedCount: number;
  dedupedCount: number;
  primarySet: boolean;
} {
  const {
    missingValues,
    jenisPanggilanList,
    triyanaList,
    pekerjaanList,
    mengenalYpplnList,
    onUpdateJenisPanggilan,
    onUpdateTriyana,
    onUpdatePekerjaan,
    onUpdateMengenalYppln,
    actorName = 'Admin Master',
  } = params;

  let addedCount = 0;
  let dedupedCount = 0;
  let primarySet = false;

  // 1. Jenis Panggilan
  const jpSeen = new Set<string>();
  const nextJp: JenisPanggilanItem[] = [];
  jenisPanggilanList.forEach((j) => {
    const k = norm(j.jenisPanggilan);
    if (!k || jpSeen.has(k)) {
      dedupedCount += 1;
      return;
    }
    jpSeen.add(k);
    nextJp.push({ ...j });
  });
  missingValues
    .filter((m) => m.category === 'jenisPanggilan')
    .forEach((m, idx) => {
      const k = norm(m.value);
      if (!jpSeen.has(k)) {
        jpSeen.add(k);
        nextJp.push({
          id: `jp-auto-${Date.now()}-${idx}`,
          jenisPanggilan: m.value,
          lengkap: m.value,
          singkat: m.value.slice(0, 8),
          isPrimary: false,
        });
        addedCount += 1;
      }
    });
  if (nextJp.length > 0 && !nextJp.some((j) => j.isPrimary)) {
    nextJp[0] = { ...nextJp[0], isPrimary: true };
    primarySet = true;
  }

  // 2. Triyana
  const triSeen = new Set<string>();
  const nextTri: TriyanaItem[] = [];
  triyanaList.forEach((t) => {
    const k = norm(t.triyana);
    if (!k || triSeen.has(k)) {
      dedupedCount += 1;
      return;
    }
    triSeen.add(k);
    nextTri.push({ ...t });
  });
  missingValues
    .filter((m) => m.category === 'triyana')
    .forEach((m, idx) => {
      const k = norm(m.value);
      if (!triSeen.has(k)) {
        triSeen.add(k);
        nextTri.push({
          id: `tri-auto-${Date.now()}-${idx}`,
          triyana: m.value,
          keterangan: `Didaftarkan otomatis dari ${m.sampleSourceName}`,
        });
        addedCount += 1;
      }
    });

  // 3. Pekerjaan
  const pekSeen = new Set<string>();
  const nextPek: PekerjaanItem[] = [];
  pekerjaanList.forEach((p) => {
    const k = norm(p.namaPekerjaan);
    if (!k || pekSeen.has(k)) {
      dedupedCount += 1;
      return;
    }
    pekSeen.add(k);
    nextPek.push({ ...p });
  });
  missingValues
    .filter((m) => m.category === 'pekerjaan')
    .forEach((m, idx) => {
      const k = norm(m.value);
      if (!pekSeen.has(k)) {
        pekSeen.add(k);
        nextPek.push({
          id: `pek-auto-${Date.now()}-${idx}`,
          namaPekerjaan: m.value,
          keterangan: `Didaftarkan otomatis dari profil ${m.sampleSourceName}`,
        });
        addedCount += 1;
      }
    });

  // 4. Mengenal YPPLN
  const mySeen = new Set<string>();
  const nextMy: MengenalYpplnItem[] = [];
  mengenalYpplnList.forEach((m) => {
    const k = norm(m.mengenalYppln);
    if (!k || mySeen.has(k)) {
      dedupedCount += 1;
      return;
    }
    mySeen.add(k);
    nextMy.push({ ...m });
  });
  missingValues
    .filter((m) => m.category === 'mengenalYppln')
    .forEach((m, idx) => {
      const k = norm(m.value);
      if (!mySeen.has(k)) {
        mySeen.add(k);
        nextMy.push({
          id: `my-auto-${Date.now()}-${idx}`,
          mengenalYppln: m.value,
          keterangan: `Didaftarkan otomatis dari profil ${m.sampleSourceName}`,
        });
        addedCount += 1;
      }
    });

  if (addedCount > 0 || dedupedCount > 0 || primarySet) {
    onUpdateJenisPanggilan?.(nextJp);
    onUpdateTriyana?.(nextTri);
    onUpdatePekerjaan?.(nextPek);
    onUpdateMengenalYppln?.(nextMy);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: 'MASTER-REF-SYNC',
      recordTitle: 'Sinkronisasi Master Referensi CRM',
      actionType: 'Tambah',
      field: 'Jenis Panggilan, Triyana, Pekerjaan & Mengenal YPPLN',
      oldValue: `${missingValues.length} nilai belum terdaftar`,
      newValue: `${addedCount} entri ditambahkan, ${dedupedCount} duplikat dirapikan`,
      alasan: 'Registrasi nilai referensi CRM hilang dalam 1 klik',
      author: actorName,
    });
    emitMasterIdentitasOrgUpdated();
  }

  return { addedCount, dedupedCount, primarySet };
}
