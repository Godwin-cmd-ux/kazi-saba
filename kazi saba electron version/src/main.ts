import path from "node:path";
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
  MaintenanceWriteError,
  parseWorkOrderActionInput,
  parseWorkOrderInput,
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
  externalUrlAllowed,
  isSameOrigin,
  navigationDecision,
} from "./desktop/navigation.js";
import { buildStatusPayload } from "./desktop/status.js";
import type {
  DesktopAuthSnapshot,
  DesktopInfoPayload,
  DesktopStatusPayload,
  SessionState,
} from "./desktop/types.js";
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
  registerWrite("desktop:eng:machine:status", setMachineStatusLocally);
  registerWrite("desktop:eng:workorder:save", saveWorkOrderLocally);
  registerWrite("desktop:eng:workorder:action", actOnWorkOrderLocally);
  registerWrite("desktop:eng:elution:save", saveElutionJobLocally);
  registerWrite("desktop:eng:elution:verify", verifyElutionJobLocally);
  registerWrite("desktop:eng:production:save", saveProductionReportLocally);
  registerWrite("desktop:eng:safety:save", saveSafetyInspectionLocally);
  registerWrite("desktop:eng:safety:close", closeSafetyInspectionLocally);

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

  ipcMain.handle("desktop:website:reload", async (event) => {
    assertTrustedSender(event);
    await loadWebsite();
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

const SUPER_ADMIN_ROLE = "super_admin";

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
    if (machineId && runtime.store.get("Machine", machineId)) {
      runtime.store.update("Machine", machineId, { status: "UNDER_MAINTENANCE" }, { userId });
    }
    return { id: parsed.id };
  }

  if (status !== "IN_PROGRESS") {
    throw new MaintenanceWriteError("Only work in progress can be completed.");
  }
  runtime.store.update(
    "MaintenanceWorkOrder",
    parsed.id,
    {
      status: "COMPLETED",
      completedAt: nowIso,
      resolution: parsed.resolution ?? null,
      costTzs:
        parsed.costTzs === null || parsed.costTzs === undefined ? null : String(parsed.costTzs),
    },
    { userId },
  );
  if (machineId) {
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
    { userId },
  );
  return { id: parsed.id };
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

function saveLeaveRequestLocally(input: unknown): { id: string } {
  const { permissions, userId } = requireWritableProfile();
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
    if (employeeDepartmentCode(employee) !== "OTHER") {
      throw new HrWriteError(
        "Management leave requests are limited to employees of the Other department.",
        { employeeId: ["Select an Other department employee."] },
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
  const { permissions, userId } = requireWritableProfile();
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
    if (employeeDepartmentCode(employee) !== "OTHER") {
      throw new HrWriteError(
        "Management performance reports are limited to employees of the Other department.",
        { employeeId: ["Select an Other department employee."] },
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

  monitor.subscribe((state) => {
    pushStatus();
    if (state === "online") {
      void refreshIdentity();
      if (offlineVisible) void loadWebsite();
    } else if (state === "unauthenticated") {
      void handleUnauthenticated();
    } else {
      updateStateFromCache();
    }
  });

  registerIpc();
  createMenu();
  mainWindow = createWindow();
  monitor.start();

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
    clearExpiryTimer();
    monitor?.stop();
    stopRuntime();
  });
}
