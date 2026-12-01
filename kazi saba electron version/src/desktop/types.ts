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
  saveWorkOrder(input: DesktopWorkOrderInput): Promise<{ id: string }>;
  actOnWorkOrder(input: DesktopWorkOrderActionInput): Promise<{ id: string }>;
  saveElutionJob(input: DesktopElutionInput): Promise<{ id: string }>;
  verifyElutionJob(input: DesktopElutionVerifyInput): Promise<{ id: string }>;
  saveProductionReport(input: DesktopProductionInput): Promise<{ id: string }>;
  saveSafetyInspection(input: DesktopSafetyInput): Promise<{ id: string }>;
  closeSafetyInspection(input: DesktopSafetyCloseInput): Promise<{ id: string }>;
  openWebsite(): Promise<void>;
  onStatus(listener: (status: DesktopStatusPayload) => void): () => void;
};
