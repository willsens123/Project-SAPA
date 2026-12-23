import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  CreditCard,
  DatabaseBackup,
  FileSpreadsheet,
  FileText,
  GitBranch,
  GitMerge,
  HardDrive,
  HeartHandshake,
  History,
  KeyRound,
  Layers,
  ListTodo,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  Mic,
  Package,
  Printer,
  Radar,
  Receipt,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Wrench,
} from 'lucide-react';
import {
  AppView,
  AuditAnomalyJobReport,
  CentralAuditLogEntry,
  ComplaintItem,
  DharmaPatronRutinItem,
  DivisiItem,
  DuplicatePair,
  IdentitasChangeLog,
  JenisItemSalurItem,
  JenisKategoriItemSalurItem,
  JenisNonProyekItem,
  JenisPanggilanItem,
  JenisPerubahanDharmaPatronItem,
  JenisProyekItem,
  KaryawanItem,
  KategoriItemSalurItem,
  KontenPromosiItem,
  ListPMItem,
  LoginActivityRecord,
  MengenalYpplnItem,
  MergeSessionRecord,
  MutasiItem,
  OrganisasiItem,
  PatronWhatsappBillingLog,
  PekerjaanItem,
  ProjectItem,
  RbacPolicyConfig,
  RekeningItem,
  SubJenisItemSalurItem,
  TemplatePMItem,
  TodoTaskItem,
  TriyanaItem,
  VolunteerAJarItem,
  VolunteerSSebarItem,
} from '../types';
import {
  loadTimelineTasks,
  saveTimelineTasks,
} from '../timelineProyekSapaData';
import {
  PROJECT_GOVERNANCE_UPDATED_EVENT,
  buildProjectGovernanceAuditDigest,
  executeOneClickAlignTimelineDivisions,
  executeOneClickApproveReadyWaitingProjects,
  executeOneClickAutoScheduleTimelineTasks,
  executeOneClickFinalizeReadyProjects,
  executeOneClickNormalizeProjectDates,
  executeOneClickRegisterMissingJenisProyek,
  executeOneClickSeedProjectTodosFromTemplates,
  executeOneClickSyncTimelineWithDoneProjects,
} from '../utils/projectGovernanceAuditHelper';
import { AccountItem } from '../accountData';
import { CutiKaryawanItem } from '../cutiKaryawanData';
import { HariKhususItem } from '../hariKhususData';
import { IdentitasItem } from '../identitasData';
import { DonasiOrder } from '../donasiData';
import { SalurOrder, SalurProduct } from '../salurData';
import { AgenResiItem, loadAgenResiItems } from '../agenResiData';
import { loadResiItems, saveResiItems } from '../resiData';
import { loadTemplatePM } from '../templatePMData';
import {
  RESI_LOGISTICS_RETENTION_UPDATED_EVENT,
  UnlinkedResiCandidateMatch,
  buildLinkedResiAndOrderSync,
  buildResiLogisticsDigest,
  executeOneClickRunAutoPmBacklogAndFixRules,
  executeOneClickSyncAndRegisterAgenResi,
  executeOneClickSyncCustomerSalurReport,
} from '../utils/resiLogisticsSlaHelper';
import {
  getStoredStokSalurItems,
  syncStockInOutFromSalurOrder,
} from '../stokSalurData';
import {
  buildPrintProcurementDigest,
  createOneClickReprintCard,
  executeOneClickWarehouseTransfer,
  ONGOING_SALUR_UPDATED_EVENT,
} from '../utils/printProcurementProjectionHelper';
import { formatIsoDateIndo, parseFinancialDateToIso } from '../utils/financialDateFilter';
import {
  diffDaysBetweenIso,
  SEED_REFERENCE_DATE_ISO,
  toLocalIsoDate,
} from '../utils/projectDeadlineUtils';
import { getPatronBillingStatus } from '../utils/patronWhatsappHelper';
import { buildPatronAutomationDigest } from '../utils/patronAutomationHelper';
import { ModalTagihanWhatsappPatron } from './ModalTagihanWhatsappPatron';
import {
  buildOperationalReminderDigest,
  markListPMReminderSent,
} from '../utils/operationalReminderHelper';
import { OperationalNotificationTab } from './OperationalNotificationCenterDrawer';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { PengeluaranItem } from '../types';
import { PosKeuanganItem } from '../posKeuanganData';
import { CoaAccount } from '../accountingData';
import {
  JOURNAL_AUDIT_UPDATED_EVENT,
  buildAutoMatchBatchUpdates,
  buildCrossLayerAuditDigest,
} from '../utils/reconciliationJournalAuditHelper';
import { dispatchAuditEvent } from '../utils/auditEventBus';
import { JenisGroupFunnelingItem } from '../funnelingData';
import {
  DONOR_PM_FUNNELING_UPDATED_EVENT,
  buildDonorPmFunnelingAuditDigest,
  executeOneClickActivateDuePM,
  executeOneClickCleanFunnelingBlacklistAndDuplicates,
  executeOneClickSyncAndMarkPelimpahanSent,
  executeOneClickSyncPmConversions,
} from '../utils/donorPmFunnelingAuditHelper';
import {
  AJAR_SSEBAR_AUDIT_UPDATED_EVENT,
  buildAjarSSebarAuditDigest,
  executeOneClickAutoConnectAjarMutasi,
  executeOneClickCleanKepanitiaanDuplicates,
  executeOneClickCompleteHangingJobAdvances,
  executeOneClickSyncEventStatuses,
  executeOneClickSyncVolunteersWithIdentitas,
} from '../utils/ajarSSebarAuditHelper';
import {
  SDM_WORKLOAD_AUDIT_UPDATED_EVENT,
  buildSdmWorkloadAuditDigest,
  executeOneClickApproveSafeCuti,
  executeOneClickAssignUnassignedTodos,
  executeOneClickHandoverInactiveTodos,
  executeOneClickReassignInactiveAccounts,
  executeOneClickShiftTodoDeadlinesFromLeave,
  executeOneClickSyncCutiEffectiveDuration,
} from '../utils/sdmWorkloadAuditHelper';
import {
  SERVICE_COMPLIANCE_UPDATED_EVENT,
  buildServiceComplianceAuditDigest,
  executeOneClickCleanPlaceholderComplaints,
  executeOneClickCreateStandardQuickReplies,
  executeOneClickDeactivateBlacklistPatrons,
  executeOneClickEscalateOpenComplaints,
  executeOneClickFillBlacklistDefaultNotes,
  executeOneClickGenerateProjectFaqs,
  executeOneClickLinkComplaintIdentitas,
} from '../utils/serviceComplianceAuditHelper';
import { QuickReplyItem } from '../quickReplyData';
import { FaqItem, TentangFaqItem } from '../faqData';
import { PROJECT_TODOS_UPDATED_EVENT } from '../todoListData';
import {
  TODO_CALENDAR_AUDIT_UPDATED_EVENT,
  buildTodoCalendarRutinAuditDigest,
  executeOneClickAlignNonProjectCategories,
  executeOneClickCleanOrphanPrerequisites,
  executeOneClickGenerateDueRutinCycles,
  executeOneClickScheduleUnscheduledPosts,
  executeOneClickSeedMissingYearHariKhusus,
  executeOneClickShiftHolidayTasks,
  executeOneClickSyncParentAndMissingDeadlines,
} from '../utils/todoCalendarRutinAuditHelper';
import {
  BEP_SALUR_UPDATED_EVENT,
  POS_KASIR_PRESET_UPDATED_EVENT,
  PROMO_SALUR_UPDATED_EVENT,
  SALUR_COMMERCE_AUDIT_UPDATED_EVENT,
  buildSalurCommerceAuditDigest,
  executeOneClickCloseExpiredPromos,
  executeOneClickConnectModalMutasi,
  executeOneClickFillOrderItemCoa,
  executeOneClickHealPosPreset,
  executeOneClickInitializeModalBatchesForEstimatedSkus,
  executeOneClickSyncMissingBepRecords,
  executeOneClickSyncPaidOrderStockOut,
  executeOneClickSyncPromoChannelsAndCodes,
  executeOneClickVerifyPaidSalurOrders,
} from '../utils/salurCommerceAuditHelper';
import {
  INVENTORY_MODAL_AUDIT_UPDATED_EVENT,
  MODAL_SALUR_UPDATED_EVENT,
  buildInventoryModalPrintAuditDigest,
  executeOneClickAutoLinkModalMutasi,
  executeOneClickMergeDuplicateStokItems,
  executeOneClickNormalizeLocationsAndLogs,
  executeOneClickRecordDonePrintToModal,
  executeOneClickSyncModalStockAndTotals,
  executeOneClickSyncStokHeaderAndGudang,
} from '../utils/inventoryModalPrintAuditHelper';
import { PosPemasukanGroup } from '../posPemasukanData';
import { SubJenisItemDonasiItem } from '../subJenisDonasiData';
import { ViaTransaksiDonasiItem } from '../viaDonasiData';
import {
  DONASI_ALLOCATION_AUDIT_UPDATED_EVENT,
  buildDonasiAllocationPelimpahanDigest,
  executeOneClickAssignSubJenisDonasiPos,
  executeOneClickAutoLinkDonasiMutasi,
  executeOneClickCleanPelimpahanDuplicatesAndBadges,
  executeOneClickFillDonasiCoaAndPos,
  executeOneClickFinalizeAndLinkAlokasi,
  executeOneClickMapMissingDonasiTemplates,
} from '../utils/donasiAllocationPelimpahanAuditHelper';
import {
  MASTER_IDENTITAS_ORG_UPDATED_EVENT,
  buildMasterIdentitasOrgDigest,
  executeOneClickLinkAndSyncOrganisasiPic,
  executeOneClickNormalizeIdentitasContactsAndRegions,
  executeOneClickSyncMissingMasterReferences,
  executeOneClickSyncPostMergeOrganisasiAndCodes,
} from '../utils/masterIdentitasOrgAuditHelper';
import {
  PosPengeluaranGroup,
  getPosPengeluaranFromStorage,
} from '../posPengeluaranData';
import {
  KebutuhanPengeluaranItem,
  getKebutuhanPengeluaranFromStorage,
} from '../kebutuhanPengeluaranData';
import {
  FINANCE_POS_COA_LEDGER_UPDATED_EVENT,
  buildFinancePosCoaLedgerDigest,
  executeOneClickAutoLinkAndHealPengeluaran,
  executeOneClickHealCoaMasterAndKebutuhan,
  executeOneClickNormalizePosAndLinkCoa,
  executeOneClickReclassifyFallbackLedgerAndSync,
} from '../utils/financePosCoaLedgerAuditHelper';
import { KumpulanRekeningItem } from '../kumpulanRekeningData';
import {
  MUTASI_REKENING_KONEKSI_UPDATED_EVENT,
  buildMutasiRekeningKoneksiDigest,
  executeOneClickCleanMutasiIntegrity,
  executeOneClickFixRekeningAndKumpulan,
  executeOneClickFixRincianAndFee,
  executeOneClickTwoWaySync,
  getKumpulanRekeningFromStorage,
} from '../utils/mutasiRekeningKoneksiAuditHelper';
import {
  EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT,
  buildExecutiveReportAuditDigest,
  executeOneClickApproveClosingJournals,
  executeOneClickAttributeProjectTransactions,
  executeOneClickHarmonizeCrossReports,
  executeOneClickResolveLeadershipKpis,
} from '../utils/executiveReportAuditHelper';
import {
  KelompokBiayaCoaItem,
  getKelompokBiayaCoaFromStorage,
} from '../kelompokBiayaCoaData';
import {
  EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT,
  buildExpenseBonPosCoaAuditDigest,
  executeOneClickHealBonAndBadges,
  executeOneClickHealCostCentersAndRanges,
  executeOneClickHealExpenseMetadataAndProjects,
  executeOneClickSyncDebitMutasiAndCoa,
} from '../utils/expenseBonPosCoaAuditHelper';
import { loadJenisPerubahanDPR } from '../jenisPerubahanDharmaPatronData';
import {
  DHARMA_PATRON_AUDIT_UPDATED_EVENT,
  buildDharmaPatronAuditDigest,
  executeOneClickHealBillingComplianceAndMaster,
  executeOneClickHealPatronContactsAndBlacklist,
  executeOneClickReconcilePatronMutasiAndDonasi,
  executeOneClickSyncPatronPiutangAndPemutihan,
} from '../utils/dharmaPatronAuditHelper';
import {
  ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT,
  buildAccountSecurityRbacAuditDigest,
  executeOneClickHealAccountCredentialsAndHolders,
  executeOneClickHealAuditLogAndAnomalies,
  executeOneClickHealLoginSessions,
  executeOneClickHealRbacCompliance,
} from '../utils/accountSecurityRbacAuditHelper';
import {
  JenisViaSalurItem,
  ViaTransaksiSalurItem,
  INITIAL_VIA_TRANSAKSI_SALUR,
  INITIAL_JENIS_VIA_SALUR,
} from '../viaSalurData';
import {
  JenisViaDonasiItem,
  INITIAL_VIA_TRANSAKSI_DONASI,
  INITIAL_JENIS_VIA_DONASI,
} from '../viaDonasiData';
import {
  JenisViaAjarItem,
  ViaTransaksiAjarItem,
  getViaAjarFromStorage,
  getJenisViaAjarFromStorage,
} from '../viaAjarData';
import {
  CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT,
  buildChannelViaRekeningAuditDigest,
  executeOneClickHealChannelMasters,
  executeOneClickHealKumpulanRekening,
  executeOneClickHealOrderChannelRouting,
  executeOneClickHealRekeningMaster,
} from '../utils/channelViaRekeningAuditHelper';
import {
  PosPemasukanSubJenisMapping,
  getPosPemasukanSubJenisFromStorage,
} from '../posPemasukanSubJenisData';
import {
  SubJenisItemAjarItem,
  getSubJenisAjarFromStorage,
} from '../subJenisAjarData';
import {
  JenisAcaraItemAjarItem,
  getJenisAcaraAjarFromStorage,
} from '../jenisAcaraAjarData';
import {
  PengisiAcaraItemAjarItem,
  getPengisiAcaraAjarFromStorage,
} from '../pengisiAcaraAjarData';
import {
  AJAR_MASTER_GOVERNANCE_UPDATED_EVENT,
  buildAjarMasterGovernanceDigest,
  executeOneClickHealItemAjarCatalog,
  executeOneClickHealKepanitiaanAndParticipantLinks,
  executeOneClickHealPengisiAcaraMaster,
  executeOneClickHealSubJenisAndJenisAcara,
} from '../utils/ajarMasterGovernanceAuditHelper';
import {
  SALUR_MASTER_GOVERNANCE_UPDATED_EVENT,
  buildSalurMasterGovernanceDigest,
  executeOneClickHealJenisSubJenisAndPos,
  executeOneClickHealKategoriAndJenisKategori,
  executeOneClickHealSalurCatalogAndDuplicates,
  executeOneClickHealSalurCoaAndPosAlignment,
  getJenisItemSalurFromStorage,
  getJenisKategoriSalurFromStorage,
  getKategoriItemSalurFromStorage,
  getSubJenisItemSalurFromStorage,
} from '../utils/salurMasterGovernanceAuditHelper';
import { getKontenPromosiFromStorage } from '../kontenPromosiData';
import {
  PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT,
  buildPromoPmChatGovernanceDigest,
  executeOneClickHealChatAutoRulesAndLogs,
  executeOneClickHealKontenPromosiAttribution,
  executeOneClickHealPipelineAndRincianPm,
  executeOneClickHealTemplatePmAndBindings,
} from '../utils/promoPmChatGovernanceAuditHelper';
import { getOngoingItemSalurFromStorage } from '../ongoingItemSalurData';
import {
  DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT,
  buildDivisiCashflowGovernanceDigest,
  executeOneClickHealArusKasIntegrity,
  executeOneClickHealFunMadAttribution,
  executeOneClickHealKeuPosAndRekening,
  executeOneClickHealPnbPublishingAndVolunteers,
} from '../utils/divisiCashflowGovernanceAuditHelper';
import {
  STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT,
  buildStokInOutOngoingGovernanceDigest,
  executeOneClickHealGudangCatalogSync,
  executeOneClickHealOngoingPipelineBlockers,
  executeOneClickHealPercetakanMaster,
  executeOneClickHealStockIoAndJenisPerubahan,
} from '../utils/stokInOutOngoingGovernanceHelper';
import { AllApplicationData } from '../utils/exportAllDataHelper';
import {
  AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT,
  buildAuditBackupGovernanceDigest,
  executeOneClickHealAuditCoverageAndCleanup,
  executeOneClickHealBackupReadiness,
  executeOneClickHealCrossModuleAnomalies,
  executeOneClickHealStorageAndSyncHealth,
} from '../utils/auditBackupGovernanceHelper';
import { PAPAN_TRELLO_UPDATED_EVENT } from '../papanTrelloData';
import { TIMELINE_TASKS_UPDATED_EVENT } from '../timelineProyekSapaData';
import {
  KANBAN_TIMELINE_REPORT_UPDATED_EVENT,
  buildKanbanTimelineReportGovernanceDigest,
  executeOneClickHealAllKanbanTimelineReport,
  executeOneClickHealKanbanCards,
  executeOneClickHealReportAccuracy,
  executeOneClickHealTimelineReconciliation,
} from '../utils/kanbanTimelineReportGovernanceHelper';
import { LIST_PM_UPDATED_EVENT } from '../listPMData';
import { TIMELINE_PM_UPDATED_EVENT } from '../timelinePMData';
import { VOLUNTEER_AAJAK_ALL_UPDATED_EVENT } from '../volunteerAAjakAllData';
import {
  PM_PIPELINE_AAJAK_UPDATED_EVENT,
  buildPmPipelineAAjakGovernanceDigest,
  executeOneClickHealAllPmPipelineAAjak,
  executeOneClickHealPipelineRincian,
  executeOneClickHealTimelinePM,
  executeOneClickHealVolunteerAAjak,
} from '../utils/pmPipelineAAjakGovernanceHelper';
import {
  CHAT_AUTO_UPDATED_EVENT,
  KONTEN_PROMOSI_UPDATED_EVENT,
  POS_CHAT_STOCK_PROMO_UPDATED_EVENT,
  buildPosChatStockPromoGovernanceDigest,
  executeOneClickHealAllPosChatStockPromo,
  executeOneClickHealChatAuto,
  executeOneClickHealKontenPromosi,
  executeOneClickHealPosKasir,
} from '../utils/posChatStockPromoGovernanceHelper';
import {
  COA_UPDATED_EVENT,
  FINANCE_JOURNAL_EXPENSE_MERIT_UPDATED_EVENT,
  buildFinanceJournalExpenseMeritDigest,
  executeOneClickHealAllFinanceMerit,
  executeOneClickHealCoa,
} from '../utils/financeJournalExpenseMeritGovernanceHelper';
import { TEMPLATE_PM_UPDATED_EVENT } from '../templatePMData';
import {
  DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT,
  buildDetailTemplateFunnelDigest,
  executeOneClickHealAllDetailTemplateFunnel,
  executeOneClickHealFunnelingGroups,
  executeOneClickHealTemplatePM,
} from '../utils/detailTemplateFunnelGovernanceHelper';
import { TENTANG_FAQ_UPDATED_EVENT } from '../faqData';
import {
  AUTH_IDENTITAS_FAQ_UPDATED_EVENT,
  evaluateTentangFaqHygiene,
  executeOneClickNormalizeTentangFaq,
} from '../utils/authIdentitasFaqGovernanceHelper';

interface HomeOperationalAlertsProps {
  projects: ProjectItem[];
  todoTasks: Record<string, TodoTaskItem[]>;
  dharmaPatronList: DharmaPatronRutinItem[];
  donasiOrders?: DonasiOrder[];
  mutasiItems?: MutasiItem[];
  salurOrders?: SalurOrder[];
  salurItems: SalurProduct[];
  transaksiAjarList?: TransaksiAjarItem[];
  pengeluaranList?: PengeluaranItem[];
  posKeuanganList?: PosKeuanganItem[];
  coaList?: CoaAccount[];
  complaints?: ComplaintItem[];
  listPMItems?: ListPMItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  rekeningList?: RekeningItem[];
  templatePMList?: TemplatePMItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
  volunteerAJarList?: VolunteerAJarItem[];
  volunteerSSebarList?: VolunteerSSebarItem[];
  karyawanList?: KaryawanItem[];
  cutiKaryawanList?: CutiKaryawanItem[];
  hariKhususList?: HariKhususItem[];
  accountList?: AccountItem[];
  loginActivityLogs?: LoginActivityRecord[];
  currentAdminName?: string;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onBulkSaveListPMItems?: (itemsToUpdate: ListPMItem[]) => void;
  onAddListPMItems?: (newItems: ListPMItem[]) => void;
  onBulkSaveVolunteerSSebar?: (updated: VolunteerSSebarItem[]) => void;
  onBulkSaveVolunteerAJar?: (updated: VolunteerAJarItem[]) => void;
  onBulkUpdateCutis?: (updated: CutiKaryawanItem[]) => void;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveKaryawan?: (updated: KaryawanItem[]) => void;
  onBulkSaveAccounts?: (updated: AccountItem[]) => void;
  onRecordWhatsappBilling?: (
    patron: DharmaPatronRutinItem,
    entry: PatronWhatsappBillingLog
  ) => void;
  onUpdateComplaint?: (item: ComplaintItem) => void;
  onSaveListPMItem?: (item: ListPMItem) => void;
  onOpenOperationalNotifications?: (initialTab?: OperationalNotificationTab) => void;
  onShowToast?: (msg: string) => void;
  onNavigateView: (view: AppView) => void;
  onOpenProjectTodos?: (project: ProjectItem) => void;
  quickReplyList?: QuickReplyItem[];
  faqList?: FaqItem[];
  tentangFaqList?: TentangFaqItem[];
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void;
  onBulkSaveQuickReplies?: (updated: QuickReplyItem[]) => void;
  onBulkSaveFaqList?: (updated: FaqItem[]) => void;
  onBulkSaveTentangFaqList?: (updated: TentangFaqItem[]) => void;
  onBulkSaveDharmaPatron?: (updated: DharmaPatronRutinItem[]) => void;
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void;
  onBulkSaveOrganisasi?: (updated: OrganisasiItem[]) => void;
  jenisProyekList?: JenisProyekItem[];
  jenisNonProyekList?: JenisNonProyekItem[];
  onBulkSaveProjects?: (updated: ProjectItem[]) => void;
  onBulkSaveJenisProyek?: (updated: JenisProyekItem[]) => void;
  onBulkSaveHariKhusus?: (updated: HariKhususItem[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  posPemasukanList?: PosPemasukanGroup[];
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  subJenisDonasiList?: SubJenisItemDonasiItem[];
  onUpdateSubJenisDonasi?: (updated: SubJenisItemDonasiItem[]) => void;
  viaDonasiList?: ViaTransaksiDonasiItem[];
  onUpdateViaDonasiList?: (updated: ViaTransaksiDonasiItem[]) => void;
  duplicatePairs?: DuplicatePair[];
  mergeSessionRecords?: MergeSessionRecord[];
  onMergePairsBatch?: (pairs: DuplicatePair[]) => void;
  jenisPanggilanList?: JenisPanggilanItem[];
  triyanaList?: TriyanaItem[];
  pekerjaanList?: PekerjaanItem[];
  mengenalYpplnList?: MengenalYpplnItem[];
  onUpdateJenisPanggilan?: (updated: JenisPanggilanItem[]) => void;
  onUpdateTriyana?: (updated: TriyanaItem[]) => void;
  onUpdatePekerjaan?: (updated: PekerjaanItem[]) => void;
  onUpdateMengenalYppln?: (updated: MengenalYpplnItem[]) => void;
  agenResiList?: AgenResiItem[];
  onUpdateAgenResiList?: (updated: AgenResiItem[]) => void;
  posPengeluaranList?: PosPengeluaranGroup[];
  kebutuhanPengeluaranList?: KebutuhanPengeluaranItem[];
  onUpdatePosKeuanganList?: (updated: PosKeuanganItem[]) => void;
  onUpdatePosPemasukanList?: (updated: PosPemasukanGroup[]) => void;
  onUpdatePosPengeluaranList?: (updated: PosPengeluaranGroup[]) => void;
  onUpdateKebutuhanPengeluaranList?: (updated: KebutuhanPengeluaranItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  kumpulanRekeningList?: KumpulanRekeningItem[];
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  onUpdateKumpulanRekeningList?: (updated: KumpulanRekeningItem[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  divisiList?: DivisiItem[];
  kelompokBiayaCoaList?: KelompokBiayaCoaItem[];
  onUpdateKelompokBiayaCoaList?: (updated: KelompokBiayaCoaItem[]) => void;
  jenisPerubahanDharmaPatronList?: JenisPerubahanDharmaPatronItem[];
  onUpdateJenisPerubahanDharmaPatronList?: (
    updated: JenisPerubahanDharmaPatronItem[]
  ) => void;
  rbacConfig?: RbacPolicyConfig | null;
  onUpdateRbacConfig?: (next: RbacPolicyConfig) => void;
  centralAuditLogs?: CentralAuditLogEntry[];
  onUpdateCentralAuditLogs?: (updated: CentralAuditLogEntry[]) => void;
  anomalyReport?: AuditAnomalyJobReport;
  onTriggerAnomalyScan?: () => void;
  currentSessionId?: string;
  onBulkUpdateLoginActivityLogs?: (updated: LoginActivityRecord[]) => void;
  viaSalurList?: ViaTransaksiSalurItem[];
  jenisViaSalurList?: JenisViaSalurItem[];
  jenisViaDonasiList?: JenisViaDonasiItem[];
  viaAjarList?: ViaTransaksiAjarItem[];
  jenisViaAjarList?: JenisViaAjarItem[];
  onUpdateViaSalurList?: (updated: ViaTransaksiSalurItem[]) => void;
  onUpdateJenisViaSalurList?: (updated: JenisViaSalurItem[]) => void;
  onUpdateJenisViaDonasiList?: (updated: JenisViaDonasiItem[]) => void;
  onUpdateViaAjarList?: (updated: ViaTransaksiAjarItem[]) => void;
  onUpdateJenisViaAjarList?: (updated: JenisViaAjarItem[]) => void;
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  subJenisAjarList?: SubJenisItemAjarItem[];
  jenisAcaraAjarList?: JenisAcaraItemAjarItem[];
  pengisiAcaraAjarList?: PengisiAcaraItemAjarItem[];
  onUpdateSubJenisAjarList?: (updated: SubJenisItemAjarItem[]) => void;
  onUpdateJenisAcaraAjarList?: (updated: JenisAcaraItemAjarItem[]) => void;
  onUpdatePengisiAcaraAjarList?: (updated: PengisiAcaraItemAjarItem[]) => void;
  onUpdatePosPemasukanSubJenisList?: (
    updated: PosPemasukanSubJenisMapping[]
  ) => void;
  jenisItemSalurList?: JenisItemSalurItem[];
  subJenisItemSalurList?: SubJenisItemSalurItem[];
  jenisKategoriSalurList?: JenisKategoriItemSalurItem[];
  kategoriItemSalurList?: KategoriItemSalurItem[];
  onUpdateJenisItemSalurList?: (updated: JenisItemSalurItem[]) => void;
  onUpdateSubJenisItemSalurList?: (updated: SubJenisItemSalurItem[]) => void;
  onUpdateJenisKategoriSalurList?: (
    updated: JenisKategoriItemSalurItem[]
  ) => void;
  onUpdateKategoriItemSalurList?: (updated: KategoriItemSalurItem[]) => void;
  kontenPromosiList?: KontenPromosiItem[];
  onUpdateKontenPromosiList?: (updated: KontenPromosiItem[]) => void;
  onUpdateTemplatePMList?: (updated: TemplatePMItem[]) => void;
  onUpdateListPMList?: (updated: ListPMItem[]) => void;
  onJumpToDivisiReport?: (div: 'FUN' | 'KEU' | 'MAD' | 'PNB') => void;
  changeLogs?: IdentitasChangeLog[];
  onUpdateChangeLogs?: (updated: IdentitasChangeLog[]) => void;
  allApplicationData?: AllApplicationData;
  onOpenDownloadAllData?: () => void;
}

interface DueTodoAlertItem {
  id: string;
  projectId: string;
  projectName: string;
  divisi: string;
  project?: ProjectItem;
  taskTitle: string;
  assignee: string;
  deadlineIso: string;
  deadlineDisplay: string;
  diffDays: number;
}

interface LowStockAlertItem {
  id: string;
  title: string;
  code: string;
  stock: number;
  gudangInfo?: string;
  source: 'product' | 'container';
}

const LOW_STOCK_THRESHOLD = 10;

export const HomeOperationalAlerts: React.FC<HomeOperationalAlertsProps> = ({
  projects,
  todoTasks,
  dharmaPatronList,
  donasiOrders = [],
  mutasiItems = [],
  salurOrders = [],
  salurItems,
  transaksiAjarList = [],
  pengeluaranList = [],
  posKeuanganList = [],
  coaList,
  complaints = [],
  listPMItems = [],
  identitasList = [],
  organisasiList = [],
  rekeningList = [],
  templatePMList: _templatePMList = [],
  jenisGroupList,
  volunteerAJarList = [],
  volunteerSSebarList = [],
  karyawanList = [],
  cutiKaryawanList = [],
  hariKhususList,
  accountList = [],
  loginActivityLogs = [],
  currentAdminName,
  onUpdateMutasiItems,
  onUpdateDonasiOrders,
  onUpdateSalurOrders,
  onBulkSaveListPMItems,
  onAddListPMItems,
  onBulkSaveVolunteerSSebar,
  onBulkSaveVolunteerAJar,
  onBulkUpdateCutis,
  onUpdateAllProjectTodos,
  onBulkSaveKaryawan,
  onBulkSaveAccounts,
  onRecordWhatsappBilling,
  onUpdateComplaint,
  onSaveListPMItem,
  onOpenOperationalNotifications,
  onShowToast,
  onNavigateView,
  onOpenProjectTodos,
  quickReplyList = [],
  faqList = [],
  tentangFaqList = [],
  onBulkSaveComplaints,
  onBulkSaveQuickReplies,
  onBulkSaveFaqList,
  onBulkSaveTentangFaqList: _onBulkSaveTentangFaqList,
  onBulkSaveDharmaPatron,
  onBulkSaveIdentitas,
  onBulkSaveOrganisasi,
  jenisProyekList = [],
  jenisNonProyekList = [],
  onBulkSaveProjects,
  onBulkSaveJenisProyek,
  onBulkSaveHariKhusus,
  onUpdateCoaList,
  posPemasukanList = [],
  onUpdateSalurItems,
  subJenisDonasiList,
  onUpdateSubJenisDonasi,
  viaDonasiList,
  onUpdateViaDonasiList,
  duplicatePairs = [],
  mergeSessionRecords = [],
  onMergePairsBatch,
  jenisPanggilanList = [],
  triyanaList = [],
  pekerjaanList = [],
  mengenalYpplnList = [],
  onUpdateJenisPanggilan,
  onUpdateTriyana,
  onUpdatePekerjaan,
  onUpdateMengenalYppln,
  agenResiList = [],
  onUpdateAgenResiList,
  posPengeluaranList,
  kebutuhanPengeluaranList,
  onUpdatePosKeuanganList,
  onUpdatePosPemasukanList,
  onUpdatePosPengeluaranList,
  onUpdateKebutuhanPengeluaranList,
  onUpdatePengeluaranList,
  kumpulanRekeningList,
  onUpdateRekeningList,
  onUpdateKumpulanRekeningList,
  onUpdateTransaksiAjar,
  divisiList = [],
  kelompokBiayaCoaList,
  onUpdateKelompokBiayaCoaList,
  jenisPerubahanDharmaPatronList,
  onUpdateJenisPerubahanDharmaPatronList,
  rbacConfig,
  onUpdateRbacConfig,
  centralAuditLogs = [],
  onUpdateCentralAuditLogs,
  anomalyReport,
  onTriggerAnomalyScan,
  currentSessionId = '',
  onBulkUpdateLoginActivityLogs,
  viaSalurList,
  jenisViaSalurList,
  jenisViaDonasiList,
  viaAjarList,
  jenisViaAjarList,
  onUpdateViaSalurList,
  onUpdateJenisViaSalurList,
  onUpdateJenisViaDonasiList,
  onUpdateViaAjarList,
  onUpdateJenisViaAjarList,
  posPemasukanSubJenisList,
  subJenisAjarList,
  jenisAcaraAjarList,
  pengisiAcaraAjarList,
  onUpdateSubJenisAjarList,
  onUpdateJenisAcaraAjarList,
  onUpdatePengisiAcaraAjarList,
  onUpdatePosPemasukanSubJenisList,
  jenisItemSalurList,
  subJenisItemSalurList,
  jenisKategoriSalurList,
  kategoriItemSalurList,
  onUpdateJenisItemSalurList,
  onUpdateSubJenisItemSalurList,
  onUpdateJenisKategoriSalurList,
  onUpdateKategoriItemSalurList,
  kontenPromosiList,
  onUpdateKontenPromosiList,
  onUpdateTemplatePMList,
  onUpdateListPMList,
  onJumpToDivisiReport,
  changeLogs = [],
  onUpdateChangeLogs,
  allApplicationData,
  onOpenDownloadAllData,
}) => {
  const [reminderTab, setReminderTab] = useState<'todo' | 'patron' | 'komplain' | 'pm'>('todo');
  const [stockThreshold, setStockThreshold] = useState<number>(LOW_STOCK_THRESHOLD);
  const [stokSyncTick, setStokSyncTick] = useState(0);
  const [whatsappTargetPatrons, setWhatsappTargetPatrons] = useState<DharmaPatronRutinItem[]>([]);
  const [isWhatsappModalOpen, setIsWhatsappModalOpen] = useState(false);

  React.useEffect(() => {
    const handleStokUpdated = () => setStokSyncTick((prev) => prev + 1);
    window.addEventListener('stok_salur_updated', handleStokUpdated);
    window.addEventListener('stock_in_out_updated', handleStokUpdated);
    window.addEventListener('sapa_resi_updated', handleStokUpdated);
    window.addEventListener(ONGOING_SALUR_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(JOURNAL_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(DONOR_PM_FUNNELING_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(AJAR_SSEBAR_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(SDM_WORKLOAD_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(SERVICE_COMPLIANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(PROJECT_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(TODO_CALENDAR_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(PROJECT_TODOS_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener('hari_khusus_updated', handleStokUpdated);
    window.addEventListener('sapa_aajak_updated', handleStokUpdated);
    window.addEventListener('pelimpahan_jasa_updated', handleStokUpdated);
    window.addEventListener('funneling_data_changed', handleStokUpdated);
    window.addEventListener('list_pm_updated', handleStokUpdated);
    window.addEventListener(SALUR_COMMERCE_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(POS_KASIR_PRESET_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(PROMO_SALUR_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(BEP_SALUR_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(INVENTORY_MODAL_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(MODAL_SALUR_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(DONASI_ALLOCATION_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(MASTER_IDENTITAS_ORG_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener('identitas-updated', handleStokUpdated);
    window.addEventListener('organisasi-updated', handleStokUpdated);
    window.addEventListener('sapa_agen_resi_updated', handleStokUpdated);
    window.addEventListener(RESI_LOGISTICS_RETENTION_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(FINANCE_POS_COA_LEDGER_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(MUTASI_REKENING_KONEKSI_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(DHARMA_PATRON_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(AJAR_MASTER_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(SALUR_MASTER_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener('yppln_backup_snapshot_recorded', handleStokUpdated);
    window.addEventListener('yppln_audit_anomalies_updated', handleStokUpdated);
    window.addEventListener(PAPAN_TRELLO_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(TIMELINE_TASKS_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(KANBAN_TIMELINE_REPORT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(LIST_PM_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(TIMELINE_PM_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(VOLUNTEER_AAJAK_ALL_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(PM_PIPELINE_AAJAK_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(POS_CHAT_STOCK_PROMO_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(CHAT_AUTO_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(KONTEN_PROMOSI_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(FINANCE_JOURNAL_EXPENSE_MERIT_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(COA_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(TEMPLATE_PM_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(TENTANG_FAQ_UPDATED_EVENT, handleStokUpdated);
    window.addEventListener(AUTH_IDENTITAS_FAQ_UPDATED_EVENT, handleStokUpdated);
    return () => {
      window.removeEventListener('stok_salur_updated', handleStokUpdated);
      window.removeEventListener('stock_in_out_updated', handleStokUpdated);
      window.removeEventListener('sapa_resi_updated', handleStokUpdated);
      window.removeEventListener(ONGOING_SALUR_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(JOURNAL_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(DONOR_PM_FUNNELING_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(AJAR_SSEBAR_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(SDM_WORKLOAD_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(SERVICE_COMPLIANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(PROJECT_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(TODO_CALENDAR_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(PROJECT_TODOS_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener('hari_khusus_updated', handleStokUpdated);
      window.removeEventListener('sapa_aajak_updated', handleStokUpdated);
      window.removeEventListener('pelimpahan_jasa_updated', handleStokUpdated);
      window.removeEventListener('funneling_data_changed', handleStokUpdated);
      window.removeEventListener('list_pm_updated', handleStokUpdated);
      window.removeEventListener(SALUR_COMMERCE_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(POS_KASIR_PRESET_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(PROMO_SALUR_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(BEP_SALUR_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(INVENTORY_MODAL_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(MODAL_SALUR_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(DONASI_ALLOCATION_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(MASTER_IDENTITAS_ORG_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener('identitas-updated', handleStokUpdated);
      window.removeEventListener('organisasi-updated', handleStokUpdated);
      window.removeEventListener('sapa_agen_resi_updated', handleStokUpdated);
      window.removeEventListener(RESI_LOGISTICS_RETENTION_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(FINANCE_POS_COA_LEDGER_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(MUTASI_REKENING_KONEKSI_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(DHARMA_PATRON_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(AJAR_MASTER_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(SALUR_MASTER_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener('yppln_backup_snapshot_recorded', handleStokUpdated);
      window.removeEventListener('yppln_audit_anomalies_updated', handleStokUpdated);
      window.removeEventListener(PAPAN_TRELLO_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(TIMELINE_TASKS_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(KANBAN_TIMELINE_REPORT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(LIST_PM_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(TIMELINE_PM_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(VOLUNTEER_AAJAK_ALL_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(PM_PIPELINE_AAJAK_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(POS_CHAT_STOCK_PROMO_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(CHAT_AUTO_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(KONTEN_PROMOSI_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(FINANCE_JOURNAL_EXPENSE_MERIT_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(COA_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(TEMPLATE_PM_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(TENTANG_FAQ_UPDATED_EVENT, handleStokUpdated);
      window.removeEventListener(AUTH_IDENTITAS_FAQ_UPDATED_EVENT, handleStokUpdated);
    };
  }, []);

  const realTodayIso = useMemo(() => toLocalIsoDate(new Date()), []);

  // 1. Overdue & Due-Soon To-Do List Items (scoped to visible projects)
  const dueTodoItems = useMemo<DueTodoAlertItem[]>(() => {
    const projectMap = new Map<string, ProjectItem>(projects.map((p) => [p.id, p]));
    const items: DueTodoAlertItem[] = [];

    Object.entries(todoTasks).forEach(([projectId, taskList]) => {
      const proj = projectMap.get(projectId);
      // Respect project scoping: if projects array is scoped to user's division, skip hidden projects
      if (!proj && projects.length > 0) return;

      const list = Array.isArray(taskList) ? taskList : [];
      list.forEach((task) => {
        const isDone =
          Boolean(task.completed) ||
          task.status === 'completed' ||
          task.statusPengerjaan === 'selesai';
        if (isDone) return;
        if (!task.deadline || !task.deadline.trim()) return;

        const iso = parseFinancialDateToIso(task.deadline);
        if (!iso) return;

        // Evaluate relative to realTodayIso for recent tasks (>= 2023) and SEED_REFERENCE_DATE_ISO for 2021 seed tasks
        const refIso = iso.startsWith('2021-') ? SEED_REFERENCE_DATE_ISO : realTodayIso;
        const diffDays = diffDaysBetweenIso(iso, refIso);

        // Alert window: overdue (<= -1 day) OR due within 7 days (0..7)
        if (diffDays <= 7) {
          items.push({
            id: `${projectId}-${task.id}`,
            projectId,
            projectName: proj?.namaKegiatan || 'Proyek SAPA',
            divisi: task.divisi || proj?.divisi || '-',
            project: proj,
            taskTitle: task.task,
            assignee: task.idKaryawanAssignJob || '-',
            deadlineIso: iso,
            deadlineDisplay: formatIsoDateIndo(iso),
            diffDays,
          });
        }
      });
    });

    items.sort((a, b) => a.diffDays - b.diffDays);
    return items;
  }, [projects, todoTasks, realTodayIso]);

  const overdueTodoCount = useMemo(
    () => dueTodoItems.filter((it) => it.diffDays < 0).length,
    [dueTodoItems]
  );

  // 2. Dharma Patron Outstanding Receivables (Piutang < 0 or bulanPiutang != '-')
  const patronPiutangItems = useMemo(() => {
    return dharmaPatronList
      .filter((item) => {
        const hasNegativeBalance = Number(item.piutang || 0) < 0;
        const hasMonthArrears =
          Boolean(item.bulanPiutang) &&
          item.bulanPiutang!.trim() !== '' &&
          item.bulanPiutang!.trim() !== '-';
        return hasNegativeBalance || hasMonthArrears;
      })
      .sort((a, b) => Number(a.piutang || 0) - Number(b.piutang || 0));
  }, [dharmaPatronList]);

  const totalPiutangNominal = useMemo(() => {
    return patronPiutangItems.reduce((sum, item) => {
      const val = Number(item.piutang || 0);
      return sum + (val < 0 ? Math.abs(val) : Number(item.donasiPerbulan || 0));
    }, 0);
  }, [patronPiutangItems]);

  const patronAutomationDigest = useMemo(
    () =>
      buildPatronAutomationDigest({
        patrons: dharmaPatronList,
        donasiOrders,
        mutasiItems,
        identitasList,
        organisasiList,
      }),
    [dharmaPatronList, donasiOrders, mutasiItems, identitasList, organisasiList]
  );

  const reconciliationAuditDigest = useMemo(
    () =>
      buildCrossLayerAuditDigest({
        mutasiItems,
        rekeningList,
        salurOrders,
        transaksiAjarList,
        donasiOrders,
        pengeluaranList,
        posKeuanganList,
        coaList,
      }),
    [
      mutasiItems,
      rekeningList,
      salurOrders,
      transaksiAjarList,
      donasiOrders,
      pengeluaranList,
      posKeuanganList,
      coaList,
      stokSyncTick,
    ]
  );

  const donorPmFunnelingDigest = useMemo(
    () =>
      buildDonorPmFunnelingAuditDigest({
        donasiOrders,
        listPMItems,
        salurOrders,
        transaksiAjarList,
        dharmaPatronList,
        identitasList,
        organisasiList,
        jenisGroupList,
      }),
    [
      donasiOrders,
      listPMItems,
      salurOrders,
      transaksiAjarList,
      dharmaPatronList,
      identitasList,
      organisasiList,
      jenisGroupList,
      stokSyncTick,
    ]
  );

  const ajarSSebarDigest = useMemo(
    () =>
      buildAjarSSebarAuditDigest({
        projects,
        transaksiAjarList,
        mutasiItems,
        identitasList,
        salurItems,
        volunteerAJarList,
        volunteerSSebarList,
      }),
    [
      projects,
      transaksiAjarList,
      mutasiItems,
      identitasList,
      salurItems,
      volunteerAJarList,
      volunteerSSebarList,
      stokSyncTick,
    ]
  );

  const sdmWorkloadDigest = useMemo(
    () =>
      buildSdmWorkloadAuditDigest({
        karyawanList,
        cutiList: cutiKaryawanList,
        hariKhususList,
        projects,
        projectTodos: todoTasks,
        accountList,
        loginActivityLogs,
      }),
    [
      karyawanList,
      cutiKaryawanList,
      hariKhususList,
      projects,
      todoTasks,
      accountList,
      loginActivityLogs,
      stokSyncTick,
    ]
  );

  const serviceComplianceDigest = useMemo(
    () =>
      buildServiceComplianceAuditDigest({
        complaints,
        quickReplyList,
        faqList,
        tentangFaqList,
        projects,
        identitasList,
        organisasiList,
        dharmaPatronList,
        donasiOrders,
        salurOrders,
      }),
    [
      complaints,
      quickReplyList,
      faqList,
      tentangFaqList,
      projects,
      identitasList,
      organisasiList,
      dharmaPatronList,
      donasiOrders,
      salurOrders,
      stokSyncTick,
    ]
  );

  const timelineTasksCached = useMemo(
    () => loadTimelineTasks(),
    [stokSyncTick]
  );

  const projectGovernanceDigest = useMemo(
    () =>
      buildProjectGovernanceAuditDigest({
        projects,
        todoTasks,
        timelineTasks: timelineTasksCached,
        jenisProyekList,
      }),
    [projects, todoTasks, timelineTasksCached, jenisProyekList, stokSyncTick]
  );

  const todoCalendarDigest = useMemo(
    () =>
      buildTodoCalendarRutinAuditDigest({
        projects,
        projectTodos: todoTasks,
        hariKhususList: hariKhususList || [],
        jenisNonProyekList,
      }),
    [projects, todoTasks, hariKhususList, jenisNonProyekList, stokSyncTick]
  );

  // 3. Low Stock S-SALUR Items (Product total stock + Warehouse container stock)
  const lowStockItems = useMemo<LowStockAlertItem[]>(() => {
    const alerts: LowStockAlertItem[] = [];

    salurItems.forEach((prod) => {
      const stockVal = Number(prod.stock ?? 0);
      if (stockVal <= stockThreshold) {
        alerts.push({
          id: `prod-${prod.id}`,
          title: prod.title,
          code: prod.code || prod.id,
          stock: stockVal,
          gudangInfo: prod.subJenis || prod.category || 'Katalog Utama S-SALUR',
          source: 'product',
        });
      }
    });

    try {
      const stokContainers = getStoredStokSalurItems();
      const seenProductIds = new Set(alerts.map((a) => a.title.toLowerCase()));
      stokContainers.forEach((stokItem) => {
        (stokItem.containers || []).forEach((cont) => {
          const cStok = Number(cont.stok ?? 0);
          if (cStok <= Math.min(stockThreshold, 10)) {
            alerts.push({
              id: `cont-${stokItem.id}-${cont.id}`,
              title: stokItem.namaItem,
              code: cont.namaContainer,
              stock: cStok,
              gudangInfo: `${cont.lokasiGudang} · ${cont.jenisLokasi}`,
              source: 'container',
            });
          }
        });
        if (
          Number(stokItem.stok ?? 0) <= stockThreshold &&
          !seenProductIds.has(stokItem.namaItem.toLowerCase())
        ) {
          alerts.push({
            id: `stok-${stokItem.id}`,
            title: stokItem.namaItem,
            code: stokItem.productId,
            stock: Number(stokItem.stok ?? 0),
            gudangInfo: `${stokItem.jumlahLokasi} Lokasi Gudang`,
            source: 'product',
          });
        }
      });
    } catch {
      // Safe fallback if local stok container cache is unavailable
    }

    alerts.sort((a, b) => a.stock - b.stock);
    return alerts;
  }, [salurItems, stockThreshold, stokSyncTick]);

  const operationalDigest = useMemo(
    () =>
      buildOperationalReminderDigest({
        complaints,
        listPMList: listPMItems,
        salurItems,
        identitasList,
        stockThreshold,
      }),
    [complaints, listPMItems, salurItems, identitasList, stockThreshold, stokSyncTick]
  );

  const outOfStockCount = useMemo(
    () => lowStockItems.filter((item) => item.stock <= 0).length,
    [lowStockItems]
  );

  const resolvedAgens = useMemo(
    () => (agenResiList.length > 0 ? agenResiList : loadAgenResiItems()),
    [agenResiList, stokSyncTick]
  );

  const resiLogisticsDigest = useMemo(
    () =>
      buildResiLogisticsDigest({
        resiList: loadResiItems(),
        salurOrders,
        mutasiItems,
        agenResiList: resolvedAgens,
        complaints,
        identitasList,
        organisasiList,
        listPMList: listPMItems,
        templatePMList: _templatePMList,
      }),
    [
      salurOrders,
      mutasiItems,
      resolvedAgens,
      complaints,
      identitasList,
      organisasiList,
      listPMItems,
      _templatePMList,
      stokSyncTick,
    ]
  );

  const handleQuickLinkHighConfResi = () => {
    const validMatches = resiLogisticsDigest.highConfMatches.filter(
      (m) => m.candidateOrder && m.isHighConfidence
    );
    if (validMatches.length === 0) return;

    const currentResiList = loadResiItems();
    const resiUpdateMap = new Map<string, UnlinkedResiCandidateMatch>();
    validMatches.forEach((item) => {
      resiUpdateMap.set(item.resi.id, item);
    });

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const now = new Date();
    const todayFormatted = `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
    const orderUpdateMap = new Map<string, SalurOrder>();

    const nextResiList = currentResiList.map((r) => {
      const match = resiUpdateMap.get(r.id);
      if (!match || !match.candidateOrder) return r;
      const { updatedResi, updatedOrder } = buildLinkedResiAndOrderSync(
        r,
        match.candidateOrder
      );
      orderUpdateMap.set(updatedOrder.id, updatedOrder);
      const effPrintDate =
        updatedOrder.printDate || updatedOrder.printStatusBadge?.text || todayFormatted;
      syncStockInOutFromSalurOrder(updatedOrder, r.resi, effPrintDate);
      return updatedResi;
    });

    saveResiItems(nextResiList);
    if (onUpdateSalurOrders && salurOrders.length > 0 && orderUpdateMap.size > 0) {
      onUpdateSalurOrders(
        salurOrders.map((o) => orderUpdateMap.get(o.id) || o)
      );
    }

    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${validMatches.length} RESI`,
      recordTitle: 'Tautkan Resi Mengambang 1-Klik dari Beranda',
      actionType: 'Pengiriman',
      field: 'Tautan Resi ↔ Order S-SALUR',
      oldValue: `${validMatches.length} resi tanpa kode transaksi`,
      newValue: `${validMatches.length} resi ditautkan & status Sudah Dikirim`,
      alasan: 'Eksekusi ringkasan aksi cepat Beranda',
      author: currentAdminName || 'Admin Logistik',
    });

    setStokSyncTick((prev) => prev + 1);
    onShowToast?.(`${validMatches.length} resi mengambang berhasil ditautkan ke order S-SALUR`);
  };

  const handleQuickSyncAgenResi = () => {
    const res = executeOneClickSyncAndRegisterAgenResi({
      agenResiList: resolvedAgens,
      unregisteredDropPoints: resiLogisticsDigest.unregisteredDropPoints,
      linkIssues: resiLogisticsDigest.agenResiLinkIssues,
      organisasiList,
      identitasList,
      actorName: currentAdminName || 'Admin Logistik',
    });
    if (res.createdCount === 0 && res.fixedCount === 0) {
      onShowToast?.('Seluruh drop point dan tautan Organisasi/PIC Agen Resi sudah sinkron');
      return;
    }
    onUpdateAgenResiList?.(res.updatedAgenList);
    setStokSyncTick((prev) => prev + 1);
    onShowToast?.(
      `${res.createdCount} drop point terdaftar & ${res.fixedCount} tautan Agen Resi diperbaiki`
    );
  };

  const handleQuickRunAutoPmBacklog = () => {
    const tpls = _templatePMList.length > 0 ? _templatePMList : loadTemplatePM();
    const res = executeOneClickRunAutoPmBacklogAndFixRules({
      backlogItems: resiLogisticsDigest.autoPmBacklogItems,
      ruleIssues: resiLogisticsDigest.autoPmRuleIssues,
      templatePMList: tpls,
      actorName: currentAdminName || 'Admin Auto PM',
    });
    if (res.generatedPMItems.length > 0) {
      onAddListPMItems?.(res.generatedPMItems);
    }
    setStokSyncTick((prev) => prev + 1);
    onShowToast?.(
      `Backlog Auto PM selesai: ${res.generatedPMItems.length} item List PM dibuat & ${res.fixedRuleCount} aturan diperbaiki`
    );
  };

  const handleQuickSyncCustomerSalur = () => {
    const res = executeOneClickSyncCustomerSalurReport({
      unsyncedOrders: resiLogisticsDigest.unsyncedCustomerOrders,
      identityLinkGaps: resiLogisticsDigest.customerIdentityLinkGaps,
      identitasList,
      actorName: currentAdminName || 'Admin S-SALUR',
    });
    setStokSyncTick((prev) => prev + 1);
    onShowToast?.(
      `Customer S-SALUR tersinkron: ${res.syncedOrderCount} order, ${res.createdCustomerCount} customer baru, ${res.linkedIdentityCount} ID Identitas tertaut`
    );
  };

  const printProcurementDigest = useMemo(
    () =>
      buildPrintProcurementDigest({
        salurProducts: salurItems,
        salurOrders,
      }),
    [salurItems, salurOrders, stokSyncTick]
  );

  const salurCommerceDigest = useMemo(
    () =>
      buildSalurCommerceAuditDigest({
        salurOrders,
        salurProducts: salurItems,
        mutasiItems,
        projects,
      }),
    [salurOrders, salurItems, mutasiItems, projects, stokSyncTick]
  );

  const inventoryModalDigest = useMemo(
    () =>
      buildInventoryModalPrintAuditDigest({
        salurProducts: salurItems,
        salurOrders,
        mutasiItems,
      }),
    [salurItems, salurOrders, mutasiItems, stokSyncTick]
  );

  const donasiAllocationDigest = useMemo(
    () =>
      buildDonasiAllocationPelimpahanDigest({
        donasiOrders,
        mutasiItems,
        salurOrders,
        salurProducts: salurItems,
        identitasList,
        coaList: coaList || [],
        posPemasukanList,
        templatePMList: _templatePMList,
        subJenisDonasiList,
        viaDonasiList,
      }),
    [
      donasiOrders,
      mutasiItems,
      salurOrders,
      salurItems,
      identitasList,
      coaList,
      posPemasukanList,
      _templatePMList,
      subJenisDonasiList,
      viaDonasiList,
      stokSyncTick,
    ]
  );

  const masterIdentitasOrgDigest = useMemo(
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
        listPMList: listPMItems,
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
      listPMItems,
      donasiOrders,
      salurOrders,
      dharmaPatronList,
      stokSyncTick,
    ]
  );

  const resolvedPosPengeluaranList = useMemo(
    () =>
      posPengeluaranList && posPengeluaranList.length > 0
        ? posPengeluaranList
        : getPosPengeluaranFromStorage(),
    [posPengeluaranList, stokSyncTick]
  );

  const resolvedKebutuhanList = useMemo(
    () =>
      kebutuhanPengeluaranList && kebutuhanPengeluaranList.length > 0
        ? kebutuhanPengeluaranList
        : getKebutuhanPengeluaranFromStorage(),
    [kebutuhanPengeluaranList, stokSyncTick]
  );

  const financePosCoaDigest = useMemo(
    () =>
      buildFinancePosCoaLedgerDigest({
        posKeuanganList,
        posPemasukanList,
        posPengeluaranList: resolvedPosPengeluaranList,
        kebutuhanPengeluaranList: resolvedKebutuhanList,
        coaList: coaList || [],
        pengeluaranList,
        mutasiItems,
        projects,
        jenisProyekList,
      }),
    [
      posKeuanganList,
      posPemasukanList,
      resolvedPosPengeluaranList,
      resolvedKebutuhanList,
      coaList,
      pengeluaranList,
      mutasiItems,
      projects,
      jenisProyekList,
      stokSyncTick,
    ]
  );

  const resolvedKumpulanRekeningList = useMemo(
    () =>
      kumpulanRekeningList && kumpulanRekeningList.length > 0
        ? kumpulanRekeningList
        : getKumpulanRekeningFromStorage(),
    [kumpulanRekeningList, stokSyncTick]
  );

  const mutasiRekeningKoneksiDigest = useMemo(
    () =>
      buildMutasiRekeningKoneksiDigest({
        rekeningList,
        kumpulanRekeningList: resolvedKumpulanRekeningList,
        mutasiItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        pengeluaranList,
        identitasList,
        organisasiList,
      }),
    [
      rekeningList,
      resolvedKumpulanRekeningList,
      mutasiItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      identitasList,
      organisasiList,
      stokSyncTick,
    ]
  );

  const executiveReportAuditDigest = useMemo(
    () =>
      buildExecutiveReportAuditDigest({
        projects,
        todoTasks,
        divisiList,
        karyawanList,
        cutiKaryawanList,
        salurOrders,
        salurItems,
        donasiOrders,
        transaksiAjarList,
        mutasiItems,
        pengeluaranList,
        listPMList: listPMItems,
        complaints,
        coaList,
        kebutuhanPengeluaranList,
        posPengeluaranList,
        jenisProyekList,
      }),
    [
      projects,
      todoTasks,
      divisiList,
      karyawanList,
      cutiKaryawanList,
      salurOrders,
      salurItems,
      donasiOrders,
      transaksiAjarList,
      mutasiItems,
      pengeluaranList,
      listPMItems,
      complaints,
      coaList,
      kebutuhanPengeluaranList,
      posPengeluaranList,
      jenisProyekList,
      stokSyncTick,
    ]
  );

  const resolvedKelompokBiayaCoaList = useMemo(
    () =>
      kelompokBiayaCoaList && kelompokBiayaCoaList.length > 0
        ? kelompokBiayaCoaList
        : getKelompokBiayaCoaFromStorage(),
    [kelompokBiayaCoaList, stokSyncTick]
  );

  const expenseBonPosCoaDigest = useMemo(
    () =>
      buildExpenseBonPosCoaAuditDigest({
        pengeluaranList,
        posPengeluaranList: resolvedPosPengeluaranList,
        posKeuanganList,
        kebutuhanPengeluaranList: resolvedKebutuhanList,
        kelompokBiayaCoaList: resolvedKelompokBiayaCoaList,
        coaList: coaList || [],
        mutasiItems,
        projects,
        jenisProyekList,
      }),
    [
      pengeluaranList,
      resolvedPosPengeluaranList,
      posKeuanganList,
      resolvedKebutuhanList,
      resolvedKelompokBiayaCoaList,
      coaList,
      mutasiItems,
      projects,
      jenisProyekList,
      stokSyncTick,
    ]
  );

  const resolvedJenisPerubahanDprList = useMemo(
    () =>
      jenisPerubahanDharmaPatronList && jenisPerubahanDharmaPatronList.length > 0
        ? jenisPerubahanDharmaPatronList
        : loadJenisPerubahanDPR(),
    [jenisPerubahanDharmaPatronList, stokSyncTick]
  );

  const dharmaPatronAuditDigest = useMemo(
    () =>
      buildDharmaPatronAuditDigest({
        patrons: dharmaPatronList,
        donasiOrders,
        mutasiItems,
        identitasList,
        organisasiList,
        jenisPerubahanList: resolvedJenisPerubahanDprList,
      }),
    [
      dharmaPatronList,
      donasiOrders,
      mutasiItems,
      identitasList,
      organisasiList,
      resolvedJenisPerubahanDprList,
      stokSyncTick,
    ]
  );

  const securityRbacAuditDigest = useMemo(
    () =>
      buildAccountSecurityRbacAuditDigest({
        accountList,
        karyawanList,
        rbacConfig,
        loginActivityLogs,
        centralAuditLogs,
        mergeSessionRecords,
        anomalyReport,
        currentSessionId,
      }),
    [
      accountList,
      karyawanList,
      rbacConfig,
      loginActivityLogs,
      centralAuditLogs,
      mergeSessionRecords,
      anomalyReport,
      currentSessionId,
      stokSyncTick,
    ]
  );

  const resolvedViaSalurList = useMemo(
    () => viaSalurList ?? INITIAL_VIA_TRANSAKSI_SALUR,
    [viaSalurList, stokSyncTick]
  );
  const resolvedJenisViaSalurList = useMemo(
    () => jenisViaSalurList ?? INITIAL_JENIS_VIA_SALUR,
    [jenisViaSalurList, stokSyncTick]
  );
  const resolvedViaDonasiList = useMemo(
    () => viaDonasiList ?? INITIAL_VIA_TRANSAKSI_DONASI,
    [viaDonasiList, stokSyncTick]
  );
  const resolvedJenisViaDonasiList = useMemo(
    () => jenisViaDonasiList ?? INITIAL_JENIS_VIA_DONASI,
    [jenisViaDonasiList, stokSyncTick]
  );
  const resolvedViaAjarList = useMemo(
    () => viaAjarList ?? getViaAjarFromStorage(),
    [viaAjarList, stokSyncTick]
  );
  const resolvedJenisViaAjarList = useMemo(
    () => jenisViaAjarList ?? getJenisViaAjarFromStorage(),
    [jenisViaAjarList, stokSyncTick]
  );

  const channelViaRekeningDigest = useMemo(
    () =>
      buildChannelViaRekeningAuditDigest({
        viaSalurList: resolvedViaSalurList,
        jenisViaSalurList: resolvedJenisViaSalurList,
        viaDonasiList: resolvedViaDonasiList,
        jenisViaDonasiList: resolvedJenisViaDonasiList,
        viaAjarList: resolvedViaAjarList,
        jenisViaAjarList: resolvedJenisViaAjarList,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        rekeningList,
        kumpulanRekeningList: resolvedKumpulanRekeningList,
        posKeuanganList,
      }),
    [
      resolvedViaSalurList,
      resolvedJenisViaSalurList,
      resolvedViaDonasiList,
      resolvedJenisViaDonasiList,
      resolvedViaAjarList,
      resolvedJenisViaAjarList,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      rekeningList,
      resolvedKumpulanRekeningList,
      posKeuanganList,
      stokSyncTick,
    ]
  );

  const resolvedSubJenisAjarList = useMemo(
    () => subJenisAjarList ?? getSubJenisAjarFromStorage(),
    [subJenisAjarList, stokSyncTick]
  );
  const resolvedJenisAcaraAjarList = useMemo(
    () => jenisAcaraAjarList ?? getJenisAcaraAjarFromStorage(),
    [jenisAcaraAjarList, stokSyncTick]
  );
  const resolvedPengisiAcaraAjarList = useMemo(
    () => pengisiAcaraAjarList ?? getPengisiAcaraAjarFromStorage(),
    [pengisiAcaraAjarList, stokSyncTick]
  );
  const resolvedPosPemasukanSubJenisList = useMemo(
    () => posPemasukanSubJenisList ?? getPosPemasukanSubJenisFromStorage(),
    [posPemasukanSubJenisList, stokSyncTick]
  );

  const ajarMasterGovernanceDigest = useMemo(
    () =>
      buildAjarMasterGovernanceDigest({
        subJenisAjarList: resolvedSubJenisAjarList,
        jenisAcaraAjarList: resolvedJenisAcaraAjarList,
        pengisiAcaraAjarList: resolvedPengisiAcaraAjarList,
        posPemasukanList,
        posPemasukanSubJenisList: resolvedPosPemasukanSubJenisList,
        transaksiAjarList,
        identitasList,
        karyawanList,
        volunteerAJarList,
        projects,
      }),
    [
      resolvedSubJenisAjarList,
      resolvedJenisAcaraAjarList,
      resolvedPengisiAcaraAjarList,
      posPemasukanList,
      resolvedPosPemasukanSubJenisList,
      transaksiAjarList,
      identitasList,
      karyawanList,
      volunteerAJarList,
      projects,
      stokSyncTick,
    ]
  );

  const resolvedJenisItemSalurList = useMemo(
    () => jenisItemSalurList ?? getJenisItemSalurFromStorage(),
    [jenisItemSalurList, stokSyncTick]
  );
  const resolvedSubJenisItemSalurList = useMemo(
    () => subJenisItemSalurList ?? getSubJenisItemSalurFromStorage(),
    [subJenisItemSalurList, stokSyncTick]
  );
  const resolvedJenisKategoriSalurList = useMemo(
    () => jenisKategoriSalurList ?? getJenisKategoriSalurFromStorage(),
    [jenisKategoriSalurList, stokSyncTick]
  );
  const resolvedKategoriItemSalurList = useMemo(
    () => kategoriItemSalurList ?? getKategoriItemSalurFromStorage(),
    [kategoriItemSalurList, stokSyncTick]
  );

  const salurMasterGovernanceDigest = useMemo(
    () =>
      buildSalurMasterGovernanceDigest({
        salurItems,
        jenisItemList: resolvedJenisItemSalurList,
        subJenisItemList: resolvedSubJenisItemSalurList,
        jenisKategoriList: resolvedJenisKategoriSalurList,
        kategoriItemList: resolvedKategoriItemSalurList,
        posPemasukanList,
        posPemasukanSubJenisList: resolvedPosPemasukanSubJenisList,
        coaList,
      }),
    [
      salurItems,
      resolvedJenisItemSalurList,
      resolvedSubJenisItemSalurList,
      resolvedJenisKategoriSalurList,
      resolvedKategoriItemSalurList,
      posPemasukanList,
      resolvedPosPemasukanSubJenisList,
      coaList,
      stokSyncTick,
    ]
  );

  const resolvedKontenPromosiList = useMemo(
    () => kontenPromosiList ?? getKontenPromosiFromStorage(),
    [kontenPromosiList, stokSyncTick]
  );
  const resolvedTemplatePmList = useMemo(
    () => (_templatePMList.length > 0 ? _templatePMList : loadTemplatePM()),
    [_templatePMList, stokSyncTick]
  );

  const promoPmChatGovernanceDigest = useMemo(
    () =>
      buildPromoPmChatGovernanceDigest({
        kontenPromosiList: resolvedKontenPromosiList,
        templatePMList: resolvedTemplatePmList,
        listPMList: listPMItems,
        salurItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        identitasList,
        viaSalurList,
      }),
    [
      resolvedKontenPromosiList,
      resolvedTemplatePmList,
      listPMItems,
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      identitasList,
      viaSalurList,
      stokSyncTick,
    ]
  );

  const divisiCashflowGovernanceDigest = useMemo(
    () =>
      buildDivisiCashflowGovernanceDigest({
        salurItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        dharmaPatronList,
        identitasList,
        posKeuanganList,
        mutasiItems,
        pengeluaranList,
        rekeningList,
        volunteerSSebarList,
        ongoingCards: getOngoingItemSalurFromStorage(),
      }),
    [
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      dharmaPatronList,
      identitasList,
      posKeuanganList,
      mutasiItems,
      pengeluaranList,
      rekeningList,
      volunteerSSebarList,
      stokSyncTick,
    ]
  );

  const stokInOutOngoingGovernanceDigest = useMemo(
    () =>
      buildStokInOutOngoingGovernanceDigest({
        salurItems,
        ongoingCards: getOngoingItemSalurFromStorage(),
      }),
    [salurItems, stokSyncTick]
  );

  const auditBackupGovernanceDigest = useMemo(
    () =>
      buildAuditBackupGovernanceDigest({
        centralAuditLogs,
        anomalyReport,
        changeLogs,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        pengeluaranList,
        mutasiItems,
        projects,
        allDataTotalRecords: allApplicationData?.metadata?.totalRecords,
      }),
    [
      centralAuditLogs,
      anomalyReport,
      changeLogs,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      projects,
      allApplicationData?.metadata?.totalRecords,
      stokSyncTick,
    ]
  );

  const kanbanTimelineReportDigest = useMemo(
    () =>
      buildKanbanTimelineReportGovernanceDigest({
        projectTodos: todoTasks,
        projects,
        karyawanList,
      }),
    [todoTasks, projects, karyawanList, stokSyncTick]
  );

  const pmPipelineAAjakDigest = useMemo(
    () =>
      buildPmPipelineAAjakGovernanceDigest({
        listPMItems,
        identitasList,
        organisasiList,
      }),
    [listPMItems, identitasList, organisasiList, stokSyncTick]
  );

  const posChatStockPromoDigest = useMemo(
    () =>
      buildPosChatStockPromoGovernanceDigest({
        salurItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        kontenPromosiList,
        viaList: viaSalurList,
      }),
    [
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      kontenPromosiList,
      viaSalurList,
      stokSyncTick,
    ]
  );

  const financeMeritDigest = useMemo(
    () =>
      buildFinanceJournalExpenseMeritDigest({
        coaList,
        existingExpenses: pengeluaranList,
        projects,
        jenisProyekList,
      }),
    [coaList, pengeluaranList, projects, jenisProyekList, stokSyncTick]
  );

  const detailTemplateFunnelDigest = useMemo(
    () =>
      buildDetailTemplateFunnelDigest({
        listPMItems,
        salurOrders,
        transaksiAjarList,
        donasiOrders,
        templatePMList: _templatePMList,
        jenisGroupList,
      }),
    [
      listPMItems,
      salurOrders,
      transaksiAjarList,
      donasiOrders,
      _templatePMList,
      jenisGroupList,
      stokSyncTick,
    ]
  );

  const tentangFaqHygieneDigest = useMemo(
    () => evaluateTentangFaqHygiene(tentangFaqList, faqList),
    [tentangFaqList, faqList, stokSyncTick]
  );

  return (
    <section
      aria-label="Pengingat Operasional Harian & Peringatan Stok S-SALUR"
      className="grid grid-cols-1 xl:grid-cols-12 gap-5"
    >
      {/* LEFT PANEL: Pengingat Jatuh Tempo To-Do, Komplain Open, List PM & Piutang Patron */}
      <div className="xl:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                {reminderTab === 'todo' ? (
                  <ListTodo className="w-4.5 h-4.5" />
                ) : reminderTab === 'komplain' ? (
                  <AlertTriangle className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400" />
                ) : reminderTab === 'pm' ? (
                  <Clock className="w-4.5 h-4.5" />
                ) : (
                  <CreditCard className="w-4.5 h-4.5" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  Pengingat Harian Operasional &amp; Piutang
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                  {operationalDigest.complaintAlerts.length} Komplain · {operationalDigest.pmDueAlerts.length} PM · {dueTodoItems.length} To-Do · {patronPiutangItems.length} Patron
                </p>
              </div>
            </div>

            {onOpenOperationalNotifications && (
              <button
                type="button"
                onClick={() =>
                  onOpenOperationalNotifications(
                    reminderTab === 'komplain'
                      ? 'komplain'
                      : reminderTab === 'pm'
                      ? 'pm'
                      : 'semua'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Buka Pusat Pengingat</span>
              </button>
            )}
          </div>

          {/* Segmented Switcher */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-xs overflow-x-auto">
            <button
              type="button"
              onClick={() => setReminderTab('todo')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                reminderTab === 'todo'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              To-Do ({dueTodoItems.length})
            </button>
            <button
              type="button"
              onClick={() => setReminderTab('komplain')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                reminderTab === 'komplain'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Komplain Open ({operationalDigest.complaintAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setReminderTab('pm')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                reminderTab === 'pm'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              List PM ({operationalDigest.pmDueAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setReminderTab('patron')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                reminderTab === 'patron'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Piutang Patron ({patronPiutangItems.length})
            </button>
          </div>
        </div>

        {/* Body Content */}
        <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
          {reminderTab === 'komplain' ? (
            operationalDigest.complaintAlerts.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Tidak ada komplain Open atau Diproses
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Seluruh keluhan pelanggan sudah ditindaklanjuti dan berstatus Selesai.
                </p>
              </div>
            ) : (
              operationalDigest.complaintAlerts.slice(0, 8).map((item) => {
                const c = item.complaint;
                const isOpen = item.status === 'Open';
                return (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                          {c.nama}
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            isOpen
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.isBlacklisted && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 dark:text-rose-400">
                            <ShieldAlert className="w-3 h-3" />
                            <span>Blacklist</span>
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-mono tabular-nums">{c.tanggal}</span>
                        <span aria-hidden="true">·</span>
                        <span>{c.jenisKomplain}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[240px]">{c.komplain}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isOpen && onUpdateComplaint && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateComplaint({ ...c, status: 'Diproses' });
                            onShowToast?.(`Komplain "${c.nama}" diubah ke Diproses`);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Proses
                        </button>
                      )}
                      {onUpdateComplaint && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateComplaint({ ...c, status: 'Selesai' });
                            onShowToast?.(`Komplain "${c.nama}" ditandai Selesai`);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046d77] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Selesai
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : reminderTab === 'pm' ? (
            operationalDigest.pmDueAlerts.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Tidak ada jadwal List PM yang jatuh tempo atau pending
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Semua broadcast dan pesan personalisasi PM saat ini sudah terkirim.
                </p>
              </div>
            ) : (
              operationalDigest.pmDueAlerts.slice(0, 8).map((pmItem) => {
                const statusText = pmItem.isOverdue
                  ? `Terlambat ${Math.abs(pmItem.diffDays || 0)} hari`
                  : pmItem.isDueToday
                  ? 'Jatuh tempo hari ini'
                  : pmItem.deadlineDisplay;
                return (
                  <div
                    key={pmItem.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                          {pmItem.targetNama}
                        </span>
                        <span
                          className={`text-xs font-bold font-mono tabular-nums ${
                            pmItem.isOverdue
                              ? 'text-rose-600 dark:text-rose-400'
                              : pmItem.isDueToday
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#05828e] dark:text-teal-400'
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums">
                        <span className="font-sans font-medium text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                          {pmItem.proyekSapa} ({pmItem.proyekKode})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Progres {pmItem.progressPercent}%</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onSaveListPMItem && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = markListPMReminderSent(pmItem.plan, {
                              rowId: pmItem.row?.id,
                              recipientId: pmItem.recipient?.id,
                              identitasId: pmItem.identitasId,
                              codeId: pmItem.targetCodeId,
                              nama: pmItem.targetNama,
                            });
                            onSaveListPMItem(updated);
                            onShowToast?.(
                              `PM "${pmItem.targetNama}" ditandai terkirim (${updated.progressPercent}%)`
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046d77] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Send className="w-3 h-3" />
                          <span>Terkirim</span>
                        </button>
                      )}
                      {onOpenOperationalNotifications && (
                        <button
                          type="button"
                          onClick={() => onOpenOperationalNotifications('pm')}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          WA
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : reminderTab === 'todo' ? (
            dueTodoItems.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Tidak ada tugas To-Do yang terlambat atau mendekati tenggat
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Semua item To-Do dengan tanggal tenggat berada dalam status aman atau sudah selesai.
                </p>
              </div>
            ) : (
              dueTodoItems.slice(0, 8).map((item) => {
                const isOverdue = item.diffDays < 0;
                const isUrgent = item.diffDays >= 0 && item.diffDays <= 2;
                const statusLabel = isOverdue
                  ? `Terlambat ${Math.abs(item.diffDays)} hari`
                  : item.diffDays === 0
                  ? 'Jatuh tempo hari ini'
                  : `${item.diffDays} hari lagi`;

                return (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-full sm:max-w-xs">
                          {item.taskTitle}
                        </span>
                        <span
                          className={`text-xs font-bold font-mono tabular-nums ${
                            isOverdue
                              ? 'text-rose-600 dark:text-rose-400'
                              : isUrgent
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#05828e] dark:text-teal-400'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums">
                        <span className="font-sans font-medium text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                          {item.projectName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Divisi {item.divisi}</span>
                        <span aria-hidden="true">·</span>
                        <span>PIC {item.assignee}</span>
                        <span aria-hidden="true">·</span>
                        <span>Tenggat {item.deadlineDisplay}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (item.project && onOpenProjectTodos) {
                          onOpenProjectTodos(item.project);
                        } else {
                          onNavigateView('todoList');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#05828e] dark:hover:text-teal-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Buka To-Do
                    </button>
                  </div>
                );
              })
            )
          ) : patronPiutangItems.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Tidak ada tunggakan piutang Dharma Patron
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Seluruh kontribusi rutin Dharma Patron sudah tercatat lunas.
              </p>
            </div>
          ) : (
            <>
              <div className="px-5 py-2.5 bg-teal-50/50 dark:bg-teal-950/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                  <strong className="text-[#05828e] dark:text-teal-400">
                    {patronAutomationDigest.batchEligiblePatrons.length} siap tagih
                  </strong>
                  {' · '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {patronAutomationDigest.mutasiMatches.length} mutasi cocok
                  </strong>
                  {' · '}
                  <strong className="text-amber-700 dark:text-amber-400">
                    {patronAutomationDigest.retentionRisks.length} risiko retensi
                  </strong>
                </div>
                <div className="flex items-center gap-1.5">
                  {patronAutomationDigest.batchEligiblePatrons.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setWhatsappTargetPatrons(
                          patronAutomationDigest.batchEligiblePatrons
                        );
                        setIsWhatsappModalOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span className="font-mono tabular-nums">
                        Tagih Batch ({patronAutomationDigest.batchEligiblePatrons.length})
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigateView('listDharmaPatronRutin')}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-[11px] font-semibold text-[#05828e] dark:text-teal-400 cursor-pointer"
                  >
                    Buka Automasi
                  </button>
                </div>
              </div>
              {patronPiutangItems.slice(0, 8).map((patron) => {
              const amount = Math.abs(Number(patron.piutang || patron.donasiPerbulan || 0));
              const billingStatus = getPatronBillingStatus(patron);
              return (
                <div
                  key={patron.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {patron.namaDonatur}
                      </span>
                      <span className="text-xs font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                        -Rp{amount.toLocaleString('id-ID')}
                      </span>
                      {billingStatus.isBilledThisMonth && (
                        <span
                          title={`Sudah ditagih ${billingStatus.fullDateLabel} oleh ${billingStatus.lastBilledBy || 'Admin'}`}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
                        >
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>Sudah Ditagih ({billingStatus.compactDateLabel})</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums">
                      <span>ID {patron.noDonatur}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        Bulan Piutang: {patron.bulanPiutang || 'Aktif'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Rutin Rp{Number(patron.donasiPerbulan || 0).toLocaleString('id-ID')}/bln</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setWhatsappTargetPatrons([patron]);
                        setIsWhatsappModalOpen(true);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        billingStatus.isBilledThisMonth
                          ? 'border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                      title={
                        billingStatus.isBilledThisMonth
                          ? `Terakhir ditagih ${billingStatus.fullDateLabel} oleh ${billingStatus.lastBilledBy || 'Admin'}`
                          : 'Buat pesan tagihan WhatsApp'
                      }
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{billingStatus.isBilledThisMonth ? 'Tagih Lagi' : 'Tagih WA'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateView('listDharmaPatronRutin')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#05828e] dark:hover:text-teal-400 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Tindak Lanjut
                    </button>
                  </div>
                </div>
              );
            })}
            </>
          )}
        </div>

        {/* Footer Action */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {reminderTab === 'todo'
              ? `${overdueTodoCount} To-Do terlambat`
              : reminderTab === 'komplain'
              ? `${operationalDigest.openComplaintCount} Open · ${operationalDigest.processingComplaintCount} Diproses`
              : reminderTab === 'pm'
              ? `${operationalDigest.overduePMCount} PM jatuh tempo / mendesak`
              : `Total piutang tercatat: Rp${totalPiutangNominal.toLocaleString('id-ID')}`}
          </span>
          <button
            type="button"
            onClick={() =>
              onNavigateView(
                reminderTab === 'todo'
                  ? 'todoList'
                  : reminderTab === 'komplain'
                  ? 'complaint'
                  : reminderTab === 'pm'
                  ? 'listPM'
                  : 'listDharmaPatronRutin'
              )
            }
            className="font-semibold text-[#05828e] dark:text-teal-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>
              {reminderTab === 'todo'
                ? 'Kelola Semua To-Do'
                : reminderTab === 'komplain'
                ? 'Buka Menu Komplain'
                : reminderTab === 'pm'
                ? 'Buka List PM'
                : 'Buka List Dharma Patron'}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* RIGHT PANEL: Peringatan Stok S-SALUR Menipis */}
      <div className="xl:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                outOfStockCount > 0
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : lowStockItems.length > 0
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              <Package className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Peringatan Stok S-SALUR Menipis
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                {lowStockItems.length} item ≤ {stockThreshold} pcs · {outOfStockCount} stok habis
              </p>
            </div>
          </div>

          {/* Threshold Selector */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 text-[11px] self-start sm:self-auto shrink-0">
            {[0, 10, 30].map((th) => (
              <button
                key={th}
                type="button"
                onClick={() => setStockThreshold(th)}
                className={`px-2.5 py-1 rounded-lg font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                  stockThreshold === th
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {th === 0 ? 'Habis (0)' : `≤ ${th}`}
              </button>
            ))}
          </div>
        </div>

        {/* Low Stock List */}
        <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
          {lowStockItems.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Stok seluruh item &amp; kontainer aman di atas {stockThreshold} pcs
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Sesuaikan ambang batas peringatan untuk memantau stok gudang lebih awal.
              </p>
            </div>
          ) : (
            lowStockItems.slice(0, 8).map((item) => {
              const isOut = item.stock <= 0;
              return (
                <div
                  key={item.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {isOut ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : (
                        <Warehouse className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-mono">{item.code}</span>
                      {item.gudangInfo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[200px]">{item.gudangInfo}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <span
                        className={`text-sm font-extrabold font-mono tabular-nums block ${
                          isOut
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.stock} pcs
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">
                        {isOut ? 'Stok Habis' : item.source === 'container' ? 'Kontainer' : 'Katalog'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateView('formStockInOutSalur')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#05828e] dark:hover:text-teal-400 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Restok
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigateView('stokItemSalur')}
            className="font-semibold text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            Cek Gudang &amp; Kontainer
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('stockInOutSalur')}
            className="font-semibold text-[#05828e] dark:text-teal-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Restok Stock In/Out</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Ringkasan Aksi Cepat Resi, Agen Resi, Auto PM & Customer S-SALUR */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Truck className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Logistik Resi, Agen Resi, Auto PM &amp; Report Customer S-SALUR
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <strong className="text-[#05828e] dark:text-teal-400">
                {resiLogisticsDigest.pendingResiCount} tunggu resi
              </strong>
              {resiLogisticsDigest.slaBreachCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <strong className="text-rose-600 dark:text-rose-400">
                    {resiLogisticsDigest.slaBreachCount} terlambat SLA
                  </strong>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{resiLogisticsDigest.unlinkedResiCount} resi mengambang</span>
              <span aria-hidden="true">·</span>
              <span>{resiLogisticsDigest.pendingWaCount} antrean WA</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  resiLogisticsDigest.pillar2IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : ''
                }
              >
                {resiLogisticsDigest.pillar2IssueCount} drop point/PIC agen
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  resiLogisticsDigest.pillar3IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : ''
                }
              >
                {resiLogisticsDigest.pillar3IssueCount} backlog/aturan Auto PM
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  resiLogisticsDigest.pillar4IssueCount > 0
                    ? 'text-[#05828e] dark:text-teal-400 font-semibold'
                    : ''
                }
              >
                {resiLogisticsDigest.pillar4IssueCount} delta Customer S-SALUR
              </span>
              {resiLogisticsDigest.totalAllLogisticsIssues === 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    Semua pilar sinkron
                  </strong>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {resiLogisticsDigest.highConfLinkCount > 0 && (
            <button
              type="button"
              onClick={handleQuickLinkHighConfResi}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>Tautkan {resiLogisticsDigest.highConfLinkCount} Resi</span>
            </button>
          )}
          {resiLogisticsDigest.pillar2IssueCount > 0 && (
            <button
              type="button"
              onClick={handleQuickSyncAgenResi}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sinkron {resiLogisticsDigest.pillar2IssueCount} Agen</span>
            </button>
          )}
          {resiLogisticsDigest.pillar3IssueCount > 0 && (
            <button
              type="button"
              onClick={handleQuickRunAutoPmBacklog}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Jalankan {resiLogisticsDigest.pillar3IssueCount} Auto PM</span>
            </button>
          )}
          {resiLogisticsDigest.pillar4IssueCount > 0 && (
            <button
              type="button"
              onClick={handleQuickSyncCustomerSalur}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkron {resiLogisticsDigest.pillar4IssueCount} Customer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('resi')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Resi</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('agenResi')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Agen Resi</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('autoInputListPMKhususSalur')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Auto PM</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('reportCustomerSalur')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Customer S-SALUR</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Ringkasan Aksi Cepat Pengadaan Cetak & Proyeksi Stok S-SALUR */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Warehouse className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Pengadaan Cetak &amp; Proyeksi Stok S-SALUR
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  printProcurementDigest.criticalStockItems.length > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-[#05828e] dark:text-teal-400'
                }
              >
                {printProcurementDigest.criticalStockItems.length} item kritis (≤14 hari)
              </strong>
              <span aria-hidden="true">·</span>
              <strong className="text-amber-600 dark:text-amber-400">
                {printProcurementDigest.warehouseImbalances.length} kontainer timpang
              </strong>
              <span aria-hidden="true">·</span>
              <span>{printProcurementDigest.pipelineAlerts.length} SLA pengadaan PNB</span>
              {printProcurementDigest.unreceivedDoneCards.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <strong className="text-[#05828e] dark:text-teal-400">
                    {printProcurementDigest.unreceivedDoneCards.length} selesai cetak siap masuk gudang
                  </strong>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {printProcurementDigest.warehouseImbalances[0] && (
            <button
              type="button"
              onClick={() => {
                const top = printProcurementDigest.warehouseImbalances[0];
                executeOneClickWarehouseTransfer(top);
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  `Transfer 1-klik ${top.recommendedTransferQty} pcs "${top.namaItem}" (${top.sourceContainer} → ${top.targetContainer}) berhasil`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums"
            >
              Seimbangkan {printProcurementDigest.warehouseImbalances[0].recommendedTransferQty} pcs
            </button>
          )}
          {printProcurementDigest.reprintRecommendations.find((r) => !r.activeOngoingCard) && (
            <button
              type="button"
              onClick={() => {
                const target = printProcurementDigest.reprintRecommendations.find(
                  (r) => !r.activeOngoingCard
                );
                if (!target) return;
                const res = createOneClickReprintCard(target);
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  res.alreadyExisted
                    ? `Usulan cetak "${target.title}" sudah aktif di Ongoing`
                    : `Usulan cetak "${target.title}" (${res.card.targetEksemplar?.toLocaleString('id-ID')} eks) diajukan ke Ongoing`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              Ajukan Cetak 1-Klik
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('ongoingCreateItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Ongoing Cetak
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('stokItemSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Proyeksi Stok</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Gudang S-SALUR, Stock In/Out, Modal & Cetak Ulang */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Package className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Gudang S-SALUR, Stock In/Out, Modal &amp; Cetak Ulang
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  inventoryModalDigest.totalAllIssues > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-[#05828e] dark:text-teal-400'
                }
              >
                {inventoryModalDigest.totalAllIssues} temuan gudang-modal-cetak
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {inventoryModalDigest.duplicateStokGroups.length} duplikat /{' '}
                {inventoryModalDigest.headerContainerDrifts.length} selisih kontainer
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {inventoryModalDigest.stockIoAnomalies.length} log Stock In/Out
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {inventoryModalDigest.modalMutasiCandidates.length} mutasi Modal siap taut
              </span>
              {inventoryModalDigest.doneMissingModals.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <strong className="text-rose-600 dark:text-rose-400">
                    {inventoryModalDigest.doneMissingModals.length} cetak selesai belum di Modal
                  </strong>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {inventoryModalDigest.duplicateStokGroups.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickMergeDuplicateStokItems(
                  salurItems,
                  currentAdminName || 'Admin Gudang'
                );
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  `${res.removedDuplicateRows} baris stok duplikat digabung ke ${res.mergedGroupsCount} item utama.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Gabung Duplikat ({inventoryModalDigest.duplicateStokGroups.length})
            </button>
          )}
          {inventoryModalDigest.headerContainerDrifts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncStokHeaderAndGudang(
                  salurItems,
                  currentAdminName || 'Admin Gudang'
                );
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  `${res.syncedStokItemsCount} header stok & ${res.syncedGudangCount} gudang disinkronkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Sinkron Gudang ({inventoryModalDigest.headerContainerDrifts.length})
            </button>
          )}
          {(inventoryModalDigest.normalizeableLocationCount > 0 ||
            inventoryModalDigest.unregisteredLocationCount > 0 ||
            inventoryModalDigest.fixableStockIoCount > 0) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickNormalizeLocationsAndLogs(
                  salurItems,
                  currentAdminName || 'Admin Gudang'
                );
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  `${res.normalizedCount} lokasi/log dirapikan & ${res.registeredLocationsCount} lokasi baru didaftarkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Rapikan Lokasi &amp; Log
            </button>
          )}
          {inventoryModalDigest.modalMutasiCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAutoLinkModalMutasi(
                  inventoryModalDigest.modalMutasiCandidates,
                  mutasiItems,
                  onUpdateMutasiItems,
                  currentAdminName || 'Admin Finance'
                );
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  `${res.linkedCount} grup Modal berhasil ditautkan ke Mutasi Debit.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Tautkan Mutasi Modal ({inventoryModalDigest.modalMutasiCandidates.length})
            </button>
          )}
          {inventoryModalDigest.doneMissingModals.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickRecordDonePrintToModal(
                  inventoryModalDigest.doneMissingModals,
                  salurItems,
                  currentAdminName || 'Admin PNB'
                );
                setStokSyncTick((p) => p + 1);
                onShowToast?.(
                  `${res.recordedCount} hasil cetak selesai dicatat ke Modal Item.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Catat Cetak ke Modal ({inventoryModalDigest.doneMissingModals.length})
            </button>
          )}
          {(inventoryModalDigest.modalStockDrifts.length > 0 ||
            inventoryModalDigest.modalVariantDrifts.length > 0) &&
            inventoryModalDigest.modalMutasiCandidates.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSyncModalStockAndTotals(
                    salurItems,
                    salurOrders,
                    mutasiItems,
                    currentAdminName || 'Admin Modal'
                  );
                  setStokSyncTick((p) => p + 1);
                  onShowToast?.(
                    `${res.syncedStockCount} stok Modal & ${res.recalculatedCount} varian diselaraskan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[#05828e] dark:text-teal-400 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Sinkron Modal
              </button>
            )}
          <button
            type="button"
            onClick={() => onNavigateView('lokasiStokItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Lokasi Stok
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('stockInOutSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Stock In/Out
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('modalItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Modal Item
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('namaPercetakanStockSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Percetakan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Ringkasan Aksi Cepat Rekonsiliasi Mutasi, Audit Selisih & Jurnal Akuntansi */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Scale className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Rekonsiliasi Mutasi Bank, Audit Selisih &amp; Jurnal Akuntansi
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong className="text-[#05828e] dark:text-teal-400">
                {reconciliationAuditDigest.autoMatchReadyRows.length} siap auto-match (≥80%)
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  reconciliationAuditDigest.partialDiscrepancyItems.length > 0 ||
                  reconciliationAuditDigest.duplicateLinkItems.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {reconciliationAuditDigest.partialDiscrepancyItems.length} selisih alokasi /{' '}
                {reconciliationAuditDigest.duplicateLinkItems.length} ganda
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {reconciliationAuditDigest.unlinkedOperationalTxns.length} transaksi lunas tanpa mutasi
              </span>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  reconciliationAuditDigest.unbalancedCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : reconciliationAuditDigest.journalIssues.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {reconciliationAuditDigest.journalIssues.length} temuan jurnal
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {reconciliationAuditDigest.autoMatchReadyRows.length > 0 && onUpdateMutasiItems && (
            <button
              type="button"
              onClick={() => {
                const { updatedMutasiItems, matchedCount } = buildAutoMatchBatchUpdates(
                  mutasiItems,
                  reconciliationAuditDigest.autoMatchReadyRows
                );
                if (matchedCount === 0) {
                  onShowToast?.('Tidak ada kandidat ≥80% baru yang bebas duplikasi.');
                  return;
                }
                onUpdateMutasiItems(updatedMutasiItems);
                dispatchAuditEvent({
                  module: 'MUTASI',
                  recordId: `home-automatch-${Date.now()}`,
                  recordTitle: `Auto-Match Beranda (${matchedCount} mutasi)`,
                  actionType: 'Ubah',
                  field: 'Rekonsiliasi Otomatis 1-Klik',
                  oldValue: `${matchedCount} mutasi terbuka`,
                  newValue: `${matchedCount} mutasi terhubung`,
                  alasan: 'Eksekusi cepat dari ringkasan audit Beranda',
                  author: currentAdminName || 'Admin Keuangan',
                });
                onShowToast?.(
                  `${matchedCount} mutasi bank berhasil dicocokkan otomatis (≥80%).`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Auto-Match 1-Klik ({reconciliationAuditDigest.autoMatchReadyRows.length})
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('laporanKeuangan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Audit Jurnal ({reconciliationAuditDigest.journalIssues.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('rekonsiliasiMutasi')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Pusat Rekonsiliasi</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Pelimpahan Jasa, PM & Funneling Donasi */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <HeartHandshake className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Pelimpahan Jasa, PM &amp; Funneling Donasi
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  donorPmFunnelingDigest.totalPelimpahanIssues > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {donorPmFunnelingDigest.pelimpahanNotSentCount} pelimpahan /{' '}
                {donorPmFunnelingDigest.kwitansiWaPendingCount} kwitansi WA tertunda
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  donorPmFunnelingDigest.totalPmIssues > 0
                    ? 'text-[#05828e] dark:text-teal-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {donorPmFunnelingDigest.pmDueActivationItems.length} PM jatuh tempo /{' '}
                {donorPmFunnelingDigest.pmConversionUpgrades.length} konversi siap
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  donorPmFunnelingDigest.funnelingBlacklistCount > 0 ||
                  donorPmFunnelingDigest.funnelingDuplicateCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {donorPmFunnelingDigest.funnelingBlacklistCount +
                  donorPmFunnelingDigest.funnelingDuplicateCount}{' '}
                blacklist/duplikat · {donorPmFunnelingDigest.unfunnelledDonorCandidates.length}{' '}
                belum terfunnel
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                Rp
                {Math.round(donorPmFunnelingDigest.totalIdleAllocationNominal).toLocaleString(
                  'id-ID'
                )}{' '}
                belum dialokasikan
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(donorPmFunnelingDigest.pelimpahanNotSentCount > 0 ||
            donorPmFunnelingDigest.undownloadedReportNamesCount > 0) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncAndMarkPelimpahanSent(
                  donasiOrders,
                  onUpdateDonasiOrders
                );
                dispatchAuditEvent({
                  module: 'DONASI',
                  recordId: `home-sync-pelimpahan-${Date.now()}`,
                  recordTitle: `Sinkron Pelimpahan Jasa (${res.syncedOrdersCount} order)`,
                  actionType: 'Ubah',
                  field: 'Pelimpahan Jasa & Unduhan Seremoni',
                  oldValue: 'Belum Dikirim / Diunduh',
                  newValue: `${res.syncedOrdersCount} Terkirim · ${res.markedNamesCount} Diunduh`,
                  alasan: 'Eksekusi cepat 1-klik dari Beranda',
                  author: currentAdminName || 'Admin Donasi',
                });
                onShowToast?.(
                  `Pelimpahan disinkronkan: ${res.syncedOrdersCount} order Terkirim & ${res.markedNamesCount} nama Diunduh.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sinkron Pelimpahan</span>
            </button>
          )}
          {donorPmFunnelingDigest.pmConversionUpgrades.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncPmConversions(
                  listPMItems,
                  donorPmFunnelingDigest.pmConversionUpgrades,
                  onBulkSaveListPMItems
                );
                dispatchAuditEvent({
                  module: 'IDENTITAS',
                  recordId: `home-pm-conv-${Date.now()}`,
                  recordTitle: `Sync Konversi 7-Hari (${res.upgradedRowCount} target)`,
                  actionType: 'Ubah',
                  field: 'Status Keberhasilan List PM',
                  oldValue: 'Pending / Done Abu-abu',
                  newValue: `Done Tosca (${res.upgradedRowCount} target)`,
                  alasan: 'Eksekusi cepat 1-klik dari Beranda',
                  author: currentAdminName || 'Admin PM',
                });
                onShowToast?.(
                  `${res.upgradedRowCount} target PM ditingkatkan ke Done Tosca.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Sync PM 1-Klik ({donorPmFunnelingDigest.pmConversionUpgrades.length})</span>
            </button>
          )}
          {donorPmFunnelingDigest.pmDueActivationItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const count = executeOneClickActivateDuePM(
                  listPMItems,
                  donorPmFunnelingDigest.pmDueActivationItems,
                  onBulkSaveListPMItems
                );
                onShowToast?.(`${count} proyek PM jatuh tempo diaktifkan ke Sudah bisa di-PM.`);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Aktifkan PM ({donorPmFunnelingDigest.pmDueActivationItems.length})</span>
            </button>
          )}
          {(donorPmFunnelingDigest.funnelingBlacklistCount > 0 ||
            donorPmFunnelingDigest.funnelingDuplicateCount > 0) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickCleanFunnelingBlacklistAndDuplicates(
                  donorPmFunnelingDigest.funnelingIntegrityIssues
                );
                onShowToast?.(
                  `${res.removedMembersCount} kontak blacklist/duplikat dibersihkan dari Group Funneling.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Bersih Blacklist</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('transaksiDonasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            D-DONASI
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('listGroupFunneling')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Funneling &amp; PM</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Transaksi D-DONASI, Alokasi & Pelimpahan Jasa */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Transaksi D-DONASI, Alokasi &amp; Pelimpahan Jasa
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  donasiAllocationDigest.ordersMissingCoa.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {donasiAllocationDigest.ordersMissingCoa.length} COA kosong
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  donasiAllocationDigest.mutasiCrCandidates.length > 0
                    ? 'text-[#05828e] dark:text-teal-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {donasiAllocationDigest.mutasiCrCandidates.length} mutasi CR siap
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {donasiAllocationDigest.unmappedTemplatePrograms.length} tanpa template ·{' '}
                {donasiAllocationDigest.subJenisMissingPos.length} sub-jenis Pos
              </span>
              <span aria-hidden="true">·</span>
              <strong className="text-teal-700 dark:text-teal-300">
                Rp{donasiAllocationDigest.totalIdleBalanceNominal.toLocaleString('id-ID')} siap alokasi
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {donasiAllocationDigest.pelimpahanDuplicateGroups.length +
                  donasiAllocationDigest.pelimpahanBadgeMismatches.length}{' '}
                seremoni perlu rapi
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {donasiAllocationDigest.ordersMissingCoa.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickFillDonasiCoaAndPos(
                  donasiOrders,
                  coaList || [],
                  posPemasukanList,
                  onUpdateDonasiOrders,
                  currentAdminName || 'Admin Donasi'
                );
                onShowToast?.(
                  res.updatedOrdersCount > 0
                    ? `${res.updatedOrdersCount} transaksi (${res.updatedItemsCount} item) dilengkapi COA & Pos Pemasukan.`
                    : 'Seluruh item D-DONASI sudah memiliki COA & Pos Pemasukan.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Lengkapi COA ({donasiAllocationDigest.ordersMissingCoa.length})</span>
            </button>
          )}
          {donasiAllocationDigest.mutasiCrCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAutoLinkDonasiMutasi(
                  donasiAllocationDigest.mutasiCrCandidates,
                  mutasiItems,
                  onUpdateMutasiItems,
                  currentAdminName || 'Admin Donasi'
                );
                onShowToast?.(
                  res.linkedCount > 0
                    ? `${res.linkedCount} transaksi D-DONASI berhasil ditautkan ke Mutasi Kredit.`
                    : 'Belum ada kandidat Mutasi Kredit baru untuk ditautkan.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Taut Mutasi CR ({donasiAllocationDigest.mutasiCrCandidates.length})</span>
            </button>
          )}
          {donasiAllocationDigest.unmappedTemplatePrograms.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickMapMissingDonasiTemplates(
                  donasiAllocationDigest.unmappedTemplatePrograms,
                  currentAdminName || 'Admin Donasi'
                );
                onShowToast?.(
                  res.mappedCount > 0
                    ? `${res.mappedCount} program D-DONASI dipetakan ke Template Tanda Terima.`
                    : 'Seluruh program D-DONASI sudah terhubung template.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Petakan Template ({donasiAllocationDigest.unmappedTemplatePrograms.length})</span>
            </button>
          )}
          {donasiAllocationDigest.subJenisMissingPos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAssignSubJenisDonasiPos(
                  subJenisDonasiList || [],
                  posPemasukanList,
                  onUpdateSubJenisDonasi,
                  currentAdminName || 'Admin Donasi'
                );
                onShowToast?.(
                  res.updatedCount > 0
                    ? `${res.updatedCount} sub-jenis D-DONASI dilengkapi Pos Pemasukannya.`
                    : 'Semua sub-jenis D-DONASI sudah memiliki Pos Pemasukan.'
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Isi Pos Sub-Jenis ({donasiAllocationDigest.subJenisMissingPos.length})</span>
            </button>
          )}
          {donasiAllocationDigest.draftOrMissingOrderAlokasiCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickFinalizeAndLinkAlokasi(
                  donasiAllocationDigest.alokasiIntegrityIssues,
                  salurOrders,
                  onUpdateSalurOrders,
                  salurItems,
                  onUpdateSalurItems,
                  currentAdminName || 'Admin Donasi'
                );
                onShowToast?.(
                  res.finalizedCount > 0
                    ? `${res.finalizedCount} riwayat alokasi difinalisasi & ${res.createdSalurOrderCount} order S-SALUR dibuat.`
                    : 'Seluruh riwayat alokasi sudah terhubung ke S-SALUR.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Finalisasi Alokasi ({donasiAllocationDigest.draftOrMissingOrderAlokasiCount})</span>
            </button>
          )}
          {(donasiAllocationDigest.pelimpahanDuplicateGroups.length > 0 ||
            donasiAllocationDigest.pelimpahanBadgeMismatches.length > 0) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickCleanPelimpahanDuplicatesAndBadges(
                  donasiOrders,
                  onUpdateDonasiOrders,
                  currentAdminName || 'Admin Donasi'
                );
                onShowToast?.(
                  res.cleanedOrdersCount + res.cleanedReportGroupsCount > 0
                    ? `Dibersihkan: ${res.cleanedOrdersCount} order & ${res.cleanedReportGroupsCount} grup report pelimpahan.`
                    : 'Daftar nama pelimpahan jasa & badge sudah rapi.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Rapikan Seremoni</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('itemDonasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Item D-DONASI
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('alokasiDonasiSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Alokasi S-SALUR
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('reportNamaPelimpahanJasaDonasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pelimpahan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('transaksiDonasi')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Transaksi D-DONASI</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Event A-AJAR, Relawan & Job Advance S-SEBAR */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Event A-AJAR, Relawan &amp; Job Advance S-SEBAR
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  ajarSSebarDigest.eventStatusDrifts.length +
                    ajarSSebarDigest.kepanitiaanIssues.length >
                  0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {ajarSSebarDigest.eventStatusDrifts.length} event drift /{' '}
                {ajarSSebarDigest.kepanitiaanIssues.length} panitia
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  ajarSSebarDigest.ajarUnlinkedWithCandidateCount > 0 ||
                  ajarSSebarDigest.ajarUnpaidCount > 0
                    ? 'text-[#05828e] dark:text-teal-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {ajarSSebarDigest.ajarUnlinkedWithCandidateCount} mutasi A-AJAR siap /{' '}
                {ajarSSebarDigest.ajarUnpaidCount} unpaid
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  ajarSSebarDigest.hangingJobAdvanceCount +
                    ajarSSebarDigest.inactiveHelperActiveJobCount >
                  0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {ajarSSebarDigest.hangingJobAdvanceCount} job advance menggantung /{' '}
                {ajarSSebarDigest.inactiveHelperActiveJobCount} relawan nonaktif
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {ajarSSebarDigest.volunteerAjarIssues.length +
                  ajarSSebarDigest.volunteerSSebarIssues.length}{' '}
                profil relawan perlu dilengkapi
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {ajarSSebarDigest.eventStatusDrifts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncEventStatuses(
                  ajarSSebarDigest.events,
                  projects,
                  undefined,
                  currentAdminName || 'Admin A-AJAR'
                );
                onShowToast?.(`${res.syncedCount} status Event A-AJAR disinkronkan.`);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sinkron Event ({ajarSSebarDigest.eventStatusDrifts.length})</span>
            </button>
          )}
          {ajarSSebarDigest.kepanitiaanDuplicateCleanableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickCleanKepanitiaanDuplicates(
                  ajarSSebarDigest.events,
                  currentAdminName || 'Admin A-AJAR'
                );
                onShowToast?.(
                  `${res.removedDuplicateSlots} duplikat slot kepanitiaan dibersihkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Rapikan Panitia</span>
            </button>
          )}
          {ajarSSebarDigest.ajarUnlinkedWithCandidateCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAutoConnectAjarMutasi(
                  transaksiAjarList,
                  mutasiItems,
                  onUpdateMutasiItems,
                  currentAdminName || 'Finance A-AJAR'
                );
                onShowToast?.(
                  `${res.matchedCount} transaksi A-AJAR terhubung ke Mutasi Bank.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Konek Mutasi A-AJAR ({ajarSSebarDigest.ajarUnlinkedWithCandidateCount})</span>
            </button>
          )}
          {ajarSSebarDigest.hangingJobAdvanceCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickCompleteHangingJobAdvances(
                  ajarSSebarDigest.jobAdvanceIssues,
                  salurItems,
                  currentAdminName || 'Admin S-SEBAR'
                );
                onShowToast?.(
                  `${res.completedCount} penugasan Job Advance S-SEBAR ditandai selesai.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Tutup Job Advance ({ajarSSebarDigest.hangingJobAdvanceCount})</span>
            </button>
          )}
          {ajarSSebarDigest.volunteerSyncableIdentitasCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const r1 = executeOneClickSyncVolunteersWithIdentitas(
                  volunteerSSebarList,
                  identitasList,
                  'ssebar',
                  onBulkSaveVolunteerSSebar,
                  currentAdminName || 'Admin A-AJAK'
                );
                const r2 = executeOneClickSyncVolunteersWithIdentitas(
                  volunteerAJarList,
                  identitasList,
                  'ajar',
                  onBulkSaveVolunteerAJar,
                  currentAdminName || 'Admin A-AJAK'
                );
                onShowToast?.(
                  `${r1.syncedCount + r2.syncedCount} profil relawan ditautkan ke Identitas.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Sinkron Relawan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('itemAjar')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Event A-AJAR
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('itemSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Job Advance S-SEBAR</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali SDM, Cuti, Absensi & Beban Tugas Karyawan */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali SDM, Cuti, Absensi &amp; Beban Tugas Karyawan
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  sdmWorkloadDigest.pendingCutiCount +
                    sdmWorkloadDigest.durationMismatchCutiCount >
                  0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {sdmWorkloadDigest.safePendingCutiCount} cuti aman /{' '}
                {sdmWorkloadDigest.conflictPendingCutiCount} bentrok /{' '}
                {sdmWorkloadDigest.durationMismatchCutiCount} selisih libur
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  sdmWorkloadDigest.inactiveAssigneeTodoCount +
                    sdmWorkloadDigest.unassignedTodoCount >
                  0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {sdmWorkloadDigest.inactiveAssigneeTodoCount} tugas nonaktif /{' '}
                {sdmWorkloadDigest.unassignedTodoCount} tanpa PIC
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {sdmWorkloadDigest.absensiDeficitCount} defisit kuota ·{' '}
                {sdmWorkloadDigest.inactiveAccountHolderCount} akun nonaktif ·{' '}
                {sdmWorkloadDigest.divisionImbalances.length} ketimpangan divisi
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {sdmWorkloadDigest.safePendingCutiCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickApproveSafeCuti(
                  cutiKaryawanList,
                  sdmWorkloadDigest.cutiAuditItems,
                  currentAdminName || 'Admin SDM',
                  onBulkUpdateCutis
                );
                onShowToast?.(
                  `${res.approvedCount} pengajuan cuti aman berhasil di-Acc.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Acc Cuti ({sdmWorkloadDigest.safePendingCutiCount})</span>
            </button>
          )}
          {sdmWorkloadDigest.durationMismatchCutiCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncCutiEffectiveDuration(
                  cutiKaryawanList,
                  hariKhususList || [],
                  currentAdminName || 'Admin SDM',
                  onBulkUpdateCutis
                );
                onShowToast?.(
                  `${res.syncedCount} durasi cuti disesuaikan ke hari kerja efektif.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Sinkron Durasi ({sdmWorkloadDigest.durationMismatchCutiCount})</span>
            </button>
          )}
          {sdmWorkloadDigest.inactiveAssigneeTodoCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHandoverInactiveTodos(
                  todoTasks,
                  karyawanList,
                  currentAdminName || 'Admin SDM',
                  onUpdateAllProjectTodos
                );
                onShowToast?.(
                  `${res.reassignedCount} tugas karyawan nonaktif dialihkan ke rekan aktif.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Handover Tugas ({sdmWorkloadDigest.inactiveAssigneeTodoCount})</span>
            </button>
          )}
          {sdmWorkloadDigest.unassignedTodoCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAssignUnassignedTodos(
                  todoTasks,
                  karyawanList,
                  projects,
                  currentAdminName || 'Admin SDM',
                  onUpdateAllProjectTodos
                );
                onShowToast?.(
                  `${res.assignedCount} tugas tanpa PIC otomatis ditetapkan ke tim aktif.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Isi PIC ({sdmWorkloadDigest.unassignedTodoCount})</span>
            </button>
          )}
          {sdmWorkloadDigest.leaveConflictTodoCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickShiftTodoDeadlinesFromLeave(
                  todoTasks,
                  sdmWorkloadDigest.cutiAuditItems,
                  hariKhususList || [],
                  currentAdminName || 'Admin SDM',
                  onUpdateAllProjectTodos
                );
                onShowToast?.(
                  `${res.shiftedCount} tenggat tugas bentrok cuti digeser otomatis.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Geser Bentrok ({sdmWorkloadDigest.leaveConflictTodoCount})</span>
            </button>
          )}
          {sdmWorkloadDigest.inactiveAccountHolderCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickReassignInactiveAccounts(
                  accountList,
                  karyawanList,
                  sdmWorkloadDigest.accountOwnershipIssues,
                  currentAdminName || 'Admin SDM',
                  onBulkSaveAccounts
                );
                onShowToast?.(
                  `${res.updatedCount} akun divisi dialihkan ke pemegang aktif.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Alih Akun ({sdmWorkloadDigest.inactiveAccountHolderCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateView('formCutiKaryawan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Form Cuti
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('todoList')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Beban To-Do
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('karyawan')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>SDM &amp; Absensi</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Layanan Komplain, FAQ, Quick Reply & Blacklist */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center shrink-0">
            <MessageCircle className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Layanan Komplain, FAQ, Quick Reply &amp; Blacklist
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  serviceComplianceDigest.openComplaintCount +
                    serviceComplianceDigest.placeholderComplaintCount >
                  0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {serviceComplianceDigest.openComplaintCount} komplain open /{' '}
                {serviceComplianceDigest.placeholderComplaintCount} placeholder
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  serviceComplianceDigest.uncoveredQuickReplyTopicCount +
                    serviceComplianceDigest.activeProjectsMissingFaqCount >
                  0
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {serviceComplianceDigest.uncoveredQuickReplyTopicCount} topik Quick Reply kosong /{' '}
                {serviceComplianceDigest.activeProjectsMissingFaqCount} proyek tanpa FAQ
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  serviceComplianceDigest.blacklistPatronConflictCount +
                    serviceComplianceDigest.blacklistOpenOrderConflictCount >
                  0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {serviceComplianceDigest.blacklistPatronConflictCount} patron blacklist /{' '}
                {serviceComplianceDigest.blacklistMissingNoteCount} blacklist tanpa catatan
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {serviceComplianceDigest.openComplaintCount > 0 &&
            onBulkSaveComplaints && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickEscalateOpenComplaints(
                    complaints,
                    currentAdminName || 'Admin CS',
                    onBulkSaveComplaints
                  );
                  onShowToast?.(
                    `${res.updatedCount} komplain Open dinaikkan ke Diproses.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Proses Komplain ({serviceComplianceDigest.openComplaintCount})
                </span>
              </button>
            )}
          {serviceComplianceDigest.placeholderComplaintCount > 0 &&
            onBulkSaveComplaints && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickCleanPlaceholderComplaints(
                    complaints,
                    currentAdminName || 'Admin CS',
                    onBulkSaveComplaints
                  );
                  onShowToast?.(
                    `${res.cleanedCount} catatan komplain placeholder dirapikan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Rapikan Placeholder (
                  {serviceComplianceDigest.placeholderComplaintCount})
                </span>
              </button>
            )}
          {serviceComplianceDigest.unlinkedIdentitasLinkableCount > 0 &&
            onBulkSaveComplaints && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickLinkComplaintIdentitas(
                    complaints,
                    identitasList,
                    currentAdminName || 'Admin CS',
                    onBulkSaveComplaints
                  );
                  onShowToast?.(
                    `${res.linkedCount} komplain ditautkan ke profil Identitas.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Tautkan Profil ({serviceComplianceDigest.unlinkedIdentitasLinkableCount})
                </span>
              </button>
            )}
          {serviceComplianceDigest.uncoveredQuickReplyTopicCount > 0 &&
            onBulkSaveQuickReplies && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickCreateStandardQuickReplies(
                    quickReplyList,
                    currentAdminName || 'Admin CS',
                    onBulkSaveQuickReplies
                  );
                  onShowToast?.(
                    `${res.createdCount} template Quick Reply standar berhasil dibuat.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Isi Quick Reply (
                  {serviceComplianceDigest.uncoveredQuickReplyTopicCount})
                </span>
              </button>
            )}
          {serviceComplianceDigest.activeProjectsMissingFaqCount > 0 &&
            onBulkSaveFaqList && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickGenerateProjectFaqs(
                    faqList,
                    projects,
                    currentAdminName || 'Admin FAQ',
                    onBulkSaveFaqList
                  );
                  onShowToast?.(
                    `${res.createdCount} draf FAQ Proyek SAPA berhasil dibuat.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Buat FAQ Proyek (
                  {serviceComplianceDigest.activeProjectsMissingFaqCount})
                </span>
              </button>
            )}
          {serviceComplianceDigest.blacklistPatronConflictCount > 0 &&
            onBulkSaveDharmaPatron && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickDeactivateBlacklistPatrons(
                    dharmaPatronList,
                    serviceComplianceDigest.blacklistPatronConflicts,
                    currentAdminName || 'Admin Kepatuhan',
                    onBulkSaveDharmaPatron
                  );
                  onShowToast?.(
                    `${res.deactivatedCount} Dharma Patron milik kontak Blacklist dinonaktifkan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Putus Patron Blacklist (
                  {serviceComplianceDigest.blacklistPatronConflictCount})
                </span>
              </button>
            )}
          {serviceComplianceDigest.blacklistMissingNoteCount > 0 &&
            (onBulkSaveIdentitas || onBulkSaveOrganisasi) && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickFillBlacklistDefaultNotes(
                    identitasList,
                    organisasiList,
                    currentAdminName || 'Admin Kepatuhan',
                    onBulkSaveIdentitas,
                    onBulkSaveOrganisasi
                  );
                  onShowToast?.(
                    `${
                      res.updatedIdentitasCount + res.updatedOrganisasiCount
                    } profil Blacklist dilengkapi catatan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Lengkapi Blacklist (
                  {serviceComplianceDigest.blacklistMissingNoteCount})
                </span>
              </button>
            )}
          <button
            type="button"
            onClick={() => onNavigateView('complaint')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Komplain
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('quickReply')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Quick Reply
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('listFaq')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            List FAQ
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('listBlacklist')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>List Blacklist</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Ringkasan Aksi Cepat Kendali Master Identitas, Duplikat, Merge & Organisasi */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              masterIdentitasOrgDigest.totalAllIssues === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                : masterIdentitasOrgDigest.exactOrHighConfidencePairs.length > 0 ||
                  masterIdentitasOrgDigest.postMergeOrphanRefs.length > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <GitMerge className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Master Identitas, Duplikat, Merge &amp; Organisasi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              <strong
                className={
                  masterIdentitasOrgDigest.identitasContactIssues.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {masterIdentitasOrgDigest.identitasContactIssues.length} profil kontak/wilayah
              </strong>
              {' · '}
              <strong
                className={
                  masterIdentitasOrgDigest.pillar2IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {masterIdentitasOrgDigest.exactOrHighConfidencePairs.length} eksak /{' '}
                {masterIdentitasOrgDigest.fuzzyReviewPairs.length} tinjauan duplikat
              </strong>
              {' · '}
              <strong
                className={
                  masterIdentitasOrgDigest.organisasiPicIssues.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {masterIdentitasOrgDigest.organisasiPicIssues.length} org PIC/data
              </strong>
              {' · '}
              <span>
                {masterIdentitasOrgDigest.missingReferenceValues.length} ref CRM belum terdaftar
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {masterIdentitasOrgDigest.identitasContactIssues.length > 0 && onBulkSaveIdentitas && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickNormalizeIdentitasContactsAndRegions(
                  identitasList,
                  onBulkSaveIdentitas,
                  { listPMList: listPMItems, donasiOrders, salurOrders, dharmaPatronList },
                  currentAdminName || 'Admin Identitas'
                );
                onShowToast?.(
                  res.updatedCount > 0
                    ? `${res.updatedCount} profil Identitas (${res.updatedFieldsCount} atribut) berhasil dinormalisasi.`
                    : 'Seluruh profil Identitas sudah lengkap dan standar.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Normalisasi Kontak ({masterIdentitasOrgDigest.identitasContactIssues.length})
            </button>
          )}

          {masterIdentitasOrgDigest.exactOrHighConfidencePairs.length > 0 && onMergePairsBatch && (
            <button
              type="button"
              onClick={() => {
                onMergePairsBatch(masterIdentitasOrgDigest.exactOrHighConfidencePairs);
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Auto-Merge Eksak ({masterIdentitasOrgDigest.exactOrHighConfidencePairs.length})
            </button>
          )}

          {masterIdentitasOrgDigest.postMergeOrphanRefs.length > 0 &&
            (onBulkSaveOrganisasi || onBulkSaveIdentitas) && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSyncPostMergeOrganisasiAndCodes(
                    organisasiList,
                    identitasList,
                    mergeSessionRecords,
                    onBulkSaveOrganisasi,
                    onBulkSaveIdentitas,
                    currentAdminName || 'Admin Identitas'
                  );
                  onShowToast?.(
                    res.fixedOrgCount + res.fixedCodeCount > 0
                      ? `Dipulihkan: ${res.fixedOrgCount} PIC organisasi pasca-merge & ${res.fixedCodeCount} Code ID ganda.`
                      : 'Tidak ada referensi usang atau Code ID ganda.'
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-500 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Pulihkan Pasca-Merge ({masterIdentitasOrgDigest.postMergeOrphanRefs.length})
              </button>
            )}

          {masterIdentitasOrgDigest.organisasiPicIssues.length > 0 &&
            (onBulkSaveOrganisasi || onBulkSaveIdentitas) && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickLinkAndSyncOrganisasiPic(
                    organisasiList,
                    identitasList,
                    onBulkSaveOrganisasi,
                    onBulkSaveIdentitas,
                    currentAdminName || 'Admin Organisasi'
                  );
                  onShowToast?.(
                    res.updatedOrgCount + res.updatedIdentitasCount > 0
                      ? `${res.updatedOrgCount} organisasi & ${res.updatedIdentitasCount} profil Identitas disinkronkan.`
                      : 'Seluruh Organisasi sudah terhubung ke PIC Identitas yang valid.'
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Tautkan PIC Org ({masterIdentitasOrgDigest.organisasiPicIssues.length})
              </button>
            )}

          {(masterIdentitasOrgDigest.missingReferenceValues.length > 0 ||
            masterIdentitasOrgDigest.hasMissingPrimaryJenisPanggilan ||
            masterIdentitasOrgDigest.duplicateMasterEntriesCount > 0) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncMissingMasterReferences({
                  missingValues: masterIdentitasOrgDigest.missingReferenceValues,
                  jenisPanggilanList,
                  triyanaList,
                  pekerjaanList,
                  mengenalYpplnList,
                  onUpdateJenisPanggilan,
                  onUpdateTriyana,
                  onUpdatePekerjaan,
                  onUpdateMengenalYppln,
                  actorName: currentAdminName || 'Admin Referensi',
                });
                onShowToast?.(
                  res.addedCount + res.dedupedCount > 0 || res.primarySet
                    ? `${res.addedCount} referensi baru didaftarkan & ${res.dedupedCount} duplikat dibersihkan.`
                    : 'Seluruh tabel Master Referensi sudah sinkron.'
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Sinkron Referensi ({masterIdentitasOrgDigest.pillar4IssueCount})
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('identitas')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Identitas
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('mergeDuplicates')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Merge Duplikat
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('organisasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Organisasi
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('jenisPanggilan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Ref. Panggilan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('pekerjaan')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Ref. Pekerjaan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Ringkasan Aksi Cepat Kendali Proyek SAPA, Timeline, Jenis Proyek & Portal Pimpinan */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              projectGovernanceDigest.totalIssueCount === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                : projectGovernanceDigest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <CalendarCheck2 className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Proyek SAPA, Timeline, Jenis Proyek &amp; Portal Pimpinan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              <strong className="text-[#05828e] dark:text-teal-400">
                {projectGovernanceDigest.healthScorePct}% kesehatan portofolio
              </strong>
              {' · '}
              <strong
                className={
                  projectGovernanceDigest.waitingReadyProjects.length > 0 ||
                  projectGovernanceDigest.readyToCompleteProjects.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {projectGovernanceDigest.waitingReadyProjects.length} Waiting Acc siap jalan /{' '}
                {projectGovernanceDigest.readyToCompleteProjects.length} siap Done
              </strong>
              {' · '}
              <strong
                className={
                  projectGovernanceDigest.timelineIssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {projectGovernanceDigest.timelineIssueCount} temuan Timeline
              </strong>
              {' · '}
              <strong
                className={
                  projectGovernanceDigest.jenisProyekIssueCount > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {projectGovernanceDigest.jenisProyekIssueCount} gap Master Jenis Proyek
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {projectGovernanceDigest.waitingReadyProjects.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickApproveReadyWaitingProjects(
                    projects,
                    todoTasks,
                    jenisProyekList,
                    currentAdminName || 'Admin Proyek',
                    onBulkSaveProjects,
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.approvedCount} proyek Waiting Acc disetujui aktif.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Setujui Waiting ({projectGovernanceDigest.waitingReadyProjects.length})
                </span>
              </button>
            )}

          {projectGovernanceDigest.readyToCompleteProjects.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickFinalizeReadyProjects(
                    projects,
                    todoTasks,
                    currentAdminName || 'Admin Proyek',
                    onBulkSaveProjects
                  );
                  onShowToast?.(
                    `${res.finalizedCount} proyek tuntas ditutup ke status Done.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Tutup Done ({projectGovernanceDigest.readyToCompleteProjects.length})
                </span>
              </button>
            )}

          {projectGovernanceDigest.projectsMissingTodos.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSeedProjectTodosFromTemplates(
                    projects,
                    todoTasks,
                    jenisProyekList,
                    currentAdminName || 'Admin Proyek',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.createdTasksCount} tugas To-Do otomatis dibuat pada ${res.seededProjectsCount} proyek.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Isi To-Do ({projectGovernanceDigest.projectsMissingTodos.length})
                </span>
              </button>
            )}

          {projectGovernanceDigest.projectsMissingStructuredDates.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickNormalizeProjectDates(
                    projects,
                    currentAdminName || 'Admin Proyek',
                    onBulkSaveProjects
                  );
                  onShowToast?.(
                    `${res.normalizedCount} proyek dilengkapi tanggal terstruktur.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Normalisasi Tanggal ({projectGovernanceDigest.projectsMissingStructuredDates.length})
                </span>
              </button>
            )}

          {(projectGovernanceDigest.staleTasksForDoneProjects.length > 0 ||
            projectGovernanceDigest.divisionMismatchTasks.length > 0 ||
            projectGovernanceDigest.autoSchedulableTasks.length +
              projectGovernanceDigest.ongoingProjectsWithoutTimeline.length >
              0) && (
            <button
              type="button"
              onClick={() => {
                let currentTl = loadTimelineTasks();
                const saveWrapped = (next: typeof currentTl) => {
                  currentTl = next;
                  saveTimelineTasks(next);
                };
                const r1 = executeOneClickSyncTimelineWithDoneProjects(
                  currentTl,
                  projects,
                  currentAdminName || 'Admin Timeline',
                  saveWrapped
                );
                const r2 = executeOneClickAlignTimelineDivisions(
                  currentTl,
                  projects,
                  currentAdminName || 'Admin Timeline',
                  saveWrapped
                );
                const r3 = executeOneClickAutoScheduleTimelineTasks(
                  currentTl,
                  projects,
                  currentAdminName || 'Admin Timeline',
                  saveWrapped
                );
                onShowToast?.(
                  `Timeline disinkronkan: ${r1.completedCount} selesai, ${r2.alignedCount} selaras divisi, ${r3.scheduledExistingCount + r3.createdFromProjectsCount} dijadwalkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Sinkronkan Timeline</span>
            </button>
          )}

          {projectGovernanceDigest.unregisteredJenisProyekNames.length > 0 &&
            onBulkSaveJenisProyek && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickRegisterMissingJenisProyek(
                    jenisProyekList,
                    projects,
                    currentAdminName || 'Admin Proyek',
                    onBulkSaveJenisProyek
                  );
                  onShowToast?.(
                    `${res.addedCount} jenis proyek terpakai didaftarkan ke Master.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Daftarkan Jenis ({projectGovernanceDigest.unregisteredJenisProyekNames.length})
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => onNavigateView('table')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Proyek SAPA
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('timelineProyekSapa')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Timeline
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('jenisProyek')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Jenis Proyek
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('portalPimpinan')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Portal Pimpinan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Kendali To-Do List, Kalender, Tugas Rutin & Hari Khusus (Full-Width Quick Action Strip) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <ListTodo className="w-4.5 h-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Kendali To-Do List, Kalender, Tugas Rutin & Hari Khusus
              </h3>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                {todoCalendarDigest.totalIssueCount > 0
                  ? `${todoCalendarDigest.totalIssueCount} temuan`
                  : 'Sinkron'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              <strong className="text-[#05828e] dark:text-teal-400">
                {todoCalendarDigest.healthScorePct}% kesehatan jadwal
              </strong>
              {' · '}
              <strong
                className={
                  todoCalendarDigest.dueRutinCycles.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {todoCalendarDigest.dueRutinCycles.length} siklus rutin siap terbit
              </strong>
              {' · '}
              <strong
                className={
                  todoCalendarDigest.holidayWeekendScheduledItems.length > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {todoCalendarDigest.holidayWeekendScheduledItems.length} bentrok libur/akhir pekan
              </strong>
              {' · '}
              <strong
                className={
                  todoCalendarDigest.missingHolidayYears.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {todoCalendarDigest.missingHolidayYears.length} tahun Hari Khusus kosong
              </strong>
              {' · '}
              <strong className="text-slate-600 dark:text-slate-300">
                {todoCalendarDigest.nonProjectMetadataDrifts.length} drift Non-Proyek
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {todoCalendarDigest.dueRutinCycles.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickGenerateDueRutinCycles(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.generatedCount} siklus tugas rutin berikutnya diterbitkan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Terbitkan Rutin ({todoCalendarDigest.dueRutinCycles.length})</span>
              </button>
            )}

          {todoCalendarDigest.holidayWeekendScheduledItems.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickShiftHolidayTasks(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.shiftedCount} jadwal libur/akhir pekan digeser ke hari kerja.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Geser dari Libur ({todoCalendarDigest.holidayWeekendScheduledItems.length})
                </span>
              </button>
            )}

          {(todoCalendarDigest.parentCompletedSyncCandidates.length > 0 ||
            todoCalendarDigest.missingDeadlineTodos.length > 0) &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSyncParentAndMissingDeadlines(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.syncedParents} induk selesai & ${res.filledDeadlines} tenggat dilengkapi.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Sinkronkan Induk & Tenggat (
                  {todoCalendarDigest.parentCompletedSyncCandidates.length +
                    todoCalendarDigest.missingDeadlineTodos.length}
                  )
                </span>
              </button>
            )}

          {todoCalendarDigest.prerequisiteIssues.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickCleanOrphanPrerequisites(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.cleanedCount} ketergantungan prasyarat dirapikan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Rapikan Prasyarat ({todoCalendarDigest.prerequisiteIssues.length})</span>
              </button>
            )}

          {todoCalendarDigest.unscheduledPostTasks.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickScheduleUnscheduledPosts(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.scheduledCount} tugas Post dijadwalkan pada hari kerja.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Jadwalkan Post ({todoCalendarDigest.unscheduledPostTasks.length})</span>
              </button>
            )}

          {todoCalendarDigest.missingHolidayYears.length > 0 &&
            onBulkSaveHariKhusus && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSeedMissingYearHariKhusus(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onBulkSaveHariKhusus
                  );
                  onShowToast?.(
                    `${res.addedCount} Hari Besar Nasional untuk tahun ${res.yearsAdded.join(', ')} ditambahkan.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Lengkapi Hari Khusus ({todoCalendarDigest.missingHolidayYears.map((y) => y.year).join(', ')})
                </span>
              </button>
            )}

          {todoCalendarDigest.nonProjectMetadataDrifts.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickAlignNonProjectCategories(
                    projects,
                    todoTasks,
                    hariKhususList || [],
                    jenisNonProyekList,
                    currentAdminName || 'Admin Operasional',
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.alignedCount} kartu tugas Non-Proyek diselaraskan dengan Master.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  Selaraskan Non-Proyek ({todoCalendarDigest.nonProjectMetadataDrifts.length})
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => onNavigateView('todoList')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            To-Do List
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('calendarTodoList')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Kalender
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('hariKhususCalendarTodoList')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Hari Khusus
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('jenisNonProyekTodoList')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Jenis Non-Proyek
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Niaga S-SALUR, POS Kasir, Promo & BEP Salur */}
      <div className="xl:col-span-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
              salurCommerceDigest.totalIssueCount === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                : salurCommerceDigest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                : 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <ShoppingCart className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Kendali Niaga S-SALUR, POS Kasir, Promo &amp; BEP Salur
              </h3>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                {salurCommerceDigest.totalIssueCount > 0
                  ? `${salurCommerceDigest.totalIssueCount} temuan`
                  : 'Sinkron'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 leading-relaxed">
              <strong className="text-[#05828e] dark:text-teal-400">
                {salurCommerceDigest.healthScorePct}% kesehatan niaga
              </strong>
              {' · '}
              <strong
                className={
                  salurCommerceDigest.transaksiIssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {salurCommerceDigest.transaksiIssueCount} celah Transaksi/COA
              </strong>
              {' · '}
              <strong
                className={
                  salurCommerceDigest.posIssueCount > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {salurCommerceDigest.posIssueCount} preset POS
              </strong>
              {' · '}
              <strong
                className={
                  salurCommerceDigest.promoIssueCount > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {salurCommerceDigest.promoIssueCount} siklus Promo
              </strong>
              {' · '}
              <strong
                className={
                  salurCommerceDigest.bepIssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {salurCommerceDigest.bepIssueCount} gap BEP &amp; Modal
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {salurCommerceDigest.paidMissingStockOutOrders.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncPaidOrderStockOut(
                  salurOrders,
                  currentAdminName || 'Admin S-SALUR'
                );
                onShowToast?.(
                  `${res.syncedCount} pesanan Paid dicatat potong stok keluar.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>
                Catat Stock-Out ({salurCommerceDigest.paidMissingStockOutOrders.length})
              </span>
            </button>
          )}

          {salurCommerceDigest.unverifiedPaidCandidates.length > 0 &&
            onUpdateSalurOrders && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickVerifyPaidSalurOrders(
                    salurOrders,
                    mutasiItems,
                    currentAdminName || 'Admin S-SALUR',
                    onUpdateSalurOrders,
                    onUpdateMutasiItems
                  );
                  onShowToast?.(
                    `${res.verifiedCount} pesanan diverifikasi Paid (${res.mutasiLinkedCount} mutasi tertaut).`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Verifikasi Paid ({salurCommerceDigest.unverifiedPaidCandidates.length})
                </span>
              </button>
            )}

          {salurCommerceDigest.ordersMissingCoa.length > 0 &&
            onUpdateSalurOrders && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickFillOrderItemCoa(
                    salurOrders,
                    salurItems,
                    currentAdminName || 'Admin S-SALUR',
                    onUpdateSalurOrders
                  );
                  onShowToast?.(
                    `${res.updatedLineCount} item di ${res.updatedOrderCount} pesanan dilengkapi akun COA.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                Lengkapi COA ({salurCommerceDigest.ordersMissingCoa.length})
              </button>
            )}

          {salurCommerceDigest.posIssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealPosPreset(
                  projects,
                  undefined,
                  currentAdminName || 'Kasir Salur'
                );
                onShowToast?.(
                  res.healedFields.length > 0
                    ? `Preset POS dipulihkan: ${res.healedFields.join(', ')}.`
                    : 'Preset POS sudah dalam kondisi sehat.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Pulihkan POS ({salurCommerceDigest.posIssueCount})
            </button>
          )}

          {salurCommerceDigest.expiredOngoingPromos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickCloseExpiredPromos(
                  undefined,
                  currentAdminName || 'Admin Promo'
                );
                onShowToast?.(
                  `${res.closedCount} promo kedaluwarsa ditutup menjadi Berakhir.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Tutup Promo ({salurCommerceDigest.expiredOngoingPromos.length})
            </button>
          )}

          {salurCommerceDigest.channelSyncGapPromos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncPromoChannelsAndCodes(
                  undefined,
                  currentAdminName || 'Admin Promo'
                );
                onShowToast?.(
                  `${res.syncedCount} promo diselaraskan daftar kanal & kode.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Selaraskan Promo ({salurCommerceDigest.channelSyncGapPromos.length})
            </button>
          )}

          {salurCommerceDigest.missingBepProducts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncMissingBepRecords(
                  salurOrders,
                  salurItems,
                  currentAdminName || 'Admin Keuangan'
                );
                onShowToast?.(
                  `${res.addedCount} item berbayar ditambahkan ke Report BEP.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Sinkron BEP ({salurCommerceDigest.missingBepProducts.length})
            </button>
          )}

          {salurCommerceDigest.connectableModalMutasiCandidates.some((c) =>
            Boolean(c.matchedMutasi)
          ) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickConnectModalMutasi(
                  mutasiItems,
                  currentAdminName || 'Admin Keuangan'
                );
                onShowToast?.(
                  `${res.linkedCount} mutasi debit royalti ditautkan ke Modal Item.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Tautkan Modal (
              {
                salurCommerceDigest.connectableModalMutasiCandidates.filter((c) =>
                  Boolean(c.matchedMutasi)
                ).length
              }
              )
            </button>
          )}

          {salurCommerceDigest.estimatedValuationSkus.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickInitializeModalBatchesForEstimatedSkus(
                  salurOrders,
                  salurItems,
                  currentAdminName || 'Admin Keuangan'
                );
                onShowToast?.(
                  `${res.initializedCount} SKU fisik dibuatkan batch Modal untuk valuasi HPP.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Batch Valuasi ({salurCommerceDigest.estimatedValuationSkus.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('transaksiSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Transaksi
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('posKasirTransaksiSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            POS Kasir
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('listPromoSSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Promo
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('reportBepSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Report BEP
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('reportPenjualanValuasiSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Valuasi Stok</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Pos Keuangan, COA, Pengeluaran & Buku Besar */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Wallet className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Pos Keuangan, COA, Pengeluaran &amp; Buku Besar
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  financePosCoaDigest.pillar1IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {financePosCoaDigest.pillar1IssueCount} alokasi Pos &amp; COA
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  financePosCoaDigest.pillar2IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {financePosCoaDigest.pillar2IssueCount} COA &amp; kebutuhan
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  financePosCoaDigest.pillar3IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }
              >
                {financePosCoaDigest.pillar3IssueCount} pengeluaran/bon/mutasi
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  financePosCoaDigest.pillar4IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {financePosCoaDigest.pillar4IssueCount} anomali Buku Besar
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {financePosCoaDigest.pillar1IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickNormalizePosAndLinkCoa(
                  posKeuanganList,
                  posPemasukanList,
                  resolvedPosPengeluaranList,
                  coaList || [],
                  onUpdatePosKeuanganList,
                  onUpdatePosPemasukanList,
                  onUpdatePosPengeluaranList,
                  onUpdateCoaList,
                  currentAdminName || 'Admin Keuangan'
                );
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `${res.linkedPosCoaCount} COA Pos ditautkan & ${res.normalizedGroupsCount} porsi alokasi dinormalisasi ke 100%.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Rapikan Pos &amp; COA ({financePosCoaDigest.pillar1IssueCount})</span>
            </button>
          )}

          {financePosCoaDigest.pillar2IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealCoaMasterAndKebutuhan(
                  coaList || [],
                  financePosCoaDigest.coaMasterIssues,
                  resolvedKebutuhanList,
                  resolvedPosPengeluaranList,
                  onUpdateCoaList,
                  onUpdateKebutuhanPengeluaranList,
                  currentAdminName || 'Admin COA'
                );
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Master COA & Kebutuhan dipulihkan: ${res.addedOrFixedCoaCount} akun COA & ${res.fixedKebutuhanCount} pemetaan kebutuhan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Pulihkan COA ({financePosCoaDigest.pillar2IssueCount})</span>
            </button>
          )}

          {financePosCoaDigest.pillar3IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAutoLinkAndHealPengeluaran(
                  pengeluaranList,
                  mutasiItems,
                  financePosCoaDigest.pengeluaranComplianceIssues,
                  onUpdatePengeluaranList,
                  onUpdateMutasiItems,
                  currentAdminName || 'Admin Pengeluaran'
                );
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `${res.linkedMutasiCount} pengeluaran ditautkan ke Mutasi DB & ${res.healedMetadataCount} metadata divisi/pos dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Tautkan Pengeluaran ({financePosCoaDigest.pillar3IssueCount})</span>
            </button>
          )}

          {financePosCoaDigest.pillar4IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickReclassifyFallbackLedgerAndSync(
                  financePosCoaDigest.bukuBesarAnomalies,
                  currentAdminName || 'Admin Buku Besar'
                );
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  res.reclassifiedCount > 0
                    ? `Buku Besar direklasifikasi: ${res.reclassifiedCount} baris jurnal COA sementara dipindahkan.`
                    : 'Silakan periksa detail anomali saldo di menu Buku Besar.'
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Reklasifikasi Buku Besar ({financePosCoaDigest.pillar4IssueCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('posKeuangan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pos Keuangan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('coa')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            COA
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('pengeluaran')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('laporanKeuangan')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Buku Besar</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Mutasi Bank, Rekening, Rincian & Koneksi Transaksi */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <CreditCard className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Kendali Mutasi Bank, Rekening, Rincian &amp; Koneksi Transaksi
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <strong
                className={
                  mutasiRekeningKoneksiDigest.pillar1IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {mutasiRekeningKoneksiDigest.pillar1IssueCount} rekening/rekanan
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  mutasiRekeningKoneksiDigest.pillar2IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {mutasiRekeningKoneksiDigest.pillar2IssueCount} mutasi/saldo
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  mutasiRekeningKoneksiDigest.pillar3IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {mutasiRekeningKoneksiDigest.pillar3IssueCount} rincian/fee
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  mutasiRekeningKoneksiDigest.pillar4IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {mutasiRekeningKoneksiDigest.pillar4IssueCount} koneksi 2-arah
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mutasiRekeningKoneksiDigest.pillar1IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickFixRekeningAndKumpulan({
                  rekeningList,
                  kumpulanRekeningList: resolvedKumpulanRekeningList,
                  rekeningIssues: mutasiRekeningKoneksiDigest.rekeningIssues,
                  kumpulanRekeningIssues:
                    mutasiRekeningKoneksiDigest.kumpulanRekeningIssues,
                  onUpdateRekeningList,
                  onUpdateKumpulanRekeningList,
                  actorName: currentAdminName || 'Admin Rekening',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `${res.registeredOrHealedRekeningCount} rekening dilengkapi & ${res.fixedKumpulanCount} identitas rekening rekanan ditautkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Lengkapi Rekening ({mutasiRekeningKoneksiDigest.pillar1IssueCount})
              </span>
            </button>
          )}

          {mutasiRekeningKoneksiDigest.pillar2IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickCleanMutasiIntegrity({
                  mutasiItems,
                  issues: mutasiRekeningKoneksiDigest.mutasiIntegrityIssues,
                  onUpdateMutasiItems,
                  actorName: currentAdminName || 'Admin Mutasi',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Mutasi dirapikan: ${res.removedDuplicateCount} duplikat, ${res.fixedDirectionCount} arah CR/DB, ${res.recalculatedBalanceCount} saldo.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Rapikan Mutasi ({mutasiRekeningKoneksiDigest.pillar2IssueCount})
              </span>
            </button>
          )}

          {mutasiRekeningKoneksiDigest.pillar3IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickFixRincianAndFee({
                  mutasiItems,
                  issues: mutasiRekeningKoneksiDigest.rincianDiscrepancyIssues,
                  onUpdateMutasiItems,
                  actorName: currentAdminName || 'Admin Rincian',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Rincian diperbaiki: ${res.feeAddedCount} fee dicatat, ${res.signFixedCount} tanda +/-, ${res.cleanedLinkCount} tautan yatim/ganda.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Taut &amp; Pecah Rincian ({mutasiRekeningKoneksiDigest.pillar3IssueCount})
              </span>
            </button>
          )}

          {mutasiRekeningKoneksiDigest.pillar4IssueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickTwoWaySync({
                  mutasiItems,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  pengeluaranList,
                  issues: mutasiRekeningKoneksiDigest.twoWaySyncIssues,
                  onUpdateMutasiItems,
                  onUpdateSalurOrders,
                  onUpdateDonasiOrders,
                  onUpdateTransaksiAjar,
                  onUpdatePengeluaranList,
                  actorName: currentAdminName || 'Admin Rekonsiliasi',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sinkron 2-arah selesai: ${res.newMutasiLinkedCount} mutasi ditautkan & ${res.syncedOriginCount} catatan modul diperbarui.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>
                Sinkron Dua Arah ({mutasiRekeningKoneksiDigest.pillar4IssueCount})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('rekening')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Rekening
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('kumpulanRekening')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Kumpulan Rekening
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('mutasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Mutasi Bank
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('rincianMutasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Rincian Mutasi
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('rekonsiliasiMutasi')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Rekonsiliasi</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH BOTTOM STRIP: Kendali Laporan Keuangan, Laba Rugi Proyek & Analitik Pimpinan */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Kendali Laporan Keuangan, Laba Rugi Proyek &amp; Analitik Pimpinan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <strong
                className={
                  executiveReportAuditDigest.pillar1IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {executiveReportAuditDigest.pillar1IssueCount} tutup buku/jurnal
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  executiveReportAuditDigest.pillar2IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {executiveReportAuditDigest.pillar2IssueCount} P&amp;L proyek
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  executiveReportAuditDigest.pillar3IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {executiveReportAuditDigest.pillar3IssueCount} selisih laporan
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  executiveReportAuditDigest.pillar4IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {executiveReportAuditDigest.pillar4IssueCount} KPI divisi
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {executiveReportAuditDigest.closingIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickApproveClosingJournals({
                  issues: executiveReportAuditDigest.closingIssues,
                  coaList: coaList || [],
                  onUpdateCoaList,
                  actorName: currentAdminName || 'Tim Keuangan YPPLN',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Tutup buku diperbarui: ${res.approvedCount} jurnal disetujui & ${res.healedCoaCount} akun COA dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Validasi Tutup Buku ({executiveReportAuditDigest.closingIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {executiveReportAuditDigest.projectPnlIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickAttributeProjectTransactions({
                  issues: executiveReportAuditDigest.projectPnlIssues,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  pengeluaranList,
                  mutasiItems,
                  onUpdateSalurOrders,
                  onUpdateDonasiOrders,
                  onUpdateTransaksiAjar,
                  onUpdatePengeluaran: onUpdatePengeluaranList,
                  onUpdateMutasiItems,
                  actorName: currentAdminName || 'Admin Proyek',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `${res.attributedCount} transaksi Non-Proyek berhasil dipetakan ke Proyek SAPA.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Atribusi Proyek ({executiveReportAuditDigest.projectPnlIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {executiveReportAuditDigest.consistencyIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHarmonizeCrossReports({
                  issues: executiveReportAuditDigest.consistencyIssues,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  pengeluaranList,
                  mutasiItems,
                  onUpdateSalurOrders,
                  onUpdateDonasiOrders,
                  onUpdateTransaksiAjar,
                  onUpdatePengeluaran: onUpdatePengeluaranList,
                  onUpdateMutasiItems,
                  actorName: currentAdminName || 'Admin Rekonsiliasi',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Laporan diselaraskan: ${res.normalizedDateCount} tanggal & ${res.linkedMutasiCount} tautan kas.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Selaraskan Laporan ({executiveReportAuditDigest.consistencyIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {executiveReportAuditDigest.leadershipIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickResolveLeadershipKpis({
                  issues: executiveReportAuditDigest.leadershipIssues,
                  projects,
                  todoTasks,
                  complaints,
                  onBulkSaveProjects,
                  onUpdateAllProjectTodos,
                  onBulkSaveComplaints,
                  actorName: currentAdminName || 'Pimpinan YPPLN',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `KPI disehatkan: ${res.fixedDivisionCount} divisi proyek, ${res.closedTodoProjectCount} To-Do selesai, ${res.escalatedComplaintCount} komplain.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Perbaiki KPI ({executiveReportAuditDigest.leadershipIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('laporanKeuangan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Laporan Keuangan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('jurnalUmum')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Jurnal Umum
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('laporanProyekKeuangan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Laba Rugi Proyek
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('portalPimpinan')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Portal Pimpinan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH BOTTOM STRIP: Kendali Audit Pengeluaran, Bukti Bon, Pos Biaya & COA */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Receipt className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Kendali Audit Pengeluaran, Bukti Bon, Pos Biaya &amp; COA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <strong
                className={
                  expenseBonPosCoaDigest.pillar1IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {expenseBonPosCoaDigest.pillar1IssueCount} bon &amp; status
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  expenseBonPosCoaDigest.pillar2IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {expenseBonPosCoaDigest.pillar2IssueCount} nomor &amp; proyek
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  expenseBonPosCoaDigest.pillar3IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {expenseBonPosCoaDigest.pillar3IssueCount} rentang COA biaya
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  expenseBonPosCoaDigest.pillar4IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {expenseBonPosCoaDigest.pillar4IssueCount} mutasi debit &amp; 69999
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {expenseBonPosCoaDigest.bonIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealBonAndBadges({
                  issues: expenseBonPosCoaDigest.bonIssues,
                  pengeluaranList,
                  mutasiItems,
                  onUpdatePengeluaran: onUpdatePengeluaranList,
                  actorName: currentAdminName || 'Tim Keuangan YPPLN',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Bon & status diperbaiki: ${res.bonAttachedCount} bon, ${res.badgeFixedCount} badge status, ${res.driftFixedCount} nominal.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Rapikan Bon &amp; Status ({expenseBonPosCoaDigest.bonIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {expenseBonPosCoaDigest.metadataIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealExpenseMetadataAndProjects({
                  issues: expenseBonPosCoaDigest.metadataIssues,
                  pengeluaranList,
                  onUpdatePengeluaran: onUpdatePengeluaranList,
                  actorName: currentAdminName || 'Admin Pengeluaran',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Atribut diperbaiki: ${res.renumberedCount} nomor, ${res.mappedMasterCount} master pos, ${res.attributedProjectCount} proyek SAPA.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Atribut &amp; Proyek ({expenseBonPosCoaDigest.metadataIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {expenseBonPosCoaDigest.costCenterIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealCostCentersAndRanges({
                  issues: expenseBonPosCoaDigest.costCenterIssues,
                  kelompokBiayaCoaList: resolvedKelompokBiayaCoaList,
                  kebutuhanPengeluaranList: resolvedKebutuhanList,
                  posPengeluaranList: resolvedPosPengeluaranList,
                  posKeuanganList,
                  onUpdateKelompokBiayaCoa: onUpdateKelompokBiayaCoaList,
                  onUpdateKebutuhanList: onUpdateKebutuhanPengeluaranList,
                  onUpdatePosPengeluaran: onUpdatePosPengeluaranList,
                  actorName: currentAdminName || 'Admin Master Biaya',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Rentang biaya & COA dirapikan: ${res.fixedRangeCount} rentang, ${res.fixedKebutuhanCount} kebutuhan, ${res.addedCoverageCount} cakupan baru.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Rentang Biaya COA ({expenseBonPosCoaDigest.costCenterIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {expenseBonPosCoaDigest.coaSyncIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickSyncDebitMutasiAndCoa({
                  issues: expenseBonPosCoaDigest.coaSyncIssues,
                  pengeluaranList,
                  mutasiItems,
                  coaList: coaList || [],
                  onUpdatePengeluaran: onUpdatePengeluaranList,
                  onUpdateMutasiItems,
                  onUpdateCoaList,
                  actorName: currentAdminName || 'Tim Akuntansi YPPLN',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Mutasi debit & COA diselaraskan: ${res.linkedOrCreatedCount} debit tercatat, ${res.resolved69999Count} fallback 69999.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Mutasi Debit &amp; 69999 ({expenseBonPosCoaDigest.coaSyncIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('pengeluaran')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('posPengeluaran')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pos Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('kebutuhanPengeluaran')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Kebutuhan Biaya
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('kelompokBiayaCoa')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Kelompok Biaya COA</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH BOTTOM STRIP: Kendali Audit Dharma Patron Rutin, Penagihan WA & Piutang */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <HeartHandshake className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Kendali Audit Dharma Patron Rutin, Penagihan WA &amp; Piutang
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <strong
                className={
                  dharmaPatronAuditDigest.pillar1IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {dharmaPatronAuditDigest.pillar1IssueCount} kontak &amp; blacklist
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  dharmaPatronAuditDigest.pillar2IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {dharmaPatronAuditDigest.pillar2IssueCount} piutang &amp; pemutihan
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  dharmaPatronAuditDigest.pillar3IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {dharmaPatronAuditDigest.pillar3IssueCount} mutasi CR &amp; D-DONASI
              </strong>
              <span aria-hidden="true">·</span>
              <strong
                className={
                  dharmaPatronAuditDigest.pillar4IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {dharmaPatronAuditDigest.pillar4IssueCount} WA &amp; master
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {dharmaPatronAuditDigest.contactIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPatronContactsAndBlacklist({
                  issues: dharmaPatronAuditDigest.contactIssues,
                  patrons: dharmaPatronList,
                  onUpdatePatrons: onBulkSaveDharmaPatron,
                  actorName: currentAdminName || 'Admin Dharma Patron',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Kontak & blacklist dirapikan: ${r.phoneFilledCount} HP ditarik, ${r.phoneNormalizedCount} format WA, ${r.blacklistSecuredCount} blacklist.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Rapikan Kontak ({dharmaPatronAuditDigest.contactIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {dharmaPatronAuditDigest.piutangIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickSyncPatronPiutangAndPemutihan({
                  issues: dharmaPatronAuditDigest.piutangIssues,
                  patrons: dharmaPatronList,
                  donasiOrders,
                  mutasiItems,
                  onUpdatePatrons: onBulkSaveDharmaPatron,
                  actorName: currentAdminName || 'Admin Piutang Patron',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Piutang & pemutihan disinkronkan: ${r.piutangSyncedCount} saldo piutang, ${r.pemutihanFixedCount} pemutihan, ${r.berhentiLockedCount} berhenti.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Sinkron Piutang ({dharmaPatronAuditDigest.piutangIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {dharmaPatronAuditDigest.reconciliationIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickReconcilePatronMutasiAndDonasi({
                  issues: dharmaPatronAuditDigest.reconciliationIssues,
                  patrons: dharmaPatronList,
                  donasiOrders,
                  mutasiItems,
                  onUpdatePatrons: onBulkSaveDharmaPatron,
                  onUpdateDonasiOrders,
                  onUpdateMutasiItems,
                  actorName: currentAdminName || 'Tim Keuangan YPPLN',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Mutasi CR & D-DONASI selaras: ${r.mutasiMatchedCount} mutasi CR, ${r.coaFixedCount} COA 49997, ${r.pelimpahanSyncedCount} pelimpahan jasa.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Mutasi &amp; D-DONASI ({dharmaPatronAuditDigest.reconciliationIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {dharmaPatronAuditDigest.billingComplianceIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealBillingComplianceAndMaster({
                  issues: dharmaPatronAuditDigest.billingComplianceIssues,
                  patrons: dharmaPatronList,
                  jenisPerubahanList: resolvedJenisPerubahanDprList,
                  onUpdatePatrons: onBulkSaveDharmaPatron,
                  onUpdateJenisPerubahan: onUpdateJenisPerubahanDharmaPatronList,
                  actorName: currentAdminName || 'Admin Kepatuhan Patron',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `WA & master diselaraskan: ${r.waHistorySyncedCount} riwayat WA, ${r.promiseEscalatedCount} eskalasi janji, ${r.masterSeededCount} opsi master.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                WA &amp; Master ({dharmaPatronAuditDigest.billingComplianceIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {patronAutomationDigest.batchEligiblePatrons.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setWhatsappTargetPatrons(patronAutomationDigest.batchEligiblePatrons);
                setIsWhatsappModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                Tagih WA ({patronAutomationDigest.batchEligiblePatrons.length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('jenisPerubahanDharmaPatron')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Jenis Perubahan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('transaksiDonasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Transaksi D-DONASI
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('listDharmaPatronRutin')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>List Dharma Patron</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Keamanan Akun, RBAC, Aktivitas Login & Audit Log */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              securityRbacAuditDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Keamanan Akun, RBAC, Aktivitas Login &amp; Audit Log
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {securityRbacAuditDigest.pillar1IssueCount} kredensial &amp; PIC
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {securityRbacAuditDigest.pillar2IssueCount} RBAC &amp; divisi
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {securityRbacAuditDigest.pillar3IssueCount} sesi login
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {securityRbacAuditDigest.pillar4IssueCount} audit &amp; anomali
              </span>
              {securityRbacAuditDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {securityRbacAuditDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {securityRbacAuditDigest.credentialIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={async () => {
                const r = await executeOneClickHealAccountCredentialsAndHolders({
                  issues: securityRbacAuditDigest.credentialIssues,
                  accountList,
                  karyawanList,
                  onUpdateAccounts: onBulkSaveAccounts,
                  onUpdateKaryawan: onBulkSaveKaryawan,
                  actorName: currentAdminName || 'Super Admin Keamanan',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Kredensial dirapikan: ${r.rotatedServicePasswords} sandi layanan, ${r.memberPasswordsHashed} hash SHA-256, ${r.reassignedHolders} PIC.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                Rapikan Kredensial ({securityRbacAuditDigest.credentialIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {securityRbacAuditDigest.rbacIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealRbacCompliance({
                  issues: securityRbacAuditDigest.rbacIssues,
                  rbacConfig,
                  karyawanList,
                  accountList,
                  onUpdateRbacConfig,
                  onUpdateKaryawan: onBulkSaveKaryawan,
                  actorName: currentAdminName || 'Super Admin RBAC',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `RBAC diselaraskan: ${r.divisionsRegistered} divisi baru, ${r.memberRolesAssigned} role eksplisit, ${r.riskyOverridesStripped} override dicabut.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Selaraskan RBAC ({securityRbacAuditDigest.rbacIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {securityRbacAuditDigest.sessionIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealLoginSessions({
                  issues: securityRbacAuditDigest.sessionIssues,
                  loginActivityLogs,
                  karyawanList,
                  currentSessionId,
                  onUpdateLoginActivityLogs: onBulkUpdateLoginActivityLogs,
                  actorName: currentAdminName || 'Super Admin Sesi',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sesi dirapikan: ${r.inactiveSessionsRevoked} nonaktif, ${r.staleSessionsRevoked} usang, ${r.duplicateSessionsRevoked} duplikat diputus.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Putus Sesi Berisiko ({securityRbacAuditDigest.sessionIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {securityRbacAuditDigest.auditIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealAuditLogAndAnomalies({
                  issues: securityRbacAuditDigest.auditIssues,
                  centralAuditLogs,
                  mergeSessionRecords,
                  anomalyReport,
                  onUpdateCentralAuditLogs,
                  onTriggerAnomalyScan,
                  actorName: currentAdminName || 'Auditor Sistem YPPLN',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Audit dirapikan: ${r.mergeLogsBackfilled} backfill merge, ${r.anomaliesAutoMarked} anomali ditandai, scan ulang selesai.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>
                Audit &amp; Anomali ({securityRbacAuditDigest.auditIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('listAccount')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            List Account
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('karyawan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Hak Akses &amp; Login
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('auditLog')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Audit Log</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Master Kanal Bayar, Via Transaksi & Rekening */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              channelViaRekeningDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Terpadu Master Kanal Bayar, Via Transaksi &amp; Rekening
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {channelViaRekeningDigest.channelMasterIssues.length} master via &amp; jenis
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {channelViaRekeningDigest.orderRoutingIssues.length} order &amp; SayPaid
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {channelViaRekeningDigest.rekeningMasterIssues.length} rekening yayasan
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {channelViaRekeningDigest.kumpulanRekeningIssues.length} kumpulan rekening
              </span>
              {channelViaRekeningDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {channelViaRekeningDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {channelViaRekeningDigest.channelMasterIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealChannelMasters({
                  viaSalurList: resolvedViaSalurList,
                  jenisViaSalurList: resolvedJenisViaSalurList,
                  viaDonasiList: resolvedViaDonasiList,
                  jenisViaDonasiList: resolvedJenisViaDonasiList,
                  viaAjarList: resolvedViaAjarList,
                  jenisViaAjarList: resolvedJenisViaAjarList,
                  onUpdateViaSalurList,
                  onUpdateJenisViaSalurList,
                  onUpdateViaDonasiList,
                  onUpdateJenisViaDonasiList,
                  onUpdateViaAjarList,
                  onUpdateJenisViaAjarList,
                  actorName: currentAdminName || 'Admin Kanal Bayar',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Master Via dirapikan: ${r.jenisRegistered} jenis didaftarkan, ${r.duplicatesMerged} duplikat digabung, ${r.modesAligned} mode, ${r.receiptPolicyEnabled} kebijakan resi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>
                Rapikan Master Via ({channelViaRekeningDigest.channelMasterIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {channelViaRekeningDigest.orderRoutingIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealOrderChannelRouting({
                  viaSalurList: resolvedViaSalurList,
                  viaDonasiList: resolvedViaDonasiList,
                  viaAjarList: resolvedViaAjarList,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  rekeningList,
                  onUpdateViaSalurList,
                  onUpdateViaDonasiList,
                  onUpdateViaAjarList,
                  onUpdateSalurOrders,
                  onUpdateDonasiOrders,
                  onUpdateTransaksiAjar,
                  actorName: currentAdminName || 'Admin Routing Transaksi',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Order & SayPaid diselaraskan: ${r.channelsAutoRegistered} kanal baru, ${r.ordersViaHealed} via order, ${r.orderCodesStandardized} kode, ${r.sayPaidRekeningHealed} SayPaid.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                Selaraskan Order &amp; SayPaid ({channelViaRekeningDigest.orderRoutingIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {channelViaRekeningDigest.rekeningMasterIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealRekeningMaster({
                  rekeningList,
                  onUpdateRekeningList,
                  actorName: currentAdminName || 'Bendahara Master Rekening',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Rekening yayasan dirapikan: ${r.duplicatesResolved} nomor kembar dibedakan, ${r.identitiesAligned} identitas bank diselaraskan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>
                Rapikan Rekening Yayasan ({channelViaRekeningDigest.rekeningMasterIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {channelViaRekeningDigest.kumpulanRekeningIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKumpulanRekening({
                  kumpulanRekeningList: resolvedKumpulanRekeningList,
                  onUpdateKumpulanRekeningList,
                  actorName: currentAdminName || 'Admin Kumpulan Rekening',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Kumpulan rekening dirapikan: ${r.banksStandardized} bank distandarisasi, ${r.numbersCleaned} nomor dibersihkan, ${r.duplicatesMerged} duplikat.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Rapikan Kumpulan Rek. ({channelViaRekeningDigest.kumpulanRekeningIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('viaTransaksiSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Via Salur
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('viaTransaksiDonasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Via Donasi
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('viaTransaksiAjar')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Via Ajar
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('rekening')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Master Rekening
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('kumpulanRekening')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Kumpulan Rekening</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Master Acara, Item Ajar, Pengisi & Kepanitiaan */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              ajarMasterGovernanceDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Terpadu Master Acara, Item Ajar, Pengisi &amp; Kepanitiaan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {ajarMasterGovernanceDigest.subJenisJenisAcaraIssues.length} sub-jenis &amp; jenis
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {ajarMasterGovernanceDigest.itemAjarCatalogIssues.length} katalog item ajar
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {ajarMasterGovernanceDigest.pengisiAcaraIssues.length} pengisi acara
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {ajarMasterGovernanceDigest.kepanitiaanPesertaIssues.length} kepanitiaan &amp; peserta
              </span>
              {ajarMasterGovernanceDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {ajarMasterGovernanceDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {ajarMasterGovernanceDigest.subJenisJenisAcaraIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealSubJenisAndJenisAcara({
                  subJenisAjarList: resolvedSubJenisAjarList,
                  jenisAcaraAjarList: resolvedJenisAcaraAjarList,
                  posPemasukanList,
                  posPemasukanSubJenisList: resolvedPosPemasukanSubJenisList,
                  onUpdateSubJenisAjarList,
                  onUpdateJenisAcaraAjarList,
                  onUpdatePosPemasukanSubJenisList,
                  actorName: currentAdminName || 'Admin Master A-AJAR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sub-Jenis & Jenis Acara dirapikan: ${r.subJenisPosMapped} pos sub-jenis, ${r.jenisAcaraFixed} kode/pos jenis acara, ${r.jenisAcaraAdded} kategori baru, ${r.posMappingsSynced} mapping Pos.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                Rapikan Sub-Jenis &amp; Jenis ({ajarMasterGovernanceDigest.subJenisJenisAcaraIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {ajarMasterGovernanceDigest.itemAjarCatalogIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealItemAjarCatalog({
                  subJenisAjarList: resolvedSubJenisAjarList,
                  projects,
                  actorName: currentAdminName || 'Admin Katalog A-AJAR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Katalog Item Ajar dirapikan: ${r.legacyVariablesFixed} tahun variabel, ${r.curriculumVarsFilled} kurikulum, ${r.metadataLinked} tautan divisi/proyek, ${r.childDescriptionsEnriched} deskripsi sub-item.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                Lengkapi Katalog ({ajarMasterGovernanceDigest.itemAjarCatalogIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {ajarMasterGovernanceDigest.pengisiAcaraIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPengisiAcaraMaster({
                  pengisiAcaraAjarList: resolvedPengisiAcaraAjarList,
                  onUpdatePengisiAcaraAjarList,
                  actorName: currentAdminName || 'Admin Pengisi A-AJAR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Master Pengisi Acara dirapikan: ${r.descriptionsFilled} keterangan diisi, ${r.duplicatesMerged} duplikat, ${r.coreRolesAdded} peran inti ditambahkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>
                Standarisasi Pengisi ({ajarMasterGovernanceDigest.pengisiAcaraIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {ajarMasterGovernanceDigest.kepanitiaanPesertaIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKepanitiaanAndParticipantLinks({
                  identitasList,
                  volunteerAJarList,
                  transaksiAjarList,
                  onUpdateTransaksiAjar,
                  actorName: currentAdminName || 'Admin Kepanitiaan A-AJAR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Kepanitiaan & Peserta diselaraskan: ${r.eventsRebalanced} acara diseimbangkan, ${r.rolesRedistributed} peran didistribusi, ${r.coreDivisionsAdded} divisi inti, ${r.transaksiAligned} transaksi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                Seimbangkan Panitia ({ajarMasterGovernanceDigest.kepanitiaanPesertaIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('subJenisItemAjar')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Sub-Jenis A-AJAR
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('jenisAcaraItemAjar')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Jenis Acara
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('pengisiAcaraItemAjar')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pengisi Acara
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('itemAjar')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Item A-AJAR</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Master Item S-SALUR, Jenis & Kategori */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              salurMasterGovernanceDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <Package className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Terpadu Master Item S-SALUR, Jenis &amp; Kategori
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {salurMasterGovernanceDigest.jenisSubJenisPosIssues.length} jenis &amp; pos
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {salurMasterGovernanceDigest.kategoriTaksonomiIssues.length} kategori
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {salurMasterGovernanceDigest.katalogSkuBeratIssues.length} SKU &amp; berat
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {salurMasterGovernanceDigest.coaRelasiIssues.length} COA &amp; relasi
              </span>
              {salurMasterGovernanceDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {salurMasterGovernanceDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {salurMasterGovernanceDigest.jenisSubJenisPosIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealJenisSubJenisAndPos({
                  jenisItemList: resolvedJenisItemSalurList,
                  subJenisItemList: resolvedSubJenisItemSalurList,
                  salurItems,
                  posPemasukanList,
                  posPemasukanSubJenisList: resolvedPosPemasukanSubJenisList,
                  onUpdateJenisItemList: onUpdateJenisItemSalurList,
                  onUpdateSubJenisItemList: onUpdateSubJenisItemSalurList,
                  onUpdatePosPemasukanSubJenisList,
                  actorName: currentAdminName || 'Admin Master S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Jenis & Sub-Jenis S-SALUR dirapikan: ${r.jenisFixed} jenis, ${r.subJenisFixed} sub-jenis, ${r.posMappingsAdded} Pos Pemasukan dipetakan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                Rapikan Jenis &amp; Pos ({salurMasterGovernanceDigest.jenisSubJenisPosIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {salurMasterGovernanceDigest.kategoriTaksonomiIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKategoriAndJenisKategori({
                  jenisKategoriList: resolvedJenisKategoriSalurList,
                  kategoriItemList: resolvedKategoriItemSalurList,
                  salurItems,
                  onUpdateJenisKategoriList: onUpdateJenisKategoriSalurList,
                  onUpdateKategoriItemList: onUpdateKategoriItemSalurList,
                  onUpdateSalurItems,
                  actorName: currentAdminName || 'Admin Master Kategori S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Taksonomi Kategori S-SALUR diselaraskan: ${r.jenisKategoriCleaned} label dibersihkan, ${r.defaultKategoriesSeeded} opsi kategori diisi, ${r.productTagsRegistered} tag didaftarkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                Rapikan Kategori ({salurMasterGovernanceDigest.kategoriTaksonomiIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {salurMasterGovernanceDigest.katalogSkuBeratIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealSalurCatalogAndDuplicates({
                  salurItems,
                  salurOrders,
                  onUpdateSalurItems,
                  onUpdateSalurOrders,
                  actorName: currentAdminName || 'Admin Katalog S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Katalog Item S-SALUR dirapikan: ${r.duplicatesConsolidated} duplikat dikonsolidasi, ${r.subJenisAndCodesFilled} sub-jenis/SKU, ${r.weightsAndDivisionsFilled} berat & divisi dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                Lengkapi Katalog ({salurMasterGovernanceDigest.katalogSkuBeratIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {salurMasterGovernanceDigest.coaRelasiIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealSalurCoaAndPosAlignment({
                  salurItems,
                  coaList,
                  posPemasukanList,
                  posPemasukanSubJenisList: resolvedPosPemasukanSubJenisList,
                  onUpdateSalurItems,
                  onUpdateCoaList,
                  onUpdatePosPemasukanSubJenisList,
                  actorName: currentAdminName || 'Admin Akuntansi S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `COA & Pos S-SALUR disinkronkan: ${r.coaCollisionsResolved} bentrok COA diurai, ${r.coaAccountsSynced} akun baru, ${r.posRefsRepaired} Pos diperbaiki.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>
                Sinkronkan COA ({salurMasterGovernanceDigest.coaRelasiIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('jenisItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Jenis Item
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('subJenisItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Sub-Jenis Item
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('kategoriItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Kategori
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('itemSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Item S-SALUR</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Konten Promosi, Pipeline PM, Template & Chat Auto */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              promoPmChatGovernanceDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <Megaphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Terpadu Konten Promosi, Pipeline PM, Template &amp; Chat Auto
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {promoPmChatGovernanceDigest.kontenPromosiIssues.length} konten
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {promoPmChatGovernanceDigest.templatePmIssues.length} template
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {promoPmChatGovernanceDigest.pipelineRincianIssues.length} pipeline/rincian
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {promoPmChatGovernanceDigest.chatAutoIssues.length} chat auto
              </span>
              {promoPmChatGovernanceDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {promoPmChatGovernanceDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {promoPmChatGovernanceDigest.kontenPromosiIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKontenPromosiAttribution({
                  kontenPromosiList: resolvedKontenPromosiList,
                  salurItems,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  onUpdateKontenPromosiList,
                  actorName: currentAdminName || 'Admin Konten Promosi',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Atribusi Konten Promosi disinkronkan: ${r.kontenUpdated} konten diperbarui, ${r.targetsAligned} target item ditautkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>
                Sinkronkan Konten ({promoPmChatGovernanceDigest.kontenPromosiIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {promoPmChatGovernanceDigest.templatePmIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealTemplatePmAndBindings({
                  templatePMList: resolvedTemplatePmList,
                  listPMList: listPMItems,
                  salurOrders,
                  onUpdateTemplatePMList,
                  actorName: currentAdminName || 'Admin Template PM',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Template PM & Relasi dirapikan: ${r.templatesUpdated} template diperbarui, ${r.rulesRelinked} tautan aturan diperbaiki.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>
                Perbaiki Template ({promoPmChatGovernanceDigest.templatePmIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {promoPmChatGovernanceDigest.pipelineRincianIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPipelineAndRincianPm({
                  listPMList: listPMItems,
                  identitasList,
                  templatePMList: resolvedTemplatePmList,
                  onUpdateListPMList,
                  actorName: currentAdminName || 'Admin Pipeline PM',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Pipeline & Rincian PM dirapikan: ${r.campaignsUpdated} proyek PM, ${r.rowsNormalized} baris penerima dinormalisasi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>
                Rapikan Pipeline ({promoPmChatGovernanceDigest.pipelineRincianIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {promoPmChatGovernanceDigest.chatAutoIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealChatAutoRulesAndLogs({
                  templatePMList: resolvedTemplatePmList,
                  viaSalurList,
                  listPMList: listPMItems,
                  onUpdateListPMList,
                  actorName: currentAdminName || 'Admin Chat Auto S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Chat Auto S-SALUR disinkronkan: ${r.rulesUpdated} aturan, ${r.logsUpdated} log, ${r.listPmSynced} kartu List PM aktif.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>
                Sinkronkan Chat Auto ({promoPmChatGovernanceDigest.chatAutoIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('kontenPromosi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Konten Promosi
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('pipelinePM')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Pipeline PM
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('templatePM')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Template PM
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('autoInputListPMKhususSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Auto Input &amp; Chat S-SALUR</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Laporan Divisi FUN, KEU, MAD, PNB & Arus Kas */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              divisiCashflowGovernanceDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Terpadu Laporan Divisi FUN, KEU, MAD, PNB &amp; Arus Kas
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {divisiCashflowGovernanceDigest.funMadIssues.length} FUN/MAD
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {divisiCashflowGovernanceDigest.keuPosIssues.length} KEU/Pos
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {divisiCashflowGovernanceDigest.pnbTerbitIssues.length} PNB/Terbit
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {divisiCashflowGovernanceDigest.arusKasIssues.length} Arus Kas
              </span>
              {divisiCashflowGovernanceDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {divisiCashflowGovernanceDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {divisiCashflowGovernanceDigest.funMadIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealFunMadAttribution({
                  salurItems,
                  salurOrders,
                  identitasList,
                  onUpdateSalurItems,
                  onUpdateSalurOrders,
                  actorName: currentAdminName || 'Admin Divisi FUN & MAD',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `FUN & MAD diselaraskan: ${r.itemsUpdated} item S-SALUR dan ${r.ordersUpdated} order diperbaiki.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                Selaraskan FUN &amp; MAD ({divisiCashflowGovernanceDigest.funMadIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {divisiCashflowGovernanceDigest.keuPosIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKeuPosAndRekening({
                  posKeuanganList,
                  pengeluaranList,
                  mutasiItems,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  rekeningList,
                  onUpdatePosKeuanganList,
                  onUpdatePengeluaranList,
                  onUpdateRekeningList,
                  actorName: currentAdminName || 'Admin Divisi KEU',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `KEU diselaraskan: ${r.pengeluaranMapped} pengeluaran dipetakan, ${r.posUpdated} Pos dihitung ulang & ${r.rekeningAdded} rekening ditambahkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>
                Sinkronkan KEU &amp; Pos ({divisiCashflowGovernanceDigest.keuPosIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {divisiCashflowGovernanceDigest.pnbTerbitIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPnbPublishingAndVolunteers({
                  salurItems,
                  volunteerSSebarList,
                  ongoingCards: getOngoingItemSalurFromStorage(),
                  onUpdateSalurItems,
                  onBulkSaveVolunteerSSebar,
                  actorName: currentAdminName || 'Admin Divisi PNB',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `PNB diperbarui: ${r.itemsEnriched} tahun terbit dilengkapi, ${r.promotedCount} item diterbitkan & ${r.volunteersUpdated} relawan dirapikan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                Terbitkan PNB ({divisiCashflowGovernanceDigest.pnbTerbitIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {divisiCashflowGovernanceDigest.arusKasIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealArusKasIntegrity({
                  mutasiItems,
                  pengeluaranList,
                  onUpdateMutasiItems,
                  onUpdatePengeluaranList,
                  actorName: currentAdminName || 'Admin Arus Kas',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Arus Kas disehatkan: ${r.datesNormalized} tanggal dinormalkan, ${r.linksFixed} tautan anti-duplikasi diperbaiki & ${r.descriptionsEnriched} sumber kas dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>
                Sehatkan Arus Kas ({divisiCashflowGovernanceDigest.arusKasIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {onJumpToDivisiReport && (
            <>
              <button
                type="button"
                onClick={() => onJumpToDivisiReport('FUN')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Report FUN
              </button>
              <button
                type="button"
                onClick={() => onJumpToDivisiReport('MAD')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Report MAD
              </button>
              <button
                type="button"
                onClick={() => onJumpToDivisiReport('KEU')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Report KEU
              </button>
              <button
                type="button"
                onClick={() => onJumpToDivisiReport('PNB')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Report PNB
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              try {
                window.sessionStorage.setItem('sapa_laporan_keuangan_next_tab', 'arusKas');
              } catch {}
              onNavigateView('laporanKeuangan');
            }}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Dashboard Arus Kas</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Stok Gudang, In/Out, Percetakan & Ongoing S-SALUR */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              stokInOutOngoingGovernanceDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <Boxes className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Kendali Terpadu Stok Gudang, In/Out, Percetakan &amp; Ongoing S-SALUR
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {stokInOutOngoingGovernanceDigest.gudangKatalogIssues.length} gudang/katalog
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {stokInOutOngoingGovernanceDigest.inOutJenisIssues.length} In/Out &amp; jenis
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {stokInOutOngoingGovernanceDigest.percetakanVendorIssues.length} percetakan
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {stokInOutOngoingGovernanceDigest.ongoingPipelineIssues.length} Ongoing
              </span>
              {stokInOutOngoingGovernanceDigest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {stokInOutOngoingGovernanceDigest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {stokInOutOngoingGovernanceDigest.gudangKatalogIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealGudangCatalogSync({
                  salurItems,
                  onUpdateSalurItems,
                  actorName: currentAdminName || 'Admin Gudang S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Gudang & Katalog diselaraskan: ${r.catalogSyncedCount} katalog disinkronkan, ${r.stokAllocatedCount} item dialokasikan & ${r.lokasiEnrichedCount} lokasi dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Warehouse className="w-3.5 h-3.5" />
              <span>
                Selaraskan Katalog &amp; Gudang ({stokInOutOngoingGovernanceDigest.gudangKatalogIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {stokInOutOngoingGovernanceDigest.inOutJenisIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealStockIoAndJenisPerubahan({
                  actorName: currentAdminName || 'Admin Gudang S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `In/Out & Jenis ditertibkan: ${r.jenisRegisteredCount} jenis baru didaftarkan, ${r.jenisEnrichedCount} keterangan dilengkapi & ${r.datesNormalizedCount} tanggal dinormalkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>
                Tertibkan In/Out &amp; Jenis ({stokInOutOngoingGovernanceDigest.inOutJenisIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {stokInOutOngoingGovernanceDigest.percetakanVendorIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPercetakanMaster({
                  ongoingCards: getOngoingItemSalurFromStorage(),
                  actorName: currentAdminName || 'Admin Percetakan S-SALUR',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Percetakan dilengkapi: ${r.vendorsRegisteredCount} mitra baru didaftarkan & ${r.profilesEnrichedCount} profil dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                Lengkapi Percetakan ({stokInOutOngoingGovernanceDigest.percetakanVendorIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {stokInOutOngoingGovernanceDigest.ongoingPipelineIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealOngoingPipelineBlockers({
                  ongoingCards: getOngoingItemSalurFromStorage(),
                  actorName: currentAdminName || 'Admin Penerbitan PNB',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Pipeline Ongoing dilancarkan: ${r.advancedToDoneCount} kartu selesai, ${r.dependenciesUnlockedCount} gembok dibuka, ${r.kendalaClosedCount} kendala ditutup & ${r.metadataFilledCount} target diisi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Lancarkan Ongoing ({stokInOutOngoingGovernanceDigest.ongoingPipelineIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('stokItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Stok Gudang
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('lokasiStokItemSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Lokasi Stok
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('stockInOutSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Stock In/Out
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('jenisPerubahanStockSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Jenis Perubahan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('namaPercetakanStockSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Percetakan
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('ongoingCreateItemSalur')}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Ongoing S-SALUR</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Audit Log Terpusat, Anomali & Backup Data */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              auditBackupGovernanceDigest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                : auditBackupGovernanceDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <DatabaseBackup className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Kendali Terpadu Audit Log Terpusat, Anomali &amp; Backup Data
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                •{' '}
                {auditBackupGovernanceDigest.totalIssueCount > 0
                  ? `${auditBackupGovernanceDigest.totalIssueCount} temuan (${auditBackupGovernanceDigest.criticalCount} kritis)`
                  : 'Cakupan audit, deteksi anomali lintas modul & kesiapan snapshot dalam kondisi sehat'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              <span>
                Jejak Audit:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {auditBackupGovernanceDigest.summaryMetrics.missingCoverageCount} belum tercatat
                </strong>
              </span>
              <span>
                Anomali Lintas Modul:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {auditBackupGovernanceDigest.summaryMetrics.crossModuleAnomalyCount} pola
                </strong>
              </span>
              <span>
                Snapshot Backup:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {auditBackupGovernanceDigest.summaryMetrics.lastBackupFormatted}
                </strong>
              </span>
              <span>
                Cache/Cloud:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {auditBackupGovernanceDigest.summaryMetrics.cloudAuditRatioPercent}% kapasitas log
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {auditBackupGovernanceDigest.auditCoverageIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealAuditCoverageAndCleanup({
                  centralAuditLogs,
                  changeLogs,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  pengeluaranList,
                  onUpdateCentralAuditLogs,
                  actorName: currentAdminName || 'Auditor Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Cakupan Audit disinkronkan: ${res.backfilledCount} jejak ditambahkan & ${res.removedSimulatedCount} log simulasi dibersihkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>
                Sinkronkan Jejak ({auditBackupGovernanceDigest.auditCoverageIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {auditBackupGovernanceDigest.crossModuleAnomalyIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealCrossModuleAnomalies({
                  centralAuditLogs,
                  anomalyReport,
                  onTriggerJobScan: onTriggerAnomalyScan,
                  actorName: currentAdminName || 'Auditor Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Pemindaian Lintas Modul selesai: ${res.dismissedSimFlagsCount} flag simulasi ditutup & ${res.escalatedCrossAlertsCount} pola dievaluasi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>
                Pindai Anomali ({auditBackupGovernanceDigest.crossModuleAnomalyIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {auditBackupGovernanceDigest.backupReadinessIssues.some((i) => i.canAutoFix) &&
            allApplicationData && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickHealBackupReadiness({
                    allData: allApplicationData,
                    actorName: currentAdminName || 'Admin Backup Beranda',
                  });
                  setStokSyncTick((t) => t + 1);
                  onShowToast?.(
                    `Snapshot JSON (${res.totalRecords} rekaman) berhasil diunduh: ${res.filename}.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <DatabaseBackup className="w-3.5 h-3.5" />
                <span>Unduh Snapshot JSON</span>
              </button>
            )}

          {auditBackupGovernanceDigest.storageSyncHealthIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickHealStorageAndSyncHealth({
                  anomalyReport,
                  changeLogs,
                  onUpdateChangeLogs,
                  actorName: currentAdminName || 'Auditor Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Cache & Cloud dioptimalkan: ${res.orphansRemovedCount} residu status & ${res.changeLogsTrimmedCount} log berlebih dirapikan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Optimalkan Cache ({auditBackupGovernanceDigest.storageSyncHealthIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('auditLog')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Audit Log Terpusat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenDownloadAllData) {
                onOpenDownloadAllData();
              } else {
                window.dispatchEvent(new CustomEvent('app-open-download-all-data'));
              }
            }}
            className="px-3.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Backup &amp; Pulihkan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Alur Kanban, Kegiatan vs Timeline & Laporan To-Do */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              kanbanTimelineReportDigest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
                : kanbanTimelineReportDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-900/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-900/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {kanbanTimelineReportDigest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <ListTodo className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Kendali Alur Kanban, Kegiatan vs Timeline &amp; Laporan To-Do
              </h3>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  kanbanTimelineReportDigest.healthScorePct >= 85
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : kanbanTimelineReportDigest.healthScorePct >= 65
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                Kesehatan {kanbanTimelineReportDigest.healthScorePct}%
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              <span>
                Kartu Kanban:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {kanbanTimelineReportDigest.pillar1IssueCount} isu
                </strong>
              </span>
              <span>
                Rekonsiliasi Timeline:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {kanbanTimelineReportDigest.pillar2IssueCount} deviasi
                </strong>
              </span>
              <span>
                Laporan To-Do:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {kanbanTimelineReportDigest.pillar3IssueCount} temuan
                </strong>
              </span>
              <span>
                Overdue Aktif:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {kanbanTimelineReportDigest.summaryMetrics.reportOverdueCount}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {kanbanTimelineReportDigest.kanbanIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKanbanCards({
                  projectTodos: todoTasks,
                  projects,
                  karyawanList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Kanban dirapikan: ${r.orphansRemoved} yatim, ${r.duplicatesMerged} duplikat, ${r.driftsAligned} drift, ${r.picsFilled} PIC.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Rapikan Kanban ({kanbanTimelineReportDigest.kanbanIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {kanbanTimelineReportDigest.timelineIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealTimelineReconciliation({
                  karyawanList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Timeline direkonsiliasi: ${r.realTimelinesSynced} realisasi, ${r.statusesAligned} status, ${r.picDivisiAligned} PIC/divisi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                Selaraskan Timeline ({kanbanTimelineReportDigest.timelineIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {kanbanTimelineReportDigest.reportIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealReportAccuracy({
                  projectTodos: todoTasks,
                  projects,
                  karyawanList,
                  onUpdateAllProjectTodos,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Laporan To-Do diperbarui: ${r.picsFilled} PIC & ${r.deadlinesDerived} tenggat Timeline dilengkapi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Lengkapi Laporan ({kanbanTimelineReportDigest.reportIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {kanbanTimelineReportDigest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealAllKanbanTimelineReport({
                  projectTodos: todoTasks,
                  projects,
                  karyawanList,
                  onUpdateAllProjectTodos,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sinkronisasi selesai: ${r.kanbanFixed} Kanban, ${r.timelineFixed} Timeline, ${r.reportFixed} Laporan dirapikan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkron Semua</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('calendarTodoList')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Kanban &amp; Kegiatan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('timelineProyekSapa')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Timeline &amp; Laporan</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STRIP: Kendali Terpadu Pipeline, Rincian & Timeline PM plus A-AJAK */}
      <div className="xl:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              pmPipelineAAjakDigest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
                : pmPipelineAAjakDigest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-900/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-900/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {pmPipelineAAjakDigest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Users className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Kendali Pipeline, Rincian &amp; Timeline PM plus Database A-AJAK
              </h3>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  pmPipelineAAjakDigest.healthScorePct >= 85
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : pmPipelineAAjakDigest.healthScorePct >= 65
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                Kesehatan {pmPipelineAAjakDigest.healthScorePct}%
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              <span>
                Pipeline/Rincian:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {pmPipelineAAjakDigest.pillar1IssueCount} isu
                </strong>
              </span>
              <span>
                Timeline PM:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {pmPipelineAAjakDigest.pillar2IssueCount} deviasi
                </strong>
              </span>
              <span>
                Relawan A-AJAK:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {pmPipelineAAjakDigest.pillar3IssueCount} temuan
                </strong>
              </span>
              <span>
                Aktif Live:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {pmPipelineAAjakDigest.summaryMetrics.activeVolunteers}/{pmPipelineAAjakDigest.summaryMetrics.totalVolunteers}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pmPipelineAAjakDigest.pipelineRincianIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPipelineRincian({
                  listPMItems,
                  identitasList,
                  onBulkSaveItems: onBulkSaveListPMItems,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Pipeline & Rincian dirapikan: ${r.stagesFixed} tahap, ${r.rowsRebuilt} rebuild, ${r.duplicatesMerged} duplikat, ${r.phonesFilled} nomor HP.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Rapikan Pipeline ({pmPipelineAAjakDigest.pipelineRincianIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {pmPipelineAAjakDigest.timelinePmIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealTimelinePM({
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Timeline PM diselaraskan: ${r.audiencesSynced} audiens & ${r.monthsNormalized} label bulan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                Selaraskan Timeline PM ({pmPipelineAAjakDigest.timelinePmIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {pmPipelineAAjakDigest.volunteerAAjakIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealVolunteerAAjak({
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Database A-AJAK dirapikan: ${r.kodesFixed} kode, ${r.kategorisFilled} kategori, ${r.stalesDeactivated} pasif, ${r.cvUrlsFixed} CV.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Rapikan A-AJAK ({pmPipelineAAjakDigest.volunteerAAjakIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {pmPipelineAAjakDigest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealAllPmPipelineAAjak({
                  listPMItems,
                  identitasList,
                  onBulkSaveItems: onBulkSaveListPMItems,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sinkronisasi selesai: ${r.pmFixed} Pipeline/Rincian, ${r.timelineFixed} Timeline PM, ${r.aajakFixed} A-AJAK.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkron Semua</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('pipelinePM')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Pipeline PM</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('timelinePM')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Timeline PM</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('listDatabaseAAjakAll')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Database A-AJAK</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* STRIP AKSI CEPAT: POS Kasir, Chat Auto, Form Stock In/Out & Konten Promosi */}
      <div className="xl:col-span-12 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              posChatStockPromoDigest.criticalCount > 0
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : posChatStockPromoDigest.totalIssueCount > 0
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {posChatStockPromoDigest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <ShoppingCart className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Kendali POS Kasir, Chat Auto, Form Stok &amp; Promosi
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  posChatStockPromoDigest.criticalCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : posChatStockPromoDigest.totalIssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {posChatStockPromoDigest.totalIssueCount === 0
                  ? 'AMAN'
                  : `${posChatStockPromoDigest.totalIssueCount} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              POS: {posChatStockPromoDigest.pillar1IssueCount} · Chat Auto:{' '}
              {posChatStockPromoDigest.pillar2IssueCount} · Form Stok:{' '}
              {posChatStockPromoDigest.pillar3IssueCount} · Promosi:{' '}
              {posChatStockPromoDigest.pillar4IssueCount}
              {posChatStockPromoDigest.criticalCount > 0
                ? ` · ${posChatStockPromoDigest.criticalCount} kritis`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {posChatStockPromoDigest.posKasirIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealPosKasir({
                  salurOrders,
                  viaList: viaSalurList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `POS Kasir dirapikan: preset ${r.presetSynced ? 'sinkron' : 'tetap'}, ${r.historyPruned} riwayat dibersihkan, ${r.stockBackfilled} log stok dibuat.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Rapikan POS ({posChatStockPromoDigest.posKasirIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {posChatStockPromoDigest.chatAutoIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealChatAuto({
                  viaList: viaSalurList,
                  syncToListPm: false,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Chat Auto dirapikan: ${r.datesNormalized} tanggal, ${r.backlogsCleared} antrean, ${r.viaIdsPruned} ID via, ${r.logsCleaned} log.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>
                Rapikan Chat ({posChatStockPromoDigest.chatAutoIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {posChatStockPromoDigest.kontenPromosiIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealKontenPromosi({
                  items: kontenPromosiList,
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  onUpdateItems: onUpdateKontenPromosiList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Konten Promosi dirapikan: ${r.timesNormalized} jam tayang, ${r.txCountsSynced} hitungan transaksi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>
                Rapikan Promosi ({posChatStockPromoDigest.kontenPromosiIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {posChatStockPromoDigest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealAllPosChatStockPromo({
                  salurOrders,
                  donasiOrders,
                  transaksiAjarList,
                  kontenPromosiList,
                  viaList: viaSalurList,
                  onUpdateKontenPromosiList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sinkronisasi selesai: ${r.posFixed} POS, ${r.chatFixed} Chat Auto, ${r.promoFixed} Promosi.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Perbaiki Semua</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('posKasirTransaksiSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>POS Kasir</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('formStockInOutSalur')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Form Stok</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('kontenPromosi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Promosi</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* STRIP AKSI CEPAT: COA, Jurnal Konsolidasi, Form Pengeluaran & Pelimpahan Jasa */}
      <div className="xl:col-span-12 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              financeMeritDigest.criticalCount > 0
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : financeMeritDigest.totalIssueCount > 0
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {financeMeritDigest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <Scale className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Kendali COA, Jurnal Konsolidasi, Pengeluaran &amp; Pelimpahan Jasa
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  financeMeritDigest.criticalCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : financeMeritDigest.totalIssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {financeMeritDigest.totalIssueCount === 0
                  ? 'AMAN'
                  : `${financeMeritDigest.totalIssueCount} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              COA: {financeMeritDigest.pillar1IssueCount} · Saldo Awal{' '}
              {financeMeritDigest.coaOpeningBalanceSummary.isBalanced
                ? 'Seimbang'
                : `Selisih Rp ${Math.abs(Math.round(financeMeritDigest.coaOpeningBalanceSummary.selisih)).toLocaleString('id-ID')}`}{' '}
              · Pengeluaran: {financeMeritDigest.pillar3IssueCount} (No. berikutnya #{financeMeritDigest.suggestedNextExpenseNo})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {financeMeritDigest.coaIssues.some((i) => i.canAutoFix) && onUpdateCoaList && coaList && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealCoa({
                  coaList,
                  onUpdateCoaList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `COA dirapikan: ${r.headerZeroed} saldo header dinolkan, ${r.dualSidedFixed} akun dua sisi dinormalkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Rapikan COA ({financeMeritDigest.coaIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {financeMeritDigest.autoFixableCount > 0 && onUpdateCoaList && coaList && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealAllFinanceMerit({
                  coaList,
                  onUpdateCoaList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Sinkronisasi selesai: ${r.coaFixed} COA dirapikan, ${r.ghostRegistered} akun didaftarkan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkron Semua</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('coa')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>COA</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('laporanKeuangan')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Jurnal</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('formPengeluaran')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Pengeluaran</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('reportNamaPelimpahanJasaDonasi')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Pelimpahan Jasa</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* STRIP AKSI CEPAT: Detail PM, Template PM & Group Funneling */}
      <div className="xl:col-span-12 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              detailTemplateFunnelDigest.criticalCount > 0
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : detailTemplateFunnelDigest.totalIssueCount > 0
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {detailTemplateFunnelDigest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <MessageSquareText className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Kendali Detail PM, Template PM &amp; Group Funneling
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  detailTemplateFunnelDigest.criticalCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : detailTemplateFunnelDigest.totalIssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {detailTemplateFunnelDigest.totalIssueCount === 0
                  ? 'AMAN'
                  : `${detailTemplateFunnelDigest.totalIssueCount} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Detail PM: {detailTemplateFunnelDigest.pillar1IssueCount} · Template PM:{' '}
              {detailTemplateFunnelDigest.pillar2IssueCount} · Group Funneling:{' '}
              {detailTemplateFunnelDigest.pillar3IssueCount} (Yatim:{' '}
              {detailTemplateFunnelDigest.orphanGroupIds.length} · Kosong:{' '}
              {detailTemplateFunnelDigest.emptyGroupIds.length})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {detailTemplateFunnelDigest.templatePmIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealTemplatePM({
                  templatePMList: _templatePMList,
                  onUpdateTemplatePMList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Template PM dirapikan: ${r.initialsAligned} inisial selaras, ${r.trimmedCount} nama dirapikan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>
                Rapikan Template ({detailTemplateFunnelDigest.templatePmIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {detailTemplateFunnelDigest.funnelingGroupIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealFunnelingGroups({
                  jenisGroupList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Group Funneling dirapikan: ${r.countsSynced} hitungan, ${r.orphanDeactivated} yatim dinonaktifkan, ${r.statusAligned} status selaras.`
                );
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                Rapikan Group ({detailTemplateFunnelDigest.funnelingGroupIssues.filter((i) => i.canAutoFix).length})
              </span>
            </button>
          )}

          {detailTemplateFunnelDigest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const r = executeOneClickHealAllDetailTemplateFunnel({
                  listPMItems,
                  salurOrders,
                  transaksiAjarList,
                  donasiOrders,
                  templatePMList: _templatePMList,
                  jenisGroupList,
                  onUpdateListPMItems: onUpdateListPMList,
                  onUpdateTemplatePMList,
                  actorName: currentAdminName || 'Admin Beranda',
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `Perbaikan selesai: ${r.detailFixed} Detail PM, ${r.templateFixed} Template PM, ${r.groupFixed} Group Funneling.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Perbaiki Semua</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('listPM')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>List PM</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('templatePM')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Template PM</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('listNamaGroupFunneling')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Group Funneling</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* STRIP AKSI CEPAT: Kategori Tentang FAQ */}
      <div className="xl:col-span-12 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              tentangFaqHygieneDigest.criticalCount > 0
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : tentangFaqHygieneDigest.totalIssueCount > 0
                ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {tentangFaqHygieneDigest.totalIssueCount === 0 ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <MessageSquareText className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                Kendali Kategori Tentang FAQ
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  tentangFaqHygieneDigest.criticalCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : tentangFaqHygieneDigest.totalIssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {tentangFaqHygieneDigest.totalIssueCount === 0
                  ? 'AMAN'
                  : `${tentangFaqHygieneDigest.totalIssueCount} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Duplikat: {tentangFaqHygieneDigest.duplicateIds.length} · Format:{' '}
              {tentangFaqHygieneDigest.casingDriftIds.length} · Keterangan &apos;-&apos;:{' '}
              {tentangFaqHygieneDigest.emptyKeteranganIds.length} · Belum dipakai:{' '}
              {tentangFaqHygieneDigest.unusedIds.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {tentangFaqHygieneDigest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickNormalizeTentangFaq({
                  items: tentangFaqList,
                  onBulkSaveItems: _onBulkSaveTentangFaqList,
                });
                setStokSyncTick((t) => t + 1);
                onShowToast?.(
                  `${res.normalizedCount} kategori Tentang FAQ berhasil dirapikan.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rapikan Format ({tentangFaqHygieneDigest.autoFixableCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateView('tentangListFaq')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Tentang FAQ</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('listFaq')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>List FAQ</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <ModalTagihanWhatsappPatron
        isOpen={isWhatsappModalOpen}
        onClose={() => {
          setIsWhatsappModalOpen(false);
          setWhatsappTargetPatrons([]);
        }}
        patrons={whatsappTargetPatrons}
        identitasList={identitasList}
        organisasiList={organisasiList}
        rekeningList={rekeningList}
        currentAdminName={currentAdminName}
        initialToneByPatronId={patronAutomationDigest.recommendedToneByPatronId}
        blacklistByPatronId={patronAutomationDigest.blacklistByPatronId}
        onRecordBilling={onRecordWhatsappBilling}
        onShowToast={onShowToast}
      />
    </section>
  );
};
