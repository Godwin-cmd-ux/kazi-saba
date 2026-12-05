export type ConnectivityStatus = "online" | "offline" | "unauthenticated" | "unsupported";

export type SessionState = "signed-out" | "authenticated" | "offline-authenticated" | "expired";

/**
 * Authentication state shown to the desktop UI. Contains no email, token or
 * password; only what the online/offline indicator and offline page need.
 */
export type DesktopAuthSnapshot = {
  state: SessionState;
  fullName: string | null;
  roles: string[];
  permissions: string[];
  departmentCode: string | null;
  expiresAt: string | null;
  error: string | null;
};

export type DesktopSyncSnapshot = {
  phase: string;
  online: boolean;
  pending: number;
  pendingCreate: number;
  pendingUpdate: number;
  pendingDelete: number;
  conflicts: number;
  rejected: number;
  lastSyncedAt: string | null;
  lastSnapshotAt: string | null;
  lastError: string | null;
};

export type DesktopStatusPayload = {
  appVersion: string;
  platform: string;
  websiteUrl: string;
  dataDirectory: string;
  connectivity: ConnectivityStatus;
  auth: DesktopAuthSnapshot;
  sync: DesktopSyncSnapshot;
  database: {
    path: string;
    resources: number;
    snapshotAt: string | null;
  };
  serverTime: string;
};

/**
 * In-app update state. `available` is already resolved by the main process
 * (a newer version exists and the user has not postponed this one), so the
 * shell only renders; it never decides that an update exists.
 */
export type DesktopUpdatePhase =
  | "idle"
  | "checking"
  | "up-to-date"
  | "available"
  | "downloading"
  | "installing"
  | "error";

export type DesktopUpdatePayload = {
  currentVersion: string;
  latestVersion: string | null;
  notes: string | null;
  mandatory: boolean;
  available: boolean;
  deferred: boolean;
  phase: DesktopUpdatePhase;
  progress: number;
  downloadedBytes: number;
  totalBytes: number | null;
  error: string | null;
  checkedAt: string | null;
};

export type DesktopInfoPayload = {
  appVersion: string;
  platform: string;
  websiteUrl: string;
  apiBaseUrl: string;
  dataDirectory: string;
  protocolVersion: number;
  packaged: boolean;
};

export type DesktopRecordListArgs = {
  resource: string;
  limit?: number;
  offset?: number;
  where?: Record<string, string | number | boolean | null>;
  search?: string;
};

export type DesktopRecordGetArgs = {
  resource: string;
  id: string;
};

/** Company tax assessment and payment facts accepted from the tax screen. */
export type DesktopTaxCalculationInput = {
  taxType: "CIT" | "VAT" | "WHT" | "SDL";
  ruleKey: string;
  periodStart: string;
  periodEnd: string;
  notes?: string;
  inputs: Record<string, unknown>;
};

export type DesktopTaxAssessmentInput = {
  calculationId: string;
  assessedAmount: number;
  assessmentDate: string;
  assessmentReference: string;
  externalAssessmentConfirmed?: boolean;
};

export type DesktopTaxPaymentInput = {
  calculationId: string;
  paymentAmount: number;
  paymentDate: string;
  paymentReference: string;
  externalPaymentConfirmed?: boolean;
};

/** Payroll period fields accepted from the Finance payroll screen. */
export type DesktopPayrollGenerateInput = {
  year: number;
  month: number;
  notes?: string | null;
};

/** Salary advance fields accepted from the Finance salary-advance screen. */
export type DesktopSalaryAdvanceInput = {
  employeeId: string;
  amount: number;
  recoveryMonths: number;
  requestDate: string;
  purpose?: string | null;
};

export type DesktopSalaryAdvancePayInput = {
  advanceId: string;
  paidOn: string;
  paymentReference?: string | null;
};

/** Debtor account fields accepted from the Finance debt register. */
export type DesktopDebtorAccountInput = {
  type: "MINER" | "CUSTOMER" | "SUPPLIER" | "OTHER";
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
};

export type DesktopDebtorAccountUpdateInput = Omit<DesktopDebtorAccountInput, "type"> & {
  accountId: string;
};

export type DesktopDebtTransactionInput = {
  accountId: string;
  type: "ADVANCE" | "CHARGE" | "REPAYMENT" | "CREDIT";
  amount: number;
  transactionDate: string;
  reference?: string | null;
  notes?: string | null;
};

export type DesktopDebtTransactionUpdateInput = DesktopDebtTransactionInput & {
  transactionId: string;
};

/** Invoice fields accepted from the Finance sales form. */
export type DesktopSaleInput = {
  saleDate: string;
  customerName: string;
  customerPhone?: string | null;
  taxTreatment: "STANDARD" | "ZERO_RATED" | "EXEMPT" | "UNSPECIFIED";
  notes?: string | null;
  vatRate: number;
  lines: Array<{
    id: string;
    description: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    lineTotal: number;
    sortOrder: number;
  }>;
};

export type DesktopSalePaymentInput = {
  saleId: string;
  amount: number;
  paidAt: string;
  method: "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CHEQUE";
  reference?: string | null;
  notes?: string | null;
};

/** Office expense fields accepted from the Finance form. */
export type DesktopExpenseInput = {
  expenseDate: string;
  category:
    | "OFFICE"
    | "UTILITIES"
    | "TRANSPORT"
    | "FUEL"
    | "MAINTENANCE"
    | "TRAVEL"
    | "PROFESSIONAL"
    | "OTHER";
  payee: string;
  description: string;
  amount: number;
  supportingRef?: string | null;
  departmentId?: string | null;
};

export type DesktopClearanceDecisionInput = {
  id: string;
  decision: "CLEARED" | "REJECTED";
  note: string | null;
};

export type DesktopExpensePayInput = {
  id: string;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CHEQUE";
  paymentReference?: string | null;
  paidOn: string;
};

/** Daily production report fields accepted from the Engineering form. */
export type DesktopProductionInput = {
  reportDate: string;
  shift: "DAY" | "NIGHT";
  machineId?: string | null;
  tonsMilled: number;
  goldProduced: number;
  headGrade?: number | null;
  recoveryPct?: number | null;
  tailingsGrade?: number | null;
  notes?: string | null;
};

/** Safety inspection fields accepted from the Engineering form. */
export type DesktopSafetyInput = {
  inspectionDate: string;
  area: string;
  inspectionType: "ROUTINE" | "HAZARD" | "INCIDENT";
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  findings: string;
  correctiveAction?: string | null;
  machineId?: string | null;
};

export type DesktopSafetyCloseInput = {
  id: string;
  closeNote?: string | null;
};

/** Maintenance request fields accepted from the Engineering form. */
export type DesktopWorkOrderInput = {
  machineId: string;
  title: string;
  description: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
};

export type DesktopWorkOrderActionInput = {
  id: string;
  action: "approve" | "cancel" | "start" | "complete";
  resolution?: string;
  costTzs?: number | null;
  payee?: string | null;
};

/** Elution fields accepted from the Engineering form (offline-safe subset). */
export type DesktopElutionInput = {
  startedAt: string;
  endedAt: string;
  machineId: string;
  responsibleEmployeeId: string;
  customerName: string;
  customerContact?: string | null;
  estimatedProduct: number;
  notes?: string | null;
};

export type DesktopElutionVerifyInput = {
  id: string;
  actualVerifiedOutput: number;
  verificationNote?: string | null;
};

/** Machine fields accepted from the Engineering register (offline-safe subset). */
export type DesktopMachineInput = {
  code: string;
  name: string;
  category: "ELUTION_PLANT" | "CRUSHER" | "MILL" | "CONCENTRATOR" | "GENERATOR" | "VEHICLE" | "OTHER";
  status: "OPERATIONAL" | "UNDER_MAINTENANCE" | "OUT_OF_SERVICE" | "RETIRED";
  location?: string | null;
  commissionedAt?: string | null;
  notes?: string | null;
};

export type DesktopMachineStatusInput = {
  id: string;
  status: DesktopMachineInput["status"];
};

/** Chemical register fields accepted from the register form (offline-safe subset). */
export type DesktopChemicalInput = {
  code: string;
  name: string;
  casNumber?: string | null;
  hazardClass?: string | null;
  baseUnit: "KG" | "G" | "L" | "ML" | "UNIT";
  reorderLevel?: number | null;
  gclaRegistration?: string | null;
  gclaPermitExpiry?: string | null;
  sdsVersion?: string | null;
  defaultLocationId?: string | null;
  notes?: string | null;
};

/** One line of a chemical goods receipt, as entered on the receipt form. */
export type DesktopChemicalReceiptLineInput = {
  chemicalId: string;
  batchNumber: string;
  locationId: string;
  quantity: number;
  expiryDate?: string | null;
  sdsVersion?: string | null;
  unitCostTzs?: number | null;
};

/** Goods receipt fields accepted from the chemical receipt form. */
export type DesktopChemicalReceiptInput = {
  receivedDate: string;
  supplierName: string;
  deliveryNoteRef?: string | null;
  notes?: string | null;
  lines: DesktopChemicalReceiptLineInput[];
};

export type DesktopChemicalReceiptPostInput = {
  receiptId: string;
};

/** Stock adjustment fields accepted from the chemical adjustment form. */
export type DesktopChemicalAdjustmentInput = {
  adjustmentDate: string;
  batchId: string;
  type: "POSITIVE" | "NEGATIVE";
  quantity: number;
  reason: string;
};

export type DesktopChemicalAdjustmentDecisionInput = {
  id: string;
  decision: "approve" | "reject";
  note?: string | null;
};

/** Chemical issue lines and the request fields from the issue form. */
export type DesktopChemicalIssueLineInput = {
  batchId: string;
  quantity: number;
};

export type DesktopChemicalIssueInput = {
  issueDate: string;
  requestedFor: string;
  purpose?: string | null;
  notes?: string | null;
  lines: DesktopChemicalIssueLineInput[];
};

export type DesktopChemicalIssueDecisionInput = {
  id: string;
  decision: "approve" | "reject";
  note?: string | null;
};

/** Chemical sale fields accepted from the sale form. */
export type DesktopChemicalSaleInput = {
  saleDate: string;
  customerName: string;
  customerContact?: string | null;
  batchId: string;
  quantity: number;
  unitPriceTzs: number;
  notes?: string | null;
};

/** Supplier fields accepted from the Procurement register form. */
export type DesktopSupplierInput = {
  name: string;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  tin?: string | null;
  address?: string | null;
  category?: string | null;
  notes?: string | null;
  isActive: boolean;
};

/** Requisition lines and the request fields from the requisition form. */
export type DesktopRequisitionLineInput = {
  description: string;
  quantity: number;
  unit?: string | null;
  unitPrice: number;
};

export type DesktopRequisitionInput = {
  requestDate: string;
  neededBy?: string | null;
  departmentId?: string | null;
  purpose: string;
  justification?: string | null;
  priority: "NORMAL" | "URGENT";
  notes?: string | null;
  lines: DesktopRequisitionLineInput[];
};

export type DesktopRequisitionDecisionInput = {
  id: string;
  decision: "approve" | "reject";
  note?: string | null;
};

/** The RFQ issued for an approved requisition. */
export type DesktopRfqInput = {
  requisitionId: string;
  deadline?: string | null;
  notes?: string | null;
};

/** One supplier's quotation, with a price for every requested line. */
export type DesktopQuotationLineInput = {
  description: string;
  quantity: number;
  unitPrice: number;
};

export type DesktopQuotationInput = {
  rfqId: string;
  supplierId: string;
  receivedAt?: string | null;
  notes?: string | null;
  lines: DesktopQuotationLineInput[];
};

/** The evaluation step: the selected quotation becomes a purchase order. */
export type DesktopAwardInput = {
  rfqId: string;
  quotationId: string;
  expectedDate?: string | null;
  notes?: string | null;
};

/** The quantities actually received against an approved purchase order. */
export type DesktopGoodsReceiptLineInput = {
  poLineId: string;
  quantity: number;
};

export type DesktopGoodsReceiptInput = {
  poId: string;
  receivedAt?: string | null;
  deliveryNoteRef?: string | null;
  notes?: string | null;
  lines: DesktopGoodsReceiptLineInput[];
};

export type DesktopGoodsReceiptPostInput = {
  id: string;
  inspectionNote?: string | null;
};

/** A supplier's invoice against an approved, cleared purchase order. */
export type DesktopSupplierInvoiceInput = {
  poId: string;
  invoiceNumber: string;
  invoiceDate?: string | null;
  amount: number;
  notes?: string | null;
};

export type DesktopSupplierInvoicePayInput = {
  id: string;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CHEQUE";
  paymentReference?: string | null;
};

/** A seller registered for the gold-dealing due-diligence file. */
export type DesktopKycInput = {
  legalName: string;
  sellerType: "INDIVIDUAL" | "COMPANY";
  idType: "NIDA" | "PASSPORT" | "DRIVER_LICENCE" | "TIN" | "LICENCE";
  idNumber: string;
  phone: string;
  email: string | null;
  address: string;
  beneficialOwner: string | null;
  licenceRef: string | null;
  sourceNotes: string | null;
  riskRating: "LOW" | "MEDIUM" | "HIGH";
  pepStatus: boolean;
  sanctionsChecked: boolean;
  notes: string | null;
};

export type DesktopKycDecisionInput = {
  id: string;
  decision: "verify" | "reject";
  note: string | null;
};

/** Fine gold bought from a verified seller; the payable goes to clearance. */
export type DesktopGoldPurchaseInput = {
  purchaseDate: string;
  kycId: string;
  grossWeight: number;
  purity: number;
  unitPriceTzs: number;
  deductions: number;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CHEQUE";
  paymentReference: string | null;
  notes: string | null;
};

export type DesktopPurchaseCustodyInput = {
  purchaseId: string;
  locationId: string;
  custodyNote: string | null;
};

export type DesktopGoldTransferInput = {
  transferDate: string;
  fromLocationId: string;
  toLocationId: string;
  grossWeight: number;
  purity: number;
  notes: string | null;
};

export type DesktopTransferReceiveInput = {
  id: string;
  receiveNote: string | null;
};

export type DesktopGoldSaleInput = {
  saleDate: string;
  buyerName: string;
  buyerContact: string | null;
  locationId: string;
  grossWeight: number;
  purity: number;
  unitPriceTzs: number;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CHEQUE";
  paymentReference: string | null;
  notes: string | null;
};

/** Employee fields accepted from the Management form (offline-safe subset). */
export type DesktopEmployeeInput = {
  id?: string;
  fullName: string;
  phone: string;
  email?: string | null;
  dateOfBirth?: string | null;
  nidaNumber?: string | null;
  fromField?: string | null;
  relativeName?: string | null;
  relativePhone?: string | null;
  sponsor1Name?: string | null;
  sponsor1Phone?: string | null;
  sponsor2Name?: string | null;
  sponsor2Phone?: string | null;
  departmentId: string;
  positionId?: string | null;
  supervisorId?: string | null;
  category: "PERMANENT" | "FIXED_TERM" | "PROBATION";
  salaryGrade?: string | null;
  basicSalaryTzs?: number | null;
  bankName?: string | null;
  bankAccount?: string | null;
  hiredAt: string;
  notes?: string | null;
};

export type DesktopArchiveEmployeeInput = {
  id: string;
  reason: string;
};

/** Casual worker registration fields accepted from the Management form. */
export type DesktopCasualWorkerInput = {
  fullName: string;
  phone: string;
  fromField?: string | null;
  relativeContacts?: string | null;
  departmentId: string;
  dailyRate: number;
  startDate: string;
  notes?: string | null;
};

export type DesktopCasualAssignmentInput = {
  workerId: string;
  workDate: string;
  description: string;
  days: number;
};

export type DesktopContractInput = {
  employeeId: string;
  startDate: string;
  endDate?: string | null;
  notes?: string | null;
  /** Set when renewing from an existing contract page. */
  previousContractId?: string | null;
};

/** External party contract fields accepted from the Management form. */
export type DesktopExternalContractInput = {
  id?: string;
  title: string;
  reference: string;
  externalParty: string;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  category: string;
  contractType?: string | null;
  description?: string | null;
  startDate: string;
  endDate?: string | null;
  valueTzs?: number | null;
  terms?: string | null;
};

export type DesktopExternalContractStatusInput = {
  id: string;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "TERMINATED";
};

export type DesktopExternalContractArchiveInput = {
  id: string;
  reason: string;
};

/** Leave request recorded from the Management (or self-service) form. */
export type DesktopLeaveRequestInput = {
  mode: "self" | "management";
  employeeId: string;
  type: string;
  startDate: string;
  endDate: string;
  reason?: string | null;
};

export type DesktopLeaveDecisionInput = {
  id: string;
  decision: "approve" | "reject";
  note?: string | null;
};

/** Daily performance report draft/submission fields. */
export type DesktopPerformanceReportInput = {
  reportId?: string | null;
  employeeId: string;
  departmentId: string;
  reportDate: string;
  workCompleted: string;
  activities?: string | null;
  achievements?: string | null;
  challenges?: string | null;
  intent: "draft" | "submit";
};

export type DesktopPerformanceReviewInput = {
  id: string;
  decision: "review" | "return";
  comment?: string | null;
};

/** Role membership and role permissions for the administration screens. */
export type DesktopSystemMembershipPayload = {
  userRoles: Array<{ userId: string; roleId: string }>;
  rolePermissions: Array<{ roleId: string; permissionId: string }>;
};

/** Account details the desktop may change; passwords stay on the website. */
export type DesktopSystemUserInput = {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  employeeNumber?: string | null;
  status: "ACTIVE" | "INVITED" | "SUSPENDED";
  roleIds: string[];
};

/** A role profile and its permission selection. */
export type DesktopSystemRoleInput = {
  id?: string;
  key?: string;
  name: string;
  nameSw: string;
  description?: string | null;
  permissionIds: string[];
};

/**
 * One offline change the cloud refused or that conflicts with a newer cloud
 * version. The review dialog shows the server's message and lets the user
 * retry, correct the payload or drop the change.
 */
export type DesktopSyncIssue = {
  id: string;
  kind: "conflict" | "rejected";
  resource: string;
  recordId: string;
  operation: "CREATE" | "UPDATE" | "DELETE";
  message: string;
  payload: Record<string, unknown> | null;
  serverVersion: string | null;
  updatedAt: string;
};

export type DesktopSyncIssueDecision = {
  id: string;
  kind: "conflict" | "rejected";
  action: "retry" | "discard";
};

export type DesktopSyncReportPayload = {
  skipped: boolean;
  uploaded: number;
  failed: number;
  conflicts: number;
  rejected: number;
  snapshotRows: number | null;
  phase: string;
  error?: string;
};

/** Minimal, typed surface exposed to the website page through the preload. */
export type KazisabaDesktopApi = {
  isDesktopClient: true;
  platform: string;
  getInfo(): Promise<DesktopInfoPayload>;
  getStatus(): Promise<DesktopStatusPayload>;
  syncNow(): Promise<DesktopSyncReportPayload>;
  refreshSnapshot(): Promise<{ rows: number }>;
  listSyncIssues(): Promise<DesktopSyncIssue[]>;
  resolveSyncIssue(input: DesktopSyncIssueDecision): Promise<{ resolved: boolean }>;
  reviseSyncIssue(input: { id: string; payload: Record<string, unknown> }): Promise<{ revised: boolean }>;
  listRecords(args: DesktopRecordListArgs): Promise<Record<string, unknown>[]>;
  getRecord(args: DesktopRecordGetArgs): Promise<Record<string, unknown> | null>;
  countRecords(args: DesktopRecordListArgs): Promise<number>;
  saveEmployee(input: DesktopEmployeeInput): Promise<{ id: string }>;
  archiveEmployee(input: DesktopArchiveEmployeeInput): Promise<{ id: string }>;
  saveCasualWorker(input: DesktopCasualWorkerInput): Promise<{ id: string }>;
  addCasualAssignment(input: DesktopCasualAssignmentInput): Promise<{ id: string }>;
  markCasualWorkerInactive(input: { id: string }): Promise<{ id: string }>;
  saveContract(input: DesktopContractInput): Promise<{ id: string }>;
  saveExternalContract(input: DesktopExternalContractInput): Promise<{ id: string }>;
  setExternalContractStatus(input: DesktopExternalContractStatusInput): Promise<{ id: string }>;
  archiveExternalContract(input: DesktopExternalContractArchiveInput): Promise<{ id: string }>;
  saveLeaveRequest(input: DesktopLeaveRequestInput): Promise<{ id: string }>;
  decideLeaveRequest(input: DesktopLeaveDecisionInput): Promise<{ id: string }>;
  savePerformanceReport(input: DesktopPerformanceReportInput): Promise<{ id: string }>;
  reviewPerformanceReport(input: DesktopPerformanceReviewInput): Promise<{ id: string }>;
  saveMachine(input: DesktopMachineInput): Promise<{ id: string }>;
  setMachineStatus(input: DesktopMachineStatusInput): Promise<{ id: string }>;
  saveChemical(input: DesktopChemicalInput): Promise<{ id: string }>;
  saveChemicalReceipt(input: DesktopChemicalReceiptInput): Promise<{ id: string }>;
  postChemicalReceipt(input: DesktopChemicalReceiptPostInput): Promise<{ id: string }>;
  saveChemicalAdjustment(input: DesktopChemicalAdjustmentInput): Promise<{ id: string }>;
  decideChemicalAdjustment(input: DesktopChemicalAdjustmentDecisionInput): Promise<{ id: string }>;
  saveChemicalIssue(input: DesktopChemicalIssueInput): Promise<{ id: string }>;
  decideChemicalIssue(input: DesktopChemicalIssueDecisionInput): Promise<{ id: string }>;
  saveChemicalSale(input: DesktopChemicalSaleInput): Promise<{ id: string }>;
  saveSupplier(input: DesktopSupplierInput): Promise<{ id: string }>;
  saveRequisition(input: DesktopRequisitionInput): Promise<{ id: string }>;
  decideRequisition(input: DesktopRequisitionDecisionInput): Promise<{ id: string }>;
  saveRfq(input: DesktopRfqInput): Promise<{ id: string }>;
  saveQuotation(input: DesktopQuotationInput): Promise<{ id: string }>;
  awardQuotation(input: DesktopAwardInput): Promise<{ id: string }>;
  saveGoodsReceipt(input: DesktopGoodsReceiptInput): Promise<{ id: string }>;
  postGoodsReceipt(input: DesktopGoodsReceiptPostInput): Promise<{ id: string }>;
  saveSupplierInvoice(input: DesktopSupplierInvoiceInput): Promise<{ id: string }>;
  paySupplierInvoice(input: DesktopSupplierInvoicePayInput): Promise<{ id: string }>;
  saveKyc(input: DesktopKycInput): Promise<{ id: string }>;
  decideKyc(input: DesktopKycDecisionInput): Promise<{ id: string }>;
  saveGoldPurchase(input: DesktopGoldPurchaseInput): Promise<{ id: string }>;
  receiveGoldPurchase(input: DesktopPurchaseCustodyInput): Promise<{ id: string }>;
  saveGoldTransfer(input: DesktopGoldTransferInput): Promise<{ id: string }>;
  receiveGoldTransfer(input: DesktopTransferReceiveInput): Promise<{ id: string }>;
  saveGoldSale(input: DesktopGoldSaleInput): Promise<{ id: string }>;
  saveWorkOrder(input: DesktopWorkOrderInput): Promise<{ id: string }>;
  actOnWorkOrder(input: DesktopWorkOrderActionInput): Promise<{ id: string }>;
  saveElutionJob(input: DesktopElutionInput): Promise<{ id: string }>;
  verifyElutionJob(input: DesktopElutionVerifyInput): Promise<{ id: string }>;
  saveProductionReport(input: DesktopProductionInput): Promise<{ id: string }>;
  saveSafetyInspection(input: DesktopSafetyInput): Promise<{ id: string }>;
  closeSafetyInspection(input: DesktopSafetyCloseInput): Promise<{ id: string }>;
  saveExpense(input: DesktopExpenseInput): Promise<{ id: string }>;
  payExpense(input: DesktopExpensePayInput): Promise<{ id: string }>;
  decideClearance(input: DesktopClearanceDecisionInput): Promise<{ id: string }>;
  saveSale(input: DesktopSaleInput): Promise<{ id: string }>;
  saveSalePayment(input: DesktopSalePaymentInput): Promise<{ id: string }>;
  saveDebtorAccount(input: DesktopDebtorAccountInput): Promise<{ id: string }>;
  updateDebtorAccount(input: DesktopDebtorAccountUpdateInput): Promise<{ id: string }>;
  deleteDebtorAccount(input: { accountId: string }): Promise<{ id: string }>;
  saveDebtTransaction(input: DesktopDebtTransactionInput): Promise<{ id: string }>;
  updateDebtTransaction(input: DesktopDebtTransactionUpdateInput): Promise<{ id: string }>;
  deleteDebtTransaction(input: { transactionId: string }): Promise<{ id: string }>;
  saveSalaryAdvance(input: DesktopSalaryAdvanceInput): Promise<{ id: string }>;
  paySalaryAdvance(input: DesktopSalaryAdvancePayInput): Promise<{ id: string }>;
  generatePayrollRun(input: DesktopPayrollGenerateInput): Promise<{ id: string }>;
  recalculatePayrollRun(input: { runId: string }): Promise<{ id: string }>;
  submitPayrollRun(input: { runId: string }): Promise<{ id: string }>;
  postPayrollRun(input: { runId: string }): Promise<{ id: string }>;
  createCompanyTaxCalculation(input: DesktopTaxCalculationInput): Promise<{ id: string }>;
  recordTaxAssessment(input: DesktopTaxAssessmentInput): Promise<{ id: string }>;
  recordTaxPayment(input: DesktopTaxPaymentInput): Promise<{ id: string }>;
  listSystemMembership(): Promise<DesktopSystemMembershipPayload>;
  saveSystemUser(input: DesktopSystemUserInput): Promise<{ id: string }>;
  saveSystemRole(input: DesktopSystemRoleInput): Promise<{ id: string }>;
  deleteSystemRole(input: { id: string }): Promise<{ id: string }>;
  openWebsite(): Promise<void>;
  getUpdate(): Promise<DesktopUpdatePayload>;
  checkForUpdate(): Promise<DesktopUpdatePayload>;
  applyUpdate(): Promise<DesktopUpdatePayload>;
  deferUpdate(): Promise<DesktopUpdatePayload>;
  onUpdate(listener: (update: DesktopUpdatePayload) => void): () => void;
  onStatus(listener: (status: DesktopStatusPayload) => void): () => void;
};
