# KAZISABA IMS Desktop — installation, upgrades and recovery

This document covers the Windows desktop client only. The website remains the
system of record and is unchanged.

## 1. What the installer contains

| Item | Value |
| --- | --- |
| Application | KAZISABA IMS Desktop 1.1.0 |
| Installer | `release/KAZISABA-IMS-Desktop-Setup-1.1.0.exe` (NSIS, per-user), unsigned |
| Architecture | Windows x64 |
| Bundled runtime | Electron (its own Chromium and Node) |
| Local store | SQLite database + synchronization queue |
| Default site | `https://kazisaba.co.tz` |

The installer is built from this folder:

```bash
npm run build      # compile the main process, the preload and the local schema
npm run dist       # build, then package the NSIS installer into release/
```

`electron-builder.yml` holds the packaging configuration: application id
`tz.co.kazisaba.desktop`, the icon at `assets/icon.png`, NSIS options (no silent
one-click install, the user may choose the directory, desktop and start-menu
shortcuts, uninstall never deletes application data).

## 2. In-app updates

Version 1.1.0 introduces self-updating. The mechanism has three parts:

| Part | Where |
| --- | --- |
| Release registry | `DesktopRelease` table in the website database (Supabase) |
| Release feed | `GET /api/desktop/release` (public, read-only) |
| Client | `src/updater.ts` + the update dialog in `src/desktop/preload.ts` |

**What the client does.** It asks the feed for the newest published version on
the first connectivity probe at launch, on every offline → online transition,
and every six hours. While the backend is unreachable no request is attempted:
the reconnect check covers it. A check that fails with the network up (a deploy,
a 5xx) is retried once after ten minutes. A 404 or a malformed answer is silent
and never blocks the application. When the published version is newer than the
installed one, a modal opens with the version pair, the release notes and an
**Update now** button; the sync indicator also carries an **Update x.y.z** pill
until it is installed.

**What the button does.** The installer is downloaded to
`%TEMP%\kazisaba-updates`, checked against the byte count and SHA-256 stored in
the registry, and only then executed. Any saved offline work is uploaded first.
The app then closes, a detached batch file runs the NSIS installer silently over
the current installation and reopens the application on the new version. The
SQLite database, profiles and outbox live in `%APPDATA%\Kazisaba IMS Desktop`
and are untouched by the install.

**"Later"** hides that exact version for seven days (`update-prefs.json` in the
profile). A newer release, or one published with `--mandatory`, is offered again
immediately.

### Publishing a build

```bash
cd "kazi saba electron version"
npm run dist                       # produces release/KAZISABA-IMS-Desktop-Setup-1.1.0.exe
cd ..
npm run release:publish -- \
  --file "kazi saba electron version/release/KAZISABA-IMS-Desktop-Setup-1.1.0.exe" \
  --version 1.1.0 --notes "In-app updates"
```

The command hashes the installer, uploads it to Cloudinary raw storage when the
Cloudinary variables are configured (otherwise it copies it to
`storage/releases/` for the website to serve) and writes the registry row. An
already hosted installer can be registered with `--url https://…`. Publishing
needs no deployment: installed clients pick the version up on their next check.

## 3. Installing

1. Copy `KAZISABA-IMS-Desktop-Setup-1.0.0.exe` to the computer.
2. Run it. Windows SmartScreen may warn because the build is not code-signed;
   choose **More info → Run anyway**, or sign the installer before distribution.
3. Choose whether to install for the current user (default, no administrator
   rights needed) and the destination folder.
4. Start **KAZISABA IMS Desktop** from the desktop or the start menu and sign in
   with the same account used on the website.

The client needs no separate database server: it creates its own SQLite store
on first launch and fills it from the snapshot the website serves to it.

## 3. Where the data lives

```
%APPDATA%/KAZISABA IMS Desktop/
  kazisaba.db        local SQLite database (mirrors + pending operations)
  kazisaba.db-wal    write-ahead log (must be copied with the database)
  profile.json       the cached signed-in profile (no password is stored)
```

The installation directory holds only program files, so **upgrades and even an
uninstall never delete the database or unsynchronized operations** (the
installer is configured with `deleteAppDataOnUninstall: false`).

## 4. Upgrading

1. Ask every user to let the outbox finish (the status pill shows **In sync**
   with no pending count). Nothing is lost if they do not, but the upgrade is
   safest when the queue is empty.
2. Quit the application (tray menu → **Quit**, or close the window).
3. Run the newer installer over the existing installation; it replaces the
   program files and keeps `%APPDATA%` untouched.
4. Start the application. It re-opens the same local database, then synchronizes
   the queue with the server.

Because the local schema is generated from the website's Prisma schema at build
time (`npm run schema:generate`), a new release may add tables or columns. The
client applies additive schema changes on start-up; it never drops a table.

## 5. Backup and recovery

**Backup (recommended daily, automated by the owner's backup tool):**

1. Quit the application, or use the built-in **Backup now** action.
2. Copy the whole `%APPDATA%/KAZISABA IMS Desktop` folder, including
   `kazisaba.db-wal`, to the backup location.

**Recovery:**

1. Install the same or a newer version.
2. Quit the application.
3. Replace the folder with the backed-up copy.
4. Start the application and press **Sync now**; any operation that was already
   applied on the server is recognised as a duplicate and skipped.

If the local database is lost entirely, the client simply downloads a fresh
snapshot after sign-in. Only operations that had not yet reached the server are
lost in that case, which is why the outbox should be drained before a machine is
replaced.

## 6. Configuration

| Setting | Where |
| --- | --- |
| Website / API origin | `src/config.ts` (`DEFAULT_WEBSITE_URL`), overridable by the `KAZISABA_WEBSITE_URL` / `KAZISABA_API_URL` environment variables |
| Snapshot page size, retry backoff | `src/config.ts` |
| Sync interval | `src/runtime.ts` / `src/sync/engine.ts` |
| Local database location | Electron `app.getPath("userData")` |

No secret is stored in the installer: the desktop client signs in with the
user's own account and keeps only the session the website issues.

## 7. Troubleshooting

- **The status pill says Offline** — the client cannot reach the site. All work
  continues locally; the queue uploads when the connection returns.
- **An operation shows under Issues** — open the synchronization panel: a
  conflict can be resolved by keeping the server version or retrying after
  editing; a rejected operation is shown with the server's reason.
- **The window shows the offline page** — the requested screen has not been
  opened on this computer yet while online. Connect once and open it.
- **Nothing appears after an offline write** — a screen that has never been
  opened on this computer while online has no cached page yet. Open it once
  while connected; the row is already stored locally and appears when the
  screen is reopened.
- **The account or role screens are empty offline** — accounts, role profiles
  and the permission catalogue reach this computer only after one online sign-in
  as a user with `users.manage` / `roles.manage` has completed a snapshot. Creating
  an account or resetting a password always needs a connection, because the
  password is hashed on the server.

## 8. Technical documentation map

| Topic | File |
| --- | --- |
| Phase-by-phase implementation record | `PROGRESS.md` |
| Architecture, data layer, sync protocol | `README.md` |
| Packaging configuration | `electron-builder.yml` |
| Local schema (generated) | `src/db/generated/schema.sql` |
| Synchronization protocol | `src/sync/*.ts` |
| Main-process IPC surface | `src/main.ts`, `src/desktop/preload.ts` |
