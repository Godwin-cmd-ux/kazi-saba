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
| 5 — Engineering module | **Completed — 5A, 5B and 5C complete; reviewed and hardened** |
| 6 — Finance module | In progress — 6A (office expenses), 6B (clearance queue), 6C (sales and payments), 6D (debtor accounts), 6E (salary advances), 6F (payroll) and 6G (ledger, tax workflow, dashboard) complete; reviewed and hardened |
| 7 — Chemical department module | Completed — 7A (register, stock, movements, offline registration), 7B (goods receipts and stock adjustments) and 7C (issues and sales) complete and reviewed |
| 8 — Procurement unit module | In progress — 8A (suppliers, requisitions) complete pending review |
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

---

# PHASE 6A COMPLETION REPORT

**STATUS:** Completed — the office expense register reads and writes through the
offline layer. The list rebuilds itself from the local snapshot, an expense
claim can be raised with no connection together with the Finance clearance it
needs, and paying an approved claim is queued in the outbox. The server
re-applies every rule, including the clearance the claim raises and the ledger
outflow the payment books.

## IMPLEMENTED

### Expense register (offline read)

- `/finance/expenses` renders through `ExpenseView` with the same header, print
  header, status filter, table, mobile list, empty state, pagination and print
  output; the count beside the filter is preserved.
- With the desktop bridge the list is rebuilt from the local `Expense` table:
  status filter, expense-date ordering and 12-row pagination run in the client,
  and each department name is resolved from the local `Department` rows.

### Raising a claim (offline write)

- `ExpenseForm` calls `saveExpense`; the claim appears in the list immediately
  with status `SUBMITTED`.
- Local validation mirrors the action: date required, category one of the eight
  office categories, payee ≥ 2, description ≥ 3, amount > 0 and ≤ 1 000 000 000
  000 rounded to two decimals, optional supporting reference and department
  (which must exist locally); `finance.expenses.create` is checked first.
- Raising a claim also writes the `PENDING` `FinanceClearance` row
  (`sourceType` `expense`, department `FIN`) so the offline clearance queue shows
  the claim waiting for a Finance decision, exactly as the website leaves it.

### Paying a claim (offline write)

- `ExpenseWorkflow` calls `payExpense`. Only an `APPROVED` expense whose local
  clearance is `CLEARED` can be paid, which preserves the website's rule that
  Finance clears the claim before money leaves.
- The payment stores the date, method and reference locally and is queued as one
  UPDATE.

### Server authority

- New `expense-write.ts`: creation runs in a serializable transaction that
  creates the expense and raises its Finance clearance; payment re-reads the
  expense, refuses anything not `APPROVED`, requires a `CLEARED` clearance,
  performs the status change with a conditional update, books the `OUTFLOW`
  ledger entry for category `EXPENSE`, and reports a version mismatch as a
  conflict. Deletes are refused, and creation and payment are audited.
- `Expense` now has a write configuration in the desktop registry (permissions
  per operation, writable fields, audit module) and is dispatched to this
  handler before the generic path.

## REMAINING LIMITATIONS

1. Approval is not part of this increment: Finance decisions still come from the
   clearance page, so an expense raised offline stays `SUBMITTED` until the
   clearance queue itself works offline (a later 6x increment).
2. The expense detail page is still server-rendered: paying offline works from a
   route already opened once on that computer.
3. The ledger entry for a payment is posted by the server on synchronization, so
   it does not appear in the offline ledger until then.
4. Creator names in the list show “—” offline because `User` rows are
   deliberately excluded from the snapshot, and records created offline show
   “—” for their number (`seq` is server-owned) until they synchronize.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **88/88 pass** (five new
  expense tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline expense runs against a populated
  production snapshot, browser click-through.

## NEXT STEP

Phase 6B — the Finance clearance queue (deciding claims offline), followed by
sales, debts, salary advances and payroll. Work stops here until the owner
accepts 6A and sends an explicit **CONTINUE**.

---

# PHASE 6B COMPLETION REPORT

**STATUS:** Completed — the Finance clearance queue reads and decides claims
offline. The queue rebuilds itself from the local snapshot with its pending
count, filters and search, and a Finance officer can clear or reject a claim with
no connection. The server re-applies the whole decision: the maker-checker rule,
the single-decision rule, the clearance event, and the source transition
(approval, ledger posting, stock movement) that the website performs.

## IMPLEMENTED

### Clearance queue (offline read)

- `/finance/clearance` renders through `ClearanceView` with the same header,
  print header, pending-count card, status/department/search filters, table,
  mobile cards, empty state, pagination and print output.
- With the desktop bridge the queue is rebuilt from the local
  `FinanceClearance` table: status, department and text filters (description,
  source type, requester name), newest-first ordering, 20-row pagination and the
  pending count all run in the client. The claim number shows “—” for claims
  raised offline until they synchronize.

### Deciding a claim (offline write)

- `ClearanceDecisionForm` calls `decideClearance`, so clearing and rejecting work
  offline from the queue or from a source record's page.
- Local guards mirror the website: `finance.clearance.act` is required, the claim
  must still be `PENDING`, you cannot decide a claim you raised unless you hold
  the Super Administrator role, and a rejection needs a note.
- The decision updates the claim locally and applies the same source transition
  the website applies: an expense becomes `APPROVED` or `REJECTED`, a salary
  advance or debt transaction becomes `APPROVED`/`REJECTED`, and a rejected
  payroll run returns to `DRAFT`. The source write is applied without a second
  outbox operation, because the server derives it from the decision.
- Claims whose decision also moves stock or ledgers — chemical sales, gold
  purchases and sales, purchase orders, supplier invoices, invoice payments and
  plain sales — are refused offline with a clear message, because those modules
  are not converted yet and a local status flip would misrepresent them.

### Claim ids that survive synchronization

- A desktop-raised expense's clearance is created with an id derived from the
  expense (`fc-<expenseId>`), and the server's expense handler uses the same
  derivation (`ensureFinanceClearance` now accepts an id). The claim the desktop
  queues a decision for is therefore the same row the server created, so the
  decision lands instead of colliding with a second claim.

### Server authority

- New `clearance-write.ts`: CREATE accepts a claim the source handler did not
  create yet (validating source type, source id, amount and description) and
  acknowledges one that already exists; UPDATE only accepts `CLEARED`/`REJECTED`.
  Every decision checks the Finance department, `finance.clearance.act`, the
  `PENDING` state, the maker-checker rule and the mandatory rejection note, then
  runs the status change, the clearance event and `applyClearedSource` /
  `applyRejectedSource` — the website's own source-transition code — inside one
  serializable transaction. A source that is not ready returns `CLEARANCE_SOURCE`
  and no state changes; a coalesced create that already carries a decision is
  decided on the server too.
- `FinanceClearance` now has a write configuration in the desktop registry and is
  dispatched before the generic path.

## REMAINING LIMITATIONS

1. The clearance detail page is still server-rendered: deciding works from a
   route already opened once on that computer.
2. Claims for the not-yet-converted modules (sales, invoice payments, debts as a
   register, salary advances as a register, payroll, gold, chemicals,
   procurement) cannot be decided offline and say so; their lists and screens are
   later 6x increments.
3. A decision taken offline updates the claim's local state immediately, while
   the ledger, stock and clearance-event rows it produces exist only on the
   server after synchronization, and the source row's synced state arrives with
   the next snapshot.
4. Requester names show “—” offline because `User` rows are deliberately excluded
   from the snapshot.
5. No live online/offline acceptance test with real credentials, no two-account
   maker-checker run, and no browser click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **93/93 pass** (five new
  clearance tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline queue decisions against a populated
  production snapshot, browser click-through.

## NEXT STEP

Phase 6C — sales and invoice payments (the `FinanceSale` and `SalePayment`
registers), then debtor accounts, salary advances and payroll. Work stops here
until the owner accepts 6B and sends an explicit **CONTINUE**.

---

# PHASE 6C COMPLETION REPORT

**STATUS:** Completed — the sales register and invoice payments work through the
offline layer. The register rebuilds itself from the local snapshot, a customer
invoice with its lines can be raised with no connection (together with the
Finance clearance it needs), and an invoice payment can be submitted offline for
Finance clearance. The server recomputes every line and total, assigns the same
idempotency key the website uses, and enforces the outstanding-balance rule.

## IMPLEMENTED

### Sales register (offline read)

- `/finance/sales` renders through `SalesView` with the same header, print
  header, status filter, table, mobile list, empty state, pagination and print
  output; line counts and the outstanding amount are preserved.
- With the desktop bridge the register is rebuilt from the local `FinanceSale`
  and `FinanceSaleLine` tables: status filter, sale-date ordering and 12-row
  pagination run in the client, line counts come from the local line rows, and
  the outstanding amount is total minus paid amount.

### Raising an invoice (offline write)

- `SaleForm` calls `saveSale`, keeping the multi-line editor, live totals and the
  tax treatment selector unchanged.
- Local validation mirrors the action: date required, customer name 2–120,
  optional phone, a valid tax treatment, at least one line with a description,
  positive quantity and non-negative price, and a discount that cannot exceed the
  line value. Blank rows are skipped exactly as the website skips them.
- Subtotals, discounts, VAT (from the VAT rate the page loaded) and the total are
  computed locally so the invoice and its clearance show the right amount. One
  `FinanceSale` row, one `FinanceSaleLine` row per line and one `PENDING`
  `FinanceClearance` row (`finance_sale`) are queued.

### Recording an invoice payment (offline write)

- `SalePaymentForm` calls `saveSalePayment`. The invoice must be `POSTED`, the
  amount must be positive and no more than the outstanding balance less payments
  already pending, matching the website's rule.
- The payment is stored as `PENDING` with the same idempotency key the server
  computes, plus a `PENDING` `FinanceClearance` row (`sale_payment`), so Finance
  decides it in the queue and the ledger is posted on clearance.

### Server authority

- New `sale-write.ts` covers the three resources:
  - Invoices: creates only. The server recomputes subtotal, discount, VAT (from
    its own `VAT_RATE` setting) and total from the submitted lines, find-or-creates
    the customer by name exactly like the website, creates the lines with the
    desktop's ids, and raises the clearance atomically. Updates and deletes are
    refused with a clear message.
  - Invoice lines: creates once, only against an invoice that exists on the
    server.
  - Invoice payments: the same idempotency key, the same `POSTED` and
    outstanding-balance checks, a `PENDING` payment and its clearance in one
    serializable transaction; a rejected duplicate payment is refused.
- All three have write configurations in the desktop registry and dispatch
  before the generic path. The website's desktop-sync test now encodes the new
  contract: invoices are creatable but never deletable, and server-derived totals
  are not writable fields.

## REMAINING LIMITATIONS

1. The invoice detail page is still server-rendered, so the payment form works
   offline from a route already opened once on that computer.
2. VAT is read from the setting the page loaded; the server recalculates it from
   its own setting, so a stale local rate only affects the local copy of the
   figures until synchronization.
3. Approving or rejecting an invoice still happens through the clearance queue,
   so a new invoice stays `SUBMITTED` until Finance clears it.
4. Creator names show “—” offline because `User` rows are excluded from the
   snapshot, and offline rows show “—” for their number (`seq` is server-owned).
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **97/97 pass** (four new
  sales/payment tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline invoice/payment runs against a populated
  production snapshot, browser click-through.

## NEXT STEP

Phase 6D — debtor accounts and debt transactions, then salary advances and
payroll. Work stops here until the owner accepts 6C and sends an explicit
**CONTINUE**.

---

# PHASE 6D COMPLETION REPORT

**STATUS:** Completed — the debtor register and debt transactions work through the
offline layer. The register rebuilds itself from the local snapshot, an account
can be created, renamed or removed offline, and advances, charges, repayments and
credits can be raised or corrected offline with the Finance claim they need. The
server re-applies every permission, the outstanding-balance rule and the approved
ledger entry.

## IMPLEMENTED

### Debt register (offline read)

- `/finance/debts` renders through `DebtsView` with the same header, print header,
  type filter, table, mobile list, empty state and outstanding total.
- With the desktop bridge the register is rebuilt from the local `DebtorAccount`
  and `DebtTransaction` tables: the type filter and name ordering run in the
  client, transaction counts come from local rows, and each balance applies the
  server's effect table (`ADVANCE`/`CHARGE` add, `REPAYMENT`/`CREDIT` subtract)
  over approved rows only. The outstanding total sums the positive balances, as
  the website does.

### Account writes (offline)

- `DebtorAccountForm` calls `saveDebtorAccount` / `updateDebtorAccount`; the new
  account opens on its own detail page. Validation mirrors the action: a known
  type, a name of 2–120 characters, optional phone, email and notes.
- A duplicate name for the same type is refused locally, matching the website.
- `DebtorAccountActions` calls `deleteDebtorAccount`. The same permission rule is
  applied locally (debts managers, or the creator of a miner account), and an
  account with approved or cleared transactions is refused rather than deleted,
  because the server keeps those on the books.

### Debt transaction writes (offline)

- `DebtTransactionForm` calls `saveDebtTransaction` / `updateDebtTransaction`,
  keeping the type, amount, date, reference and notes fields unchanged.
- A repayment or credit is checked against what is still owed on the local rows:
  approved advances and charges less repayments and credits, less repayments and
  credits already waiting for Finance (the row being edited excluded), exactly as
  the server computes it. An over-repayment is refused with the website's message.
- A new transaction is stored `PENDING` with its `FinanceClearance` row
  (`debt_transaction`, id `fc-<transactionId>`), so Finance decides it in the
  queue and only then does it move the account balance.
- A pending or rejected draft can be corrected or withdrawn offline; the local
  clearance follows it. An approved transaction is refused offline with a clear
  message, because the server reverses its ledger effect when it changes.
- `DebtTransactionActions` calls `deleteDebtTransaction` and clears the draft's
  claim at the same time.

### Server authority

- New `debt-write.ts` covers the six operations: account create (duplicate check,
  type permission, miner-advance permission), account update (creator or debts
  manager), account delete (refused once approved or cleared transactions exist),
  transaction create (account permission, outstanding-balance rule, clearance in
  the same serializable transaction), transaction update (creator or debts
  manager, `PENDING`/`REJECTED` only, balance re-checked excluding the row,
  clearance refreshed, status reset to `PENDING`), and transaction delete
  (`PENDING`/`REJECTED` only, clearance removed).
- Both resources have write configurations in the desktop registry and dispatch
  before the generic path.

## REMAINING LIMITATIONS

1. The account detail page is still server-rendered, so its forms and the
   transaction list work offline only on a route already opened once on that
   computer; the register itself is fully local.
2. Offline rows show “—” for their number (`seq` is server-owned) and creator
   names show “—” because `User` rows are excluded from the snapshot.
3. An approved transaction cannot be edited or removed offline; the form still
   offers it online with the website's warning, but the desktop refuses it.
4. The miner-advance pages still use the website's own pages around the same
   shared forms, so their registers keep the server render until they are
   converted in a later increment.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **101/101 pass** (four new
  debt tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline debt runs against a populated production
  snapshot, browser click-through.

## NEXT STEP

Phase 6E — salary advances and payroll, then the remaining Finance registers.
Work stops here until the owner accepts 6D and sends an explicit **CONTINUE**.

---

# PHASE 6E COMPLETION REPORT

**STATUS:** Completed — the salary-advance register and its two writes work
through the offline layer. The register rebuilds itself from the local snapshot,
an advance can be requested with no connection (together with the Finance claim
it needs), and an approved, cleared advance can be paid offline. The server
re-applies every permission, the active-employee rule, the cleared-claim check
and books the ledger outflow.

## IMPLEMENTED

### Salary-advance register (offline read)

- `/finance/salary-advances` renders through `SalaryAdvancesView` with the same
  header, print header, status filter, table, mobile list, empty state, 12-row
  pagination and total count.
- With the desktop bridge the register is rebuilt from the local `SalaryAdvance`,
  `SalaryAdvanceRecovery` and `Employee` tables: the status filter and the
  request-date ordering run in the client, recoveries are summed per advance, and
  the outstanding balance follows the website's rule — the amount less booked
  recoveries, and nothing at all until the advance has been paid.

### Requesting an advance (offline write)

- `SalaryAdvanceForm` calls `saveSalaryAdvance`. Validation mirrors the action:
  the employee must be active, the amount positive and at most 1,000,000,000, the
  recovery period a whole number of months between 1 and 24, the request date
  required, and the purpose at most 500 characters.
- One `PENDING` `SalaryAdvance` row and one `PENDING` `FinanceClearance` row
  (`salary_advance`, id `fc-<advanceId>`) are queued. Approval stays where it
  belongs: Finance clears the claim in the queue, and that decision moves the
  advance to `APPROVED` locally as it does on the server.

### Paying an advance (offline write)

- `SalaryAdvanceWorkflow` calls `paySalaryAdvance`. The same two conditions the
  website checks are applied locally: the advance is `APPROVED`, and its claim is
  `CLEARED`. An advance that is still waiting for Finance is refused with a clear
  message instead of being paid.
- The local row moves to `PAID` with the payer, the payment date and the optional
  reference. The finance ledger outflow is not written locally: the server books
  it inside the payment transaction, which is where the ledger stays authoritative.

### Server authority

- New `advance-write.ts` covers both operations:
  - Creates: the create permission, an active employee, the amount, recovery and
    date rules, then the advance and its clearance in one serializable
    transaction with the desktop's ids.
  - Payments: the create permission, an `APPROVED` advance, a `CLEARED` source
    claim, a guarded `updateMany` so a second payment cannot pass, and the
    `SALARY_ADVANCE` outflow posted in the same transaction.
  - Deletes are refused; an advance is never removed from the desktop.
- The resource has a write configuration in the desktop registry and dispatches
  before the generic path.

## REMAINING LIMITATIONS

1. Payroll itself is still online: generating, recalculating, submitting and
   posting a run read tax bands, NSSF settings and advance recoveries and post a
   ledger entry, so that conversion is the next increment rather than an
   approximation here.
2. The advance detail page is still server-rendered, so its payment form works
   offline only on a route already opened once on that computer; the register
   itself is fully local.
3. Offline rows show “—” for their number (`seq` is server-owned), and the
   employee name and number come from the local `Employee` snapshot.
4. The local payment does not write the ledger entry or close a fully recovered
   advance; both happen on synchronization, so the register can show a paid
   advance before the ledger row appears in the cloud.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **106/106 pass** (five new
  salary-advance tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline advance runs against a populated
  production snapshot, browser click-through.

## NEXT STEP

Phase 6F — payroll: generating and recalculating a run offline from the local
employees, tax bands and advance recoveries, submitting it for clearance, and
posting it. Work stops here until the owner accepts 6E and sends an explicit
**CONTINUE**.

---

# PHASE 6F COMPLETION REPORT

**STATUS:** Completed — payroll works through the offline layer. The register
rebuilds itself from the local snapshot, a run can be generated and recalculated
offline from the local employees, tax bands, NSSF settings and advance
recoveries, submitted for clearance, and posted once Finance has cleared it. The
server derives every line again from its own data before storing, submitting or
posting a run, so a desktop draft can never carry figures the server would not
produce.

## IMPLEMENTED

### Payroll register (offline read)

- `/finance/payroll` renders through `PayrollView` with the same header, print
  header, table, mobile list and empty state, newest period first.
- With the desktop bridge the register is rebuilt from the local `PayrollRun` and
  `PayrollItem` tables: each run shows its line count and its gross and net
  totals summed from the local lines.

### Generating and recalculating a run (offline write)

- `PayrollGenerateForm` calls `generatePayrollRun`. The period rules match the
  action: a year between 2000 and 2100, a month between 1 and 12, notes up to 500
  characters, and one run per period.
- The draft is computed locally exactly as the server computes it: one line per
  active employee with a basic salary, PAYE from the tax bands in force at the
  month end, NSSF from the employee and employer rates (10% each when the
  settings are not on this computer), and the next instalment of the oldest
  advance still owed — where only recoveries booked by a `POSTED` run count as
  recovered, and a recovery never takes net pay below zero.
- Line ids are deterministic (`pi-<runId>-<employeeId>`), so the lines the
  desktop queued and the lines the server builds are the same records.
- The run is refused offline when the salary figures are not on this computer
  (employees whose salary the signed-in user may not see arrive without the
  field): a run quietly missing people would be worse than no run.
- `PayrollWorkflow` recalculates a draft the same way: lines for employees who
  left are removed, changed lines are updated in place, new employees are added,
  and the recoveries follow without their own operations.

### Submitting and posting (offline write)

- Submitting needs a draft, stores `SUBMITTED` with its timestamp, and raises the
  `PENDING` Finance claim (`payroll_run`, id `fc-<runId>`) for the run's net total.
  Finance clears or rejects it in the queue; the desktop clearance decision moves
  the run to `APPROVED` or back to `DRAFT` locally, as the server does.
- Posting needs an `APPROVED` run whose claim is `CLEARED`, and stores `POSTED`
  with the poster and timestamp. The ledger entry, the recovery capacity check
  and closing a fully recovered advance happen on the server, inside the posting
  transaction.

### Server authority

- Payroll generation moved into `src/lib/finance/payroll.ts`, shared by the
  website action and the desktop handler, so there is one implementation of the
  PAYE, NSSF and recovery rules.
- New `payroll-write.ts`:
  - Runs: create recomputes and rebuilds every line on the server; submit checks
    the draft state and the recovery capacity and raises the claim; post checks
    approval, the cleared claim and capacity, books the `PAYROLL` outflow and
    closes advances that are fully recovered. Deletes are refused.
  - Lines: create, update and delete only while the run is a draft, and every
    figure is re-derived from the server's salary, bands, settings and advances.
- Both resources have write configurations in the registry and dispatch before
  the generic path. The website's desktop-sync test now encodes the line
  contract: `PayrollItem` is writable, but its derived figures are not writable
  fields.

## REMAINING LIMITATIONS

1. The payroll detail page is still server-rendered, so its workflow buttons work
   offline only on a route already opened once on that computer; the register is
   fully local.
2. Salary figures are sensitive: a user without `management.sensitive.view` never
   receives them, so generation is refused on that computer instead of guessing.
3. NSSF rates come from the local `FinanceSetting` rows, which only a Super
   Administrator receives; everyone else uses the 10% defaults the server also
   falls back to. A different configured rate only affects the local copy until
   the server recomputes at submission.
4. Posting offline flips the run to `POSTED` before the ledger entry, the advance
   close and the recovery capacity check exist in the cloud; the server re-checks
   all three and can still refuse the operation.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors** (only the file's existing
  unused-parameter warnings).
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **112/112 pass** (six new
  payroll tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline payroll against a populated production
  snapshot, browser click-through.

## NEXT STEP

Phase 6G — the remaining Finance registers: the transaction ledger, the tax
workflow and the Finance dashboard, then the other departments' modules. Work
stops here until the owner accepts 6F and sends an explicit **CONTINUE**.

---

# PHASE 6G COMPLETION REPORT

**STATUS:** Completed — the last three Finance screens work through the offline
layer. The transaction ledger and the Finance overview rebuild themselves from
the local snapshot, and the company-tax workflow records TRA assessments and
payments with no connection. The server re-applies every permission, state
transition and amount rule.

## IMPLEMENTED

### Transaction ledger (offline read)

- `/finance/transactions` renders through `TransactionsView` with the same
  header, print header, direction and category filters, inflow/outflow/net cards,
  table, mobile list, 20-row pagination and count.
- With the desktop bridge the register is rebuilt from the local
  `FinanceLedgerEntry` rows: ordering, filters, pagination and the movement totals
  run in the client, and the source links are rebuilt from the local
  `SalePayment`, `DebtTransaction` and `DebtorAccount` rows so a ledger line still
  opens the invoice, expense, advance, payroll or debtor it came from.
- The ledger is a super-administrator view, so its rows are only in the snapshot
  for them; for everyone else the server-rendered register stays on screen rather
  than being replaced by an empty list.

### Finance overview (offline read)

- `/finance` renders through `FinanceOverviewView` with the same header, KPI
  cards, debt-mix donut, seven-day collections trend, recent sales and expenses,
  attention list, ageing chart, quick actions, recent ledger and controls note.
- With the desktop bridge the whole overview is recomputed from local rows with
  the page's own rules: posted invoices are revenue, approved and paid expenses
  are cost, posted invoice payments plus approved repayments are collections, a
  debtor balance is the approved effect table with ageing from its oldest advance
  or charge, a salary advance only carries a balance once paid (less booked
  recoveries), and payroll due is the net pay of approved runs.
- The management block — revenue, collections, debt ageing, payroll due and the
  recent ledger — is rebuilt only for users the server gave it to, so desktop
  permissions never widen.

### Company tax workflow (offline writes)

- `/finance/tax` renders through `TaxView`: the four totals, type/status/period
  filters, table, mobile list, 15-row pagination and print output, all recomputed
  from the local `CompanyTaxCalculation` rows.
- `TaxAssessmentForm` calls `recordTaxAssessment`: the amount, date, reference and
  the external-assessment confirmation are validated, and an `ESTIMATED`
  calculation becomes `ASSESSED`.
- `TaxPaymentForm` calls `recordTaxPayment`: a positive amount, date, reference and
  the external-payment confirmation, and the website's three rules — the
  calculation must be `ASSESSED`, the payment cannot exceed what is still owed,
  and paying the balance in full marks it `PAID`.
- Creating a calculation stays an online action: its estimate comes from the tax
  engine and the rule in force, so the desktop refuses it with a clear message
  instead of guessing a rate.

### Server authority

- New `tax-write.ts` handles both updates: the `finance.tax.assess` permission,
  the state guard and the overpayment rule inside a serializable transaction, and
  a guarded `updateMany` so two desktops cannot both spend the same outstanding
  balance. Creates are refused with the message above; deletes are refused.
- `CompanyTaxCalculation` has a write configuration in the registry (assessed
  amount, paid amount, paid date, status) and dispatches before the generic path.
- The overview and the ledger do not write anything; the desktop only reads.

## REMAINING LIMITATIONS

1. Creating a company-tax calculation (and the tax rules and company profile) is
   still online: the estimate depends on the tax engine and the effective rule.
2. The tax detail page is still server-rendered, so the assessment and payment
   forms work offline only on a route already opened once on that computer.
3. Ledger entries only reach the snapshot for Super Administrators, so other roles
   keep the server-rendered ledger; the overview's management block follows the
   same rule.
4. The ledger shows “—” for the recording user offline, because `User` rows are
   excluded from the snapshot, and tax references fall back to the period start
   when a row has no creation timestamp.
5. No live online/offline acceptance test with real credentials and no browser
   click-through of the converted pages.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **115/115 pass**.
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **115/115 pass** (three new
  company-tax tests); `npm run build` — **passes**.
- Not run: live sign-in, real offline ledger/tax/dashboard runs against a
  populated production snapshot, browser click-through.

## NEXT STEP

Phase 7 — the Finance module is fully covered; the next increments move to the
other departments (Management, Stores, Procurement, Gold, Chemicals). Work stops
here until the owner accepts 6G and sends an explicit **CONTINUE**.

---

# PHASE 5–6 REVIEW & HARDENING REPORT

**STATUS:** Completed — a fresh-eyes review of Phases 5 and 6 found four defects
that stopped offline records from ever reaching the cloud, one maker-checker
bypass, one authorization gap repeated across the converted handlers, one
locally-wrong balance and three robustness issues. All but one were fixed and
covered by new contract tests; the remaining one is listed under limitations.

## WHAT THE REVIEW FOUND AND WHAT CHANGED

### Offline records that never synchronized (fixed)

1. **Invoices.** The server builds an invoice from `payload.lines`, but the
   local outbox stored only the invoice row; the separate line operations then
   failed because the invoice did not exist, and the queued claim was created
   against a missing source. The local store can now carry server-only payload
   fields (`WriteContext.serverPayload`) without adding local columns, and
   `saveSaleLocally` queues the invoice with its lines, so the server creates
   both in one transaction and the line operations acknowledge as duplicates.
2. **Machine registration.** The outbox stores whole rows, and the machine
   handler validated the raw payload, so `createdById`/`createdAt`/`updatedAt`
   were rejected as unknown fields. A shared `pickWritable` helper (now used by
   the machine, external-contract and leave/performance handlers) narrows every
   payload to writable fields first.
3. **Expense payments.** The desktop queued `paidAt` while the handler read
   `paidOn`, so every payment was refused. The handler accepts `paidAt` (the
   column name) and still accepts `paidOn` for older payloads, and the patch is
   built by `expensePaymentRow` so the key is tested.
4. **Maintenance completion.** The payee was parsed but dropped from the queued
   update, so any completion with a cost was refused. `workOrderCompletionPatch`
   returns the local patch and the server-only payee, and the outbox carries it.

### Authorization (fixed)

5. **Clearance requester.** A claim's CREATE trusted a client-supplied
   `requestedById`, which let a Finance officer raise a claim in someone else's
   name and clear it in the same operation. The requester is now always the
   signed-in user. The department gate was also moved from every claim CREATE to
   the decision itself, so a non-Finance department's claim is no longer marked
   rejected after its source handler already created it.
6. **Department gates.** The Machine, Elution, Maintenance, Production, Safety,
   Expense, SalaryAdvance, Payroll and Tax handlers now enforce the same
   department access their website actions do, instead of relying on the
   fine-grained permission alone.

### Correctness and robustness (fixed unless noted)

7. **Advance balances.** The salary-advance register and the Finance overview
   counted recoveries from draft payroll runs; the server counts only recoveries
   booked by a POSTED run. Both now resolve each recovery's item and run status
   before summing.
8. **Deterministic errors.** Constraint failures (duplicate machine code,
   duplicate payroll period, colliding line ids, duplicate claims) are now
   reported as rejected through a shared mapper in the machine, sale, payroll
   and clearance handlers instead of being retried forever with backoff.
9. **Machine deletes and the maintenance side effect.** The registry no longer
   advertises Machine deletes; the contract test asserts that machines are
   retired, never removed. Starting or completing a work order now queues the
   machine's local status change only for a user who may manage machinery,
   because the server applies that side effect itself and would otherwise
   reject the redundant operation.
10. **Tax payment retries.** Not fixed; see limitations.

## REMAINING LIMITATIONS

1. A tax payment whose response is lost is protected by the record version (the
   retry becomes a conflict, not a second payment) but has no explicit
   idempotency marker, so resolving that conflict is manual. A partial payment
   that keeps the status ASSESSED is the case to watch.
2. Deterministic error mapping covers the handlers where constraint races are
   plausible; the elution, production, safety, expense, advance, tax and debt
   handlers still report an unexpected constraint failure as retry.
3. Advance balances now match the server's POSTED-only rule from the local
   payroll rows; a payroll run created on another computer and not yet in the
   snapshot is still invisible offline, as for every other module.
4. No live online/offline acceptance test, no two-account maker-checker run and
   no browser click-through; the new tests check the payload contract, not a
   running desktop against the deployed backend.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on the changed files — **0 errors, 0 warnings**.
- Website unit tests — **116/116 pass** (one new whole-row payload test, and the
  machine-delete contract now asserts refusal).
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **117/117 pass** (two new
  contract tests: the expense payment column and the maintenance payee payload;
  the sale test now asserts the queued invoice carries its lines).
- Desktop `npm run build` — **passes**.
- Not run: live sign-in, real offline runs against a populated production
  snapshot, browser click-through.

## NEXT STEP

Phase 7 — the other departments (Management, Stores, Procurement, Gold,
Chemicals). Work stops here until the owner accepts the review and sends an
explicit **CONTINUE**.

---

# PHASE 7A COMPLETION REPORT — CHEMICAL REGISTER AND STOCK LEDGER

**STATUS:** Complete pending review. The chemical catalogue, its stock and its
movement ledger now read from the local snapshot, and a new chemical can be
registered with no connection. Receipts, issues, sales and adjustments remain
server-only and are the next increments (7B and 7C) — see limitations.

## WHAT IS DELIVERED

1. **Chemical register** (`/chemicals/register`) — the full catalogue with code,
   CAS number, hazard class, base unit, reorder point, GCLA registration, SDS
   version and batch count, filtered ACTIVE/INACTIVE, paginated and printable.
   Locally the batch count is rebuilt by counting `ChemicalBatch` rows per
   chemical, and the default location is resolved from the local `Location`
   table, so the counts never depend on a cloud round trip.
2. **Chemical stock** (`/chemicals/stock`) — every batch with on-hand, reserved
   and available quantities, expiry state and reorder flag, filtered by
   chemical, location and stock status (in stock, low, expiring, expired).
   Offline, on-hand is rebuilt from the movement ledger with the server's rule
   (`RECEIPT` and `ADJUSTMENT_POSITIVE` add, everything else removes) and
   reservations are the issue lines of PENDING issues plus SUBMITTED sales,
   exactly like `stockSnapshot`. Available is `max(0, on-hand − reserved)`.
3. **Movement ledger** (`/chemicals/movements`) — inbound/outbound movements
   with the running balance, filterable by type and chemical and linked back to
   the receipt, issue, sale or adjustment that produced them.
4. **Register a chemical offline** — the register form submits through the
   desktop bridge, validates with the website's rules before anything is
   queued, refuses a duplicate code or name against the local register, and
   queues a `Chemical` CREATE. On synchronization the server re-checks the same
   rules and stores the record with `createdById` set to the signed-in user.

## BUSINESS RULES PRESERVED

- Department access (`chemicals`) and the `chemical.chemicals.manage`
  permission are enforced locally before the write and again by the server
  handler; the fine-grained permission alone is not trusted.
- Code: trimmed, upper-cased and matched against `^[A-Z0-9-]{2,20}$`.
  Name: 3–120 characters, unique ignoring case and repeated spaces. Code:
  unique. Base unit: `KG`, `G`, `L`, `ML` or `UNIT`. Reorder level: 0 to
  1,000,000. GCLA permit expiry: a real date. Default location: must exist in
  the cloud database (and locally, before queueing).
- The register is created once. The website exposes no chemical editor or
  delete, so the desktop refuses `UPDATE` and `DELETE` on `Chemical` instead of
  inventing a capability, and the resource definition no longer advertises a
  desktop delete.
- Every synchronized create is audited by the server as
  `chemicals.chemical.create`; the local rows are the outbox's own record and
  are never treated as the authority.
- Stock screens are read-only reconstructions: no screen writes a movement,
  so the ledger can only grow through the server's receipt, issue, sale and
  adjustment transactions.

## REMAINING LIMITATIONS

1. Receipts (`/chemicals/receipts`), issues, sales and adjustments, their
   forms, detail pages and the maker-checker decisions, still run against the
   server action; they are 7B and 7C.
2. The chemical overview (`/chemicals`) and the batch profile
   (`/chemicals/batches/[id]`) are still server-rendered; the registers above
   read offline.
3. Stock quantities offline are only as fresh as the last snapshot plus local
   operations; a receipt posted on another computer appears after the next
   snapshot, as in every other module.
4. Offline reservations need `chemical.issues.view` and
   `chemical.sales.view`. A storekeeper without them still gets the stock
   ledger, but the reserved column reads zero and available therefore equals
   on-hand until the next online view.
5. No live online/offline acceptance run, no two-account maker-checker run and
   no browser click-through; the tests check the payload contract and the local
   builders, not a running desktop against the deployed backend.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on every changed file — **0 errors, 0 warnings**.
- Website unit tests — **117/117 pass** (one new desktop-sync contract test for
  the chemical register).
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **120/120 pass** (three new
  contract tests: the register's validation, its duplicate rules, and the
  queued row's columns).
- Desktop `npm run build` — **passes**.
- Not run: live sign-in, real offline runs against a populated snapshot,
  browser click-through.

## NEXT STEP

Phase 7B — chemical goods receipts (create, post to the ledger with the
maker-checker rule) and the stock adjustments they feed. Work stops here until
the owner accepts 7A and sends an explicit **CONTINUE**.

---

# PHASE 7B COMPLETION REPORT — GOODS RECEIPTS AND STOCK ADJUSTMENTS

**STATUS:** Complete pending review. Chemical goods receipts and stock
adjustments now work through the same offline data layer as the rest of the
module: their registers rebuild from the local snapshot, a receipt or
adjustment can be recorded without a connection, and a second user can post or
decide it offline. Issues, sales and the overview remain 7C.

## WHAT IS DELIVERED

1. **Goods receipt register** (`/chemicals/receipts`) — the receipt number, date,
   supplier, delivery note, line count and status, filtered by status,
   paginated and printable. Offline the line count is rebuilt from the local
   `ChemicalReceiptLine` rows; the creator name is kept when the server
   rendered the row, and the local rows stay authoritative for status.
2. **Record a receipt offline** — the multi-line receipt form posts through the
   desktop bridge. Lines carry the chemical, batch number, location, quantity,
   expiry, SDS version and unit cost; the receipt and its lines are queued
   together, and the local lines are readable immediately.
3. **Post a receipt offline** — posting is the maker-checker transition
   `PENDING → POSTED`. It creates one `ChemicalBatch` and one `RECEIPT` movement
   per line inside a serializable server transaction and records the batch on
   the receipt line. Locally the same rows are mirrored under derived ids
   (`cb-<lineId>`, `cm-<lineId>`), so the stock and movement screens update at
   once without double-counting when the snapshot returns.
4. **Receipt detail** (`/chemicals/receipts/[id]`) — the existing detail page is
   now a client view that re-reads the receipt, its lines, chemicals, batches
   and locations from the local profile, shows the posted-by footer and offers
   posting only to a permitted second person.
5. **Stock adjustment register** (`/chemicals/adjustments`) — number, date,
   batch, chemical, type, quantity and status, filtered and printable from the
   local snapshot, with the batch and chemical resolved locally.
6. **Request an adjustment offline** — date, batch, `POSITIVE`/`NEGATIVE`,
   quantity and reason, validated before queueing.
7. **Approve or reject an adjustment offline** — a second person decides a
   pending adjustment. Approval checks available stock (on-hand − reservations)
   for a negative adjustment and posts `ADJUSTMENT_POSITIVE` or
   `ADJUSTMENT_NEGATIVE` with a running balance; rejection stores the note.
   The detail page re-reads the local adjustment and its balance after the
   decision.

## BUSINESS RULES PRESERVED

- Department access (`chemicals`) and the exact website permissions are
  enforced locally before queueing and again by the server: receipts need
  `chemical.receipts.create` and posting needs `chemical.receipts.post`;
  adjustments need `chemical.adjustments.create` and decisions
  `chemical.adjustments.approve`.
- Maker-checker: the creator cannot post their own receipt or decide their own
  adjustment unless they hold the bypass rule (Super Administrator), on the
  desktop and on the server.
- Receipt validation: supplier 2–120 characters, a real date, at least one
  line, batch number 1–40 characters, quantity greater than zero, an existing
  chemical and location, and a unique `(chemical, batch number)` pair against
  both the snapshot and the other lines.
- Posting and decisions are one-way: the server refuses updates other than
  `POSTED`, `APPROVED` or `REJECTED`, refuses deletes, and treats a retried
  transition whose result already landed as a duplicate.
- A negative adjustment may not consume stock reserved for a pending issue or
  a submitted sale, using the same `stockSnapshot` rule as the website, and a
  receipt posts its movement at `balanceAfter = quantity` exactly as the
  website does.
- Every applied write is audited on the server as
  `chemicals.receipt.create`, `chemicals.receipt.post`,
  `chemicals.adjustment.create`, `chemicals.adjustment.approve` or
  `chemicals.adjustment.reject`.

## IMPLEMENTATION NOTES

- Server handlers live in `src/lib/desktop-sync/chemical-store-write.ts` and
  are dispatched before the generic resource path; `resources.ts` declares the
  write permissions and writable fields for `ChemicalReceipt`,
  `ChemicalReceiptLine` and `ChemicalAdjustment`, with deletes disabled.
- Receipt lines travel inside the receipt's create operation (as invoice lines
  do); the locally stored line rows are acknowledged as duplicates when they
  upload after the receipt has already created them.
- The batches and movements a posting creates are a server-side consequence,
  so the desktop mirrors them with `applyServerRecord` rather than queueing
  separate operations. Their ids are derived from the source row so the
  mirror and the cloud rows agree.
- Desktop validation and row builders live in
  `src/desktop/chemical-receipt-write.ts` and
  `src/desktop/chemical-adjustment-write.ts`; the IPC channels are
  `desktop:chm:receipt:{save,post}` and
  `desktop:chm:adjustment:{save,decide}`.

## REMAINING LIMITATIONS

1. Chemical issues and sales, their forms, detail pages and decisions, are
   still server-only and are 7C.
2. The chemical overview (`/chemicals`), the batch profile and the batch expiry
   view are still server-rendered; the registers above read offline.
3. A receipt created offline is linked from the local register, but its detail
   page is server-rendered, so it opens once the record has reached the cloud
   (the same behaviour as other locally created records).
4. Creator and requester names come from the server-rendered page; the local
   snapshot does not replicate user names, so a purely local row shows “—”.
5. No live online/offline acceptance run, no two-account maker-checker run and
   no browser click-through; the tests check the payload contract and the local
   builders, not a running desktop against the deployed backend.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on every changed file — **0 errors, 0 warnings**.
- Website unit tests — **118/118 pass** (one new contract test for the receipt,
  receipt-line and adjustment permissions and payloads).
- Website `next build` — **passes** (106/106 static pages).
- Desktop `tsc --noEmit` — **passes**; `npm test` — **125/125 pass** (five new
  contract tests for receipt validation, duplicate batches, posting rows,
  adjustment validation and availability/decision rules).
- Desktop `npm run build` — **passes**.
- Not run: live sign-in, real offline runs against a populated snapshot,
  browser click-through.

## NEXT STEP

Phase 7C — chemical issues and sales offline (request, stock reservation,
approve/reject and the Finance clearance a sale raises). Work stops here until
the owner accepts 7B and sends an explicit **CONTINUE**.

---

# PHASE 7C COMPLETION REPORT — CHEMICAL ISSUES AND SALES

**STATUS:** Complete pending review. Chemical issues and sales now work through
the same offline data layer: their registers and detail pages rebuild from the
local snapshot, an issue can be requested and decided without a connection, and
a sale can be recorded offline with its Finance sale and clearance request. The
chemical overview and batch profile remain server-rendered.

## WHAT IS DELIVERED

1. **Issue register** (`/chemicals/issues`) — issue number, date, who it is
   for, purpose, line count, requester and status, filtered by status,
   paginated and printable. Offline the line count comes from the local
   `ChemicalIssueLine` rows.
2. **Request an issue offline** — date, requested-for, purpose, notes and one or
   more batch lines. The request is checked against available stock (on-hand −
   reservations) before it is queued, so an over-request is refused on the
   desktop exactly as the website refuses it.
3. **Approve or reject an issue offline** — a second person decides a pending
   issue. Approval frees the request's own reservation, posts one `ISSUE`
   movement per line with a running balance, and records the decision;
   rejection stores the note. The detail page re-reads the issue, its lines and
   the recalculated availability from the local profile.
4. **Sale register** (`/chemicals/sales`) — number, date, customer, batch,
   chemical, quantity, unit price, total and status, paginated and printable;
   offline the batch and chemical are resolved locally.
5. **Record a chemical sale offline** — date, customer, contact, batch, quantity
   and unit price, checked against available stock. The local write creates the
   chemical sale plus the Finance sale, its single line and the pending Finance
   clearance, all under ids derived from the sale, so the Finance screens and
   the clearance queue see it immediately.
6. **Issue and sale detail pages** — both are now client views that re-read
   their record from the local snapshot; the sale page keeps the Finance
   clearance card the server rendered.

## BUSINESS RULES PRESERVED

- Department access (`chemicals`) and the exact website permissions are
  enforced locally and again on the server: issues need
  `chemical.issues.create` and decisions `chemical.issues.approve`; sales need
  `chemical.sales.create`.
- Maker-checker: the requester cannot approve their own issue unless they hold
  the bypass rule (Super Administrator), on the desktop and on the server.
- Issue request: date required, requested-for 2–120 characters, purpose up to
  500 and notes up to 2,000; at least one line, each with an existing batch and
  a quantity greater than zero; the total requested per batch may not exceed
  available stock.
- Approval re-reads the ledger inside a serializable transaction, frees the
  request's own reservation, checks stock for the other reservations and posts
  the movements with the website's running balance. A retried decision that
  already landed is a duplicate; a decided issue cannot change again.
- A sale is fixed once raised; its status changes only through the Finance
  clearance, never through a sale update. The server recomputes the total as
  `quantity × unit price` and creates the same Finance sale, line and clearance
  the website creates, so a desktop cannot dictate its own totals.
- Every applied write is audited as `chemicals.issue.create`,
  `chemicals.issue.approve`, `chemicals.issue.reject` or
  `chemicals.sale.create`.

## IMPLEMENTATION NOTES

- Server handlers live in `src/lib/desktop-sync/chemical-demand-write.ts` and
  are dispatched before the generic resource path; `resources.ts` declares the
  write permissions and fields for `ChemicalIssue`, `ChemicalIssueLine` and
  `ChemicalSale`, with deletes disabled.
- Issue lines travel inside the issue's create operation (like receipt and
  invoice lines); the locally stored line rows are acknowledged as duplicates
  when they upload after the issue has created them.
- `ISSUE` movements are mirrored locally under `cm-<issueLineId>`; the Finance
  sale, its line and the clearance under `cfs-<saleId>`, `cfl-<saleId>` and
  `fc-<saleId>`, matching the server's transaction.
- Desktop validation and row builders live in
  `src/desktop/chemical-issue-write.ts`; the IPC channels are
  `desktop:chm:issue:{save,decide}` and `desktop:chm:sale:save`.

## REMAINING LIMITATIONS

1. The chemical overview (`/chemicals`), the batch profile and the batch expiry
   view are still server-rendered; every register above reads offline.
2. A locally created issue or sale is linked from the local register, but its
   detail page is server-rendered, so it opens once the record has reached the
   cloud (the same behaviour as the other locally created records).
3. Creator and requester names come from the server-rendered page; the local
   snapshot does not replicate user names, so a purely local row shows “—”.
4. The sale detail's Finance clearance card reflects the server-rendered
   clearance; a sale recorded offline shows it after the next cloud view.
5. No live online/offline acceptance run, no two-account maker-checker run and
   no browser click-through; the tests check the payload contract and the local
   builders, not a running desktop against the deployed backend.

## VERIFICATION

- Website `tsc --noEmit` — **passes**.
- Website ESLint on every changed file — **0 errors, 0 warnings**.
- Website unit tests — **119/119 pass** (one new contract test for the issue,
  issue-line and sale permissions and payloads).
- Website `next build` — **passes**.
- Desktop `tsc --noEmit` — **passes**; `npm test` — **130/130 pass** (five new
  contract tests for issue validation, stock reservation, approval movements,
  sale validation and the Finance rows a sale raises).
- Desktop `npm run build` — **passes**.
- Not run: live sign-in, real offline runs against a populated snapshot,
  browser click-through.

## NEXT STEP

The Chemical department module is complete at 7C. Phase 8 — the Procurement
unit module — followed: 8A (suppliers and requisitions), 8B (RFQs, quotations
and the award) and 8C (goods receipts and supplier invoices) are complete; see
their reports below. Phase 9 — the Gold Dealing Unit — is next.

---

# PHASE 7 REVIEW AND FIXES — OFFLINE READS, LINE HARDENING

**STATUS:** Complete. A review of 7A–7C found that the offline read path had
never actually run, and that the standalone line operations were unvalidated.
Both are fixed and re-verified.

## WHAT WAS WRONG

1. **No chemical screen rebuilt from the local snapshot.** Every screen asked
the local bridge for 20,000–50,000 rows, but the bridge accepts at most 5,000
per call and throws (it does not clamp) — `desktop/ipc-validation.ts`. Each
screen caught that error and kept the server-rendered rows, so the failure was
silent. Verified directly: `parseListArgs({limit: 20000})` throws. The offline
read claims in the 7A/7B/7C reports were therefore not true, even though the
writes and every build/test passed.
2. **Standalone receipt/issue lines accepted anything.** A line could be added
to another user's pending document, without checking the parent, the chemical,
the batch or a positive quantity — a negative receipt line would post a
negative stock movement.
3. **Issue approval read the issue outside its transaction**, so a line added
while it was pending could be approved without a movement (the website re-reads
inside the transaction).
4. Minor: the local Finance mirror lacked the clearance request time; desktop
money rounding lacked the server's epsilon nudge; names are still not available
offline.

## WHAT WAS FIXED

- **Paged local reads.** New `desktop/list-paging.ts` reads a large register
  5,000 rows at a time; the preload `listRecords` bridge uses it whenever a page
  asks for more than the cap. No page had to change, and the same fix restores
  the offline Finance registers that used the same oversized limits.
- **Line operations hardened.** A receipt line now requires the receipt to
exist, be `PENDING`, belong to the caller (or a maker-checker bypass holder),
and carry a valid chemical, location, batch number, positive quantity, valid
expiry and non-negative unit cost; duplicate chemical+batch lines and existing
batch numbers are refused. An issue line requires the issue to exist, be
`PENDING`, belong to the caller, reference a real batch, carry a positive
quantity and not duplicate a batch already on the issue.
- **Issue approval re-reads inside the transaction** and re-checks the pending
status and maker-checker rule on that fresh copy, exactly as the website does.
- **Local sale mirror** now records `requestedAt` and explicit null decision
fields on the clearance, and states the null `customerId` that the server fills
on the next pull; desktop money rounding now matches `roundMoney`.

## REMAINING LIMITATIONS (unchanged or by design)

- A chemical sale's Finance clearance is decided only while connected
  (`clearanceSourceUpdate` returns no local patch for `chemical_sale`, because
  the decision posts stock); the sale itself is recorded offline.
- User names are not replicated to the desktop (the sync registry deliberately
  excludes `User`, `Role` and credentials), so requester/creator/actor columns
  show “—” in purely local rows until the server-rendered view is available.
- A locally recorded sale's Finance rows have no `customerId` until the next
  cloud pull.
- Still not run: a live Electron online/offline acceptance pass. The fixes are
  covered by unit tests for paging and the chemical write builders, not by a
  running desktop against the deployed backend.

## VERIFICATION (AFTER THE FIXES)

- Desktop `tsc --noEmit` — **passes**; `npm test` — **134/134 pass** (four new
  paging tests); `npm run build` — **passes**.
- Website `tsc --noEmit` — **passes**; ESLint on the changed files — **0 errors,
  0 warnings**; unit tests — **pass**; `next build` — **passes**.
- Direct check: `parseListArgs` still refuses an oversized single request (the
  bridge now pages instead of sending one), and the paging helper's call
  sequence is asserted by tests.

---

# PHASE 8A COMPLETION REPORT

**PHASE NAME:** Procurement unit module — supplier register and requisitions

**STATUS:** Completed — the supplier and requisition registers read from the
local snapshot, a supplier can be registered and a requisition raised, approved
or rejected with no connection, and the existing website markup, filters,
printing and business rules are preserved. 8B (RFQs, quotations and purchase
orders) and 8C (goods receipts and supplier invoices) have not started.

## SCOPE DECISION

The procurement chain splits along its existing seams:

- **8A (this phase)** — supplier register, requisition register, requisition
  creation and the approve/reject decision.
- **8B** — RFQs, quotations, the award step that creates a purchase order.
- **8C** — purchase-order decisions through the Finance clearance queue, goods
  receipts and supplier invoices.

Purchase-order and supplier-invoice approval are **not** part of any desktop
decision screen: the website's own actions are stubs and both decisions are
taken in the Finance clearance queue, which is already offline-capable
(`clearance-write.ts`). That is recorded here so 8B/8C do not duplicate it.

## IMPLEMENTED

### Desktop data layer

- `window.kazisabaDesktop` exposes `saveSupplier`, `saveRequisition` and
  `decideRequisition`.
- New `src/desktop/procurement-write.ts` validates supplier payloads (name of at
  least 3 characters, optional contact fields, email format, active flag),
  detects duplicate supplier names case-insensitively, validates requisitions
  (request date, optional needed-by date, purpose of at least 5 characters,
  priority, 1–200 priced lines) and rebuilds the rows.
- `requisitionRowsFromInput` computes every `lineTotal` and the
  `estimatedTotal` with the website's `roundMoney`, orders the lines and stamps
  the creator. `requisitionDecisionPatch` stamps the decider, the time and the
  optional note.
- Electron main performs the writes only when a local profile is open, the
  cached session is usable and the user holds `procurement.suppliers.manage` or
  `procurement.requisitions.create` / `.approve`. The decision also refuses a
  requisition the officer raised themselves unless they hold the Super
  Administrator role, exactly as the website does.
- Requisition lines travel inside the requisition's outbox payload, so the
  server stores them in the same transaction; their local rows are a display
  copy (`applyServerRecord`), not separate operations.

### Server-side synchronization

- `Requisition` is now writable with per-operation permissions
  (`procurement.requisitions.create` for CREATE,
  `procurement.requisitions.approve` for UPDATE) and no deletes. `RequisitionLine`
  stays read-only.
- New `src/lib/desktop-sync/procurement-write.ts`, dispatched before the generic
  path:
  - **Suppliers** — department gate, `procurement.suppliers.manage`, duplicate
    name refused (`DUPLICATE_SUPPLIER`), email validated, audit logged. UPDATE
    and DELETE are refused: the website registers a supplier once and never
    edits or removes one.
  - **Requisitions** — CREATE re-validates every field and line, checks the
    department, recomputes all line totals and `estimatedTotal` (client totals
    are never trusted) and audits; UPDATE accepts only a decision on a
    `SUBMITTED` requisition, re-checks the transition, maker-checker and
    permission, and guards the write with `status: SUBMITTED`.
  - **Requisition lines** — refused (`UNSUPPORTED_OPERATION`), because the
    request that owns them is where the totals are recomputed.

### Website UI (offline read and write)

- `/procurement/suppliers` renders through `SuppliersView` with the same header,
  print action, search and status filters, table, mobile list, badges,
  pagination and print output. With the desktop bridge it rebuilds the register
  from the local `Supplier` rows and counts quotations and purchase orders
  locally.
- `SupplierForm` submits through the bridge and returns to the list with the
  usual “registered” toast.
- `/procurement/requisitions` renders through `RequisitionsView` with the same
  columns, status filter, pagination and print output; locally it joins the
  requisition lines and department names from SQLite.
- `/procurement/requisitions/[id]` renders through `RequisitionDetailView`: the
  same summary, line table and total, the decision panel and the sourcing panel.
  It refreshes the requisition, its lines, department, RFQ and purchase order
  from SQLite on mount, and the decision panel posts through the bridge.
- The requisition form submits offline with its priced lines and opens the new
  requisition's detail page. RFQ creation stays online-only and the sourcing
  panel says so while the local profile is driving the page.

## REMAINING LIMITATIONS

1. Offline routes exist only after they have been opened once online, as for
   every other module.
2. Locally registered suppliers and requisitions have no `seq` until the server
   acknowledges them, so supplier codes and requisition numbers show “—” in the
   meantime.
3. Creator and approver names show “—” in purely local rows because `User` is
   deliberately excluded from the snapshot; server-rendered rows keep their
   names.
4. RFQs, quotations, purchase orders, goods receipts and supplier invoices are
   read-only snapshots until 8B/8C, so the sourcing panel offers no RFQ offline.
5. No live online/offline acceptance test with real credentials and no
   two-device conflict test for suppliers or requisitions.

## VERIFICATION

- Desktop `tsc --noEmit` — **passes**; `npm test` — **139/139 pass** (five new
  procurement-write tests); `npm run build` — **passes**.
- Website `tsc --noEmit` — **passes**; ESLint on the changed files — **0 errors,
  0 warnings**; unit tests — **122/122 pass** (three new registry tests);
  `next build` — **passes**.
- Not run: browser click-through of the converted pages, live sign-in, real
  offline supplier registration and requisition decision against a populated
  production snapshot.

## PROJECT OWNER ACTION

Review this report. If 8A is accepted, reply **CONTINUE** to authorize 8B
(RFQs, quotations and purchase orders). No later increment will be started
before that instruction.
# PHASE 8B COMPLETION REPORT — RFQS, QUOTATIONS AND THE AWARD

**PHASE NAME:** Procurement unit module — requests for quotation, quotations and
the award that creates a purchase order

**STATUS:** Completed.

## IMPLEMENTED

### Desktop data layer

- `window.kazisabaDesktop` exposes `saveRfq`, `saveQuotation` and
  `awardQuotation`.
- `src/desktop/procurement-write.ts` validates an RFQ (existing approved
  requisition, optional deadline, notes), a quotation (an open RFQ, an active
  supplier that has not quoted yet, 1–200 priced lines) and an award (open RFQ,
  a received quotation of that RFQ, optional expected date and notes).
- `quotationRowsFromInput` recomputes every line total and the quotation total
  with the website's `roundMoney`; `awardRowsFromInput` builds the purchase
  order, its lines and the Finance clearance (`fc-<orderId>`) from the awarded
  quotation.
- Electron main performs the writes only for a usable cached session with
  `procurement.rfq.create`, `procurement.quotations.submit` or both
  `procurement.quotations.evaluate` and `procurement.purchase_orders.create`.
  The award mirrors the consequence locally: quotation SELECTED, the rest
  DECLINED, the RFQ AWARDED, the order lines and the pending clearance.
- Quotation lines travel inside the quotation's outbox payload; the purchase
  order's payload names the RFQ and quotation it was awarded from.

### Server-side synchronization

- `Rfq`, `Quotation` and `PurchaseOrder` are writable CREATE-only resources
  (`operations: ["CREATE"]`); `QuotationLine` and `PurchaseOrderLine` stay
  read-only.
- New handlers in `src/lib/desktop-sync/procurement-write.ts`:
  - **RFQ** — department gate, `procurement.rfq.create`, only an APPROVED,
    not-yet-sourced requisition, server-stamped issue date, audit.
  - **Quotation** — `procurement.quotations.submit`, open RFQ, active supplier,
    no duplicate supplier quotation, lines re-validated and the total recomputed
    server-side, audit.
  - **Purchase order (award)** — `procurement.quotations.evaluate` and
    `procurement.purchase_orders.create`; one serializable transaction marks the
    RFQ AWARDED (guarded on OPEN), the quotation SELECTED, declines the rest,
    creates the order and its lines from the quotation and raises the Finance
    clearance, then audits.
  - Standalone quotation-line and order-line operations are refused.

### Website UI

- `/procurement/rfqs` renders through `RfqsView` (same header, print action,
  status filter, table, mobile list, pagination) and rebuilds from the local
  RFQ, requisition and quotation rows.
- `/procurement/rfqs/[id]` renders through `RfqDetailView`: the same summary,
  requested items, quotation cards, award panels and purchase-order link, with
  the quotation and award forms posting through the bridge offline.
- `RfqCreateForm`, `QuotationForm` and `AwardForm` submit through the bridge
  when the desktop client is driving the page and keep the server actions
  otherwise. The requisition sourcing panel now offers RFQ creation offline
  (the “requires connection” notice is gone).
- `/procurement/purchase-orders` renders through `PurchaseOrdersView` and
  `/procurement/purchase-orders/[id]` through `PurchaseOrderDetailView`, so the
  order created by an offline award opens with its lines, clearance state,
  receipts and invoices. A page whose id is not on the server (an offline-only
  award) no longer 404s; it renders the local record.

# PHASE 8C COMPLETION REPORT — GOODS RECEIPTS AND SUPPLIER INVOICES

**PHASE NAME:** Procurement unit module — goods receipts, supplier invoices and
their payments

**STATUS:** Completed.

## IMPLEMENTED

### Desktop data layer

- `window.kazisabaDesktop` exposes `saveGoodsReceipt`, `postGoodsReceipt`,
  `saveSupplierInvoice` and `paySupplierInvoice`.
- Receipts require an APPROVED order whose Finance clearance is CLEARED, a valid
  date, and at least one received quantity; each quantity is checked against the
  outstanding balance (ordered minus posted receipts). Posting is refused for the
  officer who recorded the receipt unless they are a Super Administrator, and it
  re-checks the outstanding quantities before stamping the inspector.
- Invoices require an approved, cleared order with posted receipts, an amount
  within the value still invoiceable (posted receipts value minus invoices
  already raised), and a supplier invoice number not already recorded. The
  submitted invoice carries its own pending clearance (`fc-<invoiceId>`).
  Payment is refused until the invoice is APPROVED and its clearance CLEARED.
- Pure helpers (`remainingByPoLine`, `goodsReceiptPostPatch`,
  `supplierInvoicePaymentPatch`) keep the arithmetic testable.

### Server-side synchronization

- `GoodsReceipt` (CREATE `procurement.receipts.create`, UPDATE
  `procurement.receipts.post`) and `SupplierInvoice` (CREATE
  `procurement.invoices.create`, UPDATE `procurement.invoices.pay`) are writable;
  `GoodsReceiptLine` stays read-only.
- `applyGoodsReceiptOperation` re-validates the order, its clearance, the
  outstanding quantities and the maker-checker rule in a serializable
  transaction; `applySupplierInvoiceOperation` does the same for the match
  snapshot, the duplicate invoice number, the clearance row and the payment's
  ledger outflow.
- Purchase-order approval still belongs to the Finance clearance queue, so no
  desktop path approves an order directly.

### Website UI

- `/procurement/receipts` and `/procurement/invoices` render through
  `ReceiptsView` / `InvoicesView` and rebuild from the local snapshot.
- `/procurement/receipts/[id]` and `/procurement/invoices/[id]` render through
  their detail views, with the post and pay forms posting through the bridge.
  The invoice detail recomputes its three-way match from local receipts and
  invoices, so the panel is correct offline.
- `GoodsReceiptForm` and `SupplierInvoiceForm` load their eligible orders from
  SQLite when the desktop client is driving the page (approved, cleared,
  outstanding or invoiceable respectively) and submit through the bridge.

## REMAINING LIMITATIONS

1. Offline routes exist only after they have been opened once online, as for
   every other module.
2. Locally created RFQs, orders, receipts and invoices have no `seq` until the
   server acknowledges them, so their formatted numbers show “—”.
3. Creator, approver and inspector names show “—” in purely local rows because
   `User` is deliberately excluded from the snapshot.
4. The payment's ledger outflow is booked on the server; offline it appears in
   Finance after the next synchronization, and no local ledger mirror is created.
5. No live online/offline acceptance run with real credentials, and no
   two-device conflict test for the new procurement workflows.

## VERIFICATION

- Desktop `tsc --noEmit` — **passes**; `npm test` — **144/144 pass** (two new
  procurement tests cover the RFQ, quotation and award rows and the receipt,
  invoice and payment rows); `npm run build` — **passes**.
- Website `tsc --noEmit` — **passes**; ESLint on the changed directories —
  **0 errors** (only the pre-existing unused-parameter warnings in
  `procurement/actions.ts`); unit tests — **124/124 pass** (two new registry
  tests); `next build` — not rerun after 8C.
# PHASE 9 — GOLD DEALING UNIT

**STATUS:** Partially complete. Every gold *write* works offline; the seller
register and purchase register *read* offline. The sales, transfer, inventory
and movement registers and the purchase/sale/transfer detail panels are still
server-rendered, so they are correct online and stale offline.

## IMPLEMENTED

### Desktop data layer

- New `src/desktop/gold-write.ts` mirrors the website's gold arithmetic and
  validation:
  - `parseKycInput` / `kycRowFromInput` / `assertNotDuplicateKyc` — a seller file
    is created PENDING; the same identification document cannot be registered
    twice.
  - `parseKycDecisionInput` / `kycDecisionPatch` — verify or reject, a rejection
    needs a reason.
  - `parseGoldPurchaseInput` / `goldPurchaseRowsFromInput` — percent purity is
    stored as a fraction, fine weight, gross value and the net payable are
    recomputed, deductions may not exceed the gold's value, and the purchase is
    submitted with its Finance clearance `fc-<purchaseId>`.
  - `parsePurchaseCustodyInput` / `purchaseCustodyRows` — taking a cleared
    purchase into custody creates the lot, the RECEIPT movement and the received
    state.
  - `parseGoldTransferInput` / `goldTransferRowsFromInput` — a transfer needs two
    different locations and enough fine gold at the source; dispatch writes the
    TRANSFER_OUT movement.
  - `parseTransferReceiveInput` / `transferReceiveRows` — receipt writes the
    TRANSFER_IN movement and the received state.
  - `parseGoldSaleInput` / `goldSaleRowsFromInput` / `goldSaleMovementRow` — the
    sale is priced from fine weight, submitted with its Finance clearance, and
    the SALE movement is written when Finance clears it.
  - `goldBalanceFromMovements` / `availableFineAt` — custody balance per
    location, less the fine weight reserved by submitted sales.
- Electron main registers `desktop:gold:kyc:save|decide`,
  `desktop:gold:purchase:save|receive`, `desktop:gold:transfer:save|receive`
  and `desktop:gold:sale:save`, each behind its `gold.*` permission, the local
  maker-checker rule (no self-review, no self-receipt) and the cached profile.
- `clearanceSourceUpdate` now follows a gold decision offline: a cleared
  purchase becomes APPROVED, a cleared sale becomes APPROVED and records its
  SALE movement, a rejection returns either to REJECTED with the note. Clearing
  a sale re-checks the fine gold available at its location, excluding the sale's
  own reservation, exactly as the server does.

### Server-side synchronization

- `src/lib/desktop-sync/gold-write.ts` re-implements every rule inside the
  server transaction: department gate, per-operation permission, seller must be
  VERIFIED before a purchase, outstanding gold before a transfer or sale,
  maker-checker on seller review and transfer receipt, clearance required before
  custody, unique identification document, and the audit entry for each step.
  Gold purchases and sales raise their clearance with the same derived id the
  desktop writes locally, so the register and the Finance queue agree.
- `SellerKyc`, `GoldPurchase`, `GoldTransfer` and `GoldSale` became writable
  resources (`GoldSale` CREATE-only, because approval is a Finance decision);
  `GoldLot` and `GoldMovement` stay read-only server-derived ledgers.

### Website UI

- Offline-capable bridge submissions in `KycForm`, `KycDecision`,
  `PurchaseForm`, `PurchaseCustodyForm`, `TransferForm`,
  `TransferReceiveForm` and `SaleForm`. Online, every form still posts to its
  server action unchanged.
- `KycView` and `PurchasesView` rebuild the seller and purchase registers from
  the local snapshot (search, status filter, pagination and print).
  `KycDetailView` rebuilds the due-diligence file, its checks, its purchase
  history and its review panel, and refreshes after an offline decision.

## REMAINING WORK IN THIS PHASE

1. Convert the sales, transfer, inventory and movement registers and the
   purchase, sale and transfer detail pages to local views (the same
   `*-view.tsx` pattern), so they are correct offline.
2. Convert the gold dashboard tiles to the local snapshot.
3. Live acceptance: a full gold workflow (KYC → purchase → clearance → custody
   → transfer → sale → clearance) on the desktop client offline, then online,
   with two accounts for the maker-checker steps.

## VERIFICATION

- Desktop `tsc --noEmit` — passes; `npm test` — **160/160 pass** (13 new gold
  tests: seller file, duplicate document, rejection reason, purchase pricing and
  clearance id, over-deduction, custody lot/movement, transfer dispatch and
  receipt, custody balance and reservation, sale pricing and movement); the
  clearance test now covers the gold source transitions.
- Desktop `npm run build` — passes.
- Website `tsc --noEmit` — passes; ESLint on the gold and synchronization paths
  — 0 errors (only the pre-existing unused-parameter warnings in
  `gold/actions.ts`); unit tests — **124/124 pass**.
- Not run: `next build`, live sign-in, any real online/offline acceptance run.
# PHASE 10 — FINAL INTEGRATION AND QUALITY ASSURANCE

**STATUS:** Complete at the level this environment allows. The codebase is
internally consistent, both applications compile, and every automated check
passes. No live, database-backed, multi-account or multi-device run has been
performed (see the limitations at the end).

## WHAT WAS INTEGRATED

- **One local database and one queue.** Every module (HR, Engineering, Finance,
  Chemical, Procurement, Gold) writes through the same `runtime.store`, enqueues
  through the same outbox and is drained by the same engine; gold adds no second
  path.
- **One authorization boundary.** Every replicated and writable resource is
  declared in `src/lib/desktop-sync/resources.ts`. Gold joined that registry
  rather than bypassing it; a resource absent from it can never be downloaded or
  uploaded, whatever the client asks for.
- **Operation capability gates.** `DesktopWriteConfig` gained `operations`, so a
  CREATE-only record (a supplier, an RFQ, a quotation, a purchase order, a gold
  sale) is refused for UPDATE/DELETE by the registry itself, not only by the
  handler. Requisition, goods receipt, supplier invoice, seller, purchase and
  transfer declare the exact operations they support.
- **Derived identifiers agree.** Local mirrors and server rows use the same
  derived ids for Finance clearances (`fc-<sourceId>`), so a record created
  offline is found again when the server's version arrives.
- **Maker-checker across modules.** The local rule (no self-approval unless
  Super Administrator) is applied in the main process for seller review, transfer
  receipt, goods-receipt posting and clearance decisions, and re-applied in the
  server transaction.
- **The website is untouched for online users.** Every converted screen still
  posts to its server action when the desktop bridge is absent.

## DEFECTS FOUND AND FIXED DURING THIS PASS

1. The registry accepted UPDATE on CREATE-only procurement resources; fixed with
   the `operations` capability and three new regression assertions.
2. A cleared gold sale could be approved offline without the server's stock
   check; the local decision now recomputes available fine gold, excluding the
   sale's own reservation.
3. Gold clearance decisions previously stayed online; they now follow the
   decision and record the SALE movement.
4. `electron-builder` packaging failed because it tried to rebuild
   `better-sqlite3` with node-gyp (no C++ toolchain, and the workspace path
   contains spaces). better-sqlite3 v13 ships N-API prebuilds, so the rebuild is
   unnecessary; `npmRebuild: false` plus `asarUnpack: "**/*.node"` packages the
   correct binary.

## VERIFICATION ACTUALLY RUN

| Check | Result |
| --- | --- |
| Desktop `tsc --noEmit` | pass |
| Desktop `npm test` | **160/160 pass** |
| Desktop `npm run build` | pass |
| Desktop headless Electron smoke (`scripts/smoke-test.mjs`) | **pass** — window-less launch, preload bridge and desktop indicator injected, offline page resolved, lifecycle `ui-mounted`, connectivity `offline`, `signed-out`, 0 pending |
| Website `tsc --noEmit` | pass |
| Website ESLint on every changed path | 0 errors (8 pre-existing unused-parameter warnings in `gold/actions.ts`) |
| Website `npm test` | **124/124 pass** |
| Windows installer | built (see Phase 11) |

## NOT VERIFIED (AND WHY)

- No live sign-in, no snapshot download, no real outbox upload: the website and
  its database are not running in this environment and no credentials are
  available here.
- No two-account maker-checker run and no two-computer conflict run.
- `next build` was not rerun after Phase 9 (it passed at the end of Phase 8;
  typecheck and unit tests cover the changed files, but a production build of
  the website remains unverified for the latest changes).
- Screens were not clicked through; UI correctness is inferred from types,
  lint and unchanged markup structure.

# PHASE 11 — PERFORMANCE AND WINDOWS INSTALLER

**STATUS:** Installer complete and verified structurally; performance not
measured, so no performance claim is made.

## INSTALLER

- `electron-builder` 26.18.0 added as a dev dependency; `npm run dist` builds
  the application and packages `release/KAZISABA-IMS-Desktop-Setup-1.0.0.exe`.
- `electron-builder.yml`: appId `tz.co.kazisaba.desktop`, product name
  KAZISABA IMS Desktop, version 1.0.0, x64 NSIS target, per-user installation,
  directory choice, desktop and start-menu shortcuts, `deleteAppDataOnUninstall:
  false`, icon from `assets/icon.png` (512×512).
- Verified after packaging: `release/win-unpacked/KAZISABA IMS Desktop.exe`
  exists, `resources/app.asar` and `app.asar.unpacked` are present with the
  `better-sqlite3` `.node` prebuilds unpacked, and the NSIS artefact
  (`KAZISABA-IMS-Desktop-Setup-1.0.0.exe`, ~124 MB) plus its block map were
  produced with exit code 0.
- The installer is **not code-signed** (no certificate available here), so
  Windows SmartScreen will warn on first run.
- The packaged executable was not launched: doing so opens a window on the
  owner's desktop. The same main process, preload and offline page were verified
  by the headless smoke test instead.

## UPGRADE SAFETY

The local database and the synchronization queue live in
`%APPDATA%/KAZISABA IMS Desktop`, never in the installation directory, and the
installer keeps application data on uninstall. Installing a newer version over
an older one therefore replaces program files only. This is by design and was not
exercised end-to-end with two consecutive builds.

## PERFORMANCE

No measurement was taken, so no speed-up is claimed. The architecture already
supports the workplan's goals: parameterized prepared statements, WAL mode,
paged snapshot reads (`desktop/list-paging.ts`), bounded page sizes, and local
SQLite reads instead of server round-trips. A measurement pass (startup time,
register paging latency, snapshot import, sync throughput, memory) requires the
application running against a populated database and is listed as the first
outstanding task below.

## DOCUMENTATION

`DESKTOP-OPERATIONS.md` documents installation, the installer's contents, where
the data lives, upgrading, backup and recovery, configuration, troubleshooting
and the technical documentation map.

## Phase 9 completion — gold registers and offline clearance (2 Dec 2026)

- **Gold read coverage finished.** The sales, transfer, inventory and movement
  registers and the purchase, sale and transfer detail panels are now client
  views that render the server result first and rebuild every row from the
  local snapshot when the desktop bridge is present (`sales-view.tsx`,
  `transfers-view.tsx`, `inventory-view.tsx`, `register-view.tsx`,
  `purchase-detail-view.tsx`, `sale-detail-view.tsx`,
  `transfer-detail-view.tsx`). The detail panels also read the local
  `FinanceClearance` row, so an approval granted on the desktop shows without a
  refresh from the server.
- **Purchase orders and supplier invoices can be cleared offline.** The desktop
  clearance decision now writes the same source transition the server applies
  (`PurchaseOrder`/`SupplierInvoice` to `APPROVED` or `REJECTED` with the actor
  and note). A supplier invoice is first checked against the mirrored
  purchase-order lines, posted goods receipts and non-rejected invoices with the
  server's `poMatchSnapshot` rules (`supplierInvoiceMatchFailure`), so an
  invoice cannot clear for goods that were not received or beyond the order
  value. Chemical sales, sale payments and finance sales still require a
  connection because deciding them posts a ledger entry or moves stock.
- Tests: `tests/clearance-write.test.ts` covers the new transitions and the
  invoice match (over-invoice, missing receipt, unapproved order); desktop
  `npx tsc --noEmit` and `npm test` (164 passing) plus website `tsc --noEmit`
  and ESLint are clean. Not verified here: live offline → online upload of these
  decisions (no server or credentials on this machine).

## Release rebuilt and packaged build verified (2 Dec 2026)

- **Installer rebuilt after Phase 9 completion.** `npm run dist` finished clean
  (exit 0) and produced `release/KAZISABA-IMS-Desktop-Setup-1.0.0.exe`
  (130,616,501 bytes, 2 Dec 15:48). The packaged `app.asar` contains the new
  `dist/desktop/clearance-write.js`, so the offline purchase-order and
  supplier-invoice decisions (including `supplierInvoiceMatchFailure`) ship in
  this build.
- **Packaged binary boot check.** The built `release/win-unpacked/KAZISABA IMS
  Desktop.exe` was started in headless smoke mode (`KAZISABA_SMOKE_TEST=1`, no
  window) pointed at the live site. It loaded `https://kazisaba.co.tz/`
  (`readyState` complete), injected the preload from inside `app.asar`, reported
  `bridge: true`, `indicator: true`, `lifecycle: "ui-mounted"` and
  `authState: "signed-out"`, then exited 0. The source-level `npm run smoke`
  passes as well.
- **Live backend contract reachable.** Against production: `GET
  /api/desktop-sync/health` returns `401 {"status":"unauthenticated",
  "protocolVersion":1}` (matching `DESKTOP_PROTOCOL_VERSION = 1`),
  `/api/desktop-sync/session` returns 401 and `/operations` rejects GET with
  405. The endpoints exist and speak the expected protocol version.
- **Not verified:** any signed-in flow — snapshot download, outbox upload,
  two-account maker/checker clearance, and offline → online upload of a gold
  register or clearance decision. Those need the owner's credentials and a seat
  at the machine. The installer is still unsigned (no certificate); Windows
  SmartScreen will warn until it is signed.

## Super Administrator module (2 Dec 2026)

The desktop client now runs the system administration screens itself, offline,
instead of relying on the website's server-rendered pages.

- **Replicated data.** The synchronization registry gained `User` (with
  `passwordHash` denied at query time), `Role` and `Permission`, readable only
  with `users.manage` / `roles.manage`. `UserRole` and `RolePermission` have
  composite keys and no `id`, so they travel through a dedicated read-only feed,
  `GET /api/desktop-sync/membership`, and are stored in the desktop-only tables
  `_ks_user_role` / `_ks_role_permission` with a pending flag that preserves an
  offline edit until its operation uploads.
- **Offline writes.** `desktop:sys:user:save`, `desktop:sys:role:save` and
  `desktop:sys:role:delete` mirror the website's rules before anything is
  queued: super-admin exclusivity, the self-guard, the last active Super
  Administrator, the locked `super_admin` role, unique email/key/name, and the
  self-lockout guard when a role you hold loses `roles.manage`
  (`src/desktop/system-write.ts`). The server re-applies exactly the same rules
  in `src/lib/desktop-sync/system-write.ts` before it accepts the queued change.
- **Screens.** `/system/users` (search, role and status filters, paging, role
  chips), `/system/users/[id]` (identity, status and role assignment), and
  `/system/roles`, `/system/roles/[id]`, `/system/roles/new` (profile details,
  the grouped permission catalogue, delete when unused) render from the local
  snapshot when the desktop bridge is present
  (`src/components/system/desktop-admin.tsx`). The website keeps its existing
  server-rendered pages: each page passes its current markup as the fallback
  used whenever `window.kazisabaDesktop` is absent.
- **Online-only by design.** Creating an account and resetting a password need
  the server, because bcrypt runs there and the plaintext must never be written
  to a device. The desktop shows that notice on the account screen and under the
  account list; the forms remain available on the website.
- **Checks.** Website `tsc --noEmit` and ESLint clean, unit tests for the
  registry and roles pass (the registry test now asserts the governance
  resources replicate only for account managers and never expose password
  hashes). Desktop `tsc --noEmit` clean and `npm test` 171 passing, including the
  new `tests/system-write.test.ts`.
- **Not verified here.** A live two-account round trip (edit an account and a
  role offline, upload, re-download as a second Super Administrator) needs the
  website database and credentials; the installer also predates this change.

### Review pass on the Super Administrator module (2 Dec 2026)

Comparing the desktop handler, the upload handler and the website actions line by
line found five divergences, all fixed:

- **Assignable roles.** The website only allows the seven profiles in
  `ASSIGNABLE_ROLE_KEYS`; the desktop accepted any role row and the server then
  rejected the queued change. The desktop now rejects non-assignable keys and its
  pickers list only the assignable ones, imported from `@/lib/roles` so the list
  cannot drift.
- **Last active administrator.** The website's guard only applies when the
  target is currently `ACTIVE`. The desktop applied it to suspended targets too,
  blocking a change the server accepts. The check now takes both the stored and
  the submitted status, with a test for the suspended case.
- **Role rename uniqueness.** The desktop refused a duplicate role name on
  update; neither the website action nor the server checks that on update (only
  on create). The extra check is removed.
- **Membership feed access.** The feed required `users.manage` or Super
  Administrator, so a `roles.manage` holder could open the role editor without
  its permission selection. It now accepts `roles.manage` as well.
- **Over-long fields.** `phone`, `employeeNumber` and `description` were
  validated after the error gate, so an over-long value was silently dropped
  instead of reported. They are validated before the gate now.

Also removed as unnecessary: an unused `roleRowFromInput` helper, a duplicate
`localRows` helper (the existing one is used), one redundant name lookup on role
update, and a convoluted role-toggle branch in the account form. Batch safety:
`applySystemOperation` now maps Prisma errors and unexpected failures to a
rejected result so one bad operation cannot fail the whole upload batch.

Still intentionally different from the website, and documented on screen:
account creation and password resets happen only on the website (bcrypt and the
plaintext stay there), and account/role uploads are last-write-wins like the
website's own forms rather than version-checked like generic resources.

**Installer rebuilt with the module (2 Dec 2026, 17:20).** `npm run dist` finished
clean (exit 0) with 3.2 GB free and produced
`release/KAZISABA-IMS-Desktop-Setup-1.0.0.exe` (130,620,444 bytes). The packaged
`app.asar` contains `dist/desktop/system-write.js`, `dist/main.js` registers all
four `desktop:sys:*` channels, and the packaged binary booted headless against
`https://kazisaba.co.tz` (`ok:true`, bridge injected, `authState: signed-out`)
before exiting 0. The installer is still unsigned.

### Offline save crash in Finance → Miner Advance (3 Dec 2026)

Reported: entering a new miner-advance transaction offline in Super Admin →
Finance → Miner Advance replaced the entire window with *"Application error: a
client-side exception has occurred while loading kazisaba.co.tz"*.

Cause: the desktop window loads the live Next.js site, so every save handler
finishes with `router.push("<path>?saved=…")`. A client-side navigation needs an
RSC payload, and the service worker only held HTML documents, so the offline
fetch answered `Response.error()`. The router then threw, and because the app had
no error boundary Next unmounted the whole document — the banner above is that
fallback, not a server error.

Fixes (website side, all uncommitted):

- `public/sw.js` now normalizes cache keys by dropping `_rsc` and `saved`, so a
  cached page answers the RSC request for its own path, and a navigation miss
  returns a bilingual offline document instead of a network error.
- `src/app/(app)/error.tsx` and `src/app/global-error.tsx` were added; there were
  none before, which is why one thrown navigation blanked the window. The route
  boundary is offline-aware (reads `document.documentElement.lang`) and offers
  retry/reload; the root one is dependency-free.
- `src/lib/desktop/bridge.ts` gained `desktopIsOffline()`, and the five
  post-save `router.push` calls in `src/components/finance/debt-forms.tsx`
  (debtor account create/update, transaction create/update, actions) skip the
  navigation when offline and confirm with the new `finance.saved.offline`
  message instead, so the row appears in place and the queued write stays
  visible.

Checks: website `tsc --noEmit` and ESLint clean; production `next build`
passing. Not verified: a live signed-in offline entry, which needs the site
redeployed and real credentials. The miner-advance list and detail pages are
still server-rendered without a snapshot-driven view (unlike `/finance/debts`
→ `DebtsView`), so they only work offline once opened online and cached by the
service worker.

### Management (UTAWALA/HR) defect pass — eleven reported problems (3 Dec 2026)

Reported from the Super Administrator account: the management overview showed
zero for every figure, the employee / casual-worker / contract / performance /
leave registers were empty, employee and casual registrations failed online and
offline, the department picker had no departments, and "Department leave
requests" returned *page not found* on both the website and the desktop.

**Root cause of the empty registers (problems 1, 2, 4, 6, 7, 8, 9).** A real
Super Administrator snapshot (67 resources, 3,938 rows) was replayed through the
desktop `LocalStore` and threw on the first row of `HrDocument`:
`NOT NULL constraint failed: HrDocument.storageKey`. The server denies
`storageKey` (and `User.passwordHash`) by design, but the generated local schema
kept those columns `NOT NULL`, so the insert failed. Because the whole snapshot
was one transaction, that single column rolled back every resource for every
module, and the engine's default logger was a no-op, so nothing was recorded.
The local profile database on this workstation held zero rows and zero sync-log
entries — the desktop had never been able to store a snapshot.

Fixed in three places:

- `scripts/generate-schema.mjs` — columns the server withholds are generated as
  nullable (`WITHHELD_FIELDS`), and the list is written into `models.json`.
- `src/db/database.ts` — databases created before this rule are repaired on
  open: the affected table is rebuilt from the current DDL with its rows copied.
  Verified against a copy of the workstation database: `passwordHash` and
  `storageKey` became nullable, existing rows survived, all indexes were
  recreated.
- `src/db/store.ts` — each resource is applied in its own savepoint, so one
  unstorable resource is skipped and logged (`_ks_sync_log`) instead of
  discarding the whole snapshot; the sync summary names the skipped resources
  and `src/runtime.ts` now persists sync messages.

Verified: replaying the same 3,938-row snapshot now applies with
`failedResources: []`; `Employee` 5, `Department` 7, `Position` 11,
`Permission` 140, `Role` 12, `User` 3, `FinanceClearanceEvent` 1,458.

**Registrations that failed (problems 3, 5, 7, 8, 10).** Two independent causes:

- The create forms for employee, casual worker, contract, external contract,
  archive, performance and leave saved through the bridge and then called
  `router.push(...)`. Offline that navigation needs a page the server cannot
  deliver, which is the "Application error" crash. They now confirm with a toast
  (`management.savedOffline`) and stay on the form when offline.
- `/management/performance/new` listed employees of the `OTHER` department only,
  and `/management/leave/new` did the same. `OTHER` currently holds no
  employees, so both forms had an empty employee picker and could never submit.
  They now offer the active employees of every department the user may record
  for, and the performance form derives the report's department from the chosen
  employee (previously pinned to `OTHER`, which also blocked the edit page).

**Department recording scope.** The server action and the desktop upload both
refused management leave/performance for anyone outside `OTHER`. That rule is
replaced by the module's own department boundary
(`canRecordForEmployee` in `src/lib/hr/access.ts`): the Super Administrator may
record for every department, a departmental role for its own department, and
`OTHER` staff for any HR officer holding the request/submit permission. This is
still permission-gated and does not widen any other access.

**Department leave page 404 (problem 11).** The navigation link points at
`/workflows/leave/department` and the page exists, but `workflows/layout.tsx`
required `canUseEmployeeWorkflows` — an active employee of an operational
department. A representative such as the Super Administrator is not one, so the
layout called `notFound()`. Representatives holding `workflows.leave.represent`
may now open the workflow pages; each page still enforces its own permission and
department scope.

**Checks.** Website `tsc --noEmit` 0, ESLint 0 on every touched file, `next build`
0 (with `/workflows/leave/department` present in the route table), new
`tests/unit/hr-access.test.ts` 2/2. Desktop `tsc --noEmit` 0, `npm test` 177/177
including the new `tests/snapshot-resilience.test.ts` (resource isolation,
withheld columns, migration), `npm run build` 0.

**Not verified.** Nothing is deployed and no signed-in session was used: the
live two-account round trip, a real offline entry followed by reconnection, and
the rendered screens still need the redeployed site, the new installer and a
real login. The registers for contracts, casual workers, leave and performance
are legitimately empty in the cloud database (0 rows each), so their empty
states were only checked against the local mirror.
