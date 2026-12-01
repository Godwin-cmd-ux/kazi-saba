# KAZISABA Electron Version — Development Progress

Control document required by the master workplan (Rule 15). Updated at the end
of every authorized phase.

## Phase tracker

| Phase | Status |
| --- | --- |
| 1 — Database foundation and Supabase synchronization | **Completed** |
| 2 — Desktop foundation and user interface shell | **Completed (owner accepted)** |
| 3 — Authentication and user access | **Completed (awaiting owner review)** |
| 4 — Management module | **In progress — 4A and 4B accepted; 4C, 4D and 4E complete pending review** |
| 5 — Engineering module | Not started |
| 6 — Finance module | Not started |
| 7 — Chemical department module | Not started |
| 8 — Procurement unit module | Not started |
| 9 — Gold unit module | Not started |
| 10 — Final integration and QA | Not started |
| 11 — Performance and Windows installer | Not started |

---

# PHASE 1 COMPLETION REPORT

**PHASE NAME:** Database foundation and Supabase synchronization

**STATUS:** Completed — architecture implemented and verified against the
protocol simulator and the real Prisma schema. Live production verification is
pending because the new backend endpoints must be deployed first.

## IMPLEMENTATION SUMMARY

### 1. Inspected the real architecture

The website is Next.js 15.5.4 / React 19 / Prisma 6.7 / PostgreSQL (Supabase),
not Laravel. Authentication is a database-backed `Session` row plus an HS256 JWT
in the `ks_session` HttpOnly cookie. Authorization is permission RBAC
(`RolePermission`) plus department gates. The Prisma schema defines 74 models
across Management/HR, Engineering, Finance, Chemical Store, Procurement and the
Gold Unit.

### 2. Local database

- SQLite via `better-sqlite3`, persistent in the application data directory.
- `scripts/generate-schema.mjs` derives 74 tables, columns, unique constraints
  and indexes directly from `../prisma/schema.prisma` (single source of truth).
- Type mapping: `Decimal`/`BigInt` → TEXT (precision-safe), `DateTime` → ISO
  TEXT, `Boolean` → INTEGER, `Json`/scalar lists → JSON TEXT.
- Desktop tables for record origin, local soft deletes, outbox, conflicts,
  snapshot history, per-resource state, staging and sync log.
- Foreign keys are enforced normally; referential checks are disabled only
  while applying a filtered authorized snapshot.

### 3. Snapshot

- Authorized manifest + cursor-paginated resource pages.
- Full download buffered and validated before one atomic SQLite transaction.
- Failed downloads leave the previous snapshot intact.
- Incremental refresh via `updatedAt > since`; a full consistency sweep runs at
  least every 24 hours.
- Full refresh removes resources the user is no longer authorized for, without
  discarding pending local work.
- Locally created (still pending) records are never overwritten by the snapshot.

### 4. Global synchronization

- One `SyncEngine` for the entire application; no module-specific engines.
- Transactional outbox with unique operation id (idempotency key), resource,
  record id, type, payload, user, base version, status, attempts, backoff,
  dependencies and timestamps.
- CREATE/UPDATE/DELETE supported; operations coalesce per record.
- Learning from the four-plus-two scenario: only the two new records are
  uploaded, acknowledged rows are not re-uploaded, and the refreshed snapshot
  shows six.
- Partial failure: acknowledged operations are marked synced; failed ones stay
  pending with exponential backoff; nothing is deleted or duplicated.
- Crash recovery: `IN_FLIGHT` operations return to `PENDING` at startup.
- Conflict detection on `updatedAt`; conflicted operations are preserved and
  recorded with both versions.

### 5. Connectivity

- Probes the authenticated backend health endpoint, not just the network.
- Distinguishes `online`, `offline`, `unauthenticated` and `unsupported`
  (endpoint not deployed).
- Auto-sync on transition to online; session expiry never discards the queue.

### 6. Backend integration (additive website changes)

- `GET /api/desktop-sync` manifest; resource pages; `POST .../operations`;
  `GET .../health`.
- Bearer-token support added by extracting `loadSessionUserFromToken` from the
  existing session loader (same JWT, same DB session, same status checks).
- Explicit resource allowlist (no User/Session/Role/Permission/AuditLog/backup
  resources), permission gates, row scopes for own leave/performance, query-time
  removal of salary/bank/NIDA fields, blob storage keys denied.
- Writable pilot resources: Department, Position, Location, Machine, Supplier,
  Customer, Chemical — validated, audited, with server-owned `createdById` and
  no hard delete for suppliers.
- All other module resources are read-only snapshots in Phase 1; transactional
  write handlers arrive with their module phases.
- No database migration is required.

## FILES CREATED

Desktop project (`kazi saba electron version/`):

- `package.json`, `tsconfig.json`, `tsconfig.build.json`, `.env.example`,
  `.gitignore`, `README.md`, `PROGRESS.md`
- `scripts/generate-schema.mjs`
- `src/config.ts`, `src/runtime.ts`, `src/connectivity.ts`, `src/index.ts`
- `src/db/database.ts`, `src/db/local-schema.sql`, `src/db/models.ts`,
  `src/db/store.ts`, `src/db/values.ts`, `src/db/generated/*`
- `src/sync/client.ts`, `src/sync/engine.ts`
- `tests/foundation.test.ts`, `tests/sync-engine.test.ts`,
  `tests/connectivity.test.ts`, `tests/helpers/fake-cloud.ts`

Website project (backend half):

- `src/lib/desktop-sync/protocol.ts`, `models.ts`, `resources.ts`, `auth.ts`,
  `operations.ts`
- `src/app/api/desktop-sync/route.ts`
- `src/app/api/desktop-sync/health/route.ts`
- `src/app/api/desktop-sync/operations/route.ts`
- `tests/unit/desktop-sync.test.ts`

## FILES MODIFIED

- `src/lib/auth/session.ts` — extracted `loadSessionUserFromToken` so the desktop
  API can authenticate the same session from a Bearer header; cookie flow is
  unchanged.
- `package.json` — added the desktop-sync unit test to `npm test`.
- `tsconfig.json` — excluded `kazi saba electron version` so the website
  typecheck does not compile the separate desktop project.
- No existing page, component, style or business logic was changed.

## DATABASE CHANGES

None on the cloud database. The desktop SQLite database is created locally from
the Prisma schema. No migration was written or applied, no production data was
read or modified.

## TESTING RESULTS

- Desktop `npx tsc --noEmit`: **passes**.
- Desktop `npm test`: **20/20 passed** in ~3.6 s, including the four-plus-two
  scenario, offline update/delete, restart persistence, partial failure,
  conflict detection, lost-ack idempotency, rejected-op retention, session
  expiry and connectivity transitions.
- Website `npx tsc --noEmit`: **passes**.
- Website `npm test`: **108/108 passed**, including the 10 new desktop-sync
  tests (registry exclusions, permissions/scopes, sensitive fields, write
  validation, serialization, request limits).
- Not run: Electron window, Windows installer, live production sync (endpoints
  not deployed yet), live auth round trip against the remote site.

## KNOWN ISSUES / LIMITATIONS

1. Backend endpoints are not deployed to `https://kazisaba.co.tz` yet; until
   then the desktop reports `unsupported` and stays offline-first.
2. Electron shell, preload IPC, connectivity indicator and sync modal are
   Phase 2; the runtime (`createDesktopRuntime`) is ready for them.
3. Offline authentication/session recovery is Phase 3.
4. Writes are limited to low-risk master data in Phase 1. Departmental
   transactional workflows still require their module-phase handlers so the
   existing business rules (clearance, stock posting, approvals) are never
   bypassed.
5. Attachments are not synchronized; `HrDocument.storageKey` is denied.
6. Incremental snapshots cannot observe deletions made elsewhere; the periodic
   full sweep reconciles them.
7. `better-sqlite3` must be rebuilt for Electron's ABI during Phase 11.

## NEXT PHASE

Phase 2 — Desktop foundation and user interface shell (authorized by CONTINUE).
See the Phase 2 report below.

---

# PHASE 2 COMPLETION REPORT

**PHASE NAME:** Desktop foundation and user interface shell

**STATUS:** Completed — implemented and verified with a headless Electron smoke
run against a local page. Interactive visual review and the live production
sign-in flow were not performed (see Known issues).

## IMPLEMENTATION SUMMARY

### Electron application

- ESM main process (`dist/main.js`) with a single-instance lock, lifecycle
  handling, persistent session partition (`persist:kazisaba`), window state and
  renderer crash recovery.
- One window loads the configured production website (`https://kazisaba.co.tz`)
  with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
  `webSecurity: true` and a bundled CommonJS preload.
- Main process wires `createDesktopRuntime` (SQLite snapshot, global sync,
  connectivity monitor), forwards status to the renderer and exposes explicit
  IPC channels.

### Session reuse

The main process reads the existing `ks_session` HttpOnly cookie from Electron's
cookie jar and forwards it as a Bearer token for health/snapshot/upload calls.
No password or token is exposed to the renderer or stored locally.

### Desktop-only UI (never on the website)

- Floating pill bottom-right: green dot online, red dot offline, glow/pulse,
  pending-change count, tooltip and keyboard focus.
- Synchronization modal: opens only when connectivity returns **and** pending
  operations exist; shows pending/synced/failed counts, CREATE/UPDATE/DELETE
  breakdown, progress bar, success state, retry, close and continue-in-background.
- Implemented entirely in the preload inside a closed shadow root: no website
  code changes, no CSS leakage, no layout changes.

### Local database bridge

`window.kazisabaDesktop` exposes typed status, info, read-only record access
(`listRecords`, `getRecord`, `countRecords`), manual sync and full snapshot
refresh. Every IPC payload is validated (known resource, numeric limits, field
names, id pattern) and only the trusted window's `webContents` may call it.

### Safety

- Navigation restricted to the KAZISABA origin; external http(s) links open in
  the default browser; script/data/file navigations blocked; webviews blocked;
  OS permission requests denied.
- Offline fallback page (only when the site cannot load) explains local
  operation, shows pending work and auto-reopens the site on reconnect.
- Menu adds "Sync now" (Ctrl+Shift+S) and "Refresh full snapshot"
  (Ctrl+Shift+R) without touching website chrome.

## FILES CREATED

- `src/main.ts`
- `src/desktop/types.ts`, `ui-state.ts`, `preload.ts`, `navigation.ts`,
  `ipc-validation.ts`, `status.ts`, `config.ts`, `auth.ts`, `offline.html`
- `scripts/build-preload.mjs`, `scripts/smoke-test.mjs`
- `assets/icon.png` (copy of the existing KAZISABA icon)
- `tests/desktop-shell.test.ts`

## FILES MODIFIED

- `package.json` — Electron main entry, build/smoke scripts, esbuild dependency.
- `tsconfig.build.json` — preload excluded from the main tsc build (bundled
  separately as CommonJS).
- `scripts/copy-assets.mjs` — copies the offline page into `dist/desktop`.
- `README.md` — Phase 2 shell, configuration and verification documentation.
- No website file was changed in Phase 2.

## DATABASE CHANGES

None. The schema/outbox from Phase 1 is unchanged; `better-sqlite3` is still a
native module and will be rebuilt for Electron in Phase 11.

## TESTING RESULTS

- `npx tsc --noEmit` — **passes**.
- `npm test` — **30/30 pass** (20 foundation/sync/connectivity + 10 shell tests:
  modal state machine, indicator colors, navigation policy, IPC validation,
  status privacy, configuration precedence).
- `npm run build` — **passes** (main tsc, preload esbuild CJS bundle, assets).
- `npm run smoke` — **passes**: local page loads in an offscreen Electron window,
  typed bridge exposed, desktop shell + shadow root mounted. Output:
  `{"ok":true,...,"bridge":true,"indicator":true,"shadow":true}`.
- Not performed: interactive visual inspection (screenshots), real sign-in flow
  against `https://kazisaba.co.tz`, live sync while switching Wi-Fi off/on, and
  modal appearance with real pending operations. The smoke run uses
  `--no-sandbox` because the headless environment lacks the OS sandbox.

## KNOWN ISSUES

1. **Offline website rendering.** The site is server-rendered, so with no network
   the window shows the offline status page rather than the normal pages. The
   complete local dataset and outbox are available; caching the website shell
   (service worker or packaged mirror) is required for a truly identical offline
   UI and is scheduled for Phase 10/11.
2. Backend sync endpoints still need to be deployed to `https://kazisaba.co.tz`
   (Phase 1 finding).
3. Offline authentication/session recovery is Phase 3.
4. Window size/position persistence, auto-update and installer are Phase 11.

## NEXT PHASE

Phase 3 — Authentication and user access.

## PROJECT OWNER ACTION

Review this report. If Phase 2 is accepted, reply **CONTINUE** to authorize
Phase 3. No later phase will be started before that instruction.

---

# PHASE 3 COMPLETION REPORT

**PHASE NAME:** Authentication and user access

**STATUS:** Completed — implemented and verified with unit/integration tests,
type checks, build and the headless Electron smoke run. Live production
sign-in/logout was not performed (no production credentials); see limitations.

## IMPLEMENTATION SUMMARY

### Authentication stays with the website

The desktop does not implement a second login form and never stores a password.
It loads the existing website, reuses Electron's persistent cookie jar, and the
main process forwards the `ks_session` JWT as a Bearer token. The renderer never
receives the token.

### Offline session recovery

- New backend endpoint `GET /api/desktop-sync/session` returns the authenticated
  user projection (id, name, locale, status, roles, permissions, department,
  employee) plus the **server-side** session expiry. No token, password hash or
  session id is returned.
- `src/auth/policy.ts` validates, builds and evaluates the cached identity.
  Offline use is allowed only while `now < expiresAt`; otherwise the state is
  `expired` and the app locks local access.
- `src/auth/session-vault.ts` encrypts the cache with Electron `safeStorage`
  (Windows DPAPI) and writes atomically with restrictive permissions. If OS
  encryption is unavailable, nothing is persisted: there is no plaintext
  fallback.
- On launch the main process checks that the `ks_session` cookie still exists; a
  missing cookie (logout) clears the cached identity immediately, even offline.
- An expiry timer locks long sessions correctly (including re-arming beyond the
  maximum `setTimeout` delay).

### Session expiry and revocation

- Any 401/403 from `/session` or `/health` clears the encrypted cache, closes
  the local profile and returns the UI to `signed-out`; the website is reloaded
  so the normal sign-in flow is shown.
- A valid cache never outranks the server: online validation always wins, and
  cached permissions are hints only.
- Role, permission and department changes are refreshed from `/session`
  whenever connectivity returns; every upload/snapshot call is still
  re-authorized server-side with the live session and department scope.

### Logout policy and pending operations

- Local databases are partitioned per employee:
  `<dataDirectory>/profiles/<sha256(userId)>/kazisaba-desktop.sqlite`.
- Sign-out removes the identity cache and closes that profile. Pending
  operations and cached records are retained inside the original employee's
  profile for their next sign-in and are never opened, synced or transferred
  under another account.
- Switching users in the website opens a different profile (the previous
  runtime is stopped first), so no data crosses accounts.

### UI

- The floating indicator tooltip now includes the signed-in employee; auth state
  (`signed-out`, `authenticated`, `offline-authenticated`, `expired`) is part of
  the status payload.
- The offline page shows the signed-in employee, the offline-access expiry, or
  the expired/signed-out message with an “Open sign-in” action.
- No website page, layout or stylesheet was changed.

## FILES CREATED (DESKTOP)

- `src/auth/policy.ts`
- `src/auth/session-vault.ts`
- `tests/auth.test.ts`

## FILES CREATED (BACKEND)

- `src/lib/desktop-sync/session-payload.ts`
- `src/app/api/desktop-sync/session/route.ts`

## FILES MODIFIED

- `src/main.ts` — auth lifecycle, per-user runtime, expiry timer, signed-out and
  expired handling, status payload.
- `src/sync/client.ts` — `sessionIdentity()` request.
- `src/runtime.ts` — accepts the shared client/monitor and optional monitor
  ownership; no behavior change for direct library use.
- `src/desktop/{types,status,preload}.ts`, `src/desktop/offline.html` — auth
  state, identity display and tooltip.
- `src/lib/auth/session.ts` — additive `loadSessionWithExpiryFromToken` (existing
  `loadSessionUserFromToken` delegates to it; website behavior unchanged).
- `src/lib/desktop-sync/auth.ts` — `authenticateDesktopSession` returning expiry.
- `tests/desktop-shell.test.ts` — status payload auth fixture.
- `tests/unit/desktop-sync.test.ts` — session projection test.
- `package.json` — auth test file in `npm test`.
- `README.md` — Phase 3 documentation.

## DATABASE CHANGES

None. No migration, no schema change. Local profile databases are created on
first sign-in at the per-user path; Phase 1 databases are not auto-imported.

## TESTING RESULTS

- Desktop `npx tsc --noEmit` — **passes**.
- Desktop `npm test` — **41/41 pass** (11 new Phase 3 tests: offline validity,
  expiry precedence, server rejection, cache tamper rejection, permission/role
  retention, profile isolation/traversal safety, vault round-trip, unavailable
  encryption and corruption).
- Desktop `npm run build` — **passes**.
- Desktop `npm run smoke` — **passes**: `{"ok":true,"bridge":true,"indicator":true,
  "authState":"signed-out"}` in a real offscreen Electron process.
- Website `npx tsc --noEmit` — **passes**.
- Website `npm test` — **109/109 pass** (one new session-payload test).
- Not performed: real sign-in at `https://kazisaba.co.tz`, live logout, live
  session revocation, role change propagation and offline launch with a real
  cached profile. These need production credentials and a deployed `/session`
  endpoint; they were exercised at the policy/unit level, not end-to-end.

## KNOWN ISSUES

1. The session endpoint must be deployed to `https://kazisaba.co.tz` before
   offline recovery works against production (currently reports
   `unsupported`).
2. The website is still server-rendered, so offline the window shows the offline
   page rather than the normal module UI (Phase 10/11).
3. Local profile databases are protected by per-user separation and Windows
   account permissions, not full-database encryption. SQLCipher/full DB
   encryption remains a packaging-hardening item.
4. A session revoked while the machine is already offline is detected only when
   connectivity returns; the offline cache remains usable until expiry.
5. The smoke environment uses `--no-sandbox`; the normal window was not visually
   inspected.

## NEXT PHASE

Phase 4 — Management module. Not started.

## PROJECT OWNER ACTION

Review this report. If Phase 3 is accepted, reply **CONTINUE** to authorize
Phase 4. No later phase will be started before that instruction.

---

# PHASE 4A COMPLETION REPORT

**STATUS:** Completed — foundation plus the full Employees submodule (list,
profile, create, edit, archive) now reads and writes through the local SQLite
snapshot when offline, with the existing website UI preserved. Phase 4 as a
whole is still in progress: 4B–4E (casual workers, contracts, external
contracts, leave, performance, dashboard/reports) have not started.

## IMPLEMENTED

### Central desktop data-access foundation

- `window.kazisabaDesktop` now exposes `saveEmployee` and `archiveEmployee` in
  addition to the read-only record bridge.
- New `src/desktop/employee-write.ts` validates employee payloads, detects
  duplicates (name+phone, DOB, email, NIDA), enforces sensitive-field
  permission, and maps form values to local rows. Covered by
  `tests/employee-write.test.ts`.
- Electron main performs the write only when a local profile is open, the
  cached session is usable and the user holds the matching create/edit/archive
  permission. Writes go through `LocalStore`, so they enter the transactional
  outbox automatically. Sensitive fields are never cleared by a user who
  cannot see them.
- `src/lib/desktop/bridge.ts` gives the website a minimal, optional bridge type;
  the normal website never sees it.

### Server-side Employee synchronization

- `Employee` is writable in the desktop registry with per-operation
  permissions (`create` / `edit` / `archive`), no deletes.
- `src/lib/desktop-sync/employee-write.ts` applies HR rules on upload:
  reference validation, duplicate detection, sensitive-field stripping, version
  conflict detection, JOINED/TRANSFERRED/ARCHIVED employment events, contract
  termination on archive, linked user department sync, and audit logging.
- Archived employees can only be archived, not edited or deleted.

### Employees list (offline read)

- `/management/employees` now renders through a client view
  (`src/components/hr/employees-view.tsx`) while keeping the same header,
  filters, table, cards, badges and pagination markup.
- When the desktop bridge is present it loads the employee/department/position
  snapshot from SQLite and filters/paginates locally, so the list works offline
  on a page the user has opened before.
- The website (no bridge) keeps the server-rendered data and GET filters.

### Offline page cache

- `public/sw.js` caches visited pages and the Next static bundle for the desktop
  only; `OfflineRegistration` registers it only when the bridge exists. The
  website's normal users are unaffected.

### Employee profile, edit and archive (offline refresh)

- `EmployeeProfileView` renders the same profile markup as before and, in the
desktop client, reloads the employee and related contracts, events, leave,
performance and document metadata from SQLite on mount and every 10 seconds.
Local archive changes therefore appear without reopening the page.
- `EmployeeEditView` now refreshes the employee, department/position lists and
supervisors from the local snapshot before editing; the form itself already
saved through the bridge.
- `EmployeeArchiveView` refreshes the employee summary locally before the
archive form is submitted.
- After an offline create/edit/archive the app returns to the Employee list
  (cached by the service worker) so the operation always has a visible result.
- Service worker now also caches same-origin RSC/client-navigation responses,
  not only full page loads and static assets.

## REMAINING LIMITATIONS (recorded honestly)

1. Offline pages are available only after they have been opened once online;
   the service worker does not precache authenticated routes.
2. In offline profile data, audit-only labels that come from the `User` table
   (registered-by, leave requester, performance submitter/reviewer) show “—”
   because user accounts are deliberately excluded from the snapshot. Core
   employee, contract, leave, performance and history data are present.
3. File uploads/downloads remain online-only; the upload form is hidden when
   the bridge is active. File handling is a later phase.
4. No live online/offline acceptance test with real credentials and no verified
   two-device conflict flow for Employee yet.
5. Past Workers, dashboard, casual workers, contracts, external contracts,
   leave, performance and reports/printing are untouched (4B–4E).

## VERIFICATION

- Website `next build` — **passes** (compiled, linted, static pages generated).
- Website `tsc --noEmit` — **passes**.
- Website unit tests — **110/110 pass**.
- Desktop `tsc --noEmit` — **passes**; `npm test` — **46/46**; `npm run build`
  and `npm run smoke` pass (`ok:true`, bridge/indicator/shadow mounted).
- Not run: browser click-through of the converted pages, live sign-in, real
  offline create/edit/archive against a populated production snapshot.

## NEXT STEP

4B — casual workers and contracts. Phase 4B must not start until 4A is
accepted; Phase 5 remains blocked.

# PHASE 4B COMPLETION REPORT

**STATUS:** Completed — casual workers and employment contracts now read and
write through the same centralized desktop data layer as Employees, with the
existing website markup and business rules preserved. Phase 4C (external
contracts) has not started.

## IMPLEMENTED

### Shared data-layer correctness fix

- The IPC list limit was capped at 500 while every local view requested 5,000
  rows, so local hydration silently fell back to server data. The bridge now
  accepts up to 5,000 rows and `LocalStore.list` clamps at the same ceiling.
  This fixes the 4A employee lists as well.

### Casual workers

- `CasualWorkersView`: client-side search, status filter and pagination over
  the SQLite snapshot, including assignment counts. The website still renders
  the same server-side list on first load and without the desktop bridge.
- `CasualWorkerProfileView`: same profile, assignment table, totals and side
  panels; refreshes the worker, department and assignments from SQLite on
  mount and every 10 seconds.
- Registration, assignment entry and “mark inactive” submit through the
  bridge when running in the desktop client, then refresh locally:
  - department validation and case-insensitive name duplicate prevention;
  - inactive workers cannot receive new assignments;
  - assignments inherit the worker's department;
  - marking inactive sets `endDate` when missing.
- Server sync (`casual-contract-write.ts`) re-applies permissions, reference
  checks, duplicate prevention, the active-worker rule, version conflicts and
  audit logging.

### Employment contracts

- `ContractsView`: client-side search, status/expiring filters and pagination
  over SQLite, with employee names resolved locally and the same expiry labels.
- `ContractProfileView`: contract terms, employee link, document metadata,
  version history and renewal panel; refreshes from SQLite on mount and every
  10 seconds. Document upload/download remains online-only and is hidden in
  the desktop client.
- Contract creation and renewal submit through the bridge:
  - only active employees can receive contracts;
  - end date cannot precede the start date;
  - every new version marks earlier active contracts RENEWED locally, matching
    what the server does on upload;
  - renewal requires `management.contracts.renew`.
- Server sync recomputes the version transactionally, marks prior active
  contracts RENEWED, creates the CONTRACT_STARTED/CONTRACT_RENEWED employment
  event, enforces create/renew permission and writes an audit record.
- Archiving an employee locally now also marks that employee's active contracts
  TERMINATED, mirroring the server's archive transaction.

## REMAINING LIMITATIONS

1. Offline routes are available only after being opened once online.
2. Locally created casual workers and contracts have no `seq` until the server
   acknowledges them, so their formatted numbers show “—” in the meantime.
3. Contract file upload/download remains online-only; audit-only user labels
   (created-by, uploader) still show “—” offline.
4. A contract created offline for an employee who was also created offline may
   fail foreign-key validation on upload if the employee upload is rejected;
   the outbox preserves the operation for retry/review rather than dropping it.
5. No live online/offline acceptance test with real credentials and no
   two-device conflict test for casual workers or contracts yet.
6. External contracts, leave, performance, dashboard and reports/printing are
   untouched (4C–4E).

## VERIFICATION

- Website `next build` — **passes** (compiled, linted, 106 static pages).
- Website `tsc --noEmit` — **passes**.
- Website unit tests — **112/112 pass** (includes casual/contract write
  authorization and payload validation).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **51/51 pass** (includes
  casual worker, assignment and contract input validation).
- Desktop `npm run build` — passes; smoke check reports `ok:true` with bridge,
  indicator and shadow UI mounted.
- Not run: browser click-through of the new views, live sign-in, real offline
  create/assign/renew against a populated production snapshot.

## NEXT STEP

4C — external contracts. Work stops here until the owner accepts 4B and sends
an explicit **CONTINUE**.

---

# PHASE 4C COMPLETION REPORT

**STATUS:** Completed — external party contracts now read and write through the
same centralized desktop data layer as Employees, casual workers and employment
contracts, with the existing website markup and business rules preserved. Phase
4D (leave and performance) has not started.

## IMPLEMENTED

### Desktop data layer

- `window.kazisabaDesktop` exposes `saveExternalContract`,
  `setExternalContractStatus` and `archiveExternalContract`.
- New `src/desktop/external-contract-write.ts` validates create/edit payloads
  (title, reference, party, category, contacts, dates, value, terms), status
  changes and archive reasons. Covered by
  `tests/external-contract-write.test.ts` (5 tests).
- Electron main performs the writes only when a local profile is open, the
  cached session is usable and the user holds the matching create/edit/archive
  permission. Writes go through `LocalStore`, so they enter the transactional
  outbox automatically.
- Local rules mirror the website: reference and title duplicates are refused,
  the end date cannot precede the start date, new contracts start as `DRAFT`,
  editing financial details returns an `ACTIVE` contract to `DRAFT`, a valued
  contract cannot be activated before Finance clearance, and archiving records
  the reason and timestamp.

### Server-side synchronization

- `ExternalContract` is now writable in the desktop registry with per-operation
  permissions (create / edit / archive), no deletes.
- `src/lib/desktop-sync/external-contract-write.ts` re-applies permissions,
  duplicate checks, date order, reference locking once payment claims exist,
  the value-below-claims rule, version conflict detection, status transitions,
  archive reasons, Finance clearance refresh, contract events and audit
  logging.
- `operations.ts` routes external contract operations to that handler.

### External contract list (offline read)

- `/management/external-contracts` renders through a client view
  (`src/components/hr/external-contracts-view.tsx`) with the same header,
  filters, table, mobile cards, badges, pagination and print output.
- With the desktop bridge it loads the contract snapshot from SQLite and
  filters/paginates locally (search, status, category, expiring window). The
  website keeps the server-rendered rows.

### External contract profile, create, edit, status and archive

- `ExternalContractProfileView` keeps the existing commercial, contact,
  clearance, document, claim and history sections and refreshes the contract,
  events and document metadata from SQLite on mount and every 10 seconds.
- The create/edit form submits through the bridge when the desktop client is
  active, hides the online-only file upload, and returns to the list/detail
  page.
- Status and archive controls submit through the bridge and refresh locally.
- Finance clearance and payment claims remain online-only and are hidden while
  the local profile is driving the page.

## REMAINING LIMITATIONS

1. Offline routes are available only after being opened once online.
2. Locally created external contracts have no `seq` until the server
   acknowledges them; the profile shows “—” for audit-only user labels because
   `User` is deliberately excluded from the snapshot.
3. Local contract history stays empty until the next snapshot: contract events
   are server-owned and reference `User`, so no local event rows are created.
4. Finance clearance and contractor payment claims require a connection; a
   valued contract cannot be activated offline.
5. Document upload/download remains online-only.
6. No live online/offline acceptance test with real credentials and no
   two-device conflict test for external contracts yet.
7. Leave, performance, dashboard and reports/printing are untouched (4D–4E).

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website unit tests — **113/113 pass** (includes external contract write
  authorization and payload validation).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **56/56 pass** (includes
  external contract input, status and archive validation).
- Desktop `npm run build` — **passes**; smoke check reports `ok:true` with
  bridge, indicator and shadow UI mounted.
- Website `next build` — **passes** (compiled, linted, 106 static pages). The
  machine's system drive was completely full, so the first attempts failed with
  `ENOSPC`; the successful run disabled the webpack disk cache
  (`NEXT_DISABLE_WEBPACK_CACHE=1`, temporary config override, reverted after the
  build). Storage on this machine should be freed before the next build.
- Not run: browser click-through of the new views, live sign-in, real offline
  create/edit/status/archive against a populated production snapshot.

## NEXT STEP

4D — leave and performance. Work stops here until the owner accepts 4C and
sends an explicit **CONTINUE**.

---

# PHASE 4D COMPLETION REPORT

**STATUS:** Completed — leave requests and daily performance reports now read
and write through the same centralized desktop data layer as the earlier HR
submodules, with the existing website markup, filters, printing and business
rules preserved. Phase 4E (dashboard and reports) has not started.

## IMPLEMENTED

### Desktop data layer

- `window.kazisabaDesktop` exposes `saveLeaveRequest`, `decideLeaveRequest`,
  `savePerformanceReport` and `reviewPerformanceReport`.
- New `src/desktop/leave-performance-write.ts` validates leave requests,
  decisions, performance drafts/submissions and reviews, including inclusive
  day counting. Covered by `tests/leave-performance-write.test.ts` (5 tests).
- Electron main performs the writes only when a local profile is open, the
  cached session is usable and the user holds the matching permission. Writes
  go through `LocalStore`, so they enter the transactional outbox automatically.
- Local rules mirror the website:
  - leave is limited to active employees; management requests are limited to
    Other-department employees, while self-service requests must be the signed-in
    employee's own record;
  - decisions require `management.leave.approve`, cannot decide the user's own
    request (Super Administrator bypass) and rejections need a note;
  - performance reports default to `DRAFT`, cannot be dated in the future, and
    returned reports must be resubmitted rather than re-drafted;
  - only the submitter edits a draft/returned report; reviewers cannot review
    their own submission.

### Server-side synchronization

- `LeaveRequest` and `DailyPerformanceReport` are writable in the desktop
  registry with per-operation permissions and explicit field lists (records are
  never deleted).
- `src/lib/desktop-sync/leave-performance-write.ts` re-applies permissions,
  employee/department scope, active-employee checks, day recomputation,
  maker-checker rules, status transitions, performance review events and audit
  logging; `operations.ts` routes both resources there.
- A create that was already decided/submitted offline (the outbox coalesces the
  create with the later decision) is handled on upload.

### Leave UI (offline)

- `/management/leave` renders through `LeaveRequestsView` with the same header,
  pending-approval cards, filter, table, mobile list, history details, pagination
  and print output.
- With the desktop bridge it loads leave, employee and department rows from
  SQLite, filters/paginates locally and refreshes every 8 seconds when the user
  can approve.
- `LeaveDecisionForm` submits through the bridge and refreshes the local list;
  the leave request form submits offline for self/management modes and returns
  to the list. Department-representative requests still use the online employee
  search.

### Performance UI (offline)

- `/management/performance` renders through `PerformanceReportsView` with local
  search, status and department filters, pagination and print output.
- `/management/performance/[id]` renders through `PerformanceReportView`, which
  refreshes the report, review events and document metadata from SQLite on mount
  and every 10 seconds; document downloads are hidden while the local profile
  drives the page.
- `PerformanceForm` saves drafts/submits through the bridge and hides the
  online-only attachment upload; `PerformanceReviewForm` submits review/return
  through the bridge and refreshes the report.

## REMAINING LIMITATIONS

1. Offline routes are available only after being opened once online.
2. Locally created leave requests and performance reports have no `seq` until
   the server acknowledges them, so their formatted numbers show “—” meanwhile.
3. Audit-only user names (requester, submitter, reviewer) show “—” offline for
   records created by other users because `User` is deliberately excluded from
   the snapshot.
4. Performance review timeline entries are server-owned (`PerformanceReviewEvent`
   references `User`), so locally reviewed reports show the existing timeline
   until the next snapshot; newly submitted local reports show only the initial
   draft entry.
5. Attachments and downloads remain online-only; department-representative
   leave requests require a connection because they search the server directory.
6. No live online/offline acceptance test with real credentials and no
   two-device conflict test for leave or performance yet.
7. Dashboard and reports/printing roll-up (4E) are untouched.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **114/114 pass** (includes leave/performance write
  authorization and payload validation).
- Website `next build` — **passes** (compiled and generated the static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **61/61 pass** (includes
  leave request/decision and performance report/review validation).
- Desktop `npm run build` — **passes**; smoke check reports `ok:true` with
  bridge, indicator and shadow UI mounted.
- Not run: browser click-through of the new views, live sign-in, real offline
  request/decision/draft/submit/review against a populated production snapshot.

## NEXT STEP

4E — dashboard and reports. Work stops here until the owner accepts 4D and
sends an explicit **CONTINUE**.

---

# PHASE 4E COMPLETION REPORT

**STATUS:** Completed — the Management dashboard and its two report pages now
read their aggregates from the local SQLite snapshot when the desktop client is
offline, with the existing markup, charts, filters, badges and print output
preserved. These surfaces are read-only, so no new synchronization writes were
added. Phase 4 is complete pending owner review; Phase 5 has not started.

## IMPLEMENTED

### Management dashboard (offline read)

- `/management` renders through `ManagementDashboardView` with the same KPI
  cards, workforce donut and bar charts, daily-report trend, department
  reporting list, recent employment events, expiring contracts and quick
  actions.
- With the desktop bridge the view recomputes every KPI and chart from the local
  Employee, CasualWorker, EmploymentContract, DailyPerformanceReport,
  LeaveRequest, Department and EmploymentEvent rows: active/total/past workers,
  active casual workers, contracts expiring within 60 days, non-draft reports
  for today, pending leave, per-department workforce, departments that reported
  today and the 7-day report trend.
- Quick actions and the employees shortcut stay permission-gated exactly as on
  the website.

### Past workers report (offline read)

- `/management/past-workers` renders through `PastWorkersView`: archived
  employees with number, department, archive date, reason and status; search by
  name, phone or employee number; pagination and print output.
- With the desktop bridge it filters and paginates the archived employees from
  SQLite locally.

### Daily performance summary (offline read)

- `/management/performance/summary` renders through `PerformanceSummaryView`:
  selected-date KPIs, departments missing a report, the per-department summary
  and the report table with links.
- With the desktop bridge it reads all performance reports from SQLite, filters
  by the chosen date locally (the date picker applies immediately offline) and
  resolves department names locally.

## REMAINING LIMITATIONS

1. Offline routes are available only after being opened once online.
2. Submitter names in the performance summary and event context show “—” when
   they belong to other users, because `User` is deliberately excluded from the
   snapshot; locally submitted reports resolve to the signed-in user.
3. Figures reflect the last downloaded snapshot plus any local pending work; they
   are not a live server aggregate until the next refresh.
4. The company-wide `/dashboard` (cross-module landing page and personal audit
   activity) is not part of the Management module and remains for the final
   integration phase.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **114/114 pass**.
- Website `next build` — **passes** (compiled and generated the static pages).
- Desktop code is unchanged by this phase; its last verified state remains:
  `tsc` passes, **61/61** tests, build passes, smoke `ok:true`.
- Not run: browser click-through, live sign-in, real offline dashboard/report
  checks against a populated production snapshot.

## NEXT STEP

Phase 5 — Engineering module. Work stops here until the owner accepts 4E and
sends an explicit **CONTINUE**.

---

# PHASE 5A COMPLETION REPORT

**STATUS:** Completed — the Engineering machinery register is the first
Engineering surface on the offline layer. `/engineering/machinery` reads from
the local SQLite snapshot on the desktop client, machine registration and status
changes are written to the outbox and re-applied by the server, and the server
enforces the register's own rules (unique code, unique name, status-only edits).

## IMPLEMENTED

### Machinery register (offline read)

- `/engineering/machinery` renders through `MachineryView` with the same header,
  status filter, table, mobile list, empty state, pagination and print output.
- With the desktop bridge the list is rebuilt from the local `Machine` table:
  the status filter, name ordering and 12-row pagination all run in the client.
  Server-rendered rows stay visible when no local profile is open.
- A machine registered offline shows “—” where its number goes until the
  registration synchronizes, because `seq` is server-owned (same as employees).

### Machine registration (offline write)

- `MachineForm` calls `saveMachine` on the bridge, so a machine can be
  registered with no connection and appears in the register immediately.
- Local validation mirrors the website: the code is normalized to capitals and
  matched against `^[A-Z0-9-]{3,20}$`, the name must be at least three
  characters, category/status must be valid, and a duplicate code or duplicate
  name (case-insensitive) is refused before anything is stored.
- `engineering.machinery.create` is checked against the cached session first.

### Machine status (offline write)

- `MachineStatusForm` calls `setMachineStatus` on the bridge. The change is
  coalesced into the pending CREATE when the machine was registered offline, or
  becomes an UPDATE carrying the last known cloud version.

### Server authority

- New `machine-write.ts` desktop-sync handler: duplicate code → `CODE_TAKEN`,
  duplicate name → `DUPLICATE_MACHINE`, any field other than `status` on an
  update → `UNSUPPORTED_UPDATE`, deletes refused (`DELETE_NOT_SUPPORTED` —
  machines are retired, never removed), permission enforced, every write
  audited, and a retried status change that already landed reports a duplicate
  instead of a phantom conflict.
- The generic desktop handler no longer serves `Machine`, so these rules cannot
  be bypassed.

## REMAINING LIMITATIONS

1. The machinery detail page is still server-rendered: an offline status change
   works on a machine page already opened once on that computer (the service
   worker serves the cached route and the form writes through the bridge). A
   fully local detail view is the next increment.
2. Machine `seq` is server-owned, so offline registrations show “—” as their
   number until they synchronize.
3. Offline routes exist only after being opened once online, as for every other
   module.
4. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages; the desktop write path is covered by
   unit tests, not by a running app.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes**.
- Desktop `tsc --noEmit` — **passes**; `npm test` — **72/72 pass** (five new
  machine-register tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline registration/status checks against a
  populated production snapshot, browser click-through.

## NEXT STEP

Phase 5B — maintenance work orders and elution jobs. Work stops here until the
owner accepts 5A and sends an explicit **CONTINUE**.

---

# PHASE 5B COMPLETION REPORT

**STATUS:** Completed — maintenance work orders and elution jobs now read and
write through the offline layer. The two lists rebuild themselves from the local
snapshot, a maintenance request and an elution job can be raised with no
connection, and the approve/cancel/start/complete and verify steps are queued in
the outbox. The server re-applies every rule, including the machine status side
effects and the maintenance expense with Finance clearance.

## IMPLEMENTED

### Maintenance work orders (offline read)

- `/engineering/maintenance` renders through `MaintenanceView` with the same
  header, status filter, priority badges, table, mobile list, empty state,
  pagination and print output.
- With the desktop bridge the list is rebuilt from the local
  `MaintenanceWorkOrder` table: status filter, created-date ordering and 15-row
  pagination run in the client, and each machine code is resolved from the
  local `Machine` rows.

### Raising a maintenance request (offline write)

- `WorkOrderForm` calls `saveWorkOrder` on the bridge; the request appears in
  the list immediately with status `REQUESTED`.
- Local validation mirrors the form: machine required and present locally,
  title ≥ 3 characters, description ≥ 5 characters, priority one of
  LOW/MEDIUM/HIGH/CRITICAL; `engineering.maintenance.create` is checked first.

### Work order workflow (offline writes)

- `WorkOrderApprovalActions`, `StartWorkOrderForm` and `CompleteWorkOrderForm`
  call `actOnWorkOrder`, so approve, cancel, start and complete work offline.
- Starting also sets the machine to `UNDER_MAINTENANCE` locally; completing
  restores it to `OPERATIONAL`, storing the resolution and cost for the upload.
- Local guards match the website: only `REQUESTED` orders can be decided, only
  `APPROVED` orders started, only `IN_PROGRESS` orders completed; a requester
  cannot approve their own order unless they hold the Super Administrator role;
  a positive cost requires a payee.

### Elution jobs (offline read and write)

- `/engineering/elution` renders through `ElutionView` with the existing
  columns, mobile card, filters, pagination and print output; machine codes and
  responsible employee names are resolved from the local snapshot.
- `ElutionForm` calls `saveElutionJob`. The job date and total hours are derived
  from the shift window exactly as the website derives them (East Africa time),
  the machine must exist locally and the responsible employee must be active.
- `VerifyOutputForm` calls `verifyElutionJob`; only an `ESTIMATED` job can be
  verified, and the verified output replaces the estimate locally.

### Server authority

- New `maintenance-write.ts`: the create/approve/cancel/start/complete workflow,
  maker-checker on approval, version checks, deletes refused, every transition
  audited. Start updates the order and the machine in one transaction; complete
  is serializable, restores the machine, books the `Expense` against the
  work-order reference and raises Finance clearance when a cost is entered.
- New `elution-write.ts`: recomputes `jobDate` and `totalHours`, validates the
  machine and active responsible employee, verifies each estimate once, and
  audits creation and verification.
- The desktop registry now exposes write configurations for both resources
  (permissions per operation, writable fields, audit module), and both are
  dispatched to their handlers before the generic path.

## REMAINING LIMITATIONS

1. The work order and elution detail pages are still server-rendered: offline
   actions work from a route already opened once on that computer.
2. Requester names in the maintenance list show “—” offline because `User` rows
   are deliberately excluded from the snapshot.
3. Records created offline show “—” for their number (`seq` is server-owned)
   until they synchronize.
4. A maintenance cost entered offline is booked as an `Expense` (with clearance)
   when the operation synchronizes, so it does not appear in the offline finance
   list until then.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **78/78 pass** (six new
  maintenance/elution tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline maintenance/elution runs against a
  populated production snapshot, browser click-through.

## NEXT STEP

Phase 5C — production reports and safety inspections. Work stops here until the
owner accepts 5B and sends an explicit **CONTINUE**.

---

# PHASE 5C COMPLETION REPORT

**STATUS:** Completed — production reports and safety inspections now read and
write through the offline layer, which completes the Engineering module. Both
lists rebuild themselves from the local snapshot, a daily production report and
a safety inspection can be logged with no connection, and an inspection can be
closed offline. The server re-applies every rule on synchronization, including
the submit-once nature of both records and the close note appended to the
corrective action.

## IMPLEMENTED

### Production reports (offline read and write)

- `/engineering/production` renders through `ProductionView` with the same
  header, shift filter, table, mobile list, empty state, pagination and print
  output.
- With the desktop bridge the list is rebuilt from the local
  `ProductionReport` table: shift filter, report-date ordering, 15-row
  pagination and the milled-tonnage and gold totals all run in the client, and
  each machine code is resolved from the local `Machine` rows.
- `ProductionForm` calls `saveProductionReport`; local validation mirrors the
  action — report date required, shift DAY/NIGHT, tonnage > 0 and ≤ 100 000,
  gold output > 0 and ≤ 1 000 000, optional head grade/recovery/tailings ranges,
  machine must exist locally, notes ≤ 2 000 characters, and
  `engineering.production.create` is checked first.

### Safety inspections (offline read and write)

- `/engineering/safety` renders through `SafetyView` with the existing columns,
  risk badges, status badges, mobile card, status and risk filters, pagination
  and print output; machine codes resolve locally.
- `SafetyForm` calls `saveSafetyInspection`. The inspection starts `OPEN`, with
  area 3–120 characters, findings 3–4 000 characters, a valid type and risk
  level, optional corrective action and machine, and
  `engineering.safety.create` checked first.
- `SafetyCloseForm` calls `closeSafetyInspection`. Only an open inspection can
  be closed, the close note is appended to the existing corrective action
  exactly as the website appends it, and `engineering.safety.close` is checked.

### Server authority

- New `production-safety-write.ts` handles both resources.
- Production: creates only (update and delete are refused), future dates and
  out-of-range values rejected, machine must exist, audit entry on create.
- Safety: creates with `OPEN`, then accepts exactly one close transition —
  update payloads other than a close are refused, deletes are refused, an
  already-closed inspection is reported as a duplicate, version mismatches are
  conflicts, and both create and close are audited.
- Both resources now have write configurations in the desktop registry and are
  dispatched to these handlers before the generic path.

## REMAINING LIMITATIONS

1. The safety inspection detail page is still server-rendered: closing an
   inspection offline works from a route already opened once on that computer.
2. Production reports have no detail page on the website, so nothing else is
   affected there.
3. Records created offline show “—” for their number (`seq` and the generated
   report/inspection number are server-owned) until they synchronize.
4. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **83/83 pass** (five new
  production/safety tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline production/safety runs against a
  populated production snapshot, browser click-through.

## NEXT STEP

Phase 5 (Engineering) is complete. The next increment covers the following
module in the workplan; work stops here until the owner accepts 5C and sends an
explicit **CONTINUE**.
