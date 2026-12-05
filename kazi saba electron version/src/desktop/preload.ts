import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type {
  DesktopInfoPayload,
  DesktopRecordGetArgs,
  DesktopRecordListArgs,
  DesktopStatusPayload,
  DesktopSyncIssue,
  DesktopSyncReportPayload,
  DesktopSystemMembershipPayload,
  DesktopUpdatePayload,
  KazisabaDesktopApi,
} from "./types.js";
import { listAllPages, MAX_PAGE_SIZE } from "./list-paging.js";
import {
  closeSyncModal,
  closedModalState,
  connectivityLabel,
  indicatorTone,
  progressPercent,
  reduceSyncModal,
  syncDescription,
  syncHeadline,
  type SyncModalState,
} from "./ui-state.js";

/**
 * Desktop-only UI injected into the existing website.
 *
 * The website itself contains none of this: the script only exists inside the
 * Electron preload, renders into a closed shadow root (no CSS leakage either
 * way), and never changes the page layout. The ordinary website is unaffected.
 */

const HOST_ID = "kazisaba-desktop-shell";
const STYLE = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.indicator {
  position: fixed; right: 18px; bottom: 18px;
  display: inline-flex; align-items: center; gap: 8px;
  margin: 0; padding: 7px 12px 7px 10px;
  border-radius: 999px; border: 1px solid #E5E8ED;
  background: rgba(255, 255, 255, 0.97);
  box-shadow: 0 4px 6px -2px rgba(16, 24, 40, 0.06), 0 12px 16px -4px rgba(16, 24, 40, 0.12);
  font: 600 12px/18px Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #253041; pointer-events: auto; cursor: pointer;
  user-select: none; -webkit-user-select: none;
  transition: opacity 160ms ease, transform 160ms ease;
  z-index: 2147483000;
}
.indicator:hover { opacity: 0.94; }
.indicator:active { transform: scale(0.98); }
.indicator:focus-visible { outline: 2px solid #DC7824; outline-offset: 2px; }
.dot { position: relative; flex: none; width: 10px; height: 10px; border-radius: 999px; }
.dot::after {
  content: ""; position: absolute; inset: -4px; border-radius: 999px;
  animation: ks-pulse 2.2s ease-in-out infinite;
}
.online .dot { background: #198754; animation: ks-glow-green 2.4s ease-out infinite; }
.online .dot::after { background: rgba(25, 135, 84, 0.35); }
.offline .dot { background: #DC3545; animation: ks-glow-red 2s ease-out infinite; }
.offline .dot::after { background: rgba(220, 53, 69, 0.4); }
.label { white-space: nowrap; }
.badge {
  padding-left: 8px; margin-left: 2px; border-left: 1px solid #E5E8ED;
  color: #748091; font-weight: 600; white-space: nowrap;
}
.badge[hidden] { display: none; }
@keyframes ks-glow-green {
  0% { box-shadow: 0 0 0 0 rgba(25, 135, 84, 0.55); }
  70% { box-shadow: 0 0 0 7px rgba(25, 135, 84, 0); }
  100% { box-shadow: 0 0 0 0 rgba(25, 135, 84, 0); }
}
@keyframes ks-glow-red {
  0% { box-shadow: 0 0 0 0 rgba(220, 53, 69, 0.5); }
  70% { box-shadow: 0 0 0 7px rgba(220, 53, 69, 0); }
  100% { box-shadow: 0 0 0 0 rgba(220, 53, 69, 0); }
}
@keyframes ks-pulse {
  0%, 100% { transform: scale(1); opacity: 0.12; }
  50% { transform: scale(1.7); opacity: 0.3; }
}
.backdrop {
  position: fixed; inset: 0; z-index: 2147483001;
  display: flex; align-items: center; justify-content: center; padding: 24px;
  background: rgba(27, 40, 54, 0.52);
  font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #253041; pointer-events: auto;
}
.backdrop[hidden] { display: none; }
.card {
  position: relative; width: min(440px, 100%);
  background: #FFFFFF; border: 1px solid #E5E8ED; border-radius: 12px;
  box-shadow: 0 4px 6px -2px rgba(16, 24, 40, 0.04), 0 12px 16px -4px rgba(16, 24, 40, 0.08);
  padding: 22px 22px 20px;
}
.card h2 { margin: 0 0 6px; font-size: 18px; line-height: 24px; font-weight: 700; letter-spacing: -0.01em; }
.card p { margin: 0; font-size: 13.5px; line-height: 20px; color: #748091; }
.progress {
  height: 8px; margin: 16px 0 8px; border-radius: 999px;
  background: #E5E8ED; overflow: hidden;
}
.progress > span {
  display: block; height: 100%; width: 0%;
  background: #DC7824; border-radius: 999px;
  transition: width 300ms ease;
}
.progress-label { display: flex; justify-content: space-between; font-size: 11px; color: #748091; font-weight: 600; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 16px 0 10px; }
.stat { background: #F5F6F8; border-radius: 8px; padding: 10px 12px; }
.stat b { display: block; font-size: 18px; line-height: 24px; font-weight: 700; }
.stat span { display: block; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #748091; font-weight: 600; }
.breakdown { margin: 0 0 12px; font-size: 12px; line-height: 18px; color: #748091; }
.error {
  margin: 0 0 12px; padding: 9px 11px; border-radius: 8px;
  background: #FDF2F3; border: 1px solid #F5C2C7; color: #842029;
  font-size: 12.5px; line-height: 18px;
}
.error[hidden] { display: none; }
.actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px; }
.actions button { display: none; }
.actions button.visible { display: inline-flex; }
.actions button {
  align-items: center; justify-content: center; min-height: 36px;
  padding: 8px 14px; border-radius: 8px; cursor: pointer;
  font: 600 13px/18px Inter, system-ui, sans-serif;
}
.primary { background: #26374A; border: 1px solid #26374A; color: #FFFFFF; }
.primary:hover { background: #1B2836; }
.ghost { background: #FFFFFF; border: 1px solid #E5E8ED; color: #253041; }
.ghost:hover { background: #F5F6F8; }
.close-x {
  position: absolute; top: 9px; right: 9px; width: 28px; height: 28px;
  display: none; align-items: center; justify-content: center;
  padding: 0; border: 0; border-radius: 8px; background: transparent;
  color: #748091; font: 600 16px/1 Inter, sans-serif; cursor: pointer;
}
.close-x.visible { display: inline-flex; }
.close-x:hover { background: #F5F6F8; color: #253041; }
.review-card { width: min(560px, 100%); }
.review-summary { margin: 8px 0 0; }
.review-list {
  display: flex; flex-direction: column; gap: 10px;
  max-height: 48vh; overflow: auto; margin: 14px 0 4px;
}
.review-empty { padding: 18px 0 10px; text-align: center; font-size: 13px; color: #748091; }
.issue {
  border: 1px solid #E5E8ED; border-radius: 10px;
  background: #FBFBFC; padding: 11px 12px;
}
.issue-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.issue-title { font: 700 13px/18px Inter, system-ui, sans-serif; color: #253041; }
.tag {
  flex: none; padding: 2px 7px; border-radius: 999px;
  font: 700 10px/16px Inter, system-ui, sans-serif; letter-spacing: 0.04em;
  text-transform: uppercase; color: #842029; background: #FDF2F3; border: 1px solid #F5C2C7;
}
.tag.conflict { color: #8A4B12; background: #FDF3E9; border-color: #F3D3B4; }
.issue-message { margin: 6px 0 0; font-size: 12.5px; line-height: 18px; color: #842029; }
.issue.conflict .issue-message { color: #6B4A22; }
.issue-meta { margin: 5px 0 0; font-size: 11px; line-height: 16px; color: #748091; word-break: break-all; }
.issue-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }
.issue-actions button {
  min-height: 30px; padding: 5px 10px; border-radius: 7px; cursor: pointer;
  font: 600 12px/18px Inter, system-ui, sans-serif;
}
.issue-actions button[disabled] { opacity: 0.55; cursor: default; }
.danger { background: #FFFFFF; border: 1px solid #F5C2C7; color: #842029; }
.danger:hover { background: #FDF2F3; }
.rewrite { display: none; margin-top: 9px; }
.rewrite.open { display: block; }
.rewrite textarea {
  display: block; width: 100%; min-height: 132px; resize: vertical;
  padding: 9px 10px; border: 1px solid #E5E8ED; border-radius: 8px;
  background: #FFFFFF; color: #253041;
  font: 12px/17px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.rewrite textarea:focus-visible { outline: 2px solid #DC7824; outline-offset: 1px; }
.rewrite-hint { margin: 6px 0 0; font-size: 11px; line-height: 16px; color: #748091; }
.rewrite-error { margin: 6px 0 0; font-size: 11.5px; line-height: 16px; color: #842029; }
.rewrite-error[hidden] { display: none; }
@media (max-width: 520px) {
  .indicator { right: 12px; bottom: 12px; padding: 6px 10px 6px 8px; }
  .card { padding: 20px 18px 18px; }
}
@media (prefers-reduced-motion: reduce) {
  .dot, .dot::after { animation: none !important; }
  .progress > span { transition: none; }
}
`;

const UPDATE_STYLE = `
.update-pill {
  position: fixed; right: 18px; bottom: 56px;
  display: inline-flex; align-items: center; gap: 7px;
  margin: 0; padding: 7px 13px 7px 11px;
  border-radius: 999px; border: 1px solid #F3D3B4;
  background: #FDF3E9; color: #8A4B12;
  box-shadow: 0 4px 6px -2px rgba(16, 24, 40, 0.06), 0 12px 16px -4px rgba(16, 24, 40, 0.12);
  font: 600 12px/18px Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  cursor: pointer; pointer-events: auto; z-index: 2147483000;
}
.update-pill[hidden] { display: none; }
.update-pill:hover { background: #FBE9D8; }
.update-pill:focus-visible { outline: 2px solid #DC7824; outline-offset: 2px; }
.update-pill .spark { width: 8px; height: 8px; border-radius: 999px; background: #DC7824; animation: ks-update-pulse 2.4s ease-out infinite; }
@keyframes ks-update-pulse {
  0% { box-shadow: 0 0 0 0 rgba(220, 120, 36, 0.5); }
  70% { box-shadow: 0 0 0 7px rgba(220, 120, 36, 0); }
  100% { box-shadow: 0 0 0 0 rgba(220, 120, 36, 0); }
}
.version-line { margin: 12px 0 0; font: 600 12px/18px Inter, system-ui, sans-serif; color: #253041; }
.version-line b { font-weight: 800; }
.arrow { color: #DC7824; padding: 0 4px; }
.notes {
  margin: 10px 0 0; padding: 10px 12px; max-height: 132px; overflow: auto;
  border-radius: 8px; border: 1px solid #E5E8ED; background: #F8F9FA;
  font-size: 12.5px; line-height: 19px; color: #253041; white-space: pre-wrap;
}
.notes[hidden] { display: none; }
.hint { margin: 12px 0 0; font-size: 11.5px; line-height: 17px; color: #748091; }
.actions button[disabled] { opacity: 0.55; cursor: default; }
@media (max-width: 520px) { .update-pill { right: 12px; bottom: 50px; } }
@media (prefers-reduced-motion: reduce) { .update-pill .spark { animation: none !important; } }
`;

type ShellRefs = {
  host: HTMLDivElement;
  indicator: HTMLButtonElement;
  indicatorLabel: HTMLSpanElement;
  badge: HTMLSpanElement;
  backdrop: HTMLDivElement;
  title: HTMLHeadingElement;
  description: HTMLParagraphElement;
  bar: HTMLSpanElement;
  percent: HTMLSpanElement;
  pending: HTMLElement;
  synced: HTMLElement;
  failed: HTMLElement;
  breakdown: HTMLParagraphElement;
  error: HTMLParagraphElement;
  retry: HTMLButtonElement;
  continueButton: HTMLButtonElement;
  done: HTMLButtonElement;
  close: HTMLButtonElement;
  reviewButton: HTMLButtonElement;
  reviewBackdrop: HTMLDivElement;
  reviewSummary: HTMLParagraphElement;
  reviewList: HTMLDivElement;
  reviewClose: HTMLButtonElement;
  reviewDone: HTMLButtonElement;
  updatePill: HTMLButtonElement;
  updatePillLabel: HTMLSpanElement;
  updateBackdrop: HTMLDivElement;
  updateTitle: HTMLHeadingElement;
  updateBody: HTMLParagraphElement;
  updateVersions: HTMLParagraphElement;
  updateNotes: HTMLParagraphElement;
  updateProgress: HTMLDivElement;
  updateProgressLabel: HTMLDivElement;
  updateBar: HTMLSpanElement;
  updatePercent: HTMLSpanElement;
  updateError: HTMLParagraphElement;
  updateHint: HTMLParagraphElement;
  updateLater: HTMLButtonElement;
  updateInstall: HTMLButtonElement;
};

const api: KazisabaDesktopApi = {
  isDesktopClient: true,
  platform: process.platform,
  getInfo: () => ipcRenderer.invoke("desktop:info") as Promise<DesktopInfoPayload>,
  getStatus: () => ipcRenderer.invoke("desktop:status:get") as Promise<DesktopStatusPayload>,
  syncNow: () => ipcRenderer.invoke("desktop:sync:now") as Promise<DesktopSyncReportPayload>,
  refreshSnapshot: () => ipcRenderer.invoke("desktop:snapshot:refresh") as Promise<{ rows: number }>,
  listSyncIssues: () => ipcRenderer.invoke("desktop:issues:list") as Promise<DesktopSyncIssue[]>,
  resolveSyncIssue: (input) =>
    ipcRenderer.invoke("desktop:issues:resolve", input) as Promise<{ resolved: boolean }>,
  reviseSyncIssue: (input) =>
    ipcRenderer.invoke("desktop:issues:revise", input) as Promise<{ revised: boolean }>,
  // A page may ask for a whole register; the main process accepts at most
  // 5,000 rows per call, so larger reads are paged instead of failing.
  listRecords: (args: DesktopRecordListArgs) => {
    const limit = args.limit ?? 100;
    if (limit <= MAX_PAGE_SIZE) return ipcRenderer.invoke("desktop:data:list", args);
    return listAllPages(
      (page) =>
        ipcRenderer.invoke("desktop:data:list", {
          ...args,
          limit: page.limit,
          offset: page.offset,
        }) as Promise<Record<string, unknown>[]>,
      limit,
      args.offset ?? 0,
    );
  },
  getRecord: (args: DesktopRecordGetArgs) => ipcRenderer.invoke("desktop:data:get", args),
  countRecords: (args: DesktopRecordListArgs) => ipcRenderer.invoke("desktop:data:count", args),
  saveMachine: (input) => ipcRenderer.invoke("desktop:eng:machine:save", input),
  setMachineStatus: (input) => ipcRenderer.invoke("desktop:eng:machine:status", input),
  saveChemical: (input) => ipcRenderer.invoke("desktop:chm:chemical:save", input),
  saveChemicalReceipt: (input) => ipcRenderer.invoke("desktop:chm:receipt:save", input),
  postChemicalReceipt: (input) => ipcRenderer.invoke("desktop:chm:receipt:post", input),
  saveChemicalAdjustment: (input) => ipcRenderer.invoke("desktop:chm:adjustment:save", input),
  decideChemicalAdjustment: (input) => ipcRenderer.invoke("desktop:chm:adjustment:decide", input),
  saveChemicalIssue: (input) => ipcRenderer.invoke("desktop:chm:issue:save", input),
  decideChemicalIssue: (input) => ipcRenderer.invoke("desktop:chm:issue:decide", input),
  saveChemicalSale: (input) => ipcRenderer.invoke("desktop:chm:sale:save", input),
  saveSupplier: (input) => ipcRenderer.invoke("desktop:prc:supplier:save", input),
  saveRequisition: (input) => ipcRenderer.invoke("desktop:prc:requisition:save", input),
  decideRequisition: (input) => ipcRenderer.invoke("desktop:prc:requisition:decide", input),
  saveRfq: (input) => ipcRenderer.invoke("desktop:prc:rfq:save", input),
  saveQuotation: (input) => ipcRenderer.invoke("desktop:prc:quotation:save", input),
  awardQuotation: (input) => ipcRenderer.invoke("desktop:prc:quotation:award", input),
  saveGoodsReceipt: (input) => ipcRenderer.invoke("desktop:prc:receipt:save", input),
  postGoodsReceipt: (input) => ipcRenderer.invoke("desktop:prc:receipt:post", input),
  saveSupplierInvoice: (input) => ipcRenderer.invoke("desktop:prc:invoice:save", input),
  paySupplierInvoice: (input) => ipcRenderer.invoke("desktop:prc:invoice:pay", input),
  saveKyc: (input) => ipcRenderer.invoke("desktop:gold:kyc:save", input),
  decideKyc: (input) => ipcRenderer.invoke("desktop:gold:kyc:decide", input),
  saveGoldPurchase: (input) => ipcRenderer.invoke("desktop:gold:purchase:save", input),
  receiveGoldPurchase: (input) => ipcRenderer.invoke("desktop:gold:purchase:receive", input),
  saveGoldTransfer: (input) => ipcRenderer.invoke("desktop:gold:transfer:save", input),
  receiveGoldTransfer: (input) => ipcRenderer.invoke("desktop:gold:transfer:receive", input),
  saveGoldSale: (input) => ipcRenderer.invoke("desktop:gold:sale:save", input),
  saveWorkOrder: (input) => ipcRenderer.invoke("desktop:eng:workorder:save", input),
  actOnWorkOrder: (input) => ipcRenderer.invoke("desktop:eng:workorder:action", input),
  saveElutionJob: (input) => ipcRenderer.invoke("desktop:eng:elution:save", input),
  verifyElutionJob: (input) => ipcRenderer.invoke("desktop:eng:elution:verify", input),
  saveProductionReport: (input) => ipcRenderer.invoke("desktop:eng:production:save", input),
  saveSafetyInspection: (input) => ipcRenderer.invoke("desktop:eng:safety:save", input),
  closeSafetyInspection: (input) => ipcRenderer.invoke("desktop:eng:safety:close", input),
  saveExpense: (input) => ipcRenderer.invoke("desktop:fin:expense:save", input),
  payExpense: (input) => ipcRenderer.invoke("desktop:fin:expense:pay", input),
  decideClearance: (input) => ipcRenderer.invoke("desktop:fin:clearance:decide", input),
  saveSale: (input) => ipcRenderer.invoke("desktop:fin:sale:save", input),
  saveSalePayment: (input) => ipcRenderer.invoke("desktop:fin:sale:payment", input),
  saveDebtorAccount: (input) => ipcRenderer.invoke("desktop:fin:debtor:save", input),
  updateDebtorAccount: (input) => ipcRenderer.invoke("desktop:fin:debtor:update", input),
  deleteDebtorAccount: (input) => ipcRenderer.invoke("desktop:fin:debtor:delete", input),
  saveDebtTransaction: (input) => ipcRenderer.invoke("desktop:fin:debt:save", input),
  updateDebtTransaction: (input) => ipcRenderer.invoke("desktop:fin:debt:update", input),
  deleteDebtTransaction: (input) => ipcRenderer.invoke("desktop:fin:debt:delete", input),
  saveSalaryAdvance: (input) => ipcRenderer.invoke("desktop:fin:advance:save", input),
  paySalaryAdvance: (input) => ipcRenderer.invoke("desktop:fin:advance:pay", input),
  generatePayrollRun: (input) => ipcRenderer.invoke("desktop:fin:payroll:generate", input),
  recalculatePayrollRun: (input) => ipcRenderer.invoke("desktop:fin:payroll:recalculate", input),
  submitPayrollRun: (input) => ipcRenderer.invoke("desktop:fin:payroll:submit", input),
  postPayrollRun: (input) => ipcRenderer.invoke("desktop:fin:payroll:post", input),
  createCompanyTaxCalculation: (input) => ipcRenderer.invoke("desktop:fin:tax:create", input),
  recordTaxAssessment: (input) => ipcRenderer.invoke("desktop:fin:tax:assess", input),
  recordTaxPayment: (input) => ipcRenderer.invoke("desktop:fin:tax:pay", input),
  listSystemMembership: () =>
    ipcRenderer.invoke("desktop:sys:membership") as Promise<DesktopSystemMembershipPayload>,
  saveSystemUser: (input) => ipcRenderer.invoke("desktop:sys:user:save", input),
  saveSystemRole: (input) => ipcRenderer.invoke("desktop:sys:role:save", input),
  deleteSystemRole: (input) => ipcRenderer.invoke("desktop:sys:role:delete", input),
  saveEmployee: (input) => ipcRenderer.invoke("desktop:hr:employee:save", input),
  archiveEmployee: (input) => ipcRenderer.invoke("desktop:hr:employee:archive", input),
  saveCasualWorker: (input) => ipcRenderer.invoke("desktop:hr:casual:save", input),
  addCasualAssignment: (input) => ipcRenderer.invoke("desktop:hr:casual:assignment", input),
  markCasualWorkerInactive: (input) => ipcRenderer.invoke("desktop:hr:casual:inactive", input),
  saveContract: (input) => ipcRenderer.invoke("desktop:hr:contract:save", input),
  saveExternalContract: (input) => ipcRenderer.invoke("desktop:hr:external:save", input),
  setExternalContractStatus: (input) => ipcRenderer.invoke("desktop:hr:external:status", input),
  archiveExternalContract: (input) => ipcRenderer.invoke("desktop:hr:external:archive", input),
  saveLeaveRequest: (input) => ipcRenderer.invoke("desktop:hr:leave:save", input),
  decideLeaveRequest: (input) => ipcRenderer.invoke("desktop:hr:leave:decide", input),
  savePerformanceReport: (input) => ipcRenderer.invoke("desktop:hr:performance:save", input),
  reviewPerformanceReport: (input) => ipcRenderer.invoke("desktop:hr:performance:review", input),
  openWebsite: () => ipcRenderer.invoke("desktop:website:reload") as Promise<void>,
  getUpdate: () => ipcRenderer.invoke("desktop:update:get") as Promise<DesktopUpdatePayload>,
  checkForUpdate: () => ipcRenderer.invoke("desktop:update:check") as Promise<DesktopUpdatePayload>,
  applyUpdate: () => ipcRenderer.invoke("desktop:update:apply") as Promise<DesktopUpdatePayload>,
  deferUpdate: () => ipcRenderer.invoke("desktop:update:defer") as Promise<DesktopUpdatePayload>,
  onUpdate: (listener) => {
    if (typeof listener !== "function") return () => {};
    const handler = (_event: IpcRendererEvent, next: DesktopUpdatePayload) => {
      listener(next);
    };
    ipcRenderer.on("desktop:update", handler);
    return () => {
      ipcRenderer.removeListener("desktop:update", handler);
    };
  },
  onStatus: (listener) => {
    if (typeof listener !== "function") return () => {};
    const handler = (_event: IpcRendererEvent, status: DesktopStatusPayload) => {
      listener(status);
    };
    ipcRenderer.on("desktop:status", handler);
    return () => {
      ipcRenderer.removeListener("desktop:status", handler);
    };
  },
};

contextBridge.exposeInMainWorld("kazisabaDesktop", api);

/** Lifecycle marker used by the headless smoke check to prove the UI mounted. */
function mark(stage: string): void {
  try {
    document.documentElement.setAttribute("data-ks-desktop-lifecycle", stage);
  } catch {
    // Document may not be available yet; the next marker will record progress.
  }
}

mark("bridge-exposed");

let status: DesktopStatusPayload | null = null;
let modal: SyncModalState = closedModalState;
let previousConnectivity: DesktopStatusPayload["connectivity"] | null = null;
let autoCloseTimer: number | null = null;
let unsubscribe: (() => void) | null = null;
let refs: ShellRefs | null = null;
let update: DesktopUpdatePayload | null = null;
let updateOpen = false;
let updateDismissed = false;
let updateBusy = false;
let unsubscribeUpdate: (() => void) | null = null;
let issues: DesktopSyncIssue[] = [];
let reviewOpen = false;
let reviewBusy = false;
let reviewNotice: string | null = null;
let rewriteOpenId: string | null = null;

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`Desktop shell element missing: ${selector}`);
  return element as T;
}

function createShell(): ShellRefs {
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;pointer-events:none;z-index:2147483000;";

  const shadow = host.attachShadow({ mode: "closed" });
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE + UPDATE_STYLE);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement("style");
    style.textContent = STYLE + UPDATE_STYLE;
    shadow.appendChild(style);
  }

  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <button type="button" class="update-pill" data-role="update-pill" hidden>
      <span class="spark" aria-hidden="true"></span>
      <span data-role="update-pill-label">Update available</span>
    </button>
    <button type="button" class="indicator offline" data-role="indicator" aria-live="polite"
      aria-label="Connection status">
      <span class="dot" aria-hidden="true"></span>
      <span class="label" data-role="indicator-label">Offline</span>
      <span class="badge" data-role="badge" hidden></span>
    </button>
    <div class="backdrop" data-role="backdrop" hidden>
      <div class="card" role="dialog" aria-modal="true" aria-labelledby="ks-sync-title"
        aria-describedby="ks-sync-description">
        <button type="button" class="close-x" data-role="close" aria-label="Close">&times;</button>
        <h2 id="ks-sync-title" data-role="title">Synchronizing with cloud database</h2>
        <p id="ks-sync-description" data-role="description"></p>
        <div class="progress"><span data-role="bar"></span></div>
        <div class="progress-label"><span data-role="percent">0%</span><span>Progress</span></div>
        <div class="stats">
          <div class="stat"><b data-role="pending">0</b><span>Pending</span></div>
          <div class="stat"><b data-role="synced">0</b><span>Synced</span></div>
          <div class="stat"><b data-role="failed">0</b><span>Failed</span></div>
        </div>
        <p class="breakdown" data-role="breakdown"></p>
        <p class="error" data-role="error" hidden></p>
        <div class="actions">
          <button type="button" class="ghost" data-role="review">Review changes</button>
          <button type="button" class="ghost" data-role="continue">Continue in background</button>
          <button type="button" class="primary" data-role="retry">Retry synchronization</button>
          <button type="button" class="primary" data-role="done">Done</button>
        </div>
      </div>
    </div>
    <div class="backdrop" data-role="review-backdrop" hidden>
      <div class="card review-card" role="dialog" aria-modal="true" aria-labelledby="ks-review-title">
        <button type="button" class="close-x visible" data-role="review-close" aria-label="Close">&times;</button>
        <h2 id="ks-review-title" data-role="review-title">Changes waiting for you</h2>
        <p class="review-summary" data-role="review-summary"></p>
        <div class="review-list" data-role="review-list"></div>
        <div class="actions">
          <button type="button" class="primary visible" data-role="review-done">Close</button>
        </div>
      </div>
    </div>
    <div class="backdrop" data-role="update-backdrop" hidden>
      <div class="card" role="dialog" aria-modal="true" aria-labelledby="ks-update-title">
        <h2 id="ks-update-title" data-role="update-title">A new version is ready</h2>
        <p data-role="update-body">KAZISABA IMS Desktop can update itself now. Your data stays where it is.</p>
        <p class="version-line" data-role="update-versions"></p>
        <p class="notes" data-role="update-notes" hidden></p>
        <div class="progress" data-role="update-progress" hidden><span data-role="update-bar"></span></div>
        <div class="progress-label" data-role="update-progress-label" hidden>
          <span data-role="update-percent">0%</span><span>Downloading the installer</span>
        </div>
        <p class="error" data-role="update-error" hidden></p>
        <p class="hint" data-role="update-hint">The application closes, installs and opens again on the new version. Work saved offline is uploaded first.</p>
        <div class="actions">
          <button type="button" class="ghost" data-role="update-later">Later</button>
          <button type="button" class="primary" data-role="update-install">Update now</button>
        </div>
      </div>
    </div>
  `;
  shadow.appendChild(wrapper);

  const indicator = query<HTMLButtonElement>(shadow, '[data-role="indicator"]');
  const refs: ShellRefs = {
    host,
    indicator,
    indicatorLabel: query(shadow, '[data-role="indicator-label"]'),
    badge: query(shadow, '[data-role="badge"]'),
    backdrop: query(shadow, '[data-role="backdrop"]'),
    title: query(shadow, '[data-role="title"]'),
    description: query(shadow, '[data-role="description"]'),
    bar: query(shadow, '[data-role="bar"]'),
    percent: query(shadow, '[data-role="percent"]'),
    pending: query(shadow, '[data-role="pending"]'),
    synced: query(shadow, '[data-role="synced"]'),
    failed: query(shadow, '[data-role="failed"]'),
    breakdown: query(shadow, '[data-role="breakdown"]'),
    error: query(shadow, '[data-role="error"]'),
    retry: query(shadow, '[data-role="retry"]'),
    continueButton: query(shadow, '[data-role="continue"]'),
    done: query(shadow, '[data-role="done"]'),
    close: query(shadow, '[data-role="close"]'),
    reviewButton: query(shadow, '[data-role="review"]'),
    reviewBackdrop: query(shadow, '[data-role="review-backdrop"]'),
    reviewSummary: query(shadow, '[data-role="review-summary"]'),
    reviewList: query(shadow, '[data-role="review-list"]'),
    reviewClose: query(shadow, '[data-role="review-close"]'),
    reviewDone: query(shadow, '[data-role="review-done"]'),
    updatePill: query(shadow, '[data-role="update-pill"]'),
    updatePillLabel: query(shadow, '[data-role="update-pill-label"]'),
    updateBackdrop: query(shadow, '[data-role="update-backdrop"]'),
    updateTitle: query(shadow, '[data-role="update-title"]'),
    updateBody: query(shadow, '[data-role="update-body"]'),
    updateVersions: query(shadow, '[data-role="update-versions"]'),
    updateNotes: query(shadow, '[data-role="update-notes"]'),
    updateProgress: query(shadow, '[data-role="update-progress"]'),
    updateProgressLabel: query(shadow, '[data-role="update-progress-label"]'),
    updateBar: query(shadow, '[data-role="update-bar"]'),
    updatePercent: query(shadow, '[data-role="update-percent"]'),
    updateError: query(shadow, '[data-role="update-error"]'),
    updateHint: query(shadow, '[data-role="update-hint"]'),
    updateLater: query(shadow, '[data-role="update-later"]'),
    updateInstall: query(shadow, '[data-role="update-install"]'),
  };

  refs.continueButton.addEventListener("click", () => hideModal());
  refs.close.addEventListener("click", () => hideModal());
  refs.done.addEventListener("click", () => hideModal());
  refs.retry.addEventListener("click", () => {
    void api.syncNow().catch(() => {});
  });
  refs.reviewButton.addEventListener("click", () => openReview());
  refs.reviewClose.addEventListener("click", () => closeReview());
  refs.reviewDone.addEventListener("click", () => closeReview());
  indicator.addEventListener("click", () => {
    if (!status) return;
    if (status.sync.pending > 0) {
      openModalForPending();
      if (status.connectivity === "online") void api.syncNow().catch(() => {});
    }
  });

  refs.updatePill.addEventListener("click", () => openUpdateModal());
  refs.updateLater.addEventListener("click", () => {
    updateDismissed = true;
    updateOpen = false;
    renderUpdate();
    void api.deferUpdate().catch(() => {});
  });
  refs.updateInstall.addEventListener("click", () => {
    if (updateBusy) return;
    updateBusy = true;
    updateOpen = true;
    renderUpdate();
    void api.applyUpdate().catch(() => {
      updateBusy = false;
      renderUpdate();
    });
  });

  document.body.appendChild(host);
  return refs;
}

function openModalForPending(): void {
  if (!status || modal.visible) return;
  modal = {
    visible: true,
    baseline: Math.max(1, status.sync.pending),
    completed: 0,
    failed: status.sync.conflicts + status.sync.rejected,
    phase: status.sync.phase,
    success: false,
    error: null,
  };
  renderModal();
}

function hideModal(): void {
  if (autoCloseTimer !== null) {
    window.clearTimeout(autoCloseTimer);
    autoCloseTimer = null;
  }
  modal = closeSyncModal(modal);
  renderModal();
}

function renderIndicator(next: DesktopStatusPayload): void {
  if (!refs) return;
  const tone = indicatorTone(next.connectivity);
  refs.indicator.classList.toggle("online", tone === "online");
  refs.indicator.classList.toggle("offline", tone === "offline");
  refs.indicatorLabel.textContent = connectivityLabel(next.connectivity);

  if (next.sync.pending > 0) {
    refs.badge.hidden = false;
    refs.badge.textContent = `${next.sync.pending} pending`;
  } else {
    refs.badge.hidden = true;
    refs.badge.textContent = "";
  }

  const lastSync = next.sync.lastSyncedAt
    ? new Date(next.sync.lastSyncedAt).toLocaleString()
    : "not yet synchronized";
  const signedInAs =
    next.auth.state === "authenticated" || next.auth.state === "offline-authenticated"
      ? next.auth.fullName
      : null;
  refs.indicator.title =
    `${connectivityLabel(next.connectivity)} — last sync: ${lastSync}` +
    (signedInAs ? ` — signed in as ${signedInAs}` : "") +
    (next.sync.pending > 0 ? ` — ${next.sync.pending} change(s) waiting` : "");
  refs.indicator.setAttribute(
    "aria-label",
    `${connectivityLabel(next.connectivity)}. ${next.sync.pending} pending changes. ${refs.indicator.title}`,
  );
}

function renderModal(): void {
  if (!refs || !status) return;
  if (!modal.visible) {
    refs.backdrop.hidden = true;
    if (autoCloseTimer !== null) {
      window.clearTimeout(autoCloseTimer);
      autoCloseTimer = null;
    }
    return;
  }

  refs.backdrop.hidden = false;
  refs.title.textContent = syncHeadline(modal);
  refs.description.textContent = syncDescription(modal);

  const percent = progressPercent(modal);
  refs.bar.style.width = `${percent}%`;
  refs.percent.textContent = `${percent}%`;

  refs.pending.textContent = String(status.sync.pending);
  refs.synced.textContent = String(modal.completed);
  refs.failed.textContent = String(modal.failed);
  refs.breakdown.textContent =
    `Create ${status.sync.pendingCreate} · Update ${status.sync.pendingUpdate} · ` +
    `Delete ${status.sync.pendingDelete}`;

  if (modal.error) {
    refs.error.hidden = false;
    refs.error.textContent = modal.error;
  } else {
    refs.error.hidden = true;
    refs.error.textContent = "";
  }

  const showRetry = Boolean(modal.error) && !modal.success;
  const needsReview = status.sync.conflicts + status.sync.rejected > 0;
  refs.reviewButton.classList.toggle("visible", needsReview && !modal.success);
  refs.retry.classList.toggle("visible", showRetry);
  refs.done.classList.toggle("visible", modal.success);
  refs.continueButton.classList.toggle("visible", !modal.success);
  refs.close.classList.toggle("visible", !modal.success);

  if (modal.success) {
    if (autoCloseTimer === null) {
      autoCloseTimer = window.setTimeout(() => {
        autoCloseTimer = null;
        hideModal();
      }, 4000);
    }
  } else if (autoCloseTimer !== null) {
    window.clearTimeout(autoCloseTimer);
    autoCloseTimer = null;
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function openReview(): void {
  if (!refs) return;
  reviewOpen = true;
  reviewNotice = null;
  rewriteOpenId = null;
  renderReview();
  void refreshIssues();
}

function closeReview(): void {
  reviewOpen = false;
  reviewNotice = null;
  rewriteOpenId = null;
  renderReview();
}

async function refreshIssues(): Promise<void> {
  try {
    issues = await api.listSyncIssues();
  } catch (error) {
    issues = [];
    reviewNotice =
      error instanceof Error ? error.message : "The queued changes could not be read.";
  }
  renderReview();
}

function renderReview(): void {
  if (!refs) return;
  refs.reviewBackdrop.hidden = !reviewOpen;
  if (!reviewOpen) return;

  const count = issues.length;
  refs.reviewSummary.textContent =
    count === 0
      ? "Every offline change has been accepted. Nothing is waiting."
      : `${count} change${count === 1 ? " is" : "s are"} waiting. Retry a change, correct the ` +
        "data the server refused, or delete it so the queue can reach zero.";

  const list = refs.reviewList;
  list.replaceChildren();

  if (reviewNotice) {
    const notice = element("p", "error", reviewNotice);
    list.appendChild(notice);
  }

  if (count === 0) {
    list.appendChild(
      element("p", "review-empty", "There is nothing left to review."),
    );
    return;
  }

  for (const issue of issues) {
    const conflict = issue.kind === "conflict";
    const card = element("div", conflict ? "issue conflict" : "issue");

    const head = element("div", "issue-head");
    head.appendChild(
      element("span", "issue-title", `${issue.resource} · ${issue.operation.toLowerCase()}`),
    );
    head.appendChild(
      element("span", conflict ? "tag conflict" : "tag", conflict ? "Conflict" : "Not accepted"),
    );
    card.appendChild(head);
    card.appendChild(element("p", "issue-message", issue.message));
    card.appendChild(
      element(
        "p",
        "issue-meta",
        `Record ${issue.recordId}` +
          (issue.serverVersion ? ` · cloud version ${issue.serverVersion}` : ""),
      ),
    );

    const actions = element("div", "issue-actions");
    const retry = element("button", "ghost", conflict ? "Keep my change" : "Try again");
    retry.type = "button";
    retry.disabled = reviewBusy;
    retry.addEventListener("click", () => void decideIssue(issue, "retry"));
    actions.appendChild(retry);

    const canRewrite = issue.kind === "rejected" && issue.payload !== null;
    if (canRewrite) {
      const editing = rewriteOpenId === issue.id;
      const edit = element("button", "ghost", editing ? "Cancel edit" : "Edit and retry");
      edit.type = "button";
      edit.disabled = reviewBusy;
      edit.addEventListener("click", () => {
        rewriteOpenId = editing ? null : issue.id;
        reviewNotice = null;
        renderReview();
      });
      actions.appendChild(edit);
    }

    const discard = element("button", "danger", conflict ? "Use cloud version" : "Delete change");
    discard.type = "button";
    discard.disabled = reviewBusy;
    discard.addEventListener("click", () => void decideIssue(issue, "discard"));
    actions.appendChild(discard);
    card.appendChild(actions);

    if (canRewrite && rewriteOpenId === issue.id) {
      const editor = element("div", "rewrite open");
      const area = element("textarea");
      area.value = JSON.stringify(issue.payload, null, 2);
      area.spellcheck = false;
      area.setAttribute("aria-label", `Corrected ${issue.resource} change`);
      const hint = element(
        "p",
        "rewrite-hint",
        "Correct the fields the server refused, then send it again. The local record is replaced when the server accepts the change.",
      );
      const problem = element("p", "rewrite-error");
      problem.hidden = true;
      const row = element("div", "issue-actions");
      const save = element("button", "primary", "Save and retry");
      save.type = "button";
      save.addEventListener("click", () => void reviseIssue(issue, area, problem));
      const cancel = element("button", "ghost", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", () => {
        rewriteOpenId = null;
        renderReview();
      });
      row.append(save, cancel);
      editor.append(area, hint, problem, row);
      card.appendChild(editor);
    }

    list.appendChild(card);
  }
}

async function decideIssue(
  issue: DesktopSyncIssue,
  action: "retry" | "discard",
): Promise<void> {
  if (reviewBusy) return;
  reviewBusy = true;
  reviewNotice = null;
  renderReview();
  let failed = false;
  try {
    const result = await api.resolveSyncIssue({ id: issue.id, kind: issue.kind, action });
    if (!result.resolved) {
      reviewNotice = "This change was already handled. The list has been refreshed.";
      failed = true;
    }
  } catch (error) {
    reviewNotice = error instanceof Error ? error.message : "The change could not be updated.";
    failed = true;
  } finally {
    reviewBusy = false;
    await refreshIssues();
  }
  if (action === "retry" && !failed) void api.syncNow().catch(() => {});
}

async function reviseIssue(
  issue: DesktopSyncIssue,
  area: HTMLTextAreaElement,
  problem: HTMLParagraphElement,
): Promise<void> {
  let payload: unknown;
  try {
    payload = JSON.parse(area.value);
  } catch {
    problem.hidden = false;
    problem.textContent = "This is not valid JSON. Check the quotes and commas, then try again.";
    return;
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    problem.hidden = false;
    problem.textContent = "The change must be a JSON object of field names and values.";
    return;
  }
  if (reviewBusy) return;
  problem.hidden = true;
  reviewBusy = true;
  area.disabled = true;
  try {
    const result = await api.reviseSyncIssue({
      id: issue.id,
      payload: payload as Record<string, unknown>,
    });
    if (!result.revised) {
      problem.hidden = false;
      problem.textContent = "This change can no longer be edited; it may already have been handled.";
      area.disabled = false;
      reviewBusy = false;
      await refreshIssues();
      return;
    }
    rewriteOpenId = null;
    reviewBusy = false;
    await refreshIssues();
    void api.syncNow().catch(() => {});
  } catch (error) {
    problem.hidden = false;
    problem.textContent =
      error instanceof Error ? error.message : "The corrected change could not be saved.";
    area.disabled = false;
    reviewBusy = false;
  }
}

function formatBytes(value: number | null): string {
  if (!value || value <= 0) return "";
  const megabytes = value / (1024 * 1024);
  return megabytes >= 1 ? `${megabytes.toFixed(1)} MB` : `${Math.max(1, Math.round(value / 1024))} KB`;
}

function openUpdateModal(): void {
  if (!update) return;
  updateOpen = true;
  updateDismissed = false;
  renderUpdate();
}

/**
 * The update dialog. It is opened by the main process's silent launch check,
 * never by the website, so it appears even on the local offline page.
 */
function renderUpdate(): void {
  if (!refs) return;
  const current = update;
  if (!current) return;

  const downloadable =
    current.available || current.phase === "downloading" || current.phase === "installing";
  refs.updatePill.hidden = !(current.available && !updateDismissed);
  if (current.latestVersion) {
    refs.updatePillLabel.textContent = `Update ${current.latestVersion}`;
  }

  const visible = updateOpen && (downloadable || current.phase === "error");
  refs.updateBackdrop.hidden = !visible;
  if (!visible) return;

  const installing = current.phase === "installing";
  const downloading = current.phase === "downloading";

  refs.updateTitle.textContent = installing
    ? "Installing the update"
    : downloading
      ? "Downloading the update"
      : "A new version is ready";
  refs.updateBody.textContent = installing
    ? "The application will close and open again by itself. Do not reopen it manually for a moment."
    : downloading
      ? "Keep the application open while the installer downloads; your data is not touched."
      : "A newer version of KAZISABA IMS Desktop is available. Updating keeps all local records and the synchronization queue intact.";

  const currentVersion = current.currentVersion;
  const latestVersion = current.latestVersion ?? currentVersion;
  refs.updateVersions.innerHTML = `Installed <b>${currentVersion}</b><span class="arrow">→</span>Latest <b>${latestVersion}</b>${current.mandatory ? " · required" : ""}`;

  if (current.notes) {
    refs.updateNotes.hidden = false;
    refs.updateNotes.textContent = current.notes;
  } else {
    refs.updateNotes.hidden = true;
    refs.updateNotes.textContent = "";
  }

  const showProgress = downloading || installing;
  refs.updateProgress.hidden = !showProgress;
  refs.updateProgressLabel.hidden = !showProgress;
  if (showProgress) {
    const percent = installing ? 100 : Math.max(0, Math.min(100, current.progress));
    refs.updateBar.style.width = `${percent}%`;
    const size = formatBytes(current.totalBytes);
    const received = formatBytes(current.downloadedBytes);
    refs.updatePercent.textContent = installing
      ? "100%"
      : size
        ? `${percent}% · ${received || "0 MB"} of ${size}`
        : `${percent}%`;
  }

  if (current.error) {
    refs.updateError.hidden = false;
    refs.updateError.textContent = current.error;
  } else {
    refs.updateError.hidden = true;
    refs.updateError.textContent = "";
  }

  refs.updateHint.hidden = downloading || installing;
  refs.updateLater.classList.toggle("visible", !current.mandatory && !downloading && !installing);
  refs.updateInstall.classList.toggle("visible", !downloading && !installing);
  refs.updateInstall.textContent = current.error ? "Try again" : "Update now";
  refs.updateInstall.disabled = updateBusy;
  if (updateBusy && !downloading && !installing) {
    refs.updateInstall.textContent = "Starting…";
  }
}

function applyUpdate(next: DesktopUpdatePayload): void {
  const previous = update;
  update = next;
  if (next.phase !== "downloading" && next.phase !== "installing") updateBusy = false;

  const becameAvailable =
    next.available && (!previous || !previous.available || previous.latestVersion !== next.latestVersion);
  if (becameAvailable && !next.deferred) {
    // The launch check found a new version: show it without being asked.
    updateOpen = true;
    updateDismissed = false;
  }
  if (!next.available && !next.deferred) {
    updateDismissed = false;
  }
  renderUpdate();
}

function applyStatus(next: DesktopStatusPayload): void {
  status = next;
  renderIndicator(next);

  const reduced = reduceSyncModal(
    modal,
    { connectivity: next.connectivity, ...next.sync },
    previousConnectivity,
  );
  modal = reduced.state;
  previousConnectivity = reduced.previousConnectivity;
  renderModal();
}

function mount(): void {
  if (refs || document.getElementById(HOST_ID)) return;
  if (!document.body) {
    window.addEventListener("DOMContentLoaded", mount, { once: true });
    window.addEventListener("load", mount, { once: true });
    return;
  }
  try {
    refs = createShell();
    mark("ui-mounted");
  } catch (error) {
    mark("ui-error");
    console.error("[KAZISABA desktop] unable to mount desktop UI", error);
    return;
  }

  void api
    .getStatus()
    .then((initial) => {
      previousConnectivity = initial.connectivity;
      applyStatus(initial);
    })
    .catch(() => {});

  unsubscribe = api.onStatus((next) => {
    try {
      applyStatus(next);
    } catch (error) {
      console.error("[KAZISABA desktop] status rendering failed", error);
    }
  });

  // The main process checks the release feed on launch and pushes the result;
  // reading it once here covers a shell that mounted after the check finished.
  void api
    .getUpdate()
    .then((initial) => applyUpdate(initial))
    .catch(() => {});

  unsubscribeUpdate = api.onUpdate((next) => {
    try {
      applyUpdate(next);
    } catch (error) {
      console.error("[KAZISABA desktop] update rendering failed", error);
    }
  });

  window.addEventListener(
    "pagehide",
    () => {
      unsubscribe?.();
      unsubscribe = null;
      unsubscribeUpdate?.();
      unsubscribeUpdate = null;
      refs = null;
    },
    { once: true },
  );
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", mount, { once: true });
  window.addEventListener("load", mount, { once: true });
} else {
  mount();
}
// Safety net for documents that were already parsed when the preload ran.
setTimeout(mount, 250);
mark("scheduled");
