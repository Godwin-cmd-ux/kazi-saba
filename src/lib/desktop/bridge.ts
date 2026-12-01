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
  saveWorkOrder(input: Record<string, unknown>): Promise<{ id: string }>;
  actOnWorkOrder(input: Record<string, unknown>): Promise<{ id: string }>;
  saveElutionJob(input: Record<string, unknown>): Promise<{ id: string }>;
  verifyElutionJob(input: Record<string, unknown>): Promise<{ id: string }>;
  saveProductionReport(input: Record<string, unknown>): Promise<{ id: string }>;
  saveSafetyInspection(input: Record<string, unknown>): Promise<{ id: string }>;
  closeSafetyInspection(input: { id: string; closeNote?: string | null }): Promise<{ id: string }>;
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
