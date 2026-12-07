import { ComplaintItem } from '../types';
import { DharmaPatronRutinItem, OrganisasiItem, ProjectItem } from '../types';
import { IdentitasItem } from '../identitasData';
import { QuickReplyItem, TENTANG_OPTIONS } from '../quickReplyData';
import { FaqItem, TentangFaqItem } from '../faqData';
import { DonasiOrder } from '../donasiData';
import { SalurOrder } from '../salurData';
import { dispatchAuditEvent } from './auditEventBus';

export const SERVICE_COMPLIANCE_UPDATED_EVENT = 'sapa_service_compliance_updated';

export function emitServiceComplianceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SERVICE_COMPLIANCE_UPDATED_EVENT));
  }
}

export interface ComplaintAuditIssue {
  complaint: ComplaintItem;
  isPlaceholder: boolean;
  isUnlinkedIdentitas: boolean;
  matchedIdentitas: IdentitasItem | null;
  isBlacklistedContact: boolean;
  recommendedQuickReply: QuickReplyItem | null;
}

export interface QuickReplyAuditIssue {
  missingSlashItems: QuickReplyItem[];
  duplicateCommands: { command: string; items: QuickReplyItem[] }[];
  uncoveredTopics: string[];
}

export interface FaqAuditDigest {
  activeProjectsMissingFaq: ProjectItem[];
  unregisteredTentangCategories: string[];
  completedProjectFaqs: FaqItem[];
}

export interface BlacklistPatronConflict {
  patron: DharmaPatronRutinItem;
  entityType: 'identitas' | 'organisasi';
  entityName: string;
  codeId?: string;
}

export interface BlacklistOrderConflict {
  source: 'DONASI' | 'S-SALUR';
  orderNumber: string;
  customerLabel: string;
  statusLabel: string;
}

export interface BlacklistMissingNoteEntry {
  entityType: 'identitas' | 'organisasi';
  id: string;
  nama: string;
  codeId?: string;
}

export interface ServiceComplianceAuditDigest {
  // Complaint metrics
  totalComplaints: number;
  openComplaintCount: number;
  diprosesComplaintCount: number;
  selesaiComplaintCount: number;
  placeholderComplaintCount: number;
  unlinkedIdentitasLinkableCount: number;
  blacklistComplaintCount: number;
  complaintIssues: ComplaintAuditIssue[];
  recommendedQuickReplyByComplaintId: Record<string, QuickReplyItem | null>;

  // Quick Reply metrics
  totalQuickReplies: number;
  missingSlashCount: number;
  duplicateCommandCount: number;
  uncoveredQuickReplyTopicCount: number;
  quickReplyAudit: QuickReplyAuditIssue;

  // FAQ metrics
  totalFaqs: number;
  activeProjectsMissingFaqCount: number;
  unregisteredTentangCount: number;
  completedProjectFaqCount: number;
  faqAudit: FaqAuditDigest;

  // Blacklist metrics
  totalBlacklistCount: number;
  blacklistPatronConflictCount: number;
  blacklistOpenOrderConflictCount: number;
  blacklistMissingNoteCount: number;
  blacklistPatronConflicts: BlacklistPatronConflict[];
  blacklistOrderConflicts: BlacklistOrderConflict[];
  blacklistMissingNoteEntries: BlacklistMissingNoteEntry[];

  // Aggregate priority alerts
  totalActionableIssues: number;
}

const PLACEHOLDER_TEXTS = new Set(['', '-', 'xxx', 'n/a', 'na', 'tes', 'test', '...']);

export function isPlaceholderComplaintText(text?: string): boolean {
  const normalized = (text || '').trim().toLowerCase();
  if (PLACEHOLDER_TEXTS.has(normalized)) return true;
  if (/^x+$/i.test(normalized)) return true;
  return normalized.length < 4;
}

function normalizeName(val?: string): string {
  return (val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function extractLeadingCode(nama?: string): string {
  const m = (nama || '').trim().match(/^(\d{4,6})\b/);
  return m ? m[1] : '';
}

function findMatchingIdentitasForComplaint(
  complaint: ComplaintItem,
  identitasList: IdentitasItem[]
): IdentitasItem | null {
  if (complaint.identitasId) {
    const byId = identitasList.find(
      (i) => i.id === complaint.identitasId || i.codeId === complaint.identitasId
    );
    if (byId) return byId;
  }

  const code = (complaint.kodeDonatur || extractLeadingCode(complaint.nama) || '').trim();
  if (code) {
    const byCode = identitasList.find(
      (i) => i.codeId === code || i.id === code
    );
    if (byCode) return byCode;
  }

  const strippedName = normalizeName(complaint.nama.replace(/^\d+\s*/, ''));
  if (strippedName) {
    const byName = identitasList.find(
      (i) => normalizeName(i.namaLengkap) === strippedName
    );
    if (byName) return byName;
  }

  return null;
}

export function findRecommendedQuickReply(
  complaint: ComplaintItem,
  quickReplyList: QuickReplyItem[]
): QuickReplyItem | null {
  if (quickReplyList.length === 0) return null;
  const jenis = (complaint.jenisKomplain || '').toLowerCase();
  const body = (complaint.komplain || '').toLowerCase();

  let preferredTentang: string[] = [];
  if (jenis.includes('pengiriman') || jenis.includes('ekspedisi') || body.includes('resi') || body.includes('paket')) {
    preferredTentang = ['Salur', 'STORE', 'Umum'];
  } else if (jenis.includes('donasi') || jenis.includes('administrasi') || body.includes('patron')) {
    preferredTentang = ['Donasi', 'Dharma Patron', 'STORE'];
  } else if (jenis.includes('event') || body.includes('kelas') || body.includes('retret')) {
    preferredTentang = ['Ajar', 'Relawan', 'Umum'];
  } else if (jenis.includes('buku')) {
    preferredTentang = ['STORE', 'Salur', 'Lamrimnesia'];
  } else if (jenis.includes('medsos') || jenis.includes('pelayanan')) {
    preferredTentang = ['Umum', 'Lamrimnesia', 'STORE'];
  } else {
    preferredTentang = ['Umum', 'STORE'];
  }

  for (const topic of preferredTentang) {
    const hit = quickReplyList.find(
      (qr) => qr.tentang.trim().toLowerCase() === topic.toLowerCase()
    );
    if (hit) return hit;
  }

  return quickReplyList[0] || null;
}

export function buildServiceComplianceAuditDigest(params: {
  complaints: ComplaintItem[];
  quickReplyList: QuickReplyItem[];
  faqList: FaqItem[];
  tentangFaqList: TentangFaqItem[];
  projects: ProjectItem[];
  identitasList: IdentitasItem[];
  organisasiList: OrganisasiItem[];
  dharmaPatronList: DharmaPatronRutinItem[];
  donasiOrders?: DonasiOrder[];
  salurOrders?: SalurOrder[];
}): ServiceComplianceAuditDigest {
  const {
    complaints,
    quickReplyList,
    faqList,
    tentangFaqList,
    projects,
    identitasList,
    organisasiList,
    dharmaPatronList,
    donasiOrders = [],
    salurOrders = [],
  } = params;

  // 1. Complaints audit
  let openComplaintCount = 0;
  let diprosesComplaintCount = 0;
  let selesaiComplaintCount = 0;
  let placeholderComplaintCount = 0;
  let unlinkedIdentitasLinkableCount = 0;
  let blacklistComplaintCount = 0;
  const complaintIssues: ComplaintAuditIssue[] = [];
  const recommendedQuickReplyByComplaintId: Record<string, QuickReplyItem | null> = {};

  complaints.forEach((c) => {
    const status = c.status || 'Open';
    if (status === 'Open') openComplaintCount++;
    else if (status === 'Diproses') diprosesComplaintCount++;
    else if (status === 'Selesai') selesaiComplaintCount++;

    const isPlaceholder = isPlaceholderComplaintText(c.komplain);
    if (isPlaceholder) placeholderComplaintCount++;

    const matchedIdentitas = findMatchingIdentitasForComplaint(c, identitasList);
    const hasExactIdentitasLink =
      Boolean(c.identitasId) &&
      identitasList.some((i) => i.id === c.identitasId || i.codeId === c.identitasId);
    const isUnlinkedIdentitas = !hasExactIdentitasLink && matchedIdentitas !== null;
    if (isUnlinkedIdentitas) unlinkedIdentitasLinkableCount++;

    const isBlacklistedContact =
      Boolean(matchedIdentitas) &&
      (matchedIdentitas?.status || '').trim().toLowerCase() === 'blacklist';
    if (isBlacklistedContact) blacklistComplaintCount++;

    const recQr = findRecommendedQuickReply(c, quickReplyList);
    recommendedQuickReplyByComplaintId[c.id] = recQr;

    if (
      status !== 'Selesai' ||
      isPlaceholder ||
      isUnlinkedIdentitas ||
      isBlacklistedContact
    ) {
      complaintIssues.push({
        complaint: c,
        isPlaceholder,
        isUnlinkedIdentitas,
        matchedIdentitas,
        isBlacklistedContact,
        recommendedQuickReply: recQr,
      });
    }
  });

  // 2. Quick Reply audit
  const missingSlashItems = quickReplyList.filter(
    (q) => !q.quickReply.trim().startsWith('/')
  );
  const cmdGroups = new Map<string, QuickReplyItem[]>();
  quickReplyList.forEach((q) => {
    const key = q.quickReply.trim().toLowerCase();
    if (!key) return;
    const arr = cmdGroups.get(key) || [];
    arr.push(q);
    cmdGroups.set(key, arr);
  });
  const duplicateCommands: { command: string; items: QuickReplyItem[] }[] = [];
  cmdGroups.forEach((list, command) => {
    if (list.length > 1) {
      duplicateCommands.push({ command, items: list });
    }
  });

  const coveredTentangSet = new Set(
    quickReplyList.map((q) => q.tentang.trim().toLowerCase())
  );
  const uncoveredTopics = TENTANG_OPTIONS.filter(
    (opt) => !coveredTentangSet.has(opt.toLowerCase())
  );

  const quickReplyAudit: QuickReplyAuditIssue = {
    missingSlashItems,
    duplicateCommands,
    uncoveredTopics,
  };

  // 3. FAQ & Proyek SAPA audit
  const activeProjectsMissingFaq = projects.filter((p) => {
    const st = (p.status || '').trim();
    if (st === 'Done' || st === 'Completed') return false;
    const hasFaq = faqList.some(
      (f) =>
        f.proyekId === p.id ||
        f.tentang.trim().toLowerCase() === p.namaKegiatan.trim().toLowerCase()
    );
    return !hasFaq;
  });

  const masterTentangSet = new Set(
    tentangFaqList.map((t) => t.tentang.trim().toLowerCase())
  );
  const projectNameSet = new Set(
    projects.map((p) => p.namaKegiatan.trim().toLowerCase())
  );
  const unregisteredSet = new Set<string>();
  faqList.forEach((f) => {
    const t = f.tentang.trim();
    if (!t) return;
    const low = t.toLowerCase();
    if (f.isProyekSapa || f.proyekId || projectNameSet.has(low)) return;
    if (!masterTentangSet.has(low)) {
      unregisteredSet.add(t);
    }
  });
  const unregisteredTentangCategories = Array.from(unregisteredSet);

  const completedProjectFaqs = faqList.filter((f) => {
    const proj = projects.find(
      (p) =>
        p.id === f.proyekId ||
        p.namaKegiatan.trim().toLowerCase() === f.tentang.trim().toLowerCase()
    );
    return proj && (proj.status === 'Done' || proj.status === 'Completed');
  });

  const faqAudit: FaqAuditDigest = {
    activeProjectsMissingFaq,
    unregisteredTentangCategories,
    completedProjectFaqs,
  };

  // 4. Blacklist audit
  const blacklistedIdentitas = identitasList.filter(
    (it) => (it.status || '').trim().toLowerCase() === 'blacklist'
  );
  const blacklistedOrganisasi = organisasiList.filter(
    (org) => (org.status || '').trim().toLowerCase() === 'blacklist'
  );

  const blacklistedIdSet = new Set(blacklistedIdentitas.map((i) => i.id));
  const blacklistedCodeSet = new Set(
    blacklistedIdentitas.map((i) => i.codeId).filter(Boolean)
  );
  const blacklistedNameMap = new Map<string, IdentitasItem>();
  blacklistedIdentitas.forEach((i) => {
    blacklistedNameMap.set(normalizeName(i.namaLengkap), i);
  });
  const blacklistedOrgNameMap = new Map<string, OrganisasiItem>();
  blacklistedOrganisasi.forEach((o) => {
    blacklistedOrgNameMap.set(normalizeName(o.namaOrg), o);
  });

  const blacklistPatronConflicts: BlacklistPatronConflict[] = [];
  dharmaPatronList.forEach((dp) => {
    if (dp.statusAktif === 'Tidak Aktif') return;
    const matchedIdent =
      (dp.identitasId && blacklistedIdSet.has(dp.identitasId)
        ? blacklistedIdentitas.find((i) => i.id === dp.identitasId)
        : undefined) ||
      (dp.noDonatur && blacklistedCodeSet.has(dp.noDonatur)
        ? blacklistedIdentitas.find((i) => i.codeId === dp.noDonatur)
        : undefined) ||
      blacklistedNameMap.get(normalizeName(dp.namaDonatur));

    if (matchedIdent) {
      blacklistPatronConflicts.push({
        patron: dp,
        entityType: 'identitas',
        entityName: matchedIdent.namaLengkap,
        codeId: matchedIdent.codeId,
      });
      return;
    }

    const matchedOrg = blacklistedOrgNameMap.get(normalizeName(dp.namaDonatur));
    if (matchedOrg) {
      blacklistPatronConflicts.push({
        patron: dp,
        entityType: 'organisasi',
        entityName: matchedOrg.namaOrg,
        codeId: matchedOrg.picOrgCode,
      });
    }
  });

  const blacklistOrderConflicts: BlacklistOrderConflict[] = [];
  donasiOrders.forEach((ord) => {
    const cId = ord.customerId || '';
    const dName = normalizeName(ord.namaDonatur?.name);
    const isBl =
      blacklistedIdSet.has(cId) ||
      blacklistedCodeSet.has(cId) ||
      blacklistedNameMap.has(dName) ||
      blacklistedOrgNameMap.has(dName);
    if (!isBl) return;
    const isPaid = ord.statusBadges?.some((b) => b.toLowerCase().includes('paid'));
    if (!isPaid) {
      blacklistOrderConflicts.push({
        source: 'DONASI',
        orderNumber: ord.orderNumber || ord.id,
        customerLabel: ord.namaDonatur?.name || cId || 'Donatur',
        statusLabel: ord.statusBadges?.join(', ') || 'Belum Paid',
      });
    }
  });

  salurOrders.forEach((ord) => {
    const rawCustomer = ord.idPembeli || ord.customerId || '';
    const cId = extractLeadingCode(rawCustomer) || rawCustomer;
    const rawName = normalizeName(
      ord.alamat?.recipientName || rawCustomer.replace(/^\d+\s*/, '')
    );
    const isBl =
      blacklistedIdSet.has(rawCustomer) ||
      blacklistedCodeSet.has(cId) ||
      blacklistedNameMap.has(rawName) ||
      blacklistedOrgNameMap.has(rawName);
    if (!isBl) return;
    const payDone = (ord.paymentStatus || '').toLowerCase() === 'paid';
    const shipDone = (ord.shippingStatus || '').toLowerCase().includes('sudah dikirim');
    if (!payDone || !shipDone) {
      blacklistOrderConflicts.push({
        source: 'S-SALUR',
        orderNumber: ord.orderNumber || ord.id,
        customerLabel: ord.alamat?.recipientName || rawCustomer || 'Customer',
        statusLabel: `${ord.paymentStatus || 'Belum Bayar'} · ${ord.shippingStatus || 'Proses'}`,
      });
    }
  });

  const blacklistMissingNoteEntries: BlacklistMissingNoteEntry[] = [];
  blacklistedIdentitas.forEach((it) => {
    const note = (it.lastContactedNote || '').trim();
    if (!note || note === '-') {
      blacklistMissingNoteEntries.push({
        entityType: 'identitas',
        id: it.id,
        nama: it.namaLengkap,
        codeId: it.codeId,
      });
    }
  });
  blacklistedOrganisasi.forEach((org) => {
    const note = (org.catatan || org.lastContactedNote || '').trim();
    if (!note || note === '-') {
      blacklistMissingNoteEntries.push({
        entityType: 'organisasi',
        id: org.id,
        nama: org.namaOrg,
        codeId: org.picOrgCode,
      });
    }
  });

  const totalBlacklistCount = blacklistedIdentitas.length + blacklistedOrganisasi.length;
  const duplicateCommandCount = duplicateCommands.reduce(
    (acc, g) => acc + Math.max(0, g.items.length - 1),
    0
  );

  const totalActionableIssues =
    openComplaintCount +
    placeholderComplaintCount +
    unlinkedIdentitasLinkableCount +
    uncoveredTopics.length +
    missingSlashItems.length +
    activeProjectsMissingFaq.length +
    unregisteredTentangCategories.length +
    blacklistPatronConflicts.length +
    blacklistOrderConflicts.length +
    blacklistMissingNoteEntries.length;

  return {
    totalComplaints: complaints.length,
    openComplaintCount,
    diprosesComplaintCount,
    selesaiComplaintCount,
    placeholderComplaintCount,
    unlinkedIdentitasLinkableCount,
    blacklistComplaintCount,
    complaintIssues,
    recommendedQuickReplyByComplaintId,
    totalQuickReplies: quickReplyList.length,
    missingSlashCount: missingSlashItems.length,
    duplicateCommandCount,
    uncoveredQuickReplyTopicCount: uncoveredTopics.length,
    quickReplyAudit,
    totalFaqs: faqList.length,
    activeProjectsMissingFaqCount: activeProjectsMissingFaq.length,
    unregisteredTentangCount: unregisteredTentangCategories.length,
    completedProjectFaqCount: completedProjectFaqs.length,
    faqAudit,
    totalBlacklistCount,
    blacklistPatronConflictCount: blacklistPatronConflicts.length,
    blacklistOpenOrderConflictCount: blacklistOrderConflicts.length,
    blacklistMissingNoteCount: blacklistMissingNoteEntries.length,
    blacklistPatronConflicts,
    blacklistOrderConflicts,
    blacklistMissingNoteEntries,
    totalActionableIssues,
  };
}

// ============================================================================
// 1-CLICK EXECUTION HELPERS
// ============================================================================

export function executeOneClickEscalateOpenComplaints(
  complaints: ComplaintItem[],
  actorName: string,
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void
): { updatedCount: number } {
  let updatedCount = 0;
  const next = complaints.map((c) => {
    if ((c.status || 'Open') === 'Open') {
      updatedCount++;
      return { ...c, status: 'Diproses' as const };
    }
    return c;
  });

  if (updatedCount > 0) {
    onBulkSaveComplaints?.(next);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `COMPLAINT-BATCH-${Date.now()}`,
      recordTitle: 'Eskalasi Antrean Komplain Open',
      actionType: 'Ubah',
      field: 'Status Komplain Massal',
      oldValue: `${updatedCount} komplain berstatus Open`,
      newValue: `${updatedCount} komplain dinaikkan ke Diproses`,
      alasan: 'Aksi 1-klik eskalasi antrean komplain agar segera ditangani CS',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { updatedCount };
}

export function executeOneClickCleanPlaceholderComplaints(
  complaints: ComplaintItem[],
  actorName: string,
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void
): { cleanedCount: number } {
  let cleanedCount = 0;
  const next = complaints.map((c) => {
    if (!isPlaceholderComplaintText(c.komplain)) return c;
    cleanedCount++;
    const labelName = c.subNama || c.nama.replace(/^\d+\s*/, '') || 'Donatur/Customer';
    return {
      ...c,
      komplain: `[${c.jenisKomplain}] Perlu konfirmasi detail keluhan & tindak lanjut CS untuk ${labelName} (tgl ${c.tanggal}).`,
    };
  });

  if (cleanedCount > 0) {
    onBulkSaveComplaints?.(next);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `COMPLAINT-CLEAN-${Date.now()}`,
      recordTitle: 'Standardisasi Catatan Komplain Placeholder',
      actionType: 'Ubah',
      field: 'Deskripsi Komplain',
      oldValue: `${cleanedCount} komplain berisi teks placeholder (XXX / kosong)`,
      newValue: `${cleanedCount} komplain terisi konteks kategori & tanggal`,
      alasan: 'Aksi 1-klik merapikan catatan komplain agar siap ditindaklanjuti',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { cleanedCount };
}

export function executeOneClickLinkComplaintIdentitas(
  complaints: ComplaintItem[],
  identitasList: IdentitasItem[],
  actorName: string,
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void
): { linkedCount: number } {
  let linkedCount = 0;
  const next = complaints.map((c) => {
    const alreadyExact =
      Boolean(c.identitasId) &&
      identitasList.some((i) => i.id === c.identitasId || i.codeId === c.identitasId);
    if (alreadyExact) return c;
    const match = findMatchingIdentitasForComplaint(c, identitasList);
    if (!match) return c;
    linkedCount++;
    return {
      ...c,
      identitasId: match.id,
      kodeDonatur: c.kodeDonatur || match.codeId,
    };
  });

  if (linkedCount > 0) {
    onBulkSaveComplaints?.(next);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `COMPLAINT-LINK-${Date.now()}`,
      recordTitle: 'Penautan Profil Identitas Komplain',
      actionType: 'Ubah',
      field: 'Relasi Identitas Komplain',
      oldValue: `${linkedCount} komplain belum tertaut identitasId`,
      newValue: `${linkedCount} komplain tertaut ke master Identitas`,
      alasan: 'Aksi 1-klik menautkan kode/nama pengadu ke profil Identitas aktif',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { linkedCount };
}

const STANDARD_QUICK_REPLY_LIBRARY: Record<
  string,
  { quickReply: string; isiTeks: string }
> = {
  Lamrimnesia: {
    quickReply: '/Lamrimnesiainfo',
    isiTeks: `Salam Dharmamitra 🙏
Informasi kegiatan, artikel Dharma, dan katalog buku resmi Lamrimnesia dapat diakses melalui kanal resmi YPPLN.
Beri tahu kami topik yang ingin Anda ketahui agar kami bantu lebih lanjut.`,
  },
  Ajar: {
    quickReply: '/AJARdaftar',
    isiTeks: `Terima kasih telah berminat mengikuti kelas A-AJAR Lamrimnesia 🙏
Mohon lengkapi data pendaftaran berikut:
Nama Lengkap:
Nomor WA Aktif:
Kelas / Event yang diikuti:
Tim A-AJAR akan segera mengirimkan tautan konfirmasi & jadwal sesi.`,
  },
  Salur: {
    quickReply: '/SALURresi',
    isiTeks: `Salam Dharmamitra 🙏
Pesanan buku S-SALUR Anda sedang dalam proses pengemasan / pengiriman.
Mohon kirimkan Nomor Order atau Nama Pemesan agar kami bantu cek nomor resi dan posisi paket terkini.`,
  },
  Donasi: {
    quickReply: '/DONASItandaterima',
    isiTeks: `Turut bermudita atas dukungan dana Dharma Anda 🙏
Mohon sertakan bukti transfer serta nama pelimpahan jasa (bila ada) agar tim D-DONASI dapat menerbitkan tanda terima resmi.`,
  },
  Relawan: {
    quickReply: '/RELAWANgabung',
    isiTeks: `Terima kasih atas niat baik untuk berkontribusi sebagai relawan A-AJAK YPPLN 🙏
Silakan isi:
Nama:
Domisili:
Minat Divisi (S-SEBAR / Event A-AJAR / Dokumentasi / Logistik):
Koordinator Relawan kami akan segera menghubungi Anda.`,
  },
  Umum: {
    quickReply: '/UMUMkomplain',
    isiTeks: `Mohon maaf atas ketidaknyamanan yang Anda alami 🙏
Keluhan Anda telah kami catat dan sedang ditindaklanjuti oleh tim terkait. Kami akan segera mengabari perkembangan penanganannya.`,
  },
};

export function executeOneClickCreateStandardQuickReplies(
  quickReplyList: QuickReplyItem[],
  actorName: string,
  onBulkSaveQuickReplies?: (updated: QuickReplyItem[]) => void
): { createdCount: number } {
  const existingTopics = new Set(
    quickReplyList.map((q) => q.tentang.trim().toLowerCase())
  );
  const existingCmds = new Set(
    quickReplyList.map((q) => q.quickReply.trim().toLowerCase())
  );
  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const additions: QuickReplyItem[] = [];
  TENTANG_OPTIONS.forEach((topic) => {
    if (existingTopics.has(topic.toLowerCase())) return;
    const tpl = STANDARD_QUICK_REPLY_LIBRARY[topic] || {
      quickReply: `/${topic.replace(/\s+/g, '')}info`,
      isiTeks: `Salam Dharmamitra 🙏\nBerikut informasi layanan ${topic} YPPLN. Mohon infokan kebutuhan Anda agar dapat kami bantu segera.`,
    };
    if (existingCmds.has(tpl.quickReply.toLowerCase())) return;
    additions.push({
      id: `qr-auto-${topic.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now()}-${additions.length}`,
      tentang: topic,
      quickReply: tpl.quickReply,
      gambar: '',
      isiTeks: tpl.isiTeks,
      createdAt: todayStr,
    });
  });

  if (additions.length > 0) {
    const next = [...additions, ...quickReplyList];
    onBulkSaveQuickReplies?.(next);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `QUICKREPLY-PACK-${Date.now()}`,
      recordTitle: 'Paket Template Quick Reply Standar',
      actionType: 'Tambah',
      field: 'Cakupan Kategori Quick Reply',
      oldValue: `${additions.length} kategori belum memiliki template`,
      newValue: additions.map((a) => `${a.tentang} (${a.quickReply})`).join(', '),
      alasan: 'Aksi 1-klik melengkapi template Quick Reply CS untuk kategori kosong',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { createdCount: additions.length };
}

export function executeOneClickNormalizeQuickReplyCommands(
  quickReplyList: QuickReplyItem[],
  actorName: string,
  onBulkSaveQuickReplies?: (updated: QuickReplyItem[]) => void
): { normalizedCount: number } {
  let normalizedCount = 0;
  const seen = new Set<string>();
  const next = quickReplyList.map((q, idx) => {
    let cmd = q.quickReply.trim();
    let changed = false;
    if (!cmd.startsWith('/')) {
      cmd = `/${cmd}`;
      changed = true;
    }
    const low = cmd.toLowerCase();
    if (seen.has(low)) {
      cmd = `${cmd}_${idx + 1}`;
      changed = true;
    }
    seen.add(cmd.toLowerCase());
    if (changed) {
      normalizedCount++;
      return { ...q, quickReply: cmd };
    }
    return q;
  });

  if (normalizedCount > 0) {
    onBulkSaveQuickReplies?.(next);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `QUICKREPLY-NORM-${Date.now()}`,
      recordTitle: 'Standardisasi Awalan / Command Quick Reply',
      actionType: 'Ubah',
      field: 'Format Perintah Quick Reply',
      oldValue: `${normalizedCount} perintah belum standar / duplikat`,
      newValue: 'Seluruh perintah diawali / dan unik',
      alasan: 'Aksi 1-klik merapikan sintaks perintah Quick Reply CS',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { normalizedCount };
}

export function executeOneClickGenerateProjectFaqs(
  faqList: FaqItem[],
  projects: ProjectItem[],
  actorName: string,
  onBulkSaveFaqList?: (updated: FaqItem[]) => void
): { createdCount: number } {
  const missingProjects = projects.filter((p) => {
    const st = (p.status || '').trim();
    if (st === 'Done' || st === 'Completed') return false;
    return !faqList.some(
      (f) =>
        f.proyekId === p.id ||
        f.tentang.trim().toLowerCase() === p.namaKegiatan.trim().toLowerCase()
    );
  });

  if (missingProjects.length === 0) return { createdCount: 0 };

  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const additions: FaqItem[] = missingProjects.map((p, idx) => ({
    id: `faq-auto-${p.id}-${Date.now()}-${idx}`,
    tentang: p.namaKegiatan,
    proyekId: p.id,
    isProyekSapa: true,
    pertanyaan: `Kapan jadwal pelaksanaan dan informasi utama kegiatan ${p.namaKegiatan}?`,
    jawaban: `Kegiatan ${p.namaKegiatan} (${p.jenisProyek || 'Program SAPA'} · Divisi ${p.divisi || '-'}) dijadwalkan pada ${p.tanggal || '-'} bertempat di ${p.lokasi || p.lokasiKegiatan || 'lokasi resmi YPPLN'}. Tahap persiapan berlangsung pada ${p.dateRangePersiapan || '-'}. Status saat ini: ${p.status}.`,
    keterangan: 'Draf otomatis dari data Proyek SAPA aktif',
    createdAt: todayStr,
  }));

  const next = [...additions, ...faqList];
  onBulkSaveFaqList?.(next);
  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: `FAQ-PROJ-${Date.now()}`,
    recordTitle: 'Generate Draf FAQ Proyek SAPA Aktif',
    actionType: 'Tambah',
    field: 'Knowledge Base FAQ Proyek',
    oldValue: `${additions.length} proyek SAPA aktif belum memiliki FAQ`,
    newValue: additions.map((a) => a.tentang).join(', '),
    alasan: 'Aksi 1-klik pembuatan draf FAQ agar tim CS siap menjawab pertanyaan proyek berjalan',
    author: actorName,
  });
  emitServiceComplianceUpdated();

  return { createdCount: additions.length };
}

export function executeOneClickSyncTentangFaqCategories(
  faqList: FaqItem[],
  tentangFaqList: TentangFaqItem[],
  projects: ProjectItem[],
  actorName: string,
  onBulkSaveTentangFaqList?: (updated: TentangFaqItem[]) => void
): { addedCount: number } {
  const masterSet = new Set(tentangFaqList.map((t) => t.tentang.trim().toLowerCase()));
  const projectNameSet = new Set(projects.map((p) => p.namaKegiatan.trim().toLowerCase()));

  const additions: TentangFaqItem[] = [];
  faqList.forEach((f) => {
    const t = f.tentang.trim();
    if (!t) return;
    const low = t.toLowerCase();
    if (f.isProyekSapa || f.proyekId || projectNameSet.has(low)) return;
    if (masterSet.has(low)) return;
    masterSet.add(low);
    additions.push({
      id: `tf-auto-${Date.now()}-${additions.length}`,
      tentang: t,
      keterangan: 'Disinkronkan otomatis dari daftar FAQ aktif',
    });
  });

  if (additions.length > 0) {
    onBulkSaveTentangFaqList?.([...tentangFaqList, ...additions]);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `TENTANG-FAQ-SYNC-${Date.now()}`,
      recordTitle: 'Sinkronisasi Master Tentang FAQ',
      actionType: 'Tambah',
      field: 'Master Kategori Tentang FAQ',
      oldValue: `${additions.length} kategori FAQ belum terdaftar di master`,
      newValue: additions.map((a) => a.tentang).join(', '),
      alasan: 'Aksi 1-klik menyelaraskan kategori FAQ dengan daftar Master Tentang FAQ',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { addedCount: additions.length };
}

export function executeOneClickDeactivateBlacklistPatrons(
  dharmaPatronList: DharmaPatronRutinItem[],
  conflicts: BlacklistPatronConflict[],
  actorName: string,
  onBulkSaveDharmaPatron?: (updated: DharmaPatronRutinItem[]) => void
): { deactivatedCount: number } {
  if (conflicts.length === 0) return { deactivatedCount: 0 };
  const conflictIds = new Set(conflicts.map((c) => c.patron.id));
  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  let deactivatedCount = 0;
  const next = dharmaPatronList.map((dp) => {
    if (!conflictIds.has(dp.id) || dp.statusAktif === 'Tidak Aktif') return dp;
    deactivatedCount++;
    return {
      ...dp,
      statusAktif: 'Tidak Aktif' as const,
      tanggalBerhenti: dp.tanggalBerhenti || todayStr,
      keterangan: `${dp.keterangan && dp.keterangan !== '-' ? `${dp.keterangan} · ` : ''}Dinonaktifkan otomatis (status Blacklist per ${todayStr})`,
    };
  });

  if (deactivatedCount > 0) {
    onBulkSaveDharmaPatron?.(next);
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `BLACKLIST-PATRON-${Date.now()}`,
      recordTitle: 'Penonaktifan Dharma Patron Terkait Blacklist',
      actionType: 'Ubah',
      field: 'Status Aktif Dharma Patron',
      oldValue: `${deactivatedCount} patron rutin aktif milik kontak Blacklist`,
      newValue: 'Dinonaktifkan otomatis untuk mencegah penagihan rutin',
      alasan: 'Aksi 1-klik pengamanan kepatuhan Blacklist terhadap program Dharma Patron Rutin',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { deactivatedCount };
}

export function executeOneClickFillBlacklistDefaultNotes(
  identitasList: IdentitasItem[],
  organisasiList: OrganisasiItem[],
  actorName: string,
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void,
  onBulkSaveOrganisasi?: (updated: OrganisasiItem[]) => void
): { updatedIdentitasCount: number; updatedOrganisasiCount: number } {
  let updatedIdentitasCount = 0;
  let updatedOrganisasiCount = 0;
  const defaultNote =
    'Status Blacklist aktif · Wajib verifikasi PIC sebelum penagihan/pengiriman';

  const nextIdentitas = identitasList.map((it) => {
    if ((it.status || '').trim().toLowerCase() !== 'blacklist') return it;
    const note = (it.lastContactedNote || '').trim();
    if (!note || note === '-') {
      updatedIdentitasCount++;
      return { ...it, lastContactedNote: defaultNote };
    }
    return it;
  });

  const nextOrganisasi = organisasiList.map((org) => {
    if ((org.status || '').trim().toLowerCase() !== 'blacklist') return org;
    const note = (org.catatan || org.lastContactedNote || '').trim();
    if (!note || note === '-') {
      updatedOrganisasiCount++;
      return { ...org, catatan: defaultNote, lastContactedNote: defaultNote };
    }
    return org;
  });

  if (updatedIdentitasCount > 0) {
    onBulkSaveIdentitas?.(nextIdentitas);
  }
  if (updatedOrganisasiCount > 0) {
    onBulkSaveOrganisasi?.(nextOrganisasi);
  }

  if (updatedIdentitasCount + updatedOrganisasiCount > 0) {
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `BLACKLIST-NOTE-${Date.now()}`,
      recordTitle: 'Kelengkapan Catatan Alasan Blacklist',
      actionType: 'Ubah',
      field: 'Catatan / Alasan Blacklist',
      oldValue: `${updatedIdentitasCount + updatedOrganisasiCount} profil Blacklist belum memiliki catatan`,
      newValue: 'Terisi catatan standar verifikasi PIC',
      alasan: 'Aksi 1-klik melengkapi metadata kepatuhan pada daftar Blacklist',
      author: actorName,
    });
    emitServiceComplianceUpdated();
  }

  return { updatedIdentitasCount, updatedOrganisasiCount };
}
