/**
 * Minimal typing for the secure bridge injected only by the KAZISABA Electron
 * preload. On the normal website `window.kazisabaDesktop` is absent, so every
 * offline code path is disabled automatically.
 */
export type DesktopBridge = {
  isDesktopClient: true;
  getStatus(): Promise<{
    connectivity: "online" | "offline" | "unauthenticated" | "unsupported";
    auth: { state: string; fullName: string | null };
    sync: { pending: number };
  }>;
  listRecords(args: {
    resource: string;
    limit?: number;
    offset?: number;
    where?: Record<string, string | number | boolean | null>;
    search?: string;
  }): Promise<Record<string, unknown>[]>;
  getRecord(args: { resource: string; id: string }): Promise<Record<string, unknown> | null>;
  countRecords(args: {
    resource: string;
    where?: Record<string, string | number | boolean | null>;
    search?: string;
  }): Promise<number>;
  saveEmployee(input: Record<string, unknown>): Promise<{ id: string }>;
  archiveEmployee(input: { id: string; reason: string }): Promise<{ id: string }>;
  saveCasualWorker(input: Record<string, unknown>): Promise<{ id: string }>;
  addCasualAssignment(input: Record<string, unknown>): Promise<{ id: string }>;
  markCasualWorkerInactive(input: { id: string }): Promise<{ id: string }>;
  saveContract(input: Record<string, unknown>): Promise<{ id: string }>;
  saveExternalContract(input: Record<string, unknown>): Promise<{ id: string }>;
  setExternalContractStatus(input: { id: string; status: string }): Promise<{ id: string }>;
  archiveExternalContract(input: { id: string; reason: string }): Promise<{ id: string }>;
  saveLeaveRequest(input: Record<string, unknown>): Promise<{ id: string }>;
  decideLeaveRequest(input: {
    id: string;
    decision: "approve" | "reject";
    note?: string | null;
  }): Promise<{ id: string }>;
  savePerformanceReport(input: Record<string, unknown>): Promise<{ id: string }>;
  reviewPerformanceReport(input: {
    id: string;
    decision: "review" | "return";
    comment?: string | null;
  }): Promise<{ id: string }>;
  saveMachine(input: Record<string, unknown>): Promise<{ id: string }>;
  setMachineStatus(input: { id: string; status: string }): Promise<{ id: string }>;
  saveChemical(input: Record<string, unknown>): Promise<{ id: string }>;
  saveChemicalReceipt(input: Record<string, unknown>): Promise<{ id: string }>;
  postChemicalReceipt(input: { receiptId: string }): Promise<{ id: string }>;
  saveChemicalAdjustment(input: Record<string, unknown>): Promise<{ id: string }>;
  decideChemicalAdjustment(input: {
    id: string;
    decision: "approve" | "reject";
    note?: string | null;
  }): Promise<{ id: string }>;
  saveChemicalIssue(input: Record<string, unknown>): Promise<{ id: string }>;
  decideChemicalIssue(input: {
    id: string;
    decision: "approve" | "reject";
    note?: string | null;
  }): Promise<{ id: string }>;
  saveChemicalSale(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSupplier(input: Record<string, unknown>): Promise<{ id: string }>;
  saveRequisition(input: Record<string, unknown>): Promise<{ id: string }>;
  decideRequisition(input: {
    id: string;
    decision: "approve" | "reject";
    note?: string | null;
  }): Promise<{ id: string }>;
  saveRfq(input: Record<string, unknown>): Promise<{ id: string }>;
  saveQuotation(input: Record<string, unknown>): Promise<{ id: string }>;
  awardQuotation(input: Record<string, unknown>): Promise<{ id: string }>;
  saveGoodsReceipt(input: Record<string, unknown>): Promise<{ id: string }>;
  postGoodsReceipt(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSupplierInvoice(input: Record<string, unknown>): Promise<{ id: string }>;
  paySupplierInvoice(input: Record<string, unknown>): Promise<{ id: string }>;
  saveKyc(input: Record<string, unknown>): Promise<{ id: string }>;
  decideKyc(input: {
    id: string;
    decision: "verify" | "reject";
    note?: string | null;
  }): Promise<{ id: string }>;
  saveGoldPurchase(input: Record<string, unknown>): Promise<{ id: string }>;
  receiveGoldPurchase(input: Record<string, unknown>): Promise<{ id: string }>;
  saveGoldTransfer(input: Record<string, unknown>): Promise<{ id: string }>;
  receiveGoldTransfer(input: Record<string, unknown>): Promise<{ id: string }>;
  saveGoldSale(input: Record<string, unknown>): Promise<{ id: string }>;
  saveWorkOrder(input: Record<string, unknown>): Promise<{ id: string }>;
  actOnWorkOrder(input: Record<string, unknown>): Promise<{ id: string }>;
  saveElutionJob(input: Record<string, unknown>): Promise<{ id: string }>;
  verifyElutionJob(input: Record<string, unknown>): Promise<{ id: string }>;
  saveProductionReport(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSafetyInspection(input: Record<string, unknown>): Promise<{ id: string }>;
  closeSafetyInspection(input: { id: string; closeNote?: string | null }): Promise<{ id: string }>;
  saveExpense(input: Record<string, unknown>): Promise<{ id: string }>;
  payExpense(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSale(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSalePayment(input: Record<string, unknown>): Promise<{ id: string }>;
  saveDebtorAccount(input: Record<string, unknown>): Promise<{ id: string }>;
  updateDebtorAccount(input: Record<string, unknown>): Promise<{ id: string }>;
  deleteDebtorAccount(input: { accountId: string }): Promise<{ id: string }>;
  saveDebtTransaction(input: Record<string, unknown>): Promise<{ id: string }>;
  updateDebtTransaction(input: Record<string, unknown>): Promise<{ id: string }>;
  deleteDebtTransaction(input: { transactionId: string }): Promise<{ id: string }>;
  saveSalaryAdvance(input: Record<string, unknown>): Promise<{ id: string }>;
  paySalaryAdvance(input: Record<string, unknown>): Promise<{ id: string }>;
  generatePayrollRun(input: Record<string, unknown>): Promise<{ id: string }>;
  recalculatePayrollRun(input: { runId: string }): Promise<{ id: string }>;
  submitPayrollRun(input: { runId: string }): Promise<{ id: string }>;
  postPayrollRun(input: { runId: string }): Promise<{ id: string }>;
  /**
   * Values a company-tax estimate from the mirrored rules and profile, stores it
   * in the local mirror and queues it for the server. Absent on clients built
   * before the offline estimate existed, so callers must check for it.
   */
  createCompanyTaxCalculation?(input: Record<string, unknown>): Promise<{ id: string }>;
  recordTaxAssessment(input: Record<string, unknown>): Promise<{ id: string }>;
  recordTaxPayment(input: Record<string, unknown>): Promise<{ id: string }>;
  decideClearance(input: {
    id: string;
    decision: "CLEARED" | "REJECTED";
    note?: string | null;
  }): Promise<{ id: string }>;
  listSystemMembership(): Promise<{
    userRoles: Array<{ userId: string; roleId: string }>;
    rolePermissions: Array<{ roleId: string; permissionId: string }>;
  }>;
  saveSystemUser(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSystemRole(input: Record<string, unknown>): Promise<{ id: string }>;
  deleteSystemRole(input: { id: string }): Promise<{ id: string }>;
  syncNow(): Promise<unknown>;
  onStatus(listener: (status: unknown) => void): () => void;
};

declare global {
  interface Window {
    kazisabaDesktop?: DesktopBridge;
  }
}

export function desktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = window.kazisabaDesktop;
  return bridge && bridge.isDesktopClient ? bridge : null;
}

export function isDesktopClient(): boolean {
  return desktopBridge() !== null;
}

/**
 * Whether the desktop client currently has no working connection. Offline, a
 * client-side navigation would ask the server for a page it cannot deliver, so
 * forms confirm the save in place instead of redirecting.
 */
export async function desktopIsOffline(): Promise<boolean> {
  const bridge = desktopBridge();
  if (!bridge) return false;
  try {
    const { connectivity } = await bridge.getStatus();
    return connectivity === "offline";
  } catch {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }
}
