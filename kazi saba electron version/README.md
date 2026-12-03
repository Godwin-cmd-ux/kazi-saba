# KAZISABA IMS Desktop

Offline-first Windows desktop client for the KAZI SABA COMPANY LIMITED Integrated
Management System.

**Current state: Phases 1–9 complete — the whole Procurement Unit works offline,
including Finance decisions on purchase orders and supplier invoices (an
invoice is checked against the goods actually received before it clears), and
the Gold Dealing Unit works offline end to end: seller registration and review,
purchases and custody, transfers and receipt, sales, and every register and
detail panel (sales, transfers, inventory, movement ledger) reading from the
local snapshot. Phase 10 (integration/QA) and Phase 11 (installer) are recorded
in `PROGRESS.md`; the Windows installer is built with `npm run dist` and
documented in `DESKTOP-OPERATIONS.md`.**
**Phase 8 — the whole Procurement Unit works offline:
the supplier, requisition, RFQ, purchase-order, goods-receipt and supplier
invoice registers read from the local snapshot, a supplier can be registered, a
requisition raised and decided, an RFQ issued, a quotation recorded and awarded,
a goods receipt recorded and posted, and a supplier invoice submitted and paid —
all without a connection.**
Phase 7 is complete: the whole chemical store works offline — the registers,
stock and movement ledgers read from the local snapshot, a chemical can be
registered, a goods receipt recorded and posted, a stock adjustment requested,
approved or rejected, an issue requested and decided, and a sale recorded with
its Finance sale and clearance request.
Phases 5 and 6 are reviewed and hardened, so the whole Engineering and Finance
modules work offline.
Phases 1–4 and 5 are complete, so the whole Engineering module works offline.
Phase 6 has started with Finance: the office expense, sales and debtor registers
read from the local snapshot, a claim, a multi-line invoice, a debtor account or
an advance, charge, repayment or credit can be raised offline, a salary advance
can be requested and, once cleared, paid offline, the clearance queue rebuilds
itself and a Finance officer can clear or reject a claim with no connection, and
an invoice payment can be submitted offline for clearance, a payroll run can be
generated, recalculated, submitted and posted offline, a TRA tax assessment and
payment can be recorded offline, and the transaction ledger and Finance overview
rebuild themselves from the local snapshot. Every list is rebuilt from the local snapshot,
every write is queued in the outbox with the website's rules, and the server
re-applies them — recomputed totals, the clearance a claim raises, the source
transition a decision causes, and the ledger entries payments book — on
synchronization (see `PROGRESS.md`).

A fresh-eyes review of Phases 5–6 found and fixed four defects that stopped
offline records from reaching the cloud (invoice lines and the maintenance payee
never travelled with their operations, the expense payment date used the wrong
column, and machine payloads were validated as whole rows), plus a clearance
requester that could be spoofed, the missing department gates and a locally
over-counted advance balance. New contract tests assert each payload the server
reads.

The desktop application reuses the existing website as its frontend. Nothing in
this folder is a second frontend, and the website does not depend on Electron.

---

## 1. What is delivered

| Capability | Status |
| --- | --- |
| Persistent local SQLite database derived from the real Prisma schema (74 tables) | Implemented |
| Authorized cloud snapshot download with pagination, incremental refresh and atomic swap | Implemented |
| Application-wide transactional outbox (CREATE / UPDATE / DELETE) | Implemented |
| Coalescing rules (new record edited twice uploads once; created-then-deleted never uploads) | Implemented |
| One global synchronization engine independent of page/module | Implemented |
| Idempotent uploads with exponential backoff and persistent retries | Implemented |
| Conflict detection using record versions; local edits preserved and stored | Implemented |
| Connectivity detection against the real authenticated backend | Implemented |
| Backend sync endpoints with full session/permission/resource/field authorization | Implemented |
| Server-side audit logging for every synchronized write | Implemented |
| Query-time removal of sensitive fields (salary, bank, NIDA, blob keys, ledger) | Implemented |
| Electron main/renderer/preload shell, connectivity dot and sync modal | Implemented (Phase 2) |
| Offline session recovery with encrypted identity cache and server-issued expiry | Implemented (Phase 3) |
| Per-user local profile partition and logout policy for retained pending work | Implemented (Phase 3) |
| Per-module write handlers (leave, sales, chemical posting, procurement, gold, etc.) | **Phases 4–9** |
| Full offline rendering of the website | **Open** — see “Known limitation” below |

---

## 2. Architecture

```
┌─────────────────────────────── Electron desktop client ──────────────────────────────┐
│ Renderer: existing website at KAZISABA_WEBSITE_URL (unchanged, no Electron code)      │
│   Desktop-only overlay (preload, shadow DOM): floating status dot + sync modal         │
│                                    │ contextBridge (typed, read-only local access)      │
│ Main process                                                                          │
│   createDesktopRuntime() → LocalStore, SyncEngine, ConnectivityMonitor, SyncClient     │
│   Session cookie (ks_session) forwarded as Bearer; secrets never reach the renderer    │
└────────────────────────────────────┬─────────────────────────────────────────────────┘
                                     │ GET  /api/desktop-sync            (manifest)
                                     │ GET  /api/desktop-sync?resource=  (snapshot page)
                                     │ POST /api/desktop-sync/operations (batch upload)
                                     ▼
┌──────────────────── Existing Next.js application (unchanged UI) ─────────────────────┐
│ src/app/api/desktop-sync/**          src/lib/desktop-sync/**                          │
│   authenticateDesktopRequest → session JWT → SessionUser                              │
│   resource registry → permission + department/row scope + field allowlist              │
│   Prisma → PostgreSQL (Supabase) → AuditLog                                           │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### Why these decisions

- **Prisma schema is the single source of truth.** `scripts/generate-schema.mjs`
  reads `../prisma/schema.prisma` and generates the SQLite DDL plus field
  metadata. The local snapshot cannot silently drift from the cloud model.
- **SQLite (`better-sqlite3`).** Synchronous, transactional, relational,
  indexed, persistent, and suitable for Windows packaging. The database file
  lives in `%APPDATA%\KaziSaba IMS Desktop`, never in the install directory.
- **Transactional outbox.** A record change and its outbox row are written in
  one SQLite transaction, so a crash can never separate data from its pending
  operation. `IN_FLIGHT` operations are returned to `PENDING` on startup.
- **One engine for every module.** `SyncEngine` drains the single global
  outbox; it does not know or care which page produced an operation.
- **Version-based conflict detection.** Every row with `updatedAt` carries its
  cloud version. An UPDATE/DELETE that changed in the cloud returns `conflict`,
  the local value is preserved, and the conflict is stored for resolution.
- **Idempotency without a server-side ledger.** Offline creates use a
  client-generated record id (UUID) as the primary key. A retried create whose
  response was lost returns `duplicate` instead of inserting twice. Deletes are
  idempotent by absence.
- **Snapshot safety.** All pages are downloaded and validated before a single
  transaction replaces the local snapshot; a failed download leaves the
  previous snapshot intact. Full refreshes also drop resources the user is no
  longer authorized for.
- **No credentials in the renderer or local database.** The desktop forwards
  the existing HttpOnly session JWT as a Bearer token. No password is stored.
  The backend revalidates the session, account status, permissions and
  department scope on every request.

---

## 3. Desktop shell (Phase 2)

- **One window** loads the production website from `KAZISABA_WEBSITE_URL` with
  `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` and a
  bundled CommonJS preload. The website itself has no Electron dependency.
- **Desktop-only overlay** created by the preload in a closed shadow root:
  - floating status pill bottom-right: green dot (online) or red dot (offline),
    with a subtle pulse, pending-change count and tooltip;
  - synchronization modal on offline → online transitions **when pending work
    exists**, showing pending/synced/failed counts, CREATE/UPDATE/DELETE
    breakdown, progress, retry and “continue in background”.
- **Session reuse**: the main process reads the existing `ks_session` HttpOnly
  cookie from Electron's persistent cookie jar and forwards it as a Bearer
  token. No password is stored; sign-in and sign-out remain the website's own.
- **Local database bridge** (`window.kazisabaDesktop`): typed, read-only
  `listRecords`/`getRecord`/`countRecords` plus status, `syncNow` and
  `refreshSnapshot`; every IPC argument is validated, and only the trusted
  window's `webContents` may call it.
- **Offline awareness**: if the website cannot load, a branded local page
  explains that work continues from the local snapshot and reopens the site as
  soon as connectivity returns.
- **Navigation policy**: only the KAZISABA origin loads in the window; external
  http(s) links open in the default browser; `javascript:`, `data:` and `file:`
  navigations are blocked. All OS permission requests are denied.
- **Window menu**: standard edit/view roles, “Sync now” (Ctrl+Shift+S) and
  “Refresh full snapshot” (Ctrl+Shift+R), plus “Open local data folder”.

### Authentication, offline session and logout (Phase 3)

- **The website is the only sign-in surface.** The desktop never renders a
  second login form, never stores a password, and never mints credentials.
- **Session reuse.** On launch the window uses Electron's persistent cookie jar;
  the main process reads the existing `ks_session` HttpOnly cookie and sends it
  as a Bearer token. The renderer never sees it.
- **Encrypted identity cache.** Once online, the desktop fetches
  `GET /api/desktop-sync/session` and caches only the signed-in user's id, name,
  roles, permissions, department code and the **server-issued session expiry**.
  The cache is encrypted with the OS keystore (`safeStorage`/DPAPI). If secure
  storage is unavailable the cache is not written and offline recovery is
  disabled — plaintext identity files are never created.
- **Offline recovery is bounded.** A cached identity is usable offline only
  until the server expiry; an expiry timer locks the app. Once online, any
  401/403 from the server clears the cache, closes the local profile and
  requires a new sign-in, so a revoked or expired session cannot be revived by
  going offline.
- **Logout policy.** Signing out (or session revocation) removes the encrypted
  cache and closes that employee's database. Local data lives in a
  per-employee profile directory (`profiles/<hash>/`), so pending operations
  are **retained** for that employee's next sign-in and are never synced under
  another account. Switching accounts opens a different profile instead of
  reusing the previous user's data.
- **Roles and departments still come from the backend.** Cached permissions are
  display/gating hints only; every snapshot page and upload is re-authorized
  with the current server session, role and department scope.

### Known limitation (honest)

The website is server-rendered, so when the machine is offline the Electron
window cannot paint the normal pages. Phase 2 provides an offline status page
and the full local dataset/outbox; a truly identical offline UI requires
caching the website's HTML/JS/assets (service worker or packaged mirror), which
is architectural work for Phase 10/11. This is recorded rather than claimed as
done.

## 4. Project layout

```
kazi saba electron version/
├─ scripts/generate-schema.mjs        # Prisma → SQLite DDL + field metadata
├─ src/
│  ├─ config.ts                      # URLs, data directory, sync tuning, validation
│  ├─ auth/
│  │  ├─ policy.ts                   # offline session rules + per-user profile paths
│  │  └─ session-vault.ts            # OS-encrypted identity cache (no plaintext)
│  ├─ runtime.ts                     # one runtime = DB + store + engine + monitor
│  ├─ connectivity.ts                # backend availability monitor
│  ├─ index.ts                       # public API for the Electron main process
│  ├─ db/
│  │  ├─ database.ts                 # open/pragmas/schema application
│  │  ├─ local-schema.sql            # outbox, conflicts, snapshots, metadata
│  │  ├─ models.ts                   # generated metadata access
│  │  ├─ store.ts                    # LocalStore (snapshot + outbox + reconciliation)
│  │  ├─ values.ts                   # Decimal/DateTime/Boolean/JSON conversions
│  │  └─ generated/                  # schema.sql + models.json (generated)
│  └─ sync/
│     ├─ client.ts                   # protocol HTTP client
│     └─ engine.ts                   # global synchronization engine
└─ tests/                            # node:test suites + protocol simulator
```

Website files added for the backend half live in the main project:

```
src/lib/desktop-sync/{protocol,models,resources,auth,operations,session-payload}.ts
src/app/api/desktop-sync/route.ts
src/app/api/desktop-sync/health/route.ts
src/app/api/desktop-sync/session/route.ts
src/app/api/desktop-sync/operations/route.ts
tests/unit/desktop-sync.test.ts
```

---

## 5. Configuration

Copy `.env.example` to `.env` (or configure the packaged application):

| Variable | Default | Meaning |
| --- | --- | --- |
| `KAZISABA_WEBSITE_URL` | `https://kazisaba.co.tz` | Website loaded by the Electron window (Phase 2) |
| `KAZISABA_API_URL` | `KAZISABA_WEBSITE_URL` | Backend used by the sync engine |
| `KAZISABA_ENV` | `production` | `development` or `production` |
| `KAZISABA_DATA_DIR` | `%APPDATA%\KaziSaba IMS Desktop` | Persistent data directory |
| `KAZISABA_SYNC_ENABLED` | `true` | Enable background synchronization |
| `KAZISABA_SYNC_POLL_MS` | `15000` | Connectivity probe interval |
| `KAZISABA_SYNC_BATCH_SIZE` | `50` | Max operations per upload (server cap 200) |
| `KAZISABA_REQUEST_TIMEOUT_MS` | `20000` | Per-request timeout |

URLs must be `https://`; plain `http://` is accepted only for loopback.
`loadConfig` validates this at startup and fails fast with `ConfigError`.

For an installed client, the same values can be set in
`%APPDATA%\kazisaba-desktop\config.json` (fields `websiteUrl`, `apiBaseUrl`,
`dataDirectory`); environment variables take precedence, and an invalid file
falls back to defaults with a warning instead of blocking startup.

The window size/menu/persistence, navigation rules and the injected UI live in
`src/main.ts`, `src/desktop/preload.ts` and `src/desktop/ui-state.ts`.

Local data is partitioned per signed-in employee. The SQLite file is
`<dataDirectory>/profiles/<sha256(userId)>/kazisaba-desktop.sqlite`; the
encrypted session cache is `%APPDATA%\KaziSaba IMS Desktop\auth\session.bin`.
`KAZISABA_DATABASE_PATH`/`databasePath` from Phase 1 is only a fallback for
direct library use, not the desktop profile path. Existing Phase 1 databases
are not imported automatically into a profile.

## 6. Backend protocol

All responses are `Cache-Control: private, no-store`. Authentication accepts
`Authorization: Bearer <session JWT>` (desktop) or the existing `ks_session`
cookie (browser), and resolves the same server-side session and permissions.

### `GET /api/desktop-sync/session`
The authenticated identity the desktop may cache for offline recovery:
returns the user projection (id, name, roles, permissions, department/employee)
and `session.expiresAt` from the server database, never a token or password.
Responds `401` when the session is missing, expired or revoked.

### `GET /api/desktop-sync`
Manifest of resources this user may replicate:

```json
{
  "protocolVersion": 1,
  "serverTime": "2026-11-30T10:00:00.000Z",
  "supportsIncremental": true,
  "resources": [{ "name": "Department" }, { "name": "Machine" }]
}
```

### `GET /api/desktop-sync?resource=Machine&cursor=&since=&limit=500`
One page of one authorized resource, ordered by `id`:

```json
{
  "resource": "Machine",
  "rows": [{ "id": "…", "code": "MC-001", "…": "…", "updatedAt": "2026-11-30T…" }],
  "nextCursor": "last-id-or-null",
  "serverTime": "…",
  "full": true
}
```

`since` switches to incremental rows (`updatedAt > since`). Fields the user may
not see are removed from the Prisma `select`, so they never enter the response.
Row-level scopes apply (for example an employee sees only their own leave).

### `POST /api/desktop-sync/operations`

```json
{
  "protocolVersion": 1,
  "deviceId": "…",
  "operations": [
    {
      "id": "client-operation-uuid",
      "type": "CREATE",
      "resource": "Machine",
      "recordId": "client-record-uuid",
      "payload": { "code": "MC-100", "name": "Mill", "category": "MILL" },
      "baseVersion": null,
      "createdAt": "2026-11-30T…"
    }
  ]
}
```

Per-operation result: `applied`, `duplicate`, `conflict`, `rejected`, `retry`.
The backend applies operations in order, validates session + permission +
resource + writable fields + enum/date/decimal types + required fields, relies
on Prisma for uniqueness/foreign-key integrity, records an audit entry for each
applied write, and never trusts client-supplied user or permission data.

### `GET /api/desktop-sync/health`
Returns `{ "status": "ok" }`, `401` when the session expired, or `503` when the
database is unavailable. The desktop uses this (not `navigator.onLine`) to
decide whether cloud operations are possible.

### Deploying the backend half

The endpoints are additive and live in the website codebase, but the production
host `https://kazisaba.co.tz` will not expose them until the website is
deployed. Until then the desktop reports `unsupported` and keeps working
offline. No database migration is required for Phase 1.

---

## 7. Local database

Cloud-shaped tables are generated for all 74 Prisma models. Desktop-only tables:

- `_ks_meta` — device id, snapshot timestamps, sync metadata.
- `_ks_record_state` — origin (`cloud`/`local`), hidden (local soft delete),
  cloud version and last sync time per record.
- `_ks_outbox` — durable operations with status, attempts, backoff, payload,
  base version, user id, dependency list and idempotency id.
- `_ks_conflict` — detected conflicts with server and local payloads.
- `_ks_snapshot` / `_ks_resource_state` — snapshot history and per-resource state.
- `_ks_snapshot_incoming` — staging for full-snapshot deletion detection.
- `_ks_sync_log` — diagnostics.

Outbox statuses: `PENDING`, `IN_FLIGHT`, `FAILED`, `REJECTED`, `CONFLICT`,
`SYNCED`, `CANCELLED`. Rejected and conflicted operations are never discarded
silently and are surfaced to the UI in Phase 2.

### Outbox coalescing

| Situation | Behavior |
| --- | --- |
| New record edited twice offline | One CREATE with merged payload |
| New record created then deleted offline | Row and CREATE removed; nothing uploaded |
| Snapshot record edited twice | One UPDATE with merged payload and original version |
| Snapshot record edited then deleted | UPDATE cancelled, DELETE queued |
| Retried create after lost response | Backend returns `duplicate`; no second row |

---

## 8. Testing

```bash
cd "kazi saba electron version"
npm run schema:generate
npm test                 # 41 tests
npx tsc --noEmit
npm run smoke            # headless Electron startup + bridge + indicator + auth state
```

Covered end-to-end over real HTTP against `tests/helpers/fake-cloud.ts`:

- full schema generation from the Prisma source;
- the four-records-plus-two scenario (only two uploads, six visible locally);
- offline update/delete and DELETE acknowledgement;
- persistence across a simulated process restart with pending operations;
- partial batch failure (successful ops never duplicated, failed op retried);
- conflicting cloud edits (conflict recorded, local edit preserved);
- lost acknowledgement idempotency;
- rejected operation retention;
- session-expiry handling;
- backend availability vs. internet availability and recovery transitions.

Phase 2 tests (`tests/desktop-shell.test.ts`): the sync-modal state machine
(opens only on reconnect with pending work, tracks CREATE/UPDATE/DELETE,
success/failure/expired-session states, close), indicator colors, navigation
policy, IPC argument validation, status payload privacy and configuration
precedence.

Phase 3 tests (`tests/auth.test.ts`): offline session usability inside and after
server expiry, server-rejection handling, cache validation/tamper rejection,
role/permission retention without credentials, per-user profile isolation and
traversal safety, and encrypted-vault round-trip, unavailable-encryption and
corruption handling.

`npm run smoke` starts a local page, launches Electron offscreen, and verifies
that the main process started, the preload bridge exists, the desktop shell
(indicator + shadow root) was mounted and reports an auth state; it prints one
JSON line and exits non-zero on failure.

Backend tests (`tests/unit/desktop-sync.test.ts`, included in the website's
`npm test`): registry exclusions, permission and row scoping, sensitive-field
removal, write allowlists, payload validation, decimal/date serialization and
batch schema limits.

### What was **not** verified in Phase 1

- No live snapshot or upload against `https://kazisaba.co.tz`, because the new
  endpoints are not deployed there yet. Verification used the protocol
  simulator, not production data.
- The Electron smoke check runs offscreen with `--no-sandbox` (headless
  environment); the normal window, its visual appearance and sign-in flow were
  not inspected interactively. No installer yet (Phase 11). Phase 3's
  online sign-in, live logout and expiry were exercised through unit policy
  tests and the session endpoint, not with real production credentials.
- No attachment/file synchronization yet; `HrDocument.storageKey` is denied on
  purpose until the Phase 17 file workflow exists.

---

## 9. Security notes

- No plaintext passwords and no Supabase/service credentials exist anywhere in
  the desktop project or its database.
- Offline identity is encrypted with the OS keystore and is bounded by the
  server-issued session expiry. It contains no token, so it cannot be replayed
  against the API; offline use is a local gate only.
- Local data is per employee. Signing out clears the identity cache and closes
  the profile; another account opens its own database. Pending operations are
  retained only for their original owner.
- The local database is proof of *cache*, never of *authorization*: every upload
  and every snapshot page is re-authorized by the backend.
- Snapshot resources are an explicit allowlist. Accounts, sessions, roles,
  permissions, audit logs, settings and backups can never be replicated.
- Salary, bank and NIDA fields require `management.sensitive.view`; the financial
  ledger and finance settings are Super-Administrator-only; leave and
  performance are scoped to the employee unless the user has management access.
- Permission revocation is handled on the next refresh: a full snapshot removes
  resources the user may no longer read (while preserving unsynced local work).

## 10. Windows notes

- Data directory: `%APPDATA%\KaziSaba IMS Desktop`. Each employee's SQLite
  profile lives under `profiles\<hash>\kazisaba-desktop.sqlite` (WAL mode) and
  survives application upgrades. The encrypted session cache is `auth\session.bin`.
- Files are protected by Windows user-account permissions. Whole-database
  encryption (SQLCipher) is not included; it remains a packaging-hardening item.
- `better-sqlite3` is a native module. Phase 11 must rebuild it for Electron's
  ABI (`@electron/rebuild`) before packaging. `node:sqlite` was intentionally
  not used because its availability depends on the Electron Node version.
- The desktop window loads `KAZISABA_WEBSITE_URL`; no website code depends on
  the desktop. `npm run dev` builds and starts the desktop app.
- `KAZISABA_SMOKE_TEST=1` is an internal headless startup flag used by
  `npm run smoke`; it never shows a window.

## 11. Next phase

Phase 5 (Engineering) is complete. Phase 6 (Finance) has begun: 6A covers the
office expense register, 6B the clearance queue, 6C the sales register with
invoices and invoice payments, 6D the debtor register with debt transactions,
6E the salary-advance register with requests and payments, 6F payroll, and 6G the
transaction ledger, the company-tax workflow and the Finance overview.
Phase 6G is awaiting acceptance; per the workplan, work stops after each
increment and waits for the owner's explicit **CONTINUE**.
