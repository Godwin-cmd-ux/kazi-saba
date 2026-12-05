import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  safeStorage,
  session,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
  type Session,
} from "electron";
import { createDesktopRuntime, type DesktopRuntime } from "./runtime.js";
import type { DesktopConfig } from "./config.js";
import { modelNames } from "./db/models.js";
import { ConnectivityMonitor } from "./connectivity.js";
import { SyncAuthError, SyncClient, SyncUnsupportedError } from "./sync/client.js";
import type { SyncStatus } from "./sync/engine.js";
import { createSessionAuthProvider, SESSION_COOKIE_NAME } from "./desktop/auth.js";
import { resolveDesktopConfig } from "./desktop/config.js";
import { parseCountArgs, parseGetArgs, parseListArgs } from "./desktop/ipc-validation.js";
import {
  assertNotDuplicate,
  EmployeeWriteError,
  employeeRowFromInput,
  parseArchiveInput,
  parseEmployeeInput,
  sensitiveFieldsPresent,
} from "./desktop/employee-write.js";
import {
  HrWriteError,
  parseCasualAssignmentInput,
  parseCasualWorkerId,
  parseCasualWorkerInput,
  parseContractInput,
} from "./desktop/casual-contract-write.js";
import {
  parseExternalContractArchiveInput,
  parseExternalContractInput,
  parseExternalContractStatusInput,
} from "./desktop/external-contract-write.js";
import {
  inclusiveDays,
  parseLeaveDecisionInput,
  parseLeaveRequestInput,
  parsePerformanceReportInput,
  parsePerformanceReviewInput,
} from "./desktop/leave-performance-write.js";
import {
  assertNotDuplicateMachine,
  MachineWriteError,
  machineRowFromInput,
  parseMachineInput,
  parseMachineStatusInput,
} from "./desktop/machine-write.js";
import {
  ChemicalWriteError,
  assertNotDuplicateChemical,
  chemicalRowFromInput,
  parseChemicalInput,
} from "./desktop/chemical-write.js";
import {
  ChemicalReceiptWriteError,
  assertNotDuplicateReceiptBatches,
  parseChemicalReceiptInput,
  parseChemicalReceiptPostInput,
  receiptPostRows,
  receiptRowsFromInput,
} from "./desktop/chemical-receipt-write.js";
import {
  ChemicalAdjustmentWriteError,
  adjustmentDecisionRows,
  adjustmentRowFromInput,
  batchAvailability,
  parseChemicalAdjustmentDecisionInput,
  parseChemicalAdjustmentInput,
  type BatchAvailability,
} from "./desktop/chemical-adjustment-write.js";
import {
  ChemicalIssueWriteError,
  assertIssueStockAvailable,
  issueDecisionRows,
  issueRowsFromInput,
  parseChemicalIssueDecisionInput,
  parseChemicalIssueInput,
  parseChemicalSaleInput,
  saleRowsFromInput as chemicalSaleRowsFromInput,
} from "./desktop/chemical-issue-write.js";
import {
  ProcurementWriteError,
  assertNotDuplicateSupplier,
  awardRowsFromInput,
  goodsReceiptPostPatch,
  goodsReceiptRowsFromInput,
  parseAwardInput,
  parseGoodsReceiptInput,
  parseGoodsReceiptPostInput,
  parseQuotationInput,
  parseRequisitionDecisionInput,
  parseRequisitionInput,
  parseRfqInput,
  parseSupplierInput,
  parseSupplierInvoiceInput,
  parseSupplierInvoicePayInput,
  quotationRowsFromInput,
  remainingByPoLine,
  requisitionDecisionPatch,
  requisitionRowsFromInput,
  rfqRowFromInput,
  supplierInvoicePaymentPatch,
  supplierInvoiceRowsFromInput,
  supplierRowFromInput,
} from "./desktop/procurement-write.js";
import {
  GoldWriteError,
  assertNotDuplicateKyc,
  availableFineAt,
  goldPurchaseRowsFromInput,
  goldSaleMovementRow,
  goldSaleRowsFromInput,
  goldTransferRowsFromInput,
  kycDecisionPatch,
  kycRowFromInput,
  parseGoldPurchaseInput,
  parseGoldSaleInput,
  parseGoldTransferInput,
  parseKycDecisionInput,
  parseKycInput,
  parsePurchaseCustodyInput,
  parseTransferReceiveInput,
  purchaseCustodyRows,
  transferReceiveRows,
} from "./desktop/gold-write.js";
import { roundGrams } from "./desktop/write-shared.js";
import {
  MaintenanceWriteError,
  parseWorkOrderActionInput,
  parseWorkOrderInput,
  workOrderCompletionPatch,
  workOrderRowFromInput,
} from "./desktop/maintenance-write.js";
import {
  ElutionWriteError,
  elutionRowFromInput,
  parseElutionInput,
  parseElutionVerifyInput,
} from "./desktop/elution-write.js";
import {
  parseProductionInput,
  parseSafetyCloseInput,
  parseSafetyInput,
  productionRowFromInput,
  ProductionSafetyWriteError,
  safetyRowFromInput,
} from "./desktop/production-safety-write.js";
import {
  duplicateCalculation,
  localCalculationRow,
  parseTaxAssessmentInput,
  parseTaxCalculationInput,
  parseTaxPaymentInput,
  TaxWriteError,
  taxAssessmentRow,
  taxPaymentRow,
} from "./desktop/tax-write.js";
import { selectEffectiveRule, type EffectiveTaxRule } from "./desktop/tax-engine.js";
import {
  buildPayrollRows,
  parsePayrollGenerateInput,
  parsePayrollRunActionInput,
  payrollClearanceRow,
  payrollNetTotal,
  payrollPostedRow,
  payrollRecoveryId,
  payrollRunRowFromInput,
  payrollSubmittedRow,
  PayrollWriteError,
} from "./desktop/payroll-write.js";
import {
  advanceClearanceRow,
  advancePaymentRow,
  AdvanceWriteError,
  advanceRowFromInput,
  parseSalaryAdvanceInput,
  parseSalaryAdvancePayInput,
} from "./desktop/advance-write.js";
import {
  accountRowFromInput,
  DebtWriteError,
  parseDebtorAccountInput,
  parseDebtorAccountUpdateInput,
  parseDebtTransactionInput,
  parseDebtTransactionUpdateInput,
  repaymentCapacity,
  transactionClearanceRow,
  transactionRowFromInput,
} from "./desktop/debt-write.js";
import {
  parseSaleInput,
  parseSalePaymentInput,
  SaleWriteError,
  salePaymentRowsFromInput,
  saleRowsFromInput,
} from "./desktop/sale-write.js";
import {
  clearanceSourceUpdate,
  ClearanceWriteError,
  parseClearanceDecisionInput,
  supplierInvoiceMatchFailure,
} from "./desktop/clearance-write.js";
import {
  expenseClearanceRow,
  expensePaymentRow,
  expenseRowFromInput,
  ExpenseWriteError,
  parseExpenseInput,
  parseExpensePayInput,
} from "./desktop/expense-write.js";
import {
  externalUrlAllowed,
  isSameOrigin,
  navigationDecision,
} from "./desktop/navigation.js";
import {
  SUPER_ADMIN_ROLE_KEY,
  SystemWriteError,
  isAssignableRoleKey,
  parseSystemRoleInput,
  parseSystemUserInput,
  roleAssignmentFailure,
  userPatchFromInput,
  violatesSuperAdminExclusivity,
  type DesktopSystemStatus,
} from "./desktop/system-write.js";
import { buildStatusPayload } from "./desktop/status.js";
import type {
  DesktopAuthSnapshot,
  DesktopInfoPayload,
  DesktopStatusPayload,
  DesktopUpdatePayload,
  SessionState,
} from "./desktop/types.js";
import {
  downloadInstaller,
  fetchLatestRelease,
  installerFileName,
  isNewerVersion,
  readUpdatePreferences,
  shouldPromptForUpdate,
  writeRelaunchScript,
  writeUpdatePreferences,
  UPDATE_DEFER_MS,
  type ReleaseManifest,
} from "./updater.js";
import {
  buildCachedSession,
  evaluateSessionState,
  isSessionUsable,
  profileDatabasePath,
  type CachedDesktopSession,
} from "./auth/policy.js";
import { SessionVault, type SessionVaultCodec } from "./auth/session-vault.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const preloadPath = path.join(here, "preload.cjs");
const offlinePagePath = path.join(here, "desktop", "offline.html");
const iconPath = path.join(appRoot, "assets", "icon.png");
const SESSION_PARTITION = "persist:kazisaba";
/** Headless startup check used by CI/phase verification; never shows a window. */
const smokeTest = process.env.KAZISABA_SMOKE_TEST === "1";

let mainWindow: BrowserWindow | null = null;
let desktopSession: Session | null = null;
let runtime: DesktopRuntime | null = null;
let client: SyncClient | null = null;
let monitor: ConnectivityMonitor | null = null;
let vault: SessionVault | null = null;
let cachedSession: CachedDesktopSession | null = null;
let sessionState: SessionState = "signed-out";
let sessionError: string | null = null;
let expiryTimer: NodeJS.Timeout | null = null;
let identityRefresh: Promise<void> | null = null;
let config: DesktopConfig;
let offlineVisible = false;
let statusPushTimer: NodeJS.Timeout | null = null;
let syncTimer: NodeJS.Timeout | null = null;
let syncInterval: NodeJS.Timeout | null = null;
const SYNC_INTERVAL_MS = 60_000;

// ---------------------------------------------------------------------------
// In-app updates
// --------------------------------------------------------------------------

const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const UPDATE_RETRY_AFTER_MS = 10 * 60 * 1000;

let updateCheckTimer: NodeJS.Timeout | null = null;
let updateRetryTimer: NodeJS.Timeout | null = null;
let updateCheckInFlight: Promise<void> | null = null;
let updateApplying = false;
let updateState: {
  phase: DesktopUpdatePayload["phase"];
  manifest: ReleaseManifest | null;
  checkedAt: string | null;
  error: string | null;
  deferred: boolean;
  progress: number;
  downloadedBytes: number;
  totalBytes: number | null;
} = {
  phase: "idle",
  manifest: null,
  checkedAt: null,
  error: null,
  deferred: false,
  progress: 0,
  downloadedBytes: 0,
  totalBytes: null,
};

app.setName("KAZISABA IMS Desktop");
app.setAppUserModelId("tz.co.kazisaba.ims.desktop");

if (smokeTest) {
  // The smoke check runs in headless environments without GPU access.
  app.disableHardwareAcceleration();
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

function authSnapshot(): DesktopAuthSnapshot {
  return {
    state: sessionState,
    fullName: cachedSession?.fullName ?? null,
    roles: cachedSession?.roles ?? [],
    permissions: cachedSession?.permissions ?? [],
    departmentCode: cachedSession?.departmentCode ?? null,
    expiresAt: cachedSession?.expiresAt ?? null,
    error: sessionError,
  };
}

function emptySyncStatus(online: boolean): SyncStatus {
  return {
    phase: "idle",
    online,
    pending: 0,
    pendingCreate: 0,
    pendingUpdate: 0,
    pendingDelete: 0,
    conflicts: 0,
    rejected: 0,
    lastSyncedAt: null,
    lastSnapshotAt: null,
    lastError: null,
  };
}

function statusPayload(): DesktopStatusPayload {
  const connectivity = monitor?.state ?? "offline";
  const databasePath =
    runtime?.config.databasePath ??
    (cachedSession ? profileDatabasePath(config.dataDirectory, cachedSession.userId) : "");
  return buildStatusPayload({
    appVersion: app.getVersion(),
    platform: process.platform,
    websiteUrl: config.websiteUrl,
    dataDirectory: config.dataDirectory,
    databasePath,
    resources: modelNames().length,
    snapshotAt: runtime?.store.getMeta("snapshot.lastCompletedAt") ?? null,
    connectivity,
    auth: authSnapshot(),
    sync: runtime ? runtime.engine.status() : emptySyncStatus(connectivity === "online"),
  });
}

/** Coalesces the frequent engine events into one IPC message. */
function pushStatus(): void {
  if (statusPushTimer) return;
  statusPushTimer = setTimeout(() => {
    statusPushTimer = null;
    const window = mainWindow;
    if (!window || window.isDestroyed()) return;
    try {
      window.webContents.send("desktop:status", statusPayload());
    } catch {
      // The page may be navigating; the next navigation re-requests status.
    }
  }, 120);
  statusPushTimer.unref?.();
}

// ---------------------------------------------------------------------------
// Authentication and local profile lifecycle
//
// Policy (Phase 3):
// - The website remains the only sign-in surface; the desktop never stores a
//   password and never mints credentials.
// - An encrypted identity cache (OS secure storage) allows offline recovery
//   only until the server-issued session expiry.
// - Local data is partitioned per employee. Signing out or switching accounts
//   closes the previous profile instead of handing pending work to another user.
// ---------------------------------------------------------------------------

function createVaultCodec(): SessionVaultCodec {
  return {
    available: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    },
    encrypt: (plaintext) => safeStorage.encryptString(plaintext),
    decrypt: (payload) => safeStorage.decryptString(payload),
  };
}

async function hasActiveSessionCookie(): Promise<boolean> {
  if (!desktopSession) return false;
  try {
    const cookies = await desktopSession.cookies.get({
      url: new URL(config.websiteUrl).origin,
      name: SESSION_COOKIE_NAME,
    });
    return cookies.some((cookie) => typeof cookie.value === "string" && cookie.value.length > 0);
  } catch {
    return false;
  }
}

/**
 * A local write always schedules an upload, so an online user's changes reach
 * the cloud without waiting for a reconnect or a manual sync.
 */
function scheduleSync(delayMs = 1_500): void {
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (!runtime || !monitor?.isOnline) return;
    void runtime.engine
      .syncNow()
      .then(() => pushStatus())
      .catch(() => {});
  }, delayMs);
  syncTimer.unref?.();
}

/**
 * Removes browser-side copies of the previous profile. Cached pages and
 * service-worker payloads contain server-rendered HR data, so they must not
 * survive a sign-out or a profile switch. The per-user SQLite profile is
 * handled separately by the runtime lifecycle.
 */
async function clearProfileCaches(): Promise<void> {
  if (!desktopSession) return;
  try {
    await desktopSession.clearStorageData({
      storages: ["cachestorage", "serviceworkers", "shadercache"],
    });
    await desktopSession.clearCache();
  } catch (error) {
    console.warn("[KAZISABA desktop] profile cache cleanup failed", error);
  }
}

function stopRuntime(): void {
  try {
    runtime?.stop();
  } catch (error) {
    console.error("[KAZISABA desktop] runtime shutdown error", error);
  }
  runtime = null;
}

function ensureRuntime(): void {
  if (!cachedSession || !client || !monitor) return;
  if (!isSessionUsable(cachedSession, { connectivity: monitor.state })) return;
  const databasePath = profileDatabasePath(config.dataDirectory, cachedSession.userId);
  if (runtime) {
    if (runtime.config.databasePath === databasePath) return;
    stopRuntime();
  }
  try {
    runtime = createDesktopRuntime({
      config: { ...config, databasePath },
      client,
      monitor,
      manageMonitor: false,
    });
    runtime.engine.subscribe(pushStatus);
    runtime.start();
    if (monitor.isOnline) void runtime.engine.syncNow();
  } catch (error) {
    console.error("[KAZISABA desktop] unable to open the local profile", error);
    runtime = null;
    sessionError = "The local profile database could not be opened.";
  }
}

function clearExpiryTimer(): void {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
}

function scheduleExpiry(): void {
  clearExpiryTimer();
  if (!cachedSession) return;
  const remaining = Date.parse(cachedSession.expiresAt) - Date.now();
  expiryTimer = setTimeout(
    () => {
      expiryTimer = null;
      // Long sessions exceed the maximum setTimeout delay; re-check and reschedule.
      if (cachedSession && Date.now() < Date.parse(cachedSession.expiresAt)) {
        scheduleExpiry();
        return;
      }
      void handleExpiredSession();
    },
    Math.max(250, Math.min(remaining, 2_147_000_000)),
  );
  expiryTimer.unref?.();
}

/** The server-issued expiry has passed: lock local access until a new sign-in. */
async function handleExpiredSession(): Promise<void> {
  clearExpiryTimer();
  stopRuntime();
  vault?.clear();
  await clearProfileCaches();
  cachedSession = null;
  sessionState = "expired";
  sessionError = "Your offline session expired. Sign in again to continue.";
  pushStatus();
}

/**
 * The session is gone (signed out on the website, revoked or expired online).
 * The cached profile is removed so offline recovery cannot resurrect it. The
 * user's local database is retained for when that same employee signs in again.
 */
async function handleSignedOut(message: string): Promise<void> {
  clearExpiryTimer();
  stopRuntime();
  vault?.clear();
  await clearProfileCaches();
  cachedSession = null;
  sessionState = "signed-out";
  sessionError = message;
  pushStatus();
  if (monitor?.isOnline && !offlineVisible) await loadWebsite();
}

async function handleUnauthenticated(): Promise<void> {
  stopRuntime();
  if (cachedSession) {
    await handleSignedOut("Your session has expired or you signed out. Sign in again.");
    return;
  }
  if (sessionState !== "signed-out") {
    sessionState = "signed-out";
    sessionError = "Sign in to KAZISABA to continue.";
  }
  pushStatus();
}

function updateStateFromCache(): void {
  const connectivity = monitor?.state ?? "offline";
  const next = evaluateSessionState(cachedSession, { now: new Date(), connectivity });
  if (next === "expired") {
    void handleExpiredSession();
    return;
  }
  sessionState = next;
  if (!isSessionUsable(cachedSession, { connectivity })) stopRuntime();
  pushStatus();
}

/**
 * Asks the server who is signed in. A 401/403 locks the desktop; transient
 * network failures leave a still-valid offline cache usable. The returned
 * identity refreshes roles/permissions, so a role change on the server is
 * picked up without restarting the app.
 */
async function refreshIdentity(): Promise<void> {
  if (!client) return;
  if (identityRefresh) return identityRefresh;
  const task = (async () => {
    try {
      const identity = await client.sessionIdentity();
      if (!Number.isFinite(Date.parse(identity.expiresAt))) return;
      const next = buildCachedSession(identity);
      if (cachedSession && cachedSession.userId !== next.userId) {
        stopRuntime();
        await clearProfileCaches();
      }
      cachedSession = next;
      vault?.save(next);
      sessionError = null;
      sessionState = evaluateSessionState(next, { connectivity: monitor?.state ?? "offline" });
      ensureRuntime();
      scheduleExpiry();
      pushStatus();
      // Coming back online is exactly when the mirror must be refreshed; do it
      // now instead of waiting for the heartbeat, so registers are not empty
      // for the first minute after a reconnect.
      if (runtime && monitor?.isOnline) void runtime.engine.syncNow().catch(() => {});
    } catch (error) {
      if (error instanceof SyncAuthError) {
        await handleUnauthenticated();
      } else if (error instanceof SyncUnsupportedError) {
        sessionState = cachedSession ? "offline-authenticated" : "signed-out";
        sessionError = "Synchronization is not deployed on this server yet.";
        scheduleExpiry();
        pushStatus();
      } else {
        updateStateFromCache();
      }
    } finally {
      identityRefresh = null;
    }
  })();
  identityRefresh = task;
  return task;
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

async function showOfflinePage(): Promise<void> {
  const window = mainWindow;
  if (!window || window.isDestroyed() || offlineVisible) return;
  offlineVisible = true;
  try {
    await window.loadFile(offlinePagePath);
  } catch (error) {
    console.error("[KAZISABA desktop] offline page failed to load", error);
  }
}

async function loadWebsite(): Promise<void> {
  const window = mainWindow;
  if (!window || window.isDestroyed()) return;
  try {
    await window.loadURL(config.websiteUrl);
    offlineVisible = false;
  } catch {
    await showOfflinePage();
  }
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#F5F6F8",
    title: "KAZISABA IMS",
    icon: iconPath,
    autoHideMenuBar: false,
    webPreferences: {
      preload: preloadPath,
      session: desktopSession ?? undefined,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
      devTools: true,
    },
  });

  window.once("ready-to-show", () => {
    if (!smokeTest) window.show();
  });

  window.webContents.on("preload-error", (_event, preloadPathOnDisk, error) => {
    console.error(`[KAZISABA desktop] preload failed (${preloadPathOnDisk})`, error);
  });

  if (smokeTest) {
    window.webContents.on("console-message", (event) => {
      const details = event as unknown as { level?: string; message?: string };
      console.log(`[renderer console] ${details.level ?? "info"}: ${details.message ?? ""}`);
    });
  }

  window.webContents.on("did-finish-load", () => {
    const url = window.webContents.getURL();
    offlineVisible = url.startsWith("file:");
    pushStatus();
  });

  window.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || validatedUrl.startsWith("file:")) return;
    console.warn(`[KAZISABA desktop] page failed to load (${errorCode} ${errorDescription})`);
    void showOfflinePage();
  });

  window.webContents.on("will-navigate", (event, url) => {
    const decision = navigationDecision(url, config.websiteUrl);
    if (decision === "allow") return;
    event.preventDefault();
    if (decision === "external" && externalUrlAllowed(url)) {
      void shell.openExternal(url);
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isSameOrigin(url, config.websiteUrl)) {
      void window.loadURL(url);
      return { action: "deny" };
    }
    if (externalUrlAllowed(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  window.webContents.on("render-process-gone", (_event, details) => {
    console.error("[KAZISABA desktop] renderer process gone", details);
    if (!window.isDestroyed()) void loadWebsite();
  });

  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });

  // Coming back to the window is a natural moment to reconcile with the cloud.
  window.on("focus", () => {
    if (monitor?.isOnline && runtime) {
      void runtime.engine
        .syncNow()
        .then(() => pushStatus())
        .catch(() => {});
    }
  });

  // The global window reference is assigned by the caller, so load directly.
  void window
    .loadURL(config.websiteUrl)
    .then(() => {
      offlineVisible = false;
    })
    .catch(() => showOfflinePage());
  return window;
}

// ---------------------------------------------------------------------------
// Menu (desktop chrome only; the website UI is untouched)
// ---------------------------------------------------------------------------

function createMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        {
          label: "Open local data folder",
          click: () => {
            if (config) void shell.openPath(config.dataDirectory);
          },
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "Synchronization",
      submenu: [
        {
          label: "Sync now",
          accelerator: "CommandOrControl+Shift+S",
          click: () => {
            if (!runtime) {
              void dialog.showMessageBox({
                type: "info",
                title: "KAZISABA IMS",
                message: "Sign in to KAZISABA to synchronize.",
              });
              return;
            }
            void runtime.engine.syncNow().then(() => pushStatus());
          },
        },
        {
          label: "Refresh full snapshot",
          accelerator: "CommandOrControl+Shift+R",
          click: () => {
            if (!runtime) return;
            void runtime.engine
              .refreshSnapshot({ full: true })
              .then(() => pushStatus())
              .catch((error) => console.error("[KAZISABA desktop] snapshot refresh failed", error));
          },
        },
        { type: "separator" },
        {
          label: "Review unsynchronized changes…",
          click: () => void reviewIssues(),
        },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "close" }],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// IPC (explicit channels, validated arguments, trusted sender only)
// ---------------------------------------------------------------------------

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const window = mainWindow;
  if (!window || window.isDestroyed() || event.sender !== window.webContents) {
    throw new Error("Untrusted IPC sender");
  }
}

/**
 * Every local write schedules an upload; the UI never has to remember to
 * synchronize after saving.
 */
function registerWrite(channel: string, handler: (input: unknown) => { id: string }): void {
  ipcMain.handle(channel, (event, input: unknown) => {
    assertTrustedSender(event);
    const result = handler(input);
    scheduleSync();
    return result;
  });
}

/** Native review dialog for version conflicts and rejected operations. */
async function reviewIssues(): Promise<void> {
  if (!runtime) {
    await dialog.showMessageBox({
      type: "info",
      title: "KAZISABA IMS",
      message: "Sign in to KAZISABA to review offline changes.",
    });
    return;
  }

  const issues = runtime.store.listIssues();
  if (issues.length === 0) {
    await dialog.showMessageBox({
      type: "info",
      title: "KAZISABA IMS",
      message: "Nothing to review",
      detail: "Every offline change has been synchronized with the cloud database.",
    });
    return;
  }

  for (const issue of issues.slice(0, 20)) {
    const conflict = issue.kind === "conflict";
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "KAZISABA IMS",
      message: conflict
        ? `Conflict in ${issue.resource}`
        : `Change not accepted (${issue.resource})`,
      detail:
        `${issue.message}\n\nRecord: ${issue.recordId}\n\n` +
        (conflict
          ? 'Choose "Keep my change" to send it again on top of the current cloud version, or "Discard mine" to adopt the cloud data.'
          : 'Choose "Try again" to resend the change, or "Discard change" to remove it from the queue.'),
      buttons: conflict
        ? ["Keep my change", "Discard mine", "Later"]
        : ["Try again", "Discard change", "Later"],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    if (response === 2) continue;
    runtime.store.resolveIssue({
      id: issue.id,
      kind: issue.kind,
      action: response === 0 ? "retry" : "discard",
    });
  }

  pushStatus();
  scheduleSync();
}

/**
 * Super Administrator module: accounts, role assignments and role profiles.
 *
 * Reads come from the mirrored `User`/`Role`/`Permission` resources plus the
 * membership tables; writes queue through the outbox and carry the role ids or
 * permission ids as their server payload. The server re-applies the same rules
 * (super-admin exclusivity, self-guard, last active administrator, locked role)
 * before it accepts a queued change.
 */
function listSystemMembershipLocally(): {
  userRoles: Array<{ userId: string; roleId: string }>;
  rolePermissions: Array<{ roleId: string; permissionId: string }>;
} {
  const { permissions } = requireWritableProfile();
  if (!permissions.has("users.manage") && !permissions.has("roles.manage")) {
    throw new Error("You do not have permission to manage system accounts.");
  }
  if (!runtime) throw new Error("No local profile is open.");
  return {
    userRoles: runtime.store.listUserRoles(),
    rolePermissions: runtime.store.listRolePermissions(),
  };
}

function saveSystemUserLocally(input: unknown): { id: string } {
  const { permissions, roles: actorRoleKeys, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "users.manage");
  const parsed = parseSystemUserInput(input);
  const users = localRows("User", 5_000);
  const roles = localRows("Role", 500);

  const target = users.find((user) => user.id === parsed.id);
  if (!target) throw new SystemWriteError("The account could not be found.");
  if (users.some((user) => user.id !== parsed.id && String(user.email).toLowerCase() === parsed.email)) {
    throw new SystemWriteError("Another account already uses this email address.", {
      email: ["Another account already uses this email address."],
    });
  }

  const roleById = new Map(roles.map((role) => [String(role.id), role]));
  const selected = parsed.roleIds.map((id) => roleById.get(id));
  // Only the seven assignable profiles may be granted, exactly as on the website.
  if (selected.some((role) => !role || !isAssignableRoleKey(String(role.key)))) {
    throw new SystemWriteError("One of the selected role profiles is not assignable.", {
      roleIds: ["One of the selected role profiles is not assignable."],
    });
  }
  const nextKeys = selected.map((role) => String(role!.key));
  if (violatesSuperAdminExclusivity(nextKeys)) {
    throw new SystemWriteError("Super Administrator cannot be combined with any other role profile.", {
      roleIds: ["Super Administrator cannot be combined with any other role profile."],
    });
  }

  const membership = runtime.store.listUserRoles();
  const keysFor = (id: string) =>
    membership
      .filter((entry) => entry.userId === id)
      .map((entry) => roleById.get(entry.roleId))
      .filter((role): role is Record<string, unknown> => Boolean(role))
      .map((role) => String(role.key));

  const currentRoleIds = membership
    .filter((entry) => entry.userId === parsed.id)
    .map((entry) => entry.roleId)
    .sort();
  const nextRoleIds = [...parsed.roleIds].sort();
  const rolesChanged =
    currentRoleIds.length !== nextRoleIds.length ||
    currentRoleIds.some((id, index) => id !== nextRoleIds[index]);

  const currentKeys = keysFor(parsed.id);
  const activeSuperAdmins = users.filter(
    (user) => user.status === "ACTIVE" && keysFor(String(user.id)).includes(SUPER_ADMIN_ROLE_KEY),
  ).length;

  const failure = roleAssignmentFailure({
    actorIsSuperAdmin: actorRoleKeys.has(SUPER_ADMIN_ROLE_KEY),
    targetIsSuperAdmin: currentKeys.includes(SUPER_ADMIN_ROLE_KEY),
    nextIsSuperAdmin: nextKeys.includes(SUPER_ADMIN_ROLE_KEY),
    actorUserId: userId,
    targetUserId: parsed.id,
    targetStatus: (String(target.status) || "ACTIVE") as DesktopSystemStatus,
    nextStatus: parsed.status,
    rolesChanged,
    activeSuperAdmins,
  });
  if (failure) throw new SystemWriteError(failure);

  runtime.store.update("User", parsed.id, userPatchFromInput(parsed), {
    userId,
    serverPayload: { roleIds: parsed.roleIds },
  });
  runtime.store.setUserRoles(parsed.id, parsed.roleIds);
  return { id: parsed.id };
}

function saveSystemRoleLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "roles.manage");
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const mode = typeof raw.id === "string" && raw.id.trim() ? "update" : "create";
  const parsed = parseSystemRoleInput(raw, mode);
  const roles = localRows("Role", 500);
  const catalogue = localRows("Permission", 5_000);

  const knownPermissions = new Set(catalogue.map((permission) => String(permission.id)));
  if (parsed.permissionIds.some((id) => !knownPermissions.has(id))) {
    throw new SystemWriteError("One of the selected permissions is not available.", {
      permissionIds: ["One of the selected permissions is not available."],
    });
  }

  if (mode === "create") {
    if (roles.some((role) => String(role.key) === parsed.key)) {
      throw new SystemWriteError("That role key is already in use.", { key: ["That role key is already in use."] });
    }
    if (roles.some((role) => String(role.name).toLowerCase() === parsed.name.toLowerCase())) {
      throw new SystemWriteError("That role name is already in use.", {
        name: ["That role name is already in use."],
      });
    }
    const created = runtime.store.create(
      "Role",
      {
        key: parsed.key,
        name: parsed.name,
        nameSw: parsed.nameSw,
        description: parsed.description,
        isSystem: false,
      },
      { userId, serverPayload: { permissionIds: parsed.permissionIds } },
    );
    runtime.store.setRolePermissions(String(created.id), parsed.permissionIds);
    return { id: String(created.id) };
  }

  const id = String(parsed.id);
  const target = roles.find((role) => role.id === id);
  if (!target) throw new SystemWriteError("The role profile could not be found.");
  if (String(target.key) === SUPER_ADMIN_ROLE_KEY) {
    throw new SystemWriteError("The Super Administrator role is locked.");
  }
  // Self-lockout guard: editing a role you hold must not remove your own
  // ability to manage roles unless another of your roles still grants it.
  const membership = runtime.store.listUserRoles();
  const rolePermissions = runtime.store.listRolePermissions();
  const actorHoldsRole = membership.some((entry) => entry.userId === userId && entry.roleId === id);
  if (actorHoldsRole) {
    const permissionKeys = new Map(catalogue.map((permission) => [String(permission.id), String(permission.key)]));
    const nextKeys = new Set(parsed.permissionIds.map((permissionId) => permissionKeys.get(permissionId)));
    if (!nextKeys.has("roles.manage")) {
      const actorRoleIds = membership
        .filter((entry) => entry.userId === userId && entry.roleId !== id)
        .map((entry) => entry.roleId);
      const stillManages = actorRoleIds.some((roleId) =>
        rolePermissions.some(
          (entry) => entry.roleId === roleId && permissionKeys.get(entry.permissionId) === "roles.manage",
        ),
      );
      if (!stillManages) {
        throw new SystemWriteError("This change would remove your own ability to manage roles.");
      }
    }
  }

  runtime.store.update(
    "Role",
    id,
    { name: parsed.name, nameSw: parsed.nameSw, description: parsed.description },
    { userId, serverPayload: { permissionIds: parsed.permissionIds } },
  );
  runtime.store.setRolePermissions(id, parsed.permissionIds);
  return { id };
}

function deleteSystemRoleLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "roles.manage");
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new SystemWriteError("Select a valid role profile.");
  const target = localRows("Role", 500).find((role) => role.id === id);
  if (!target) throw new SystemWriteError("The role profile could not be found.");
  if (target.isSystem === true || String(target.key) === SUPER_ADMIN_ROLE_KEY) {
    throw new SystemWriteError("System role profiles cannot be deleted.");
  }
  const memberCount = runtime.store.listUserRoles().filter((entry) => entry.roleId === id).length;
  if (memberCount > 0) {
    throw new SystemWriteError(
      `Reassign the ${memberCount} account${memberCount === 1 ? "" : "s"} using this role before deleting it.`,
    );
  }
  runtime.store.remove("Role", id, { userId });
  runtime.store.clearRolePermissions(id);
  return { id };
}

function updatePreferencesFile(): string {
  return path.join(config.dataDirectory, "update-prefs.json");
}

function updatePayload(): DesktopUpdatePayload {
  const manifest = updateState.manifest;
  const currentVersion = app.getVersion();
  return {
    currentVersion,
    latestVersion: manifest?.version ?? null,
    notes: manifest?.notes ?? null,
    mandatory: manifest?.mandatory === true,
    available: Boolean(
      manifest && isNewerVersion(manifest.version, currentVersion) && !updateState.deferred,
    ),
    deferred: updateState.deferred,
    phase: updateState.phase,
    progress: updateState.progress,
    downloadedBytes: updateState.downloadedBytes,
    totalBytes: updateState.totalBytes,
    error: updateState.error,
    checkedAt: updateState.checkedAt,
  };
}

/** Pushes the update state to the shell; silently does nothing before the window exists. */
function pushUpdate(): void {
  const window = mainWindow;
  if (!window || window.isDestroyed()) return;
  window.webContents.send("desktop:update", updatePayload());
}

/**
 * One silent check for an automatic trigger, and the only place the offline
 * rule lives: with no backend there is no release feed either, so the check
 * waits for the connectivity monitor's offline → online transition instead of
 * spending fifteen seconds on a request that cannot succeed.
 */
function requestUpdateCheck(): void {
  if (smokeTest || monitor?.state === "offline") return;
  void checkForUpdateNow({ silent: true });
}

/**
 * Asks the website for the newest published build and compares it with the
 * installed version. A failure is never surfaced as an error dialog and never
 * blocks the application.
 */
function checkForUpdateNow(options: { silent?: boolean } = {}): Promise<void> {
  if (updateApplying) return Promise.resolve();
  if (updateCheckInFlight) return updateCheckInFlight;

  const task = (async () => {
    updateState.phase = "checking";
    pushUpdate();
    const result = await fetchLatestRelease({
      apiBaseUrl: config.apiBaseUrl,
      timeoutMs: 15_000,
    });
    updateState.checkedAt = new Date().toISOString();

    if (!result.manifest) {
      updateState.phase = "idle";
      updateState.error = options.silent ? null : result.error;
      pushUpdate();
      // A dead connection or an unavailable registry deserves another attempt
      // long before the six-hour heartbeat, so a build published during the
      // working day is still offered the same day.
      if (result.status === 0 || result.status >= 500) scheduleUpdateRetry();
      return;
    }

    clearUpdateRetry();
    const preferences = await readUpdatePreferences(updatePreferencesFile());
    preferences.lastCheckedAt = updateState.checkedAt;
    await writeUpdatePreferences(updatePreferencesFile(), preferences).catch(() => {});

    updateState.manifest = result.manifest;
    updateState.error = null;
    if (!isNewerVersion(result.manifest.version, app.getVersion())) {
      updateState.deferred = false;
      updateState.phase = "up-to-date";
    } else {
      updateState.deferred = !shouldPromptForUpdate(result.manifest, preferences);
      updateState.phase = "available";
    }
    pushUpdate();
    if (updateState.phase === "available" && !updateState.deferred) {
      console.info(
        `[KAZISABA desktop] update available: ${app.getVersion()} → ${result.manifest.version}`,
      );
    }
  })()
    .catch((error: unknown) => {
      updateState.phase = "idle";
      updateState.error = options.silent
        ? null
        : error instanceof Error
          ? error.message
          : String(error);
      pushUpdate();
    })
    .finally(() => {
      updateCheckInFlight = null;
    });

  updateCheckInFlight = task;
  return task;
}

/**
 * Downloads the published installer, verifies it and hands it to a detached
 * script that installs it after this process exits, then relaunches the app.
 * The local database and the outbox live in %APPDATA% and are not touched.
 */
async function applyUpdateNow(): Promise<DesktopUpdatePayload> {
  if (updateApplying) throw new Error("An update is already being installed.");
  const manifest = updateState.manifest;
  if (!manifest || !isNewerVersion(manifest.version, app.getVersion())) {
    throw new Error("There is no newer version to install.");
  }
  if (!app.isPackaged) {
    throw new Error("Updates can only be installed in the installed application, not the development copy.");
  }
  if (process.platform !== "win32") {
    throw new Error("This update is a Windows installer and cannot be applied on this computer.");
  }

  updateApplying = true;
  try {
    // Anything already saved offline is uploaded first, so closing the app for
    // the upgrade does not delay it to the next launch.
    if (runtime && monitor?.isOnline) {
      await Promise.race([
        runtime.engine.syncNow().catch(() => null),
        new Promise((resolve) => setTimeout(resolve, 15_000).unref?.()),
      ]);
    }

    updateState.phase = "downloading";
    updateState.progress = 0;
    updateState.downloadedBytes = 0;
    updateState.totalBytes = manifest.bytes ?? null;
    updateState.error = null;
    pushUpdate();

    const directory = path.join(app.getPath("temp"), "kazisaba-updates");
    const destination = path.join(directory, installerFileName(manifest));
    await downloadInstaller({
      url: manifest.url,
      destination,
      expectedSha256: manifest.sha256,
      expectedBytes: manifest.bytes,
      timeoutMs: 20 * 60_000,
      onProgress: (progress) => {
        updateState.progress = progress.percent;
        updateState.downloadedBytes = progress.downloaded;
        updateState.totalBytes = progress.total;
        pushUpdate();
      },
    });

    updateState.phase = "installing";
    updateState.progress = 100;
    pushUpdate();

    const script = await writeRelaunchScript(directory, destination, app.getPath("exe"));
    const installer = spawn("cmd.exe", ["/d", "/c", script], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    installer.unref();
    console.info(`[KAZISABA desktop] installing ${manifest.version} from ${destination}`);
    setTimeout(() => app.quit(), 500).unref?.();
    return updatePayload();
  } catch (error) {
    updateState.phase = "error";
    updateState.error = error instanceof Error ? error.message : String(error);
    pushUpdate();
    throw error;
  } finally {
    updateApplying = false;
  }
}

/** "Later" postpones exactly this version; a mandatory or newer build is offered again. */
async function deferUpdateNow(): Promise<DesktopUpdatePayload> {
  const manifest = updateState.manifest;
  if (manifest) {
    const preferences = await readUpdatePreferences(updatePreferencesFile());
    await writeUpdatePreferences(updatePreferencesFile(), {
      ...preferences,
      deferredVersion: manifest.version,
      deferredUntil: new Date(Date.now() + UPDATE_DEFER_MS).toISOString(),
    }).catch(() => {});
    updateState.deferred = true;
    pushUpdate();
  }
  return updatePayload();
}

function clearUpdateRetry(): void {
  if (updateRetryTimer) clearTimeout(updateRetryTimer);
  updateRetryTimer = null;
}

/**
 * One follow-up attempt after a check failed while the network was up but the
 * release feed was not (a deploy, a 5xx). Only one retry is ever armed: the
 * handle is checked before arming and cleared before it runs, and a retry that
 * finds the machine offline simply ends — the reconnect check covers it.
 */
function scheduleUpdateRetry(): void {
  if (updateRetryTimer) return;
  updateRetryTimer = setTimeout(() => {
    updateRetryTimer = null;
    requestUpdateCheck();
  }, UPDATE_RETRY_AFTER_MS);
  updateRetryTimer.unref?.();
}

/**
 * The monitor's first probe is the launch check, and every later offline →
 * online transition is the reconnect check, so only the periodic heartbeat is
 * timed here.
 */
function scheduleUpdateChecks(): void {
  if (smokeTest) return;
  if (updateCheckTimer) clearInterval(updateCheckTimer);
  updateCheckTimer = setInterval(requestUpdateCheck, UPDATE_CHECK_INTERVAL_MS);
  updateCheckTimer.unref?.();
}

function registerIpc(): void {
  ipcMain.handle("desktop:info", (event): DesktopInfoPayload => {
    assertTrustedSender(event);
    return {
      appVersion: app.getVersion(),
      platform: process.platform,
      websiteUrl: config.websiteUrl,
      apiBaseUrl: config.apiBaseUrl,
      dataDirectory: config.dataDirectory,
      protocolVersion: config.sync.protocolVersion,
      packaged: app.isPackaged,
    };
  });

  ipcMain.handle("desktop:status:get", (event): DesktopStatusPayload => {
    assertTrustedSender(event);
    return statusPayload();
  });

  ipcMain.handle("desktop:sync:now", async (event) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    const report = await runtime.engine.syncNow();
    pushStatus();
    return report;
  });

  ipcMain.handle("desktop:snapshot:refresh", async (event) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    const rows = await runtime.engine.refreshSnapshot({ full: true });
    pushStatus();
    return { rows };
  });

  ipcMain.handle("desktop:data:list", (event, input: unknown) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    const args = parseListArgs(input, (resource) => runtime!.store.hasResource(resource));
    return runtime.store.list(args.resource, {
      limit: args.limit,
      offset: args.offset,
      where: args.where,
      search: args.search,
    });
  });

  ipcMain.handle("desktop:data:get", (event, input: unknown) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    const args = parseGetArgs(input, (resource) => runtime!.store.hasResource(resource));
    return runtime.store.get(args.resource, args.id);
  });

  ipcMain.handle("desktop:data:count", (event, input: unknown) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    const args = parseCountArgs(input, (resource) => runtime!.store.hasResource(resource));
    return runtime.store.count(args.resource, { where: args.where, search: args.search });
  });

  registerWrite("desktop:hr:employee:save", saveEmployeeLocally);
  registerWrite("desktop:hr:employee:archive", archiveEmployeeLocally);
  registerWrite("desktop:hr:casual:save", saveCasualWorkerLocally);
  registerWrite("desktop:hr:casual:assignment", addCasualAssignmentLocally);
  registerWrite("desktop:hr:casual:inactive", markCasualWorkerInactiveLocally);
  registerWrite("desktop:hr:contract:save", saveContractLocally);
  registerWrite("desktop:hr:external:save", saveExternalContractLocally);
  registerWrite("desktop:hr:external:status", setExternalContractStatusLocally);
  registerWrite("desktop:hr:external:archive", archiveExternalContractLocally);
  registerWrite("desktop:hr:leave:save", saveLeaveRequestLocally);
  registerWrite("desktop:hr:leave:decide", decideLeaveRequestLocally);
  registerWrite("desktop:hr:performance:save", savePerformanceReportLocally);
  registerWrite("desktop:hr:performance:review", reviewPerformanceReportLocally);
  registerWrite("desktop:eng:machine:save", saveMachineLocally);
  registerWrite("desktop:chm:chemical:save", saveChemicalLocally);
  registerWrite("desktop:chm:receipt:save", saveChemicalReceiptLocally);
  registerWrite("desktop:chm:receipt:post", postChemicalReceiptLocally);
  registerWrite("desktop:chm:adjustment:save", saveChemicalAdjustmentLocally);
  registerWrite("desktop:chm:adjustment:decide", decideChemicalAdjustmentLocally);
  registerWrite("desktop:chm:issue:save", saveChemicalIssueLocally);
  registerWrite("desktop:chm:issue:decide", decideChemicalIssueLocally);
  registerWrite("desktop:chm:sale:save", saveChemicalSaleLocally);
  registerWrite("desktop:prc:supplier:save", saveSupplierLocally);
  registerWrite("desktop:prc:requisition:save", saveRequisitionLocally);
  registerWrite("desktop:prc:requisition:decide", decideRequisitionLocally);
  registerWrite("desktop:prc:rfq:save", saveRfqLocally);
  registerWrite("desktop:prc:quotation:save", saveQuotationLocally);
  registerWrite("desktop:prc:quotation:award", awardQuotationLocally);
  registerWrite("desktop:prc:receipt:save", saveGoodsReceiptLocally);
  registerWrite("desktop:prc:receipt:post", postGoodsReceiptLocally);
  registerWrite("desktop:prc:invoice:save", saveSupplierInvoiceLocally);
  registerWrite("desktop:prc:invoice:pay", paySupplierInvoiceLocally);
  registerWrite("desktop:gold:kyc:save", saveKycLocally);
  registerWrite("desktop:gold:kyc:decide", decideKycLocally);
  registerWrite("desktop:gold:purchase:save", saveGoldPurchaseLocally);
  registerWrite("desktop:gold:purchase:receive", receiveGoldPurchaseLocally);
  registerWrite("desktop:gold:transfer:save", saveGoldTransferLocally);
  registerWrite("desktop:gold:transfer:receive", receiveGoldTransferLocally);
  registerWrite("desktop:gold:sale:save", saveGoldSaleLocally);
  registerWrite("desktop:eng:machine:status", setMachineStatusLocally);
  registerWrite("desktop:eng:workorder:save", saveWorkOrderLocally);
  registerWrite("desktop:eng:workorder:action", actOnWorkOrderLocally);
  registerWrite("desktop:eng:elution:save", saveElutionJobLocally);
  registerWrite("desktop:eng:elution:verify", verifyElutionJobLocally);
  registerWrite("desktop:eng:production:save", saveProductionReportLocally);
  registerWrite("desktop:eng:safety:save", saveSafetyInspectionLocally);
  registerWrite("desktop:eng:safety:close", closeSafetyInspectionLocally);
  registerWrite("desktop:fin:expense:save", saveExpenseLocally);
  registerWrite("desktop:fin:expense:pay", payExpenseLocally);
  registerWrite("desktop:fin:clearance:decide", decideClearanceLocally);
  registerWrite("desktop:fin:sale:save", saveSaleLocally);
  registerWrite("desktop:fin:sale:payment", saveSalePaymentLocally);
  registerWrite("desktop:fin:debtor:save", saveDebtorAccountLocally);
  registerWrite("desktop:fin:debtor:update", updateDebtorAccountLocally);
  registerWrite("desktop:fin:debtor:delete", deleteDebtorAccountLocally);
  registerWrite("desktop:fin:debt:save", saveDebtTransactionLocally);
  registerWrite("desktop:fin:debt:update", updateDebtTransactionLocally);
  registerWrite("desktop:fin:debt:delete", deleteDebtTransactionLocally);
  registerWrite("desktop:fin:advance:save", saveSalaryAdvanceLocally);
  registerWrite("desktop:fin:advance:pay", paySalaryAdvanceLocally);
  registerWrite("desktop:fin:payroll:generate", generatePayrollRunLocally);
  registerWrite("desktop:fin:payroll:recalculate", recalculatePayrollRunLocally);
  registerWrite("desktop:fin:payroll:submit", submitPayrollRunLocally);
  registerWrite("desktop:fin:payroll:post", postPayrollRunLocally);
  registerWrite("desktop:fin:tax:create", createCompanyTaxCalculationLocally);
  registerWrite("desktop:fin:tax:assess", recordTaxAssessmentLocally);
  registerWrite("desktop:fin:tax:pay", recordTaxPaymentLocally);
  registerWrite("desktop:sys:user:save", saveSystemUserLocally);
  registerWrite("desktop:sys:role:save", saveSystemRoleLocally);
  registerWrite("desktop:sys:role:delete", deleteSystemRoleLocally);

  ipcMain.handle("desktop:sys:membership", (event) => {
    assertTrustedSender(event);
    return listSystemMembershipLocally();
  });

  ipcMain.handle("desktop:issues:list", (event) => {
    assertTrustedSender(event);
    return runtime ? runtime.store.listIssues() : [];
  });

  ipcMain.handle("desktop:issues:resolve", (event, input: unknown) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new Error("Invalid resolution payload");
    }
    const raw = input as Record<string, unknown>;
    const id = typeof raw.id === "string" ? raw.id : "";
    const kind = raw.kind === "conflict" || raw.kind === "rejected" ? raw.kind : null;
    const action = raw.action === "retry" || raw.action === "discard" ? raw.action : null;
    if (!id || !kind || !action) throw new Error("Invalid resolution payload");
    const resolved = runtime.store.resolveIssue({ id, kind, action });
    scheduleSync();
    pushStatus();
    return { resolved };
  });

  ipcMain.handle("desktop:issues:revise", (event, input: unknown) => {
    assertTrustedSender(event);
    if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new Error("Invalid revision payload");
    }
    const raw = input as Record<string, unknown>;
    const id = typeof raw.id === "string" ? raw.id : "";
    const payload = raw.payload;
    if (!id || typeof payload !== "object" || payload === null || Array.isArray(payload)) {
      throw new Error("Invalid revision payload");
    }
    if (JSON.stringify(payload).length > 100_000) {
      throw new Error("The corrected change is too large");
    }
    const revised = runtime.store.reviseRejectedIssue({
      id,
      payload: payload as Record<string, unknown>,
    });
    if (revised) {
      scheduleSync();
      pushStatus();
    }
    return { revised };
  });

  ipcMain.handle("desktop:website:reload", async (event) => {
    assertTrustedSender(event);
    await loadWebsite();
  });

  ipcMain.handle("desktop:update:get", (event): DesktopUpdatePayload => {
    assertTrustedSender(event);
    return updatePayload();
  });

  ipcMain.handle("desktop:update:check", async (event): Promise<DesktopUpdatePayload> => {
    assertTrustedSender(event);
    // An explicit request probes even when the monitor still reports offline;
    // the answer's error field tells the caller why nothing was found.
    await checkForUpdateNow();
    return updatePayload();
  });

  ipcMain.handle("desktop:update:apply", async (event): Promise<DesktopUpdatePayload> => {
    assertTrustedSender(event);
    return applyUpdateNow();
  });

  ipcMain.handle("desktop:update:defer", async (event): Promise<DesktopUpdatePayload> => {
    assertTrustedSender(event);
    return deferUpdateNow();
  });
}

// ---------------------------------------------------------------------------
// Management writes (offline; the same rules are re-applied by the server
// when the outbox uploads, so this layer is never the final authority).
// ---------------------------------------------------------------------------

function requireWritableProfile(): { permissions: Set<string>; roles: Set<string>; userId: string } {
  if (!runtime) throw new Error("No local profile is open. Sign in to KAZISABA first.");
  if (!cachedSession || !isSessionUsable(cachedSession, { connectivity: monitor?.state ?? "offline" })) {
    throw new Error("Your session is not active. Sign in again.");
  }
  return {
    permissions: new Set(cachedSession.permissions),
    roles: new Set(cachedSession.roles),
    userId: cachedSession.userId,
  };
}

function requireLocalPermission(permissions: Set<string>, key: string): void {
  if (!permissions.has(key)) throw new Error("You do not have permission to perform this action.");
}

function saveMachineLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.machinery.create");
  const parsed = parseMachineInput(input);
  const rows = runtime.store.list("Machine", { limit: 5_000, includeHidden: true }) as Array<
    Record<string, unknown>
  >;
  assertNotDuplicateMachine(rows, parsed);
  const created = runtime.store.create(
    "Machine",
    machineRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function saveChemicalLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.chemicals.manage");
  const parsed = parseChemicalInput(input);
  const rows = runtime.store.list("Chemical", { limit: 5_000, includeHidden: true }) as Array<
    Record<string, unknown>
  >;
  assertNotDuplicateChemical(rows, parsed);
  if (parsed.defaultLocationId && !runtime.store.get("Location", parsed.defaultLocationId)) {
    throw new ChemicalWriteError("Select a valid default location.", {
      defaultLocationId: ["Select a valid default location."],
    });
  }
  const created = runtime.store.create(
    "Chemical",
    chemicalRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

const SUPER_ADMIN_ROLE = "super_admin";

function saveChemicalReceiptLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.receipts.create");
  const parsed = parseChemicalReceiptInput(input);
  for (const line of parsed.lines) {
    if (!runtime.store.get("Chemical", line.chemicalId)) {
      throw new ChemicalReceiptWriteError("Select a valid chemical on every line.", {
        lines: ["Select a valid chemical on every line."],
      });
    }
    if (!runtime.store.get("Location", line.locationId)) {
      throw new ChemicalReceiptWriteError("Select a valid location on every line.", {
        lines: ["Select a valid location on every line."],
      });
    }
  }
  const batches = runtime.store.list("ChemicalBatch", { limit: 20_000, includeHidden: true }) as Array<
    Record<string, unknown>
  >;
  assertNotDuplicateReceiptBatches(batches, parsed.lines);

  const rows = receiptRowsFromInput(parsed, { createdById: userId });
  const suppliedLines = rows.lines.map((line) => ({ ...line }));
  const receipt = runtime.store.create("ChemicalReceipt", rows.receipt, {
    userId,
    // Receipt lines are not a local column; they travel with the create
    // operation so the server records the receipt and its lines together.
    serverPayload: { lines: suppliedLines },
  });
  for (const line of rows.lines) {
    runtime.store.create("ChemicalReceiptLine", line, { userId });
  }
  return { id: String(receipt.id) };
}

function postChemicalReceiptLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.receipts.post");
  const parsed = parseChemicalReceiptPostInput(input);
  const receipt = runtime.store.get("ChemicalReceipt", parsed.receiptId);
  if (!receipt) throw new ChemicalReceiptWriteError("The receipt could not be found.");
  if (receipt.status !== "PENDING") {
    throw new ChemicalReceiptWriteError("This receipt has already been posted.");
  }
  if (String(receipt.createdById ?? "") === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new ChemicalReceiptWriteError("You cannot post a receipt you recorded.");
  }
  const lines = runtime.store.list("ChemicalReceiptLine", {
    limit: 500,
    where: { receiptId: parsed.receiptId },
  }) as Array<Record<string, unknown>>;
  const built = receiptPostRows({ receipt, lines, postedById: userId });

  runtime.store.update("ChemicalReceipt", parsed.receiptId, built.receiptPatch, { userId });
  // The batches and movements are the server's ledger consequence of the
  // posting; they are mirrored locally without a separate outbox operation.
  for (const batch of built.batches) runtime.store.applyServerRecord("ChemicalBatch", batch);
  for (const movement of built.movements) runtime.store.applyServerRecord("ChemicalMovement", movement);
  for (const line of built.linePatches) runtime.store.applyServerRecord("ChemicalReceiptLine", line);
  return { id: parsed.receiptId };
}

function saveChemicalAdjustmentLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.adjustments.create");
  const parsed = parseChemicalAdjustmentInput(input);
  if (!runtime.store.get("ChemicalBatch", parsed.batchId)) {
    throw new ChemicalAdjustmentWriteError("Select a valid batch.", { batchId: ["Select a valid batch."] });
  }
  const created = runtime.store.create(
    "ChemicalAdjustment",
    adjustmentRowFromInput(parsed, { requestedById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function decideChemicalAdjustmentLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.adjustments.approve");
  const parsed = parseChemicalAdjustmentDecisionInput(input);
  const adjustment = runtime.store.get("ChemicalAdjustment", parsed.id);
  if (!adjustment) throw new ChemicalAdjustmentWriteError("The adjustment could not be found.");
  if (adjustment.status !== "PENDING") {
    throw new ChemicalAdjustmentWriteError("This adjustment has already been decided.");
  }
  if (String(adjustment.requestedById ?? "") === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new ChemicalAdjustmentWriteError("You cannot decide an adjustment you requested.");
  }
  const batchId = String(adjustment.batchId ?? "");
  const batch = runtime.store.get("ChemicalBatch", batchId);
  if (!batch) throw new ChemicalAdjustmentWriteError("The batch could not be found.");

  const availability = batchAvailability(
    {
      movements: runtime.store.list("ChemicalMovement", {
        limit: 20_000,
        where: { batchId },
      }) as Array<Record<string, unknown>>,
      issueLines: runtime.store.list("ChemicalIssueLine", {
        limit: 5_000,
        where: { batchId },
      }) as Array<Record<string, unknown>>,
      issues: runtime.store.list("ChemicalIssue", { limit: 5_000 }) as Array<Record<string, unknown>>,
      sales: runtime.store.list("ChemicalSale", { limit: 20_000 }) as Array<Record<string, unknown>>,
    },
    batchId,
  );
  const built = adjustmentDecisionRows({
    adjustment: { ...adjustment, batchChemicalId: String(batch.chemicalId ?? "") },
    availability,
    decision: parsed.decision,
    note: parsed.note ?? null,
    userId,
  });

  runtime.store.update("ChemicalAdjustment", parsed.id, built.patch, { userId });
  if (built.movement) runtime.store.applyServerRecord("ChemicalMovement", built.movement);
  return { id: parsed.id };
}

type ChemicalAvailabilityRow = Record<string, unknown>;

/** Rebuilds on-hand and reservations for the batches an issue or sale touches. */
function chemicalAvailability(batchIds: string[]): Map<string, BatchAvailability> {
  const result = new Map<string, BatchAvailability>();
  if (!runtime) return result;
  const rows = {
    movements: runtime.store.list("ChemicalMovement", { limit: 20_000 }) as ChemicalAvailabilityRow[],
    issueLines: runtime.store.list("ChemicalIssueLine", { limit: 5_000 }) as ChemicalAvailabilityRow[],
    issues: runtime.store.list("ChemicalIssue", { limit: 5_000 }) as ChemicalAvailabilityRow[],
    sales: runtime.store.list("ChemicalSale", { limit: 20_000 }) as ChemicalAvailabilityRow[],
  };
  for (const batchId of batchIds) {
    result.set(
      batchId,
      batchAvailability(
        {
          movements: rows.movements.filter((row) => String(row.batchId ?? "") === batchId),
          issueLines: rows.issueLines.filter((row) => String(row.batchId ?? "") === batchId),
          issues: rows.issues,
          sales: rows.sales.filter((row) => String(row.batchId ?? "") === batchId),
        },
        batchId,
      ),
    );
  }
  return result;
}

function saveChemicalIssueLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.issues.create");
  const parsed = parseChemicalIssueInput(input);
  for (const line of parsed.lines) {
    if (!runtime.store.get("ChemicalBatch", line.batchId)) {
      throw new ChemicalIssueWriteError("Select a valid batch on every line.", {
        lines: ["Select a valid batch on every line."],
      });
    }
  }
  assertIssueStockAvailable(parsed.lines, chemicalAvailability(parsed.lines.map((line) => line.batchId)));

  const rows = issueRowsFromInput(parsed, { requestedById: userId });
  const suppliedLines = rows.lines.map((line) => ({ ...line }));
  const issue = runtime.store.create("ChemicalIssue", rows.issue, {
    userId,
    // Issue lines travel with the request so the server reserves it atomically.
    serverPayload: { lines: suppliedLines },
  });
  for (const line of rows.lines) {
    runtime.store.create("ChemicalIssueLine", line, { userId });
  }
  return { id: String(issue.id) };
}

function decideChemicalIssueLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.issues.approve");
  const parsed = parseChemicalIssueDecisionInput(input);
  const issue = runtime.store.get("ChemicalIssue", parsed.id);
  if (!issue) throw new ChemicalIssueWriteError("The issue could not be found.");
  if (issue.status !== "PENDING") {
    throw new ChemicalIssueWriteError("This issue has already been decided.");
  }
  if (String(issue.requestedById ?? "") === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new ChemicalIssueWriteError("You cannot decide an issue you requested.");
  }
  const store = runtime.store;
  const lines = store.list("ChemicalIssueLine", {
    limit: 500,
    where: { issueId: parsed.id },
  }) as Array<Record<string, unknown>>;
  const availability = chemicalAvailability(
    lines.map((line) => String(line.batchId ?? "")).filter(Boolean),
  );
  const enriched = lines.map((line) => {
    const batch = store.get("ChemicalBatch", String(line.batchId ?? ""));
    return { ...line, batchChemicalId: String(batch?.chemicalId ?? "") };
  });
  const built = issueDecisionRows({
    issue,
    lines: enriched,
    availability,
    decision: parsed.decision,
    note: parsed.note ?? null,
    userId,
  });

  runtime.store.update("ChemicalIssue", parsed.id, built.patch, { userId });
  for (const movement of built.movements) {
    runtime.store.applyServerRecord("ChemicalMovement", movement);
  }
  return { id: parsed.id };
}

function saveSupplierLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.suppliers.manage");
  const parsed = parseSupplierInput(input);
  const rows = runtime.store.list("Supplier", { limit: 5_000, includeHidden: true }) as Array<
    Record<string, unknown>
  >;
  assertNotDuplicateSupplier(rows, { name: parsed.name });
  const created = runtime.store.create(
    "Supplier",
    supplierRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function saveRequisitionLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.requisitions.create");
  const parsed = parseRequisitionInput(input);
  if (parsed.departmentId && !runtime.store.get("Department", parsed.departmentId)) {
    throw new ProcurementWriteError("Select a valid department.", {
      departmentId: ["Select a valid department."],
    });
  }
  const rows = requisitionRowsFromInput(parsed, { createdById: userId });
  // The lines travel with the requisition so the server stores them in the
  // same transaction; the local rows are the display copy, not operations.
  const requisition = runtime.store.create("Requisition", rows.requisition, {
    userId,
    serverPayload: { lines: rows.lines },
  });
  for (const line of rows.lines) {
    runtime.store.applyServerRecord("RequisitionLine", line);
  }
  return { id: String(requisition.id) };
}

function decideRequisitionLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.requisitions.approve");
  const parsed = parseRequisitionDecisionInput(input);
  const requisition = runtime.store.get("Requisition", parsed.id);
  if (!requisition) throw new ProcurementWriteError("The requisition could not be found.");
  if (requisition.status !== "SUBMITTED") {
    throw new ProcurementWriteError("This requisition has already been decided.");
  }
  if (String(requisition.createdById ?? "") === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new ProcurementWriteError("You cannot decide your own requisition.");
  }
  runtime.store.update(
    "Requisition",
    parsed.id,
    requisitionDecisionPatch({
      decision: parsed.decision,
      note: parsed.note ?? null,
      userId,
    }),
    { userId },
  );
  return { id: parsed.id };
}

/** An approved requisition is sourced once; the RFQ then collects quotations. */
function saveRfqLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.rfq.create");
  const parsed = parseRfqInput(input);
  const requisition = runtime.store.get("Requisition", parsed.requisitionId);
  if (!requisition) {
    throw new ProcurementWriteError("The requisition could not be found.");
  }
  if (requisition.status !== "APPROVED") {
    throw new ProcurementWriteError("Only an approved requisition can be sourced.");
  }
  const existing = runtime.store.list("Rfq", {
    limit: 1,
    where: { requisitionId: parsed.requisitionId },
    includeHidden: true,
  });
  if (existing.length > 0) {
    throw new ProcurementWriteError("An RFQ has already been issued for this requisition.");
  }
  const created = runtime.store.create(
    "Rfq",
    rfqRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function saveQuotationLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.quotations.submit");
  const parsed = parseQuotationInput(input);
  const rfq = runtime.store.get("Rfq", parsed.rfqId);
  if (!rfq) throw new ProcurementWriteError("The RFQ could not be found.");
  if (rfq.status !== "OPEN") {
    throw new ProcurementWriteError("Only an open RFQ can be quoted or awarded.");
  }
  const supplier = runtime.store.get("Supplier", parsed.supplierId);
  if (!supplier || supplier.isActive === false) {
    throw new ProcurementWriteError("Select an active supplier.", {
      supplier: ["Select an active supplier."],
    });
  }
  const existing = runtime.store.list("Quotation", {
    limit: 500,
    where: { rfqId: parsed.rfqId },
    includeHidden: true,
  });
  if (existing.some((row) => String(row.supplierId ?? "") === parsed.supplierId)) {
    throw new ProcurementWriteError("This supplier has already quoted on this RFQ.", {
      supplier: ["This supplier has already quoted on this RFQ."],
    });
  }
  const rows = quotationRowsFromInput(parsed);
  // The lines travel with the quotation so the server stores both in one
  // transaction; their local rows are the display copy, not operations.
  const quotation = runtime.store.create("Quotation", rows.quotation, {
    userId,
    serverPayload: { lines: rows.lines },
  });
  for (const line of rows.lines) {
    runtime.store.applyServerRecord("QuotationLine", line);
  }
  return { id: String(quotation.id) };
}

/**
 * Awarding a quotation creates the purchase order and the Finance clearance in
 * one step. The order and clearance travel as the order's create operation, so
 * the server repeats the same three updates (quotation, RFQ, order) atomically.
 */
function awardQuotationLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.quotations.evaluate");
  requireLocalPermission(permissions, "procurement.purchase_orders.create");
  const parsed = parseAwardInput(input);
  const rfq = runtime.store.get("Rfq", parsed.rfqId);
  if (!rfq) throw new ProcurementWriteError("The RFQ could not be found.");
  if (rfq.status !== "OPEN") {
    throw new ProcurementWriteError("This RFQ has already been awarded.");
  }
  const quotation = runtime.store.get("Quotation", parsed.quotationId);
  if (!quotation || String(quotation.rfqId ?? "") !== parsed.rfqId) {
    throw new ProcurementWriteError("The quotation could not be found.");
  }
  if (quotation.status !== "RECEIVED") {
    throw new ProcurementWriteError("This RFQ has already been awarded.");
  }
  const supplier = runtime.store.get("Supplier", String(quotation.supplierId ?? ""));
  if (!supplier) throw new ProcurementWriteError("The quotation's supplier could not be found.");
  const lines = runtime.store
    .list("QuotationLine", { limit: 200, where: { quotationId: parsed.quotationId } })
    .map((line) => ({
      description: String(line.description ?? ""),
      quantity: Number(line.quantity ?? 0),
      unitPrice: Number(line.unitPrice ?? 0),
    }));

  const rows = awardRowsFromInput(parsed, {
    createdById: userId,
    requisitionId: String(rfq.requisitionId ?? ""),
    supplierId: String(quotation.supplierId ?? ""),
    supplierName: String(supplier.name ?? ""),
    lines,
  });

  const order = runtime.store.create("PurchaseOrder", rows.purchaseOrder, {
    userId,
    serverPayload: { rfqId: parsed.rfqId, quotationId: parsed.quotationId },
  });
  for (const line of rows.lines) {
    runtime.store.applyServerRecord("PurchaseOrderLine", line);
  }
  // The Finance clearance is the server's consequence of the award; it is
  // mirrored locally under the derived id so the queue can decide it offline.
  runtime.store.applyServerRecord("FinanceClearance", rows.clearance);

  const others = runtime.store.list("Quotation", {
    limit: 500,
    where: { rfqId: parsed.rfqId },
    includeHidden: true,
  });
  for (const other of others) {
    runtime.store.applyServerRecord("Quotation", {
      id: String(other.id),
      rfqId: parsed.rfqId,
      supplierId: String(other.supplierId ?? ""),
      receivedAt: other.receivedAt,
      total: other.total,
      status: String(other.id) === parsed.quotationId ? "SELECTED" : "DECLINED",
      notes: other.notes ?? null,
    });
  }
  runtime.store.applyServerRecord("Rfq", {
    id: parsed.rfqId,
    requisitionId: String(rfq.requisitionId ?? ""),
    issuedAt: rfq.issuedAt,
    deadline: rfq.deadline ?? null,
    status: "AWARDED",
    notes: rfq.notes ?? null,
    createdById: String(rfq.createdById ?? userId),
  });

  return { id: String(order.id) };
}

/** The local clearance a purchase-order decision left behind, if any. */
function localClearance(sourceType: string, sourceId: string): Record<string, unknown> | null {
  if (!runtime) return null;
  const rows = runtime.store.list("FinanceClearance", {
    limit: 5,
    where: { sourceType, sourceId },
    includeHidden: true,
  });
  return rows[0] ?? null;
}

function requireClearedPurchaseOrder(poId: string): Record<string, unknown> {
  if (!runtime) throw new Error("No local profile is open.");
  const order = runtime.store.get("PurchaseOrder", poId);
  if (!order) throw new ProcurementWriteError("The purchase order could not be found.");
  const clearance = localClearance("purchase_order", poId);
  if (order.status !== "APPROVED" || clearance?.status !== "CLEARED") {
    throw new ProcurementWriteError("The purchase order must be approved first.");
  }
  return order;
}

/** Ordered minus already-posted quantities, per purchase-order line. */
function outstandingPoLines(poId: string): {
  lines: Array<Record<string, unknown>>;
  remaining: Map<string, number>;
} {
  if (!runtime) throw new Error("No local profile is open.");
  const lines = runtime.store.list("PurchaseOrderLine", { limit: 500, where: { poId } });
  const receipts = runtime.store.list("GoodsReceipt", { limit: 500, where: { poId } });
  const postedIds = new Set(
    receipts.filter((receipt) => receipt.status === "POSTED").map((receipt) => String(receipt.id)),
  );
  const receiptLines = runtime.store.list("GoodsReceiptLine", { limit: 5000 }).filter(
    (line) => postedIds.has(String(line.receiptId ?? "")),
  );
  return { lines, remaining: remainingByPoLine(lines, receiptLines) };
}

function saveGoodsReceiptLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.receipts.create");
  const parsed = parseGoodsReceiptInput(input);
  requireClearedPurchaseOrder(parsed.poId);
  const { lines: poLines, remaining } = outstandingPoLines(parsed.poId);
  const known = new Set(poLines.map((line) => String(line.id)));
  for (const line of parsed.lines) {
    if (!known.has(line.poLineId)) {
      throw new ProcurementWriteError("One of the receipt lines is invalid.", {
        lines: ["One of the receipt lines is invalid."],
      });
    }
    if (line.quantity > (remaining.get(line.poLineId) ?? 0) + 1e-9) {
      throw new ProcurementWriteError("A received quantity exceeds what is still outstanding.");
    }
  }
  const rows = goodsReceiptRowsFromInput(parsed, { createdById: userId });
  const receipt = runtime.store.create("GoodsReceipt", rows.receipt, {
    userId,
    serverPayload: { lines: rows.lines },
  });
  for (const line of rows.lines) {
    runtime.store.applyServerRecord("GoodsReceiptLine", line);
  }
  return { id: String(receipt.id) };
}

function postGoodsReceiptLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.receipts.post");
  const parsed = parseGoodsReceiptPostInput(input);
  const receipt = runtime.store.get("GoodsReceipt", parsed.id);
  if (!receipt) throw new ProcurementWriteError("The goods receipt could not be found.");
  if (receipt.status !== "PENDING") {
    throw new ProcurementWriteError("This goods receipt has already been posted.");
  }
  if (String(receipt.createdById ?? "") === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new ProcurementWriteError("A different officer must post this receipt.");
  }
  const poId = String(receipt.poId ?? "");
  requireClearedPurchaseOrder(poId);
  const { remaining } = outstandingPoLines(poId);
  const receiptLines = runtime.store.list("GoodsReceiptLine", {
    limit: 500,
    where: { receiptId: parsed.id },
  });
  const required = new Map<string, number>();
  for (const line of receiptLines) {
    const poLineId = String(line.poLineId ?? "");
    required.set(poLineId, (required.get(poLineId) ?? 0) + Number(line.quantity ?? 0));
  }
  for (const [poLineId, quantity] of required) {
    if (quantity > (remaining.get(poLineId) ?? 0) + 0.0005) {
      throw new ProcurementWriteError("A received quantity exceeds what is still outstanding.");
    }
  }
  runtime.store.update(
    "GoodsReceipt",
    parsed.id,
    goodsReceiptPostPatch({ userId, inspectionNote: parsed.inspectionNote ?? null }),
    { userId },
  );
  return { id: parsed.id };
}

/** Posted receipts value what can be invoiced, minus invoices already raised. */
function purchaseOrderMatch(poId: string): {
  poTotal: number;
  receivedValue: number;
  invoicedSoFar: number;
  available: number;
  hasPostedReceipt: boolean;
} | null {
  if (!runtime) return null;
  const order = runtime.store.get("PurchaseOrder", poId);
  if (!order) return null;
  const poLines = runtime.store.list("PurchaseOrderLine", { limit: 500, where: { poId } });
  const prices = new Map(poLines.map((line) => [String(line.id), Number(line.unitPrice ?? 0)]));
  const receipts = runtime.store.list("GoodsReceipt", { limit: 500, where: { poId } });
  const posted = new Set(
    receipts.filter((receipt) => receipt.status === "POSTED").map((receipt) => String(receipt.id)),
  );
  const postedLines = runtime.store
    .list("GoodsReceiptLine", { limit: 5000 })
    .filter((line) => posted.has(String(line.receiptId ?? "")));
  const receivedValue = Math.round(
    postedLines.reduce(
      (sum, line) =>
        sum + Number(line.quantity ?? 0) * (prices.get(String(line.poLineId ?? "")) ?? 0),
      0,
    ) * 100,
  ) / 100;
  const invoices = runtime.store.list("SupplierInvoice", { limit: 500, where: { poId } });
  const invoicedSoFar = Math.round(
    invoices
      .filter((invoice) => invoice.status !== "REJECTED")
      .reduce((sum, invoice) => sum + Number(invoice.amount ?? 0), 0) * 100,
  ) / 100;
  return {
    poTotal: Number(order.total ?? 0),
    receivedValue,
    invoicedSoFar,
    available: Math.round((receivedValue - invoicedSoFar) * 100) / 100,
    hasPostedReceipt: postedLines.length > 0,
  };
}

function saveSupplierInvoiceLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.invoices.create");
  const parsed = parseSupplierInvoiceInput(input);
  const order = requireClearedPurchaseOrder(parsed.poId);
  const match = purchaseOrderMatch(parsed.poId);
  if (!match) throw new ProcurementWriteError("The purchase order could not be found.");
  if (!match.hasPostedReceipt) {
    throw new ProcurementWriteError("Goods must be received before invoicing.");
  }
  if (parsed.amount > match.available + 0.005) {
    throw new ProcurementWriteError("The amount exceeds what can still be invoiced.", {
      amount: ["The amount exceeds what can still be invoiced."],
    });
  }
  const supplierId = String(order.supplierId ?? "");
  const duplicate = runtime.store
    .list("SupplierInvoice", { limit: 500, where: { supplierId }, includeHidden: true })
    .some(
      (invoice) =>
        String(invoice.invoiceNumber ?? "").trim().toLowerCase() ===
        parsed.invoiceNumber.toLowerCase(),
    );
  if (duplicate) {
    throw new ProcurementWriteError("This supplier invoice number has already been recorded.", {
      invoiceNumber: ["This supplier invoice number has already been recorded."],
    });
  }
  const supplier = runtime.store.get("Supplier", supplierId);
  const rows = supplierInvoiceRowsFromInput(parsed, {
    submittedById: userId,
    supplierId,
    supplierName: String(supplier?.name ?? ""),
  });
  const invoice = runtime.store.create("SupplierInvoice", rows.invoice, { userId });
  runtime.store.applyServerRecord("FinanceClearance", rows.clearance);
  return { id: String(invoice.id) };
}

function paySupplierInvoiceLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "procurement.invoices.pay");
  const parsed = parseSupplierInvoicePayInput(input);
  const invoice = runtime.store.get("SupplierInvoice", parsed.id);
  if (!invoice) throw new ProcurementWriteError("The supplier invoice could not be found.");
  if (invoice.status === "PAID") {
    throw new ProcurementWriteError("This invoice has already been paid.");
  }
  const clearance = localClearance("supplier_invoice", parsed.id);
  if (invoice.status !== "APPROVED" || clearance?.status !== "CLEARED") {
    throw new ProcurementWriteError("The invoice must be approved and cleared first.");
  }
  runtime.store.update(
    "SupplierInvoice",
    parsed.id,
    supplierInvoicePaymentPatch({
      userId,
      paymentMethod: parsed.paymentMethod,
      paymentReference: parsed.paymentReference ?? null,
    }),
    { userId },
  );
  return { id: parsed.id };
}

function saveChemicalSaleLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "chemical.sales.create");
  const parsed = parseChemicalSaleInput(input);
  const batch = runtime.store.get("ChemicalBatch", parsed.batchId);
  if (!batch) {
    throw new ChemicalIssueWriteError("Select a valid batch.", { batchId: ["Select a valid batch."] });
  }
  const position = chemicalAvailability([parsed.batchId]).get(parsed.batchId);
  if (parsed.quantity > (position?.available ?? 0) + 1e-9) {
    throw new ChemicalIssueWriteError("There is not enough stock for this sale.", {
      quantity: ["There is not enough stock for this sale."],
    });
  }
  const chemical = runtime.store.get("Chemical", String(batch.chemicalId ?? ""));
  const rows = chemicalSaleRowsFromInput(parsed, {
    createdById: userId,
    chemicalCode: String(chemical?.code ?? ""),
    chemicalName: String(chemical?.name ?? ""),
  });

  const sale = runtime.store.create("ChemicalSale", rows.sale, { userId });
  // The Finance sale, its line and the clearance are the server's consequence
  // of a chemical sale; they are mirrored locally without separate operations.
  runtime.store.applyServerRecord("FinanceSale", rows.financeSale);
  runtime.store.applyServerRecord("FinanceSaleLine", rows.financeLine);
  runtime.store.applyServerRecord("FinanceClearance", rows.clearance);
  return { id: String(sale.id) };
}

function saveWorkOrderLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.maintenance.create");
  const parsed = parseWorkOrderInput(input);
  if (!runtime.store.get("Machine", parsed.machineId)) {
    throw new MaintenanceWriteError("Select a valid machine.", {
      machineId: ["Select a valid machine."],
    });
  }
  const created = runtime.store.create(
    "MaintenanceWorkOrder",
    workOrderRowFromInput(parsed, { requestedById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function actOnWorkOrderLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseWorkOrderActionInput(input);
  const order = runtime.store.get("MaintenanceWorkOrder", parsed.id);
  if (!order) throw new MaintenanceWriteError("The work order could not be found.");
  const status = String(order.status ?? "");
  const nowIso = new Date().toISOString();

  if (parsed.action === "approve" || parsed.action === "cancel") {
    requireLocalPermission(permissions, "engineering.maintenance.approve");
    if (status !== "REQUESTED") {
      throw new MaintenanceWriteError("This work order has already been decided.");
    }
    if (
      parsed.action === "approve" &&
      String(order.requestedById ?? "") === userId &&
      !roles.has(SUPER_ADMIN_ROLE)
    ) {
      throw new MaintenanceWriteError("You cannot approve a work order you requested.");
    }
    runtime.store.update(
      "MaintenanceWorkOrder",
      parsed.id,
      parsed.action === "approve"
        ? { status: "APPROVED", approvedById: userId, approvedAt: nowIso }
        : { status: "CANCELLED" },
      { userId },
    );
    return { id: parsed.id };
  }

  requireLocalPermission(permissions, "engineering.maintenance.complete");
  const machineId = String(order.machineId ?? "");

  if (parsed.action === "start") {
    if (status !== "APPROVED") {
      throw new MaintenanceWriteError("Only approved work orders can be started.");
    }
    runtime.store.update(
      "MaintenanceWorkOrder",
      parsed.id,
      { status: "IN_PROGRESS", startedAt: nowIso },
      { userId },
    );
    // The server sets the machine status inside the start transition. The local
    // mirror is only queued for a user who may manage machinery, otherwise the
    // outbox would carry a machine change the server must refuse.
    if (
      machineId &&
      permissions.has("engineering.machinery.create") &&
      runtime.store.get("Machine", machineId)
    ) {
      runtime.store.update("Machine", machineId, { status: "UNDER_MAINTENANCE" }, { userId });
    }
    return { id: parsed.id };
  }

  if (status !== "IN_PROGRESS") {
    throw new MaintenanceWriteError("Only work in progress can be completed.");
  }
  const completion = workOrderCompletionPatch(parsed);
  runtime.store.update(
    "MaintenanceWorkOrder",
    parsed.id,
    { ...completion.row, completedAt: nowIso },
    { userId, serverPayload: completion.serverPayload },
  );
  if (machineId && permissions.has("engineering.machinery.create")) {
    const machine = runtime.store.get("Machine", machineId);
    if (machine && machine.status === "UNDER_MAINTENANCE") {
      runtime.store.update("Machine", machineId, { status: "OPERATIONAL" }, { userId });
    }
  }
  return { id: parsed.id };
}

function saveElutionJobLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.elution.create");
  const parsed = parseElutionInput(input);
  if (!runtime.store.get("Machine", parsed.machineId)) {
    throw new ElutionWriteError("Select a valid machine.", {
      machineId: ["Select a valid machine."],
    });
  }
  const employee = runtime.store.get("Employee", parsed.responsibleEmployeeId);
  if (!employee || employee.status !== "ACTIVE") {
    throw new ElutionWriteError("Select an active responsible employee.", {
      responsibleEmployeeId: ["Select an active responsible employee."],
    });
  }
  const created = runtime.store.create(
    "ElutionJob",
    elutionRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function verifyElutionJobLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.elution.verify");
  const parsed = parseElutionVerifyInput(input);
  const job = runtime.store.get("ElutionJob", parsed.id);
  if (!job) throw new ElutionWriteError("The elution job could not be found.");
  if (job.status !== "ESTIMATED") {
    throw new ElutionWriteError("This elution job has already been verified.");
  }
  runtime.store.update(
    "ElutionJob",
    parsed.id,
    {
      actualVerifiedOutput: String(parsed.actualVerifiedOutput),
      verificationNote: parsed.verificationNote ?? null,
      status: "VERIFIED",
      verifiedAt: new Date().toISOString(),
      verifiedById: userId,
    },
    { userId },
  );
  return { id: parsed.id };
}

function saveProductionReportLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.production.create");
  const parsed = parseProductionInput(input);
  if (parsed.machineId && !runtime.store.get("Machine", parsed.machineId)) {
    throw new ProductionSafetyWriteError("Select a valid machine.", {
      machineId: ["Select a valid machine."],
    });
  }
  const created = runtime.store.create(
    "ProductionReport",
    productionRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function saveSafetyInspectionLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.safety.create");
  const parsed = parseSafetyInput(input);
  if (parsed.machineId && !runtime.store.get("Machine", parsed.machineId)) {
    throw new ProductionSafetyWriteError("Select a valid machine.", {
      machineId: ["Select a valid machine."],
    });
  }
  const created = runtime.store.create(
    "SafetyInspection",
    safetyRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  return { id: String(created.id) };
}

function closeSafetyInspectionLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.safety.close");
  const parsed = parseSafetyCloseInput(input);
  const inspection = runtime.store.get("SafetyInspection", parsed.id);
  if (!inspection) throw new ProductionSafetyWriteError("The inspection could not be found.");
  if (inspection.status === "CLOSED") {
    throw new ProductionSafetyWriteError("This inspection is already closed.");
  }
  const existing = typeof inspection.correctiveAction === "string" ? inspection.correctiveAction : "";
  runtime.store.update(
    "SafetyInspection",
    parsed.id,
    {
      status: "CLOSED",
      closedAt: new Date().toISOString(),
      closedById: userId,
      correctiveAction: parsed.closeNote
        ? `${existing ? `${existing}\n` : ""}${parsed.closeNote}`
        : existing || null,
    },
    // The close note is not a local column; it travels in the queued payload so
    // the cloud appends it to the corrective action when the change uploads.
    { userId, serverPayload: { closeNote: parsed.closeNote ?? null } },
  );
  return { id: parsed.id };
}

function saveExpenseLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "finance.expenses.create");
  const parsed = parseExpenseInput(input);
  if (parsed.departmentId && !runtime.store.get("Department", parsed.departmentId)) {
    throw new ExpenseWriteError("Select a valid department.", {
      departmentId: ["Select a valid department."],
    });
  }
  const created = runtime.store.create("Expense", expenseRowFromInput(parsed, { createdById: userId }), {
    userId,
  });
  // Finance decides every expense through the clearance queue, so the claim
  // arrives there as PENDING exactly as the website leaves it.
  // The claim id is derived from the expense so the server's clearance and this
  // one are the same record, which is what lets a decision sync back.
  runtime.store.create(
    "FinanceClearance",
    {
      ...expenseClearanceRow(String(created.id), parsed, { requestedById: userId }),
      id: `fc-${String(created.id)}`,
    },
    { userId },
  );
  return { id: String(created.id) };
}

function payExpenseLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "finance.expenses.create");
  const parsed = parseExpensePayInput(input);
  const expense = runtime.store.get("Expense", parsed.id);
  if (!expense) throw new ExpenseWriteError("The expense could not be found.");
  if (expense.status !== "APPROVED") {
    throw new ExpenseWriteError("Only an approved expense can be paid.");
  }
  const clearance = runtime.store.list("FinanceClearance", {
    where: { sourceType: "expense", sourceId: parsed.id },
    limit: 1,
  })[0];
  if (!clearance || clearance.status !== "CLEARED") {
    throw new ExpenseWriteError("This expense has not been cleared by Finance.");
  }
  runtime.store.update("Expense", parsed.id, expensePaymentRow(parsed, { paidById: userId }), {
    userId,
  });
  return { id: parsed.id };
}

function goldLocalRows(resource: string): Array<Record<string, unknown>> {
  if (!runtime) throw new Error("No local profile is open.");
  return runtime.store.list(resource, { limit: 20_000, includeHidden: true });
}

/** Fine grams still sellable at a location (balance minus submitted sales). */
function goldAvailableFine(locationId: string): number {
  return availableFineAt(goldLocalRows("GoldMovement"), goldLocalRows("GoldSale"), locationId);
}

function saveKycLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.kyc.create");
  const parsed = parseKycInput(input);
  assertNotDuplicateKyc(goldLocalRows("SellerKyc"), parsed);
  const created = runtime.store.create("SellerKyc", kycRowFromInput(parsed, { createdById: userId }), {
    userId,
  });
  return { id: String(created.id) };
}

function decideKycLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.kyc.verify");
  const parsed = parseKycDecisionInput(input);
  const kyc = runtime.store.get("SellerKyc", parsed.id);
  if (!kyc) throw new GoldWriteError("The seller could not be found.");
  if (kyc.status !== "PENDING") throw new GoldWriteError("This seller has already been reviewed.");
  if (kyc.createdById === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new GoldWriteError("You cannot review a seller you registered yourself.");
  }
  runtime.store.update(
    "SellerKyc",
    parsed.id,
    kycDecisionPatch({ decision: parsed.decision, note: parsed.note, userId }),
    { userId },
  );
  return { id: parsed.id };
}

function saveGoldPurchaseLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.purchases.create");
  const parsed = parseGoldPurchaseInput(input);
  const kyc = runtime.store.get("SellerKyc", parsed.kycId);
  if (!kyc) throw new GoldWriteError("The seller could not be found.");
  if (kyc.status !== "VERIFIED") {
    throw new GoldWriteError("The seller's due diligence must be verified first.", {
      kycId: ["The seller's due diligence must be verified first."],
    });
  }
  const rows = goldPurchaseRowsFromInput(parsed, {
    createdById: userId,
    sellerName: String(kyc.legalName ?? ""),
  });
  const created = runtime.store.create("GoldPurchase", rows.purchase, { userId });
  runtime.store.applyServerRecord("FinanceClearance", rows.clearance);
  return { id: String(created.id) };
}

function receiveGoldPurchaseLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.purchases.receive");
  const parsed = parsePurchaseCustodyInput(input);
  const purchase = runtime.store.get("GoldPurchase", parsed.purchaseId);
  if (!purchase) throw new GoldWriteError("The purchase could not be found.");
  const clearance = localClearance("gold_purchase", parsed.purchaseId);
  if (purchase.status !== "APPROVED" || clearance?.status !== "CLEARED") {
    throw new GoldWriteError("The purchase must be approved and cleared first.");
  }
  const location = runtime.store.get("Location", parsed.locationId);
  if (!location) throw new GoldWriteError("The location could not be found.");
  const kyc = runtime.store.get("SellerKyc", String(purchase.kycId ?? ""));
  const rows = purchaseCustodyRows(purchase, {
    locationId: parsed.locationId,
    userId,
    sellerName: String(kyc?.legalName ?? "the seller"),
  });
  runtime.store.update(
    "GoldPurchase",
    parsed.purchaseId,
    { ...rows.patch, custodyNote: parsed.custodyNote },
    { userId },
  );
  runtime.store.applyServerRecord("GoldLot", rows.lot);
  runtime.store.applyServerRecord("GoldMovement", rows.movement);
  return { id: parsed.purchaseId };
}

function saveGoldTransferLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.transfers.create");
  const parsed = parseGoldTransferInput(input);
  for (const locationId of [parsed.fromLocationId, parsed.toLocationId]) {
    if (!runtime.store.get("Location", locationId)) {
      throw new GoldWriteError("The location could not be found.");
    }
  }
  const fineWeight = roundGrams(parsed.grossWeight * parsed.purity);
  if (goldAvailableFine(parsed.fromLocationId) + 0.00001 < fineWeight) {
    throw new GoldWriteError("There is not enough gold at that location.", {
      grossWeight: ["There is not enough gold at that location."],
    });
  }
  const rows = goldTransferRowsFromInput(parsed, { createdById: userId });
  const created = runtime.store.create("GoldTransfer", rows.transfer, { userId });
  runtime.store.applyServerRecord("GoldMovement", rows.movement);
  return { id: String(created.id) };
}

function receiveGoldTransferLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.transfers.receive");
  const parsed = parseTransferReceiveInput(input);
  const transfer = runtime.store.get("GoldTransfer", parsed.id);
  if (!transfer) throw new GoldWriteError("The transfer could not be found.");
  if (transfer.status !== "IN_TRANSIT") {
    throw new GoldWriteError("This transfer has already been received.");
  }
  if (transfer.createdById === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new GoldWriteError("You cannot receive a transfer you dispatched yourself.");
  }
  const rows = transferReceiveRows(transfer, { userId });
  runtime.store.update(
    "GoldTransfer",
    parsed.id,
    { ...rows.patch, receiveNote: parsed.receiveNote },
    { userId },
  );
  runtime.store.applyServerRecord("GoldMovement", rows.movement);
  return { id: parsed.id };
}

function saveGoldSaleLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "gold.sales.create");
  const parsed = parseGoldSaleInput(input);
  if (!runtime.store.get("Location", parsed.locationId)) {
    throw new GoldWriteError("The location could not be found.");
  }
  const fineWeight = roundGrams(parsed.grossWeight * parsed.purity);
  if (goldAvailableFine(parsed.locationId) + 0.00001 < fineWeight) {
    throw new GoldWriteError("There is not enough gold at that location.", {
      grossWeight: ["There is not enough gold at that location."],
    });
  }
  const rows = goldSaleRowsFromInput(parsed, { createdById: userId });
  const created = runtime.store.create("GoldSale", rows.sale, { userId });
  runtime.store.applyServerRecord("FinanceClearance", rows.clearance);
  return { id: String(created.id) };
}

function decideClearanceLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "finance.clearance.act");
  const parsed = parseClearanceDecisionInput(input);
  const clearance = runtime.store.get("FinanceClearance", parsed.id);
  if (!clearance) throw new ClearanceWriteError("The claim could not be found.");
  if (clearance.status !== "PENDING") {
    throw new ClearanceWriteError("This claim has already been decided.");
  }
  if (clearance.requestedById === userId && !roles.has(SUPER_ADMIN_ROLE)) {
    throw new ClearanceWriteError("You cannot decide a claim you raised yourself.");
  }

  const now = runtime.store.now();
  const update = clearanceSourceUpdate(String(clearance.sourceType), parsed.decision, {
    actorId: userId,
    note: parsed.note,
    now,
  });
  if (!update) {
    throw new ClearanceWriteError(
      "This claim moves stock or ledgers when it is decided, so it can only be decided while connected.",
    );
  }

  const source = runtime.store.get(update.resource, String(clearance.sourceId));
  if (!source) throw new ClearanceWriteError("The record this claim is about is not on this computer.");
  if (update.expectedStatuses.length > 0 && !update.expectedStatuses.includes(String(source.status))) {
    throw new ClearanceWriteError("The record this claim is about is not ready for this decision.");
  }

  if (update.resource === "GoldSale" && parsed.decision === "CLEARED") {
    // The sale's own reservation is not a competing one, exactly as the server
    // filters it out before it approves a gold sale.
    const others = goldLocalRows("GoldSale").filter((sale) => sale.id !== source.id);
    const available = availableFineAt(goldLocalRows("GoldMovement"), others, String(source.locationId ?? ""));
    if (Number(source.fineWeight ?? 0) > available + 0.00001) {
      throw new ClearanceWriteError("There is not enough gold at that location for this sale.");
    }
  }

  if (update.resource === "SupplierInvoice" && parsed.decision === "CLEARED") {
    const poId = String(source.poId ?? "");
    const failure = supplierInvoiceMatchFailure({
      invoice: source,
      purchaseOrder: runtime.store.get("PurchaseOrder", poId),
      poLines: runtime.store.list("PurchaseOrderLine", { limit: 500, where: { poId } }),
      receipts: runtime.store.list("GoodsReceipt", { limit: 500, where: { poId } }),
      receiptLines: runtime.store.list("GoodsReceiptLine", { limit: 5_000 }),
      invoices: runtime.store.list("SupplierInvoice", { limit: 500, where: { poId } }),
    });
    if (failure) throw new ClearanceWriteError(failure);
  }

  runtime.store.update(
    "FinanceClearance",
    parsed.id,
    {
      status: parsed.decision,
      decidedById: userId,
      decidedAt: now,
      decisionNote: parsed.note,
    },
    { userId },
  );
  // The decision itself is the operation that uploads; the source's new state is
  // derived from it on the server, so it is written here without a second op.
  if (Object.keys(update.patch).length > 0) {
    runtime.store.applyServerRecord(update.resource, { ...source, ...update.patch });
  }
  if (update.resource === "GoldSale" && parsed.decision === "CLEARED") {
    runtime.store.applyServerRecord(
      "GoldMovement",
      goldSaleMovementRow(source, { userId, at: now }),
    );
  }
  return { id: parsed.id };
}

function saveSaleLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "finance.sales.create");
  const parsed = parseSaleInput(input);
  const rows = saleRowsFromInput(parsed, { createdById: userId });
  // The invoice's lines are not a local column, so they travel with the create
  // operation (the server builds the invoice and its lines in one transaction).
  const created = runtime.store.create("FinanceSale", rows.sale, {
    userId,
    serverPayload: { lines: rows.lines },
  });
  for (const line of rows.lines) {
    runtime.store.create("FinanceSaleLine", line, { userId });
  }
  runtime.store.create("FinanceClearance", rows.clearance, { userId });
  return { id: String(created.id) };
}

function saveSalePaymentLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "finance.sales.create");
  const parsed = parseSalePaymentInput(input);
  const sale = runtime.store.get("FinanceSale", parsed.saleId);
  if (!sale) throw new SaleWriteError("The invoice could not be found.");
  if (sale.status !== "POSTED") {
    throw new SaleWriteError("Only a posted invoice accepts payments.");
  }
  const pending = runtime.store
    .list("SalePayment", { where: { saleId: parsed.saleId, status: "PENDING" } })
    .reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const outstanding = (Number(sale.total) || 0) - (Number(sale.paidAmount) || 0);
  const available = Math.round((outstanding - pending) * 100) / 100;
  if (parsed.amount > available + 0.005) {
    throw new SaleWriteError("The payment is more than the outstanding balance.");
  }
  const rows = salePaymentRowsFromInput(parsed, {
    userId,
    customerName: typeof sale.customerName === "string" ? sale.customerName : "customer",
  });
  const created = runtime.store.create("SalePayment", rows.payment, { userId });
  runtime.store.create("FinanceClearance", rows.clearance, { userId });
  return { id: String(created.id) };
}

function requireDebtPermission(permissions: Set<string>, accountType: string): void {
  if (permissions.has("finance.debts.manage")) return;
  if (accountType === "MINER" && permissions.has("finance.miner_advances.create")) return;
  throw new Error("You do not have permission to perform this action.");
}

function debtTransactionRows(accountId: string): Array<{ id?: string; type: string; amount: number; status: string }> {
  if (!runtime) return [];
  return (runtime.store.list("DebtTransaction", { where: { accountId }, limit: 5_000 }) as Array<
    Record<string, unknown>
  >).map((row) => ({
    id: String(row.id),
    type: String(row.type),
    amount: Number(row.amount) || 0,
    status: String(row.status),
  }));
}

function saveDebtorAccountLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseDebtorAccountInput(input);
  requireDebtPermission(permissions, parsed.type);
  const duplicate = (
    runtime.store.list("DebtorAccount", { where: { type: parsed.type }, limit: 5_000 }) as Array<
      Record<string, unknown>
    >
  ).some((row) => String(row.name).trim().toLowerCase() === parsed.name.toLowerCase());
  if (duplicate) {
    throw new DebtWriteError("An account with this name already exists for this type.", {
      name: ["An account with this name already exists for this type."],
    });
  }
  const created = runtime.store.create("DebtorAccount", accountRowFromInput(parsed, { createdById: userId }), {
    userId,
  });
  return { id: String(created.id) };
}

function updateDebtorAccountLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseDebtorAccountUpdateInput(input);
  const account = runtime.store.get("DebtorAccount", parsed.accountId);
  if (!account) throw new DebtWriteError("The account could not be found.");
  const canManage =
    permissions.has("finance.debts.manage") ||
    (account.type === "MINER" &&
      permissions.has("finance.miner_advances.create") &&
      account.createdById === userId);
  if (!canManage) throw new Error("You do not have permission to perform this action.");
  runtime.store.update(
    "DebtorAccount",
    parsed.accountId,
    {
      name: parsed.name,
      phone: parsed.phone ?? null,
      email: parsed.email ?? null,
      notes: parsed.notes ?? null,
    },
    { userId },
  );
  return { id: parsed.accountId };
}

function deleteDebtorAccountLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const raw = input as { accountId?: unknown } | null;
  const accountId = typeof raw?.accountId === "string" ? raw.accountId.trim() : "";
  const account = runtime.store.get("DebtorAccount", accountId);
  if (!account) throw new DebtWriteError("The account could not be found.");
  const canManage =
    permissions.has("finance.debts.manage") ||
    (account.type === "MINER" &&
      permissions.has("finance.miner_advances.create") &&
      account.createdById === userId);
  if (!canManage) throw new Error("You do not have permission to perform this action.");

  const transactions = debtTransactionRows(accountId);
  if (transactions.some((row) => row.status === "APPROVED")) {
    throw new DebtWriteError("Accounts with approved transactions stay on the books.");
  }
  const clearances = transactions.map((row) =>
    runtime!.store.list("FinanceClearance", {
      where: { sourceType: "debt_transaction", sourceId: String(row.id) },
      limit: 1,
    })[0],
  );
  if (clearances.some((clearance) => clearance?.status === "CLEARED")) {
    throw new DebtWriteError("Accounts with cleared transactions stay on the books.");
  }
  for (const [index, transaction] of transactions.entries()) {
    const clearance = clearances[index];
    if (clearance) runtime.store.applyServerDeletion("FinanceClearance", String(clearance.id));
    runtime.store.remove("DebtTransaction", String(transaction.id), { userId });
  }
  runtime.store.remove("DebtorAccount", accountId, { userId });
  return { id: accountId };
}

function saveDebtTransactionLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseDebtTransactionInput(input);
  const account = runtime.store.get("DebtorAccount", parsed.accountId);
  if (!account) throw new DebtWriteError("The account could not be found.");
  requireDebtPermission(permissions, String(account.type));

  if (parsed.type === "REPAYMENT" || parsed.type === "CREDIT") {
    const available = repaymentCapacity(debtTransactionRows(parsed.accountId));
    if (parsed.amount > available + 0.005) {
      throw new DebtWriteError("The repayment is more than the outstanding balance.");
    }
  }
  const created = runtime.store.create(
    "DebtTransaction",
    transactionRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  runtime.store.create(
    "FinanceClearance",
    transactionClearanceRow(String(created.id), parsed, {
      accountName: String(account.name),
      requestedById: userId,
    }),
    { userId },
  );
  return { id: String(created.id) };
}

function updateDebtTransactionLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseDebtTransactionUpdateInput(input);
  const transaction = runtime.store.get("DebtTransaction", parsed.transactionId);
  if (!transaction) throw new DebtWriteError("The transaction could not be found.");
  const account = runtime.store.get("DebtorAccount", parsed.accountId);
  if (!account || transaction.accountId !== parsed.accountId) {
    throw new DebtWriteError("The account could not be found.");
  }
  const canCreate =
    permissions.has("finance.debts.manage") ||
    (account.type === "MINER" && permissions.has("finance.miner_advances.create"));
  const canModify =
    canCreate &&
    (transaction.createdById === userId || permissions.has("finance.debts.manage")) &&
    (transaction.status === "PENDING" || transaction.status === "REJECTED");
  if (!canModify) {
    throw new DebtWriteError(
      transaction.status === "APPROVED"
        ? "An approved transaction moves the ledger when it is corrected, so it can only be changed while connected."
        : "You are not allowed to change this transaction.",
    );
  }
  if (parsed.type === "REPAYMENT" || parsed.type === "CREDIT") {
    const available = repaymentCapacity(debtTransactionRows(parsed.accountId), parsed.transactionId);
    if (parsed.amount > available + 0.005) {
      throw new DebtWriteError("The repayment is more than the outstanding balance.");
    }
  }

  runtime.store.update(
    "DebtTransaction",
    parsed.transactionId,
    {
      type: parsed.type,
      amount: String(parsed.amount),
      transactionDate: parsed.transactionDate,
      reference: parsed.reference ?? null,
      notes: parsed.notes ?? null,
      status: "PENDING",
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
    { userId },
  );
  // The clearance follows the corrected draft; the server refreshes it inside
  // the transaction update, so it is written here without its own operation.
  const clearance = runtime.store.list("FinanceClearance", {
    where: { sourceType: "debt_transaction", sourceId: parsed.transactionId },
    limit: 1,
  })[0];
  if (clearance) {
    runtime.store.applyServerRecord("FinanceClearance", {
      ...clearance,
      description: `${parsed.type} for ${String(account.name)}`,
      amount: String(parsed.amount),
      status: "PENDING",
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    });
  }
  return { id: parsed.transactionId };
}

function deleteDebtTransactionLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const raw = input as { transactionId?: unknown } | null;
  const transactionId = typeof raw?.transactionId === "string" ? raw.transactionId.trim() : "";
  const transaction = runtime.store.get("DebtTransaction", transactionId);
  if (!transaction) throw new DebtWriteError("The transaction could not be found.");
  const account = runtime.store.get("DebtorAccount", String(transaction.accountId));
  if (!account) throw new DebtWriteError("The account could not be found.");
  const canCreate =
    permissions.has("finance.debts.manage") ||
    (account.type === "MINER" && permissions.has("finance.miner_advances.create"));
  const canModify =
    canCreate &&
    (transaction.createdById === userId || permissions.has("finance.debts.manage")) &&
    (transaction.status === "PENDING" || transaction.status === "REJECTED");
  if (!canModify) {
    throw new DebtWriteError(
      transaction.status === "APPROVED"
        ? "An approved transaction moves the ledger when it is withdrawn, so it can only be deleted while connected."
        : "You are not allowed to change this transaction.",
    );
  }
  const clearance = runtime.store.list("FinanceClearance", {
    where: { sourceType: "debt_transaction", sourceId: transactionId },
    limit: 1,
  })[0];
  if (clearance?.status === "CLEARED") {
    throw new DebtWriteError("A cleared transaction cannot be withdrawn from the desktop.");
  }
  if (clearance) runtime.store.applyServerDeletion("FinanceClearance", String(clearance.id));
  runtime.store.remove("DebtTransaction", transactionId, { userId });
  return { id: transactionId };
}

function saveSalaryAdvanceLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  if (!permissions.has("finance.salary_advances.create")) {
    throw new Error("You do not have permission to perform this action.");
  }
  const parsed = parseSalaryAdvanceInput(input);
  const employee = runtime.store.get("Employee", parsed.employeeId);
  if (!employee || employee.status !== "ACTIVE") {
    throw new AdvanceWriteError("Select an active employee.", {
      employeeId: ["Select an active employee."],
    });
  }
  const created = runtime.store.create(
    "SalaryAdvance",
    advanceRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  runtime.store.create(
    "FinanceClearance",
    advanceClearanceRow(String(created.id), parsed, {
      employeeName: String(employee.fullName),
      requestedById: userId,
    }),
    { userId },
  );
  return { id: String(created.id) };
}

function paySalaryAdvanceLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  if (!permissions.has("finance.salary_advances.create")) {
    throw new Error("You do not have permission to perform this action.");
  }
  const parsed = parseSalaryAdvancePayInput(input);
  const advance = runtime.store.get("SalaryAdvance", parsed.advanceId);
  if (!advance) throw new AdvanceWriteError("The advance could not be found.");
  if (advance.status !== "APPROVED") {
    throw new AdvanceWriteError("Only an approved advance can be paid.");
  }
  const clearance = runtime.store.list("FinanceClearance", {
    where: { sourceType: "salary_advance", sourceId: parsed.advanceId },
    limit: 1,
  })[0];
  if (clearance?.status !== "CLEARED") {
    throw new AdvanceWriteError("This advance has not been cleared by Finance.");
  }
  runtime.store.update(
    "SalaryAdvance",
    parsed.advanceId,
    advancePaymentRow(parsed, { paidById: userId }),
    { userId },
  );
  return { id: parsed.advanceId };
}

function localRows(resource: string, limit: number): Array<Record<string, unknown>> {
  if (!runtime) return [];
  return runtime.store.list(resource, { limit }) as Array<Record<string, unknown>>;
}

function payrollRowsFor(runId: string, year: number, month: number) {
  return buildPayrollRows({
    runId,
    year,
    month,
    employees: localRows("Employee", 5_000),
    bands: localRows("PayrollTaxBand", 200),
    settings: localRows("FinanceSetting", 50),
    advances: localRows("SalaryAdvance", 5_000),
    recoveries: localRows("SalaryAdvanceRecovery", 20_000),
    items: localRows("PayrollItem", 20_000),
    runs: localRows("PayrollRun", 500),
  });
}

function writePayrollRows(
  rows: { items: Array<Record<string, unknown>>; recoveries: Array<Record<string, unknown>> },
  userId: string,
) {
  if (!runtime) return;
  for (const recovery of rows.recoveries) {
    // Lines carry their own recovery on the server, so the local row follows
    // without a second operation.
    runtime.store.applyServerRecord("SalaryAdvanceRecovery", recovery);
  }
  for (const item of rows.items) {
    const existing = runtime.store.get("PayrollItem", String(item.id));
    if (existing) {
      runtime.store.update("PayrollItem", String(item.id), item, { userId });
    } else {
      runtime.store.create("PayrollItem", item, { userId });
    }
  }
}

function generatePayrollRunLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  if (!permissions.has("finance.payroll.create")) {
    throw new Error("You do not have permission to perform this action.");
  }
  const parsed = parsePayrollGenerateInput(input);
  const existing = localRows("PayrollRun", 5_000).find(
    (run) => Number(run.year) === parsed.year && Number(run.month) === parsed.month,
  );
  if (existing) {
    throw new PayrollWriteError("A payroll run already exists for this period.");
  }
  const run = runtime.store.create(
    "PayrollRun",
    payrollRunRowFromInput(parsed, { createdById: userId }),
    { userId },
  );
  const rows = payrollRowsFor(String(run.id), parsed.year, parsed.month);
  writePayrollRows(rows, userId);
  return { id: String(run.id) };
}

function recalculatePayrollRunLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  if (!permissions.has("finance.payroll.create")) {
    throw new Error("You do not have permission to perform this action.");
  }
  const { runId } = parsePayrollRunActionInput(input);
  const run = runtime.store.get("PayrollRun", runId);
  if (!run) throw new PayrollWriteError("The payroll run could not be found.");
  if (run.status !== "DRAFT") {
    throw new PayrollWriteError("Only a draft payroll run can be recalculated.");
  }
  const rows = payrollRowsFor(runId, Number(run.year), Number(run.month));
  const keep = new Set(rows.items.map((item) => String(item.id)));
  const runItems = new Set(
    localRows("PayrollItem", 20_000)
      .filter((item) => String(item.runId) === runId)
      .map((item) => String(item.id)),
  );
  for (const item of localRows("PayrollItem", 20_000)) {
    if (String(item.runId) !== runId || keep.has(String(item.id))) continue;
    runtime.store.remove("PayrollItem", String(item.id), { userId });
  }
  for (const recovery of localRows("SalaryAdvanceRecovery", 20_000)) {
    if (runItems.has(String(recovery.payrollItemId))) {
      runtime.store.applyServerDeletion("SalaryAdvanceRecovery", String(recovery.id));
    }
  }
  writePayrollRows(rows, userId);
  return { id: runId };
}

function submitPayrollRunLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  if (!permissions.has("finance.payroll.create")) {
    throw new Error("You do not have permission to perform this action.");
  }
  const { runId } = parsePayrollRunActionInput(input);
  const run = runtime.store.get("PayrollRun", runId);
  if (!run) throw new PayrollWriteError("The payroll run could not be found.");
  if (run.status !== "DRAFT") {
    throw new PayrollWriteError("Only a draft payroll run can be submitted.");
  }
  const items = localRows("PayrollItem", 20_000).filter((item) => String(item.runId) === runId);
  if (items.length === 0) {
    throw new PayrollWriteError("This payroll run has no lines yet.");
  }
  const netTotal = payrollNetTotal(items);
  runtime.store.update("PayrollRun", runId, payrollSubmittedRow(new Date().toISOString()), { userId });
  runtime.store.create(
    "FinanceClearance",
    payrollClearanceRow({
      runId,
      year: Number(run.year),
      month: Number(run.month),
      netTotal,
      requestedById: userId,
    }),
    { userId },
  );
  return { id: runId };
}

function postPayrollRunLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  if (!permissions.has("finance.payroll.post")) {
    throw new Error("You do not have permission to perform this action.");
  }
  const { runId } = parsePayrollRunActionInput(input);
  const run = runtime.store.get("PayrollRun", runId);
  if (!run) throw new PayrollWriteError("The payroll run could not be found.");
  if (run.status !== "APPROVED") {
    throw new PayrollWriteError("Only an approved payroll run can be posted.");
  }
  const clearance = runtime.store.list("FinanceClearance", {
    where: { sourceType: "payroll_run", sourceId: runId },
    limit: 1,
  })[0];
  if (clearance?.status !== "CLEARED") {
    throw new PayrollWriteError("This payroll run has not been cleared by Finance.");
  }
  runtime.store.update("PayrollRun", runId, payrollPostedRow(new Date().toISOString(), userId), {
    userId,
  });
  return { id: runId };
}

function requireTaxPermission(permissions: Set<string>): void {
  if (!permissions.has("finance.tax.assess")) {
    throw new Error("You do not have permission to perform this action.");
  }
}

function localTaxRule(row: Record<string, unknown>): EffectiveTaxRule {
  return {
    id: typeof row.id === "string" ? row.id : undefined,
    key: String(row.key ?? ""),
    taxType: String(row.taxType ?? ""),
    label: String(row.label ?? ""),
    rate: Number(row.rate),
    effectiveFrom: String(row.effectiveFrom ?? ""),
    effectiveTo: row.effectiveTo === null || row.effectiveTo === undefined ? null : String(row.effectiveTo),
    threshold: row.threshold === null || row.threshold === undefined ? null : Number(row.threshold),
    configuration:
      row.configuration && typeof row.configuration === "object"
        ? (row.configuration as Record<string, unknown>)
        : {},
    sourceTitle: String(row.sourceTitle ?? ""),
    sourceUrl: String(row.sourceUrl ?? ""),
    notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
    isActive: row.isActive === true,
  };
}

/**
 * Creates a company-tax estimate while disconnected: the mirrored rule and
 * institution profile value it here, the row appears in the local register at
 * once, and it is queued for the server — which recalculates it for itself.
 */
function createCompanyTaxCalculationLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "finance.tax.create");
  const parsed = parseTaxCalculationInput(input);

  const rules = (runtime.store.list("CompanyTaxRule", { limit: 5_000 }) as Array<Record<string, unknown>>)
    .map(localTaxRule)
    .filter((rule) => rule.taxType === parsed.taxType && rule.key === parsed.ruleKey);
  const profileRow = runtime.store.get("CompanyTaxProfile", "company");
  const profile = {
    id: "company",
    legalName: profileRow ? String(profileRow.legalName ?? "") : "",
    tin: profileRow ? String(profileRow.tin ?? "") : "",
    jurisdiction: profileRow ? String(profileRow.jurisdiction ?? "") : "",
    taxYearStartMonth:
      profileRow && profileRow.taxYearStartMonth !== null && profileRow.taxYearStartMonth !== undefined
        ? Number(profileRow.taxYearStartMonth)
        : null,
    configuration:
      profileRow?.configuration && typeof profileRow.configuration === "object"
        ? (profileRow.configuration as Record<string, unknown>)
        : {},
  };

  const selection = selectEffectiveRule(
    rules,
    parsed.taxType,
    {
      periodStart: new Date(`${parsed.periodStart}T00:00:00.000Z`),
      periodEnd: new Date(`${parsed.periodEnd}T00:00:00.000Z`),
    },
    parsed.ruleKey,
  );
  if (!selection.ok) throw new TaxWriteError(selection.message);

  const existing = runtime.store.list("CompanyTaxCalculation", {
    limit: 5_000,
    includeHidden: true,
  }) as Array<Record<string, unknown>>;
  if (duplicateCalculation(existing, parsed, selection.rule.id ?? null)) {
    throw new TaxWriteError("An estimate for this period and rule already exists.");
  }

  const id = randomUUID();
  const { row, serverPayload } = localCalculationRow(parsed, selection.rule, profile, { id, userId });
  runtime.store.create("CompanyTaxCalculation", row, { userId, serverPayload });
  return { id };
}

function recordTaxAssessmentLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireTaxPermission(permissions);
  const parsed = parseTaxAssessmentInput(input);
  const calculation = runtime.store.get("CompanyTaxCalculation", parsed.calculationId);
  if (!calculation) throw new TaxWriteError("The tax calculation could not be found.");
  if (calculation.status !== "ESTIMATED") {
    throw new TaxWriteError("Only an estimated calculation can be assessed.");
  }
  runtime.store.update(
    "CompanyTaxCalculation",
    parsed.calculationId,
    taxAssessmentRow(parsed, { userId }),
    { userId },
  );
  return { id: parsed.calculationId };
}

function recordTaxPaymentLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireTaxPermission(permissions);
  const parsed = parseTaxPaymentInput(input);
  const calculation = runtime.store.get("CompanyTaxCalculation", parsed.calculationId);
  if (!calculation) throw new TaxWriteError("The tax calculation could not be found.");
  runtime.store.update(
    "CompanyTaxCalculation",
    parsed.calculationId,
    taxPaymentRow(
      {
        status: String(calculation.status),
        assessedAmount: calculation.assessedAmount,
        paidAmount: calculation.paidAmount,
      },
      parsed,
      { userId },
    ),
    { userId },
  );
  return { id: parsed.calculationId };
}

function setMachineStatusLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "engineering.machinery.create");
  const parsed = parseMachineStatusInput(input);
  const existing = runtime.store.get("Machine", parsed.id);
  if (!existing) throw new MachineWriteError("The machine could not be found.");
  if (existing.status === parsed.status) return { id: parsed.id };
  runtime.store.update("Machine", parsed.id, { status: parsed.status }, { userId });
  return { id: parsed.id };
}

function assertEmployeeReferences(input: ReturnType<typeof parseEmployeeInput>): void {
  if (!runtime) return;
  if (!runtime.store.get("Department", input.departmentId)) {
    throw new EmployeeWriteError("Select a valid department.", {
      departmentId: ["Select a valid department."],
    });
  }
  if (input.positionId && !runtime.store.get("Position", input.positionId)) {
    throw new EmployeeWriteError("Select a valid position.", { positionId: ["Select a valid position."] });
  }
  if (input.supervisorId) {
    const supervisor = runtime.store.get("Employee", input.supervisorId);
    if (!supervisor || supervisor.status !== "ACTIVE" || supervisor.id === input.id) {
      throw new EmployeeWriteError("Select a valid supervisor.", {
        supervisorId: ["Select a valid supervisor."],
      });
    }
  }
}

function saveEmployeeLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseEmployeeInput(input);
  const isUpdate = Boolean(parsed.id);
  requireLocalPermission(permissions, isUpdate ? "management.employees.edit" : "management.employees.create");
  assertEmployeeReferences(parsed);

  const canSeeSensitive = permissions.has("management.sensitive.view");
  if (!canSeeSensitive && sensitiveFieldsPresent(parsed).length > 0) {
    throw new Error("You do not have permission to edit sensitive employee fields.");
  }

  const rows = runtime.store.list("Employee", { limit: 5_000, includeHidden: true }) as Array<
    Record<string, unknown>
  >;

  if (isUpdate) {
    const existing = runtime.store.get("Employee", parsed.id as string);
    if (!existing) throw new EmployeeWriteError("The employee could not be found.");
    if (existing.status === "ARCHIVED") {
      throw new EmployeeWriteError("Archived employees cannot be edited.");
    }
    assertNotDuplicate(rows, parsed, parsed.id);
    const row = employeeRowFromInput(parsed, { createdById: userId, canSeeSensitive });
    delete row.createdById;
    delete row.status;
    if (!canSeeSensitive) {
      // Never clear sensitive fields the user cannot see.
      for (const field of ["nidaNumber", "salaryGrade", "basicSalaryTzs", "bankName", "bankAccount"]) {
        delete row[field];
      }
    }
    runtime.store.update("Employee", parsed.id as string, row, { userId });
    return { id: parsed.id as string };
  }

  assertNotDuplicate(rows, parsed);
  const created = runtime.store.create(
    "Employee",
    employeeRowFromInput(parsed, { createdById: userId, canSeeSensitive }),
    { userId },
  );
  return { id: String(created.id) };
}

function archiveEmployeeLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.employees.archive");
  const parsed = parseArchiveInput(input);
  const existing = runtime.store.get("Employee", parsed.id);
  if (!existing) throw new EmployeeWriteError("The employee could not be found.");
  if (existing.status === "ARCHIVED") {
    throw new EmployeeWriteError("This employee is already archived.");
  }
  runtime.store.update(
    "Employee",
    parsed.id,
    {
      status: "ARCHIVED",
      archivedAt: new Date().toISOString(),
      archiveReason: parsed.reason,
    },
    { userId },
  );
  // The server terminates active contracts when the archive uploads; mirror
  // that locally so the offline contract list is not misleading.
  runtime.store.raw
    .prepare(
      `UPDATE "EmploymentContract" SET "status" = 'TERMINATED', "updatedAt" = ?
       WHERE "employeeId" = ? AND "status" = 'ACTIVE'`,
    )
    .run(new Date().toISOString(), parsed.id);
  return { id: parsed.id };
}

function saveCasualWorkerLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.casual_workers.create");
  const parsed = parseCasualWorkerInput(input);
  if (!runtime.store.get("Department", parsed.departmentId)) {
    throw new HrWriteError("Select a valid department.", {
      departmentId: ["Select a valid department."],
    });
  }
  const rows = runtime.store.list("CasualWorker", { limit: 5_000, includeHidden: true }) as Array<
    Record<string, unknown>
  >;
  const duplicate = rows.some(
    (row) =>
      String(row.fullName ?? "").trim().toLocaleLowerCase("en") ===
      parsed.fullName.toLocaleLowerCase("en"),
  );
  if (duplicate) {
    throw new HrWriteError("A casual worker with this name already exists.", {
      fullName: ["A casual worker with this name already exists."],
    });
  }
  const created = runtime.store.create(
    "CasualWorker",
    {
      fullName: parsed.fullName,
      phone: parsed.phone,
      fromField: parsed.fromField ?? null,
      relativeContacts: parsed.relativeContacts ?? null,
      departmentId: parsed.departmentId,
      dailyRate: parsed.dailyRate,
      startDate: parsed.startDate,
      status: "ACTIVE",
      notes: parsed.notes ?? null,
    },
    { userId },
  );
  return { id: String(created.id) };
}

function addCasualAssignmentLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.casual_workers.create");
  const parsed = parseCasualAssignmentInput(input);
  const worker = runtime.store.get("CasualWorker", parsed.workerId);
  if (!worker) throw new HrWriteError("The casual worker could not be found.");
  if (worker.status !== "ACTIVE") {
    throw new HrWriteError("Inactive casual workers cannot receive new assignments.");
  }
  const created = runtime.store.create(
    "CasualAssignment",
    {
      workerId: parsed.workerId,
      workDate: parsed.workDate,
      description: parsed.description,
      days: parsed.days,
      departmentId: typeof worker.departmentId === "string" ? worker.departmentId : null,
    },
    { userId },
  );
  return { id: String(created.id) };
}

function markCasualWorkerInactiveLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.casual_workers.create");
  const id = parseCasualWorkerId(input);
  const worker = runtime.store.get("CasualWorker", id);
  if (!worker) throw new HrWriteError("The casual worker could not be found.");
  if (worker.status !== "ACTIVE") {
    throw new HrWriteError("This casual worker is already inactive.");
  }
  runtime.store.update(
    "CasualWorker",
    id,
    {
      status: "INACTIVE",
      endDate: worker.endDate ?? new Date().toISOString().slice(0, 10),
    },
    { userId },
  );
  return { id };
}

function saveContractLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseContractInput(input);
  const employee = runtime.store.get("Employee", parsed.employeeId);
  if (!employee) throw new HrWriteError("The employee could not be found.");
  if (employee.status !== "ACTIVE") {
    throw new HrWriteError("Contracts can only be created for active employees.");
  }
  if (parsed.previousContractId) {
    requireLocalPermission(permissions, "management.contracts.renew");
    const previous = runtime.store.get("EmploymentContract", parsed.previousContractId);
    if (!previous || previous.status !== "ACTIVE" || previous.employeeId !== parsed.employeeId) {
      throw new HrWriteError("This contract can no longer be renewed.");
    }
  } else {
    requireLocalPermission(permissions, "management.contracts.create");
  }

  const contracts = runtime.store.list("EmploymentContract", {
    limit: 5_000,
    where: { employeeId: parsed.employeeId },
    includeHidden: true,
  }) as Array<Record<string, unknown>>;
  const version = contracts.reduce((max, row) => Math.max(max, Number(row.version ?? 0)), 0) + 1;

  const created = runtime.store.create(
    "EmploymentContract",
    {
      employeeId: parsed.employeeId,
      version,
      startDate: parsed.startDate,
      endDate: parsed.endDate ?? null,
      status: "ACTIVE",
      notes: parsed.notes ?? null,
    },
    { userId },
  );

  // Keep the local view consistent with what the server does on upload: any
  // earlier active contract becomes RENEWED. The server re-applies this.
  runtime.store.raw
    .prepare(
      `UPDATE "EmploymentContract" SET "status" = 'RENEWED', "updatedAt" = ?
       WHERE "employeeId" = ? AND "status" = 'ACTIVE' AND "id" <> ?`,
    )
    .run(new Date().toISOString(), parsed.employeeId, String(created.id));

  return { id: String(created.id) };
}

function assertExternalContractUnique(
  rows: Array<Record<string, unknown>>,
  parsed: ReturnType<typeof parseExternalContractInput>,
): void {
  const reference = parsed.reference.toLocaleLowerCase("en");
  const title = parsed.title.toLocaleLowerCase("en");
  const duplicateReference = rows.some(
    (row) =>
      String(row.id ?? "") !== (parsed.id ?? "") &&
      String(row.reference ?? "").trim().toLocaleLowerCase("en") === reference,
  );
  if (duplicateReference) {
    throw new HrWriteError("A contract with this reference already exists.", {
      reference: ["A contract with this reference already exists."],
    });
  }
  const duplicateTitle = rows.some(
    (row) =>
      String(row.id ?? "") !== (parsed.id ?? "") &&
      String(row.title ?? "").trim().toLocaleLowerCase("en") === title,
  );
  if (duplicateTitle) {
    throw new HrWriteError("A contract with this title already exists.", {
      title: ["A contract with this title already exists."],
    });
  }
}

function saveExternalContractLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseExternalContractInput(input);
  const rows = runtime.store.list("ExternalContract", {
    limit: 5_000,
    includeHidden: true,
  }) as Array<Record<string, unknown>>;
  assertExternalContractUnique(rows, parsed);

  const data = {
    title: parsed.title,
    reference: parsed.reference,
    externalParty: parsed.externalParty,
    contactName: parsed.contactName ?? null,
    contactPhone: parsed.contactPhone ?? null,
    contactEmail: parsed.contactEmail ?? null,
    category: parsed.category,
    contractType: parsed.contractType ?? null,
    description: parsed.description ?? null,
    startDate: parsed.startDate,
    endDate: parsed.endDate ?? null,
    valueTzs: parsed.valueTzs ?? null,
    terms: parsed.terms ?? null,
  };

  if (!parsed.id) {
    requireLocalPermission(permissions, "management.external_contracts.create");
    // `createdById` is server-owned (it references a User row that is not part
    // of the desktop snapshot), so the local row omits it and the cloud derives it.
    const created = runtime.store.create(
      "ExternalContract",
      { ...data, status: "DRAFT" },
      { userId },
    );
    return { id: String(created.id) };
  }

  requireLocalPermission(permissions, "management.external_contracts.edit");
  const existing = runtime.store.get("ExternalContract", parsed.id);
  if (!existing) throw new HrWriteError("The contract could not be found.");
  if (existing.status === "ARCHIVED") {
    throw new HrWriteError("Archived contracts cannot be edited.");
  }
  // The website returns an active contract to draft when its financial details
  // change; the same rule keeps the local list honest until the server applies it.
  const financialChange =
    Number(existing.valueTzs ?? 0) !== Number(parsed.valueTzs ?? 0) ||
    String(existing.reference ?? "") !== parsed.reference ||
    String(existing.externalParty ?? "") !== parsed.externalParty;
  runtime.store.update(
    "ExternalContract",
    parsed.id,
    { ...data, ...(financialChange && existing.status === "ACTIVE" ? { status: "DRAFT" } : {}) },
    { userId },
  );
  return { id: parsed.id };
}

function setExternalContractStatusLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.external_contracts.edit");
  const parsed = parseExternalContractStatusInput(input);
  const existing = runtime.store.get("ExternalContract", parsed.id);
  if (!existing) throw new HrWriteError("The contract could not be found.");
  if (existing.status === "ARCHIVED") {
    throw new HrWriteError("Archived contracts cannot be changed.");
  }
  if (
    parsed.status === "ACTIVE" &&
    existing.status !== "ACTIVE" &&
    Number(existing.valueTzs ?? 0) > 0
  ) {
    throw new HrWriteError(
      "Finance clearance must be granted on the website before a valued contract can be activated.",
    );
  }
  runtime.store.update("ExternalContract", parsed.id, { status: parsed.status }, { userId });
  return { id: parsed.id };
}

function archiveExternalContractLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.external_contracts.archive");
  const parsed = parseExternalContractArchiveInput(input);
  const existing = runtime.store.get("ExternalContract", parsed.id);
  if (!existing) throw new HrWriteError("The contract could not be found.");
  if (existing.status === "ARCHIVED") {
    throw new HrWriteError("This contract is already archived.");
  }
  runtime.store.update(
    "ExternalContract",
    parsed.id,
    {
      status: "ARCHIVED",
      archivedAt: new Date().toISOString(),
      archiveReason: parsed.reason,
    },
    { userId },
  );
  return { id: parsed.id };
}

function employeeDepartmentCode(employee: Record<string, unknown>): string {
  if (!runtime) return "";
  const department = runtime.store.get("Department", String(employee.departmentId ?? ""));
  return department ? String(department.code ?? "") : "";
}

function isSuperAdminSession(): boolean {
  return cachedSession?.roles.includes("super_admin") ?? false;
}

const ROLE_DEPARTMENT_GATES: Record<string, string> = {
  management_officer: "MGMT",
  engineering_officer: "ENG",
  finance_officer: "FIN",
  chemical_store_officer: "CHEM",
  procurement_officer: "PMU",
  gold_dealing_officer: "GOLD",
};

/**
 * Mirrors recordableDepartmentCodes in the website's src/lib/hr/access.ts: the
 * departments this session administers, plus "Other" for any HR officer who
 * may record management leave or daily performance. Management entry used to be
 * limited to "Other", which holds no employees, so those forms could never be
 * submitted from the desktop.
 */
function recordableDepartmentCodes(permissions: Set<string>, roles: Set<string>): string[] {
  const codes = new Set<string>();
  if (roles.has("super_admin")) {
    for (const code of Object.values(ROLE_DEPARTMENT_GATES)) codes.add(code);
  }
  for (const role of roles) {
    const gate = ROLE_DEPARTMENT_GATES[role];
    if (gate) codes.add(gate);
  }
  const ownDepartment = cachedSession?.departmentCode;
  if (ownDepartment) codes.add(ownDepartment);
  if (
    permissions.has("management.leave.request") ||
    permissions.has("management.performance.submit") ||
    roles.has("super_admin")
  ) {
    codes.add("OTHER");
  }
  return [...codes];
}

function saveLeaveRequestLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parseLeaveRequestInput(input);

  const employee = runtime.store.get("Employee", parsed.employeeId);
  if (!employee) throw new HrWriteError("The employee could not be found.");
  if (employee.status !== "ACTIVE") {
    throw new HrWriteError("Leave can only be requested for active employees.");
  }

  if (parsed.mode === "self") {
    requireLocalPermission(permissions, "workflows.leave.create");
    if (!cachedSession?.employeeId || parsed.employeeId !== cachedSession.employeeId) {
      throw new HrWriteError("You can only request leave for yourself.");
    }
  } else {
    requireLocalPermission(permissions, "management.leave.request");
    if (!recordableDepartmentCodes(permissions, roles).includes(employeeDepartmentCode(employee))) {
      throw new HrWriteError(
        "Choose an employee from a department you can record for.",
        { employeeId: ["Choose an employee from a department you can record for."] },
      );
    }
  }

  const created = runtime.store.create(
    "LeaveRequest",
    {
      employeeId: parsed.employeeId,
      departmentId: employee.departmentId,
      submittedAt: new Date().toISOString(),
      type: parsed.type,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      days: inclusiveDays(parsed.startDate, parsed.endDate),
      reason: parsed.reason ?? null,
      status: "PENDING",
      requestedById: userId,
    },
    { userId },
  );
  return { id: String(created.id) };
}

function decideLeaveRequestLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.leave.approve");
  const parsed = parseLeaveDecisionInput(input);

  const request = runtime.store.get("LeaveRequest", parsed.id);
  if (!request) throw new HrWriteError("The leave request could not be found.");
  if (request.status !== "PENDING") {
    throw new HrWriteError("This request has already been decided.");
  }
  if (request.requestedById === userId && !isSuperAdminSession()) {
    throw new HrWriteError("You cannot decide a leave request you submitted yourself.");
  }

  runtime.store.update(
    "LeaveRequest",
    parsed.id,
    {
      status: parsed.decision === "approve" ? "APPROVED" : "REJECTED",
      decidedById: userId,
      decidedAt: new Date().toISOString(),
      decisionNote: parsed.note ?? null,
    },
    { userId },
  );
  return { id: parsed.id };
}

function savePerformanceReportLocally(input: unknown): { id: string } {
  const { permissions, roles, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  const parsed = parsePerformanceReportInput(input);

  const employee = runtime.store.get("Employee", parsed.employeeId);
  if (!employee) throw new HrWriteError("The employee could not be found.");
  if (employee.status !== "ACTIVE") {
    throw new HrWriteError("Daily performance can only be recorded for active employees.");
  }

  const selfService = cachedSession?.employeeId === parsed.employeeId;
  if (selfService) {
    requireLocalPermission(permissions, "workflows.performance.submit");
  } else {
    requireLocalPermission(permissions, "management.performance.submit");
    if (!recordableDepartmentCodes(permissions, roles).includes(employeeDepartmentCode(employee))) {
      throw new HrWriteError(
        "Choose an employee from a department you can record for.",
        { employeeId: ["Choose an employee from a department you can record for."] },
      );
    }
  }

  const now = new Date().toISOString();
  if (parsed.reportId) {
    const existing = runtime.store.get("DailyPerformanceReport", parsed.reportId);
    if (!existing) throw new HrWriteError("The performance report could not be found.");
    if (existing.status !== "DRAFT" && existing.status !== "RETURNED") {
      throw new HrWriteError("Only draft or returned reports can be edited.");
    }
    if (existing.submittedById !== userId) {
      throw new HrWriteError("You can only edit reports you submitted.");
    }
    if (existing.status === "RETURNED" && parsed.intent !== "submit") {
      throw new HrWriteError("Returned reports must be resubmitted, not saved as a draft.");
    }

    runtime.store.update(
      "DailyPerformanceReport",
      parsed.reportId,
      {
        employeeId: parsed.employeeId,
        departmentId: employee.departmentId,
        reportDate: parsed.reportDate,
        workCompleted: parsed.workCompleted,
        activities: parsed.activities ?? null,
        achievements: parsed.achievements ?? null,
        challenges: parsed.challenges ?? null,
        ...(parsed.intent === "submit"
          ? {
              status: "SUBMITTED",
              submittedAt: now,
              ...(existing.status === "RETURNED"
                ? { reviewedById: null, reviewedAt: null, managementComment: null }
                : {}),
            }
          : {}),
      },
      { userId },
    );
    return { id: parsed.reportId };
  }

  const created = runtime.store.create(
    "DailyPerformanceReport",
    {
      employeeId: parsed.employeeId,
      departmentId: employee.departmentId,
      reportDate: parsed.reportDate,
      workCompleted: parsed.workCompleted,
      activities: parsed.activities ?? null,
      achievements: parsed.achievements ?? null,
      challenges: parsed.challenges ?? null,
      status: parsed.intent === "submit" ? "SUBMITTED" : "DRAFT",
      submittedById: userId,
      submittedAt: parsed.intent === "submit" ? now : null,
    },
    { userId },
  );
  return { id: String(created.id) };
}

function reviewPerformanceReportLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
  if (!runtime) throw new Error("No local profile is open.");
  requireLocalPermission(permissions, "management.performance.review");
  const parsed = parsePerformanceReviewInput(input);

  const report = runtime.store.get("DailyPerformanceReport", parsed.id);
  if (!report) throw new HrWriteError("The performance report could not be found.");
  if (report.submittedById === userId) {
    throw new HrWriteError("You cannot review a report you submitted yourself.");
  }
  if (report.status !== "SUBMITTED") {
    throw new HrWriteError("Only submitted reports can be reviewed.");
  }

  runtime.store.update(
    "DailyPerformanceReport",
    parsed.id,
    {
      status: parsed.decision === "review" ? "REVIEWED" : "RETURNED",
      reviewedById: userId,
      reviewedAt: new Date().toISOString(),
      managementComment: parsed.comment ?? (report.managementComment as string | null) ?? null,
    },
    { userId },
  );
  return { id: parsed.id };
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

function configureSession(desktopSessionToConfigure: Session): void {
  desktopSessionToConfigure.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  desktopSessionToConfigure.setUserAgent(
    `${desktopSessionToConfigure.getUserAgent()} KAZISABA-Desktop/${app.getVersion()}`,
  );
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

async function bootstrap(): Promise<void> {
  const resolved = resolveDesktopConfig(app.getPath("userData"));
  config = resolved.config;
  for (const warning of resolved.warnings) {
    console.warn(`[KAZISABA desktop] ${warning}`);
  }

  desktopSession = session.fromPartition(SESSION_PARTITION);
  configureSession(desktopSession);

  client = new SyncClient({
    apiBaseUrl: config.apiBaseUrl,
    apiPrefix: config.sync.apiPrefix,
    protocolVersion: config.sync.protocolVersion,
    requestTimeoutMs: config.sync.requestTimeoutMs,
    auth: createSessionAuthProvider(desktopSession, config.websiteUrl),
  });
  monitor = new ConnectivityMonitor({
    client,
    intervalMs: config.sync.pollIntervalMs,
    probeTimeoutMs: config.sync.requestTimeoutMs,
  });

  const vaultCodec = createVaultCodec();
  vault = new SessionVault(
    path.join(app.getPath("userData"), "auth", "session.bin"),
    vaultCodec,
    (error) => console.warn("[KAZISABA desktop] session cache error", error),
  );
  cachedSession = vault.load();
  if (cachedSession && !(await hasActiveSessionCookie())) {
    // The website cookie is gone (logout) or expired by the cookie jar.
    vault.clear();
    cachedSession = null;
  }
  if (cachedSession && evaluateSessionState(cachedSession, { connectivity: "offline" }) === "expired") {
    vault.clear();
    cachedSession = null;
    sessionState = "expired";
    sessionError = "Your offline session expired. Sign in again to continue.";
  } else {
    sessionState = evaluateSessionState(cachedSession, { connectivity: "offline" });
  }
  if (!vaultCodec.available()) {
    console.warn(
      "[KAZISABA desktop] OS secure storage is unavailable; offline session recovery is disabled.",
    );
  }

  ensureRuntime();

  monitor.subscribe((state, previous) => {
    pushStatus();
    if (state === "online") {
      void refreshIdentity();
      if (offlineVisible) void loadWebsite();
    } else if (state === "unauthenticated") {
      void handleUnauthenticated();
    } else {
      updateStateFromCache();
    }
    // The first probe is the launch check; every later offline → online
    // transition is the reconnect check, which is when a build published while
    // this computer was offline becomes visible.
    if (previous === "offline" && state !== "offline") requestUpdateCheck();
  });

  registerIpc();
  createMenu();
  mainWindow = createWindow();
  monitor.start();
  scheduleUpdateChecks();

  // A steady heartbeat keeps the snapshot fresh even when nothing is saved.
  if (syncInterval) clearInterval(syncInterval);
  syncInterval = setInterval(() => {
    if (monitor?.isOnline && runtime) void runtime.engine.syncNow().catch(() => {});
  }, SYNC_INTERVAL_MS);
  syncInterval.unref?.();
  scheduleExpiry();
  if (smokeTest) void runSmokeTest();

  if (resolved.warnings.length > 0) {
    console.warn(
      `[KAZISABA desktop] configuration warnings: ${resolved.warnings.join(" ")} (${resolved.configPath})`,
    );
  }
  console.info(
    `[KAZISABA desktop] started ${app.getVersion()} — website ${config.websiteUrl} — data ${config.dataDirectory} — session ${sessionState}`,
  );
}

/**
 * Startup smoke check: launches offscreen, verifies the preload bridge and the
 * desktop indicator exist in the loaded page, prints one JSON line, exits.
 */
async function runSmokeTest(): Promise<void> {
  const window = mainWindow;
  if (!window) return;
  let finished = false;

  const finish = async (reason: string): Promise<void> => {
    if (finished) return;
    finished = true;
    const base = { reason, url: window.webContents.getURL(), preload: preloadPath };
    try {
      const page = (await Promise.race([
        window.webContents.executeJavaScript(
          `({
            bridge: typeof window.kazisabaDesktop === "object",
            indicator: !!document.getElementById("kazisaba-desktop-shell"),
            readyState: document.readyState,
            body: !!document.body,
            shadow: !!document.getElementById("kazisaba-desktop-shell")?.shadowRoot,
            lifecycle: document.documentElement.getAttribute("data-ks-desktop-lifecycle"),
            url: location.href
          })`,
        ),
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ bridge: false, indicator: false, url: base.url, timedOut: true }),
            3_000,
          ).unref?.(),
        ),
      ])) as {
        bridge: boolean;
        indicator: boolean;
        readyState?: string;
        body?: boolean;
        shadow?: boolean;
        lifecycle?: string | null;
        url: string;
        timedOut?: boolean;
      };
      const payload = statusPayload();
      console.log(
        `[KAZISABA smoke] ${JSON.stringify({
          ok: page.bridge && page.indicator,
          ...base,
          ...page,
          connectivity: payload.connectivity,
          authState: payload.auth.state,
          pending: payload.sync.pending,
          offlinePage: offlinePagePath,
        })}`,
      );
    } catch (error) {
      console.log(`[KAZISABA smoke] ${JSON.stringify({ ok: false, ...base, error: String(error) })}`);
    }
    app.exit(0);
  };

  const timeout = setTimeout(() => void finish("timeout"), 20_000);
  timeout.unref?.();
  window.webContents.once("did-finish-load", () => {
    setTimeout(() => void finish("loaded"), 1500).unref?.();
  });
  window.webContents.once("did-fail-load", () => {
    setTimeout(() => void finish("failed-load"), 1500).unref?.();
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const window = mainWindow;
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });

  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (webviewEvent) => webviewEvent.preventDefault());
  });

  app
    .whenReady()
    .then(bootstrap)
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[KAZISABA desktop] failed to start", error);
      dialog.showErrorBox(
        "KAZISABA IMS could not start",
        `${message}\n\nCheck the configuration and try again.`,
      );
      app.quit();
    });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow();
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    if (statusPushTimer) clearTimeout(statusPushTimer);
    statusPushTimer = null;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = null;
    if (syncInterval) clearInterval(syncInterval);
    syncInterval = null;
    if (updateCheckTimer) clearInterval(updateCheckTimer);
    updateCheckTimer = null;
    clearUpdateRetry();
    clearExpiryTimer();
    monitor?.stop();
    stopRuntime();
  });
}
