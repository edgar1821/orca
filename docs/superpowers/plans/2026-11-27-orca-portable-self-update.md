# Orca Portable: actualización desde los Releases del fork — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Orca portable con `portable-build.json` revisa los Releases de su repo, baja la versión nueva (máx. una por semana gracias a la Action programada), verifica el SHA-256 y se reinstala solo con un clic, sin tocar `.\data\`.

**Architecture:** La Action (programada los lunes 11:00 UTC, salta si `HEAD` = commit del último Release) estampa `portable-build.json` en el zip. En main, módulos puros en `src/main/portable/` deciden qué Release ofrecer y generan el script de instalación; un servicio `PortableReleaseUpdater` mantiene un `UpdateStatus` y lo envía por `updater:status`; la fachada `updater-service.ts` le delega cuando la app es portable con manifiesto. La UI existente (tarjeta de actualización, menú, bandeja) no cambia; Configuración muestra el botón normal y oculta ajustes que no aplican.

**Tech Stack:** Electron main (TypeScript), Vitest, PowerShell 5.1 (`-EncodedCommand`), `tar.exe`, `robocopy`, GitHub REST API, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-27-orca-portable-self-update-design.md`

## Global Constraints

- Solo actúa si `isPortableMode()` **y** existe un `portable-build.json` válido en `getPortableLayout().rootDir`. Sin manifiesto: comportamiento de la fase 1 (sin red). Sin portable: comportamiento de stablyai intacto.
- Manifiesto: `portable-build.json` = `{ "repository": string ("owner/repo"), "tag": string, "build": number (entero > 0), "commit": string (40 hex) }`.
- Tag: `portable-<version>-<build>`; asset: `Orca-Portable-*-win-x64.zip`; digest de GitHub: `sha256:<64 hex>`.
- API: `GET https://api.github.com/repos/<repository>/releases/latest`, cabeceras `Accept: application/vnd.github+json`, `User-Agent: orca-portable-updater`. Sin token.
- Ritmo: primera revisión 60 s tras `setupAutoUpdater`, luego cada 6 h; además en cada "Buscar actualizaciones" manual.
- Descarga a `<dataDir>\updates\<tag>.zip`; staging en `<dataDir>\updates\staging`; error de instalación en `<dataDir>\updates\last-install-error.txt`.
- Script de instalación: nunca `/MIR`, nunca `Remove-Item` fuera de `<dataDir>\updates`; `robocopy <staging>\Orca-Portable <rootDir> /E /R:3 /W:2`; espera ≤ 10 min a que salga el PID principal y ≤ 2 min a que no haya procesos con ejecutable bajo `<rootDir>`; si quedan, no copia y escribe el error nombrándolos.
- Workflow: `cron: '0 11 * * 1'`.
- `AGENTS.md`: `pnpm check:changed` al final de cada tarea (en esta PC su check `unit tests` falla por falta de toolchain nativa — ver ledger de fase 1; correr los tests con `node_modules/.bin/vitest run --config config/vitest.config.ts <archivos>`); `node:fs/promises` en main (ratchets de fs síncrono); nada de `utils`/`helpers`; comentarios de 1 línea con el porqué.
- Rama `feat/portable-self-update` desde `main`; un commit por tarea.

## Review Focus

1. **Release con el mismo commit y build mayor** (rebuild manual): no se ofrece → test en Task 1.
2. **Tag o asset inesperados** (`portable-1.4.214` sin build, Release sin zip, digest ausente o con otro algoritmo): no se ofrece / no se instala, sin excepción → tests en Task 1.
3. **Ruta de Orca con espacios en un nivel superior o nombre distinto** (`C:\Herramientas\Orca`): el script usa `rootDir` entre comillas y copia desde `staging\Orca-Portable` → test de contenido del script en Task 2.
4. **`data\` nunca se toca**: el script no contiene `/MIR`, `/PURGE` ni borra fuera de `updates` → test en Task 2.
5. **Sin red o límite de API (403/429) en revisión automática**: no hay estado `error` visible; sí lo hay si la revisión es manual → Task 3, Step 3 (comportamiento exacto ahí) y verificación en Task 6.

---

### Task 0: Rama y documentos

- [ ] `git switch -c feat/portable-self-update`; `git add -f` del spec y este plan; commit `docs: design and plan for portable self-update`.

---

### Task 1: Manifiesto y selección de Release (lógica pura)

**Files:**

- Create: `src/main/portable/portable-build-manifest.ts`
- Create: `src/main/portable/portable-release-selection.ts`
- Test: `src/main/portable/portable-release-selection.test.ts`

**Interfaces:**

- Produces:
  - `export const PORTABLE_BUILD_MANIFEST_FILE = 'portable-build.json'`
  - `export type PortableBuildManifest = { repository: string; tag: string; build: number; commit: string }`
  - `export function parsePortableBuildManifest(raw: unknown): PortableBuildManifest | null`
  - `export async function readPortableBuildManifest(rootDir: string): Promise<PortableBuildManifest | null>` (archivo ausente o inválido → `null`)
  - `export type PortableReleaseOffer = { tag: string; build: number; commit: string; assetName: string; assetUrl: string; assetSize: number; sha256: string; releaseUrl: string }`
  - `export function parsePortableBuildNumber(tag: string): number | null`
  - `export function parseSha256Digest(digest: unknown): string | null` (minúsculas)
  - `export function selectPortableReleaseOffer(release: unknown, installed: PortableBuildManifest, releaseCommit: string | null): PortableReleaseOffer | null` — `release` es el JSON de `/releases/latest`; `releaseCommit` el commit del tag (lo resuelve Task 3 vía `GET /repos/<repo>/commits/<tag>` → `sha`).

- [ ] **Step 1: Write the failing tests** (`portable-release-selection.test.ts`), con un `installed = { repository: 'edgar1821/orca', tag: 'portable-1.4.214-7', build: 7, commit: 'a'.repeat(40) }` y un `release` de ejemplo con `tag_name: 'portable-1.4.214-8'`, `html_url`, y `assets: [{ name: 'Orca-Portable-1.4.214-win-x64.zip', browser_download_url: 'https://x/z.zip', size: 300, digest: 'sha256:' + 'AB'.repeat(32) }]`:
  - `parsePortableBuildNumber('portable-1.4.214-8')` → `8`; `'portable-1.4.214'` → `null`; `'v1.4.280'` → `null`; `'portable-1.4.214-0'` → `null`.
  - `parseSha256Digest('sha256:' + 'AB'.repeat(32))` → `'ab'.repeat(32)`; `'sha512:…'` → `null`; `undefined` → `null`.
  - `'offers a newer build with a different commit'`: `selectPortableReleaseOffer(release, installed, 'b'.repeat(40))` → `{ tag: 'portable-1.4.214-8', build: 8, commit: 'b'.repeat(40), assetName: 'Orca-Portable-1.4.214-win-x64.zip', assetUrl: 'https://x/z.zip', assetSize: 300, sha256: 'ab'.repeat(32), releaseUrl: <html_url> }`.
  - `'skips a rebuild of the installed commit'`: mismo release con `releaseCommit = 'a'.repeat(40)` → `null`.
  - `'skips an older or equal build'`: `tag_name: 'portable-1.4.214-7'` → `null`.
  - `'skips a release without the portable zip or digest'`: sin asset → `null`; asset sin `digest` → `null`.
  - `'rejects a malformed manifest'`: `parsePortableBuildManifest({ repository: 'x', tag: 't', build: 0, commit: 'z' })` → `null`; el manifiesto válido de arriba → igual a sí mismo.
- [ ] **Step 2:** correr el test → FAIL (módulos no existen).
- [ ] **Step 3:** implementar ambos archivos según Interfaces (`repository` debe cumplir `^[\w.-]+\/[\w.-]+$`; `commit` y `releaseCommit` `^[0-9a-f]{40}$`).
- [ ] **Step 4:** test → PASS.
- [ ] **Step 5:** `pnpm check:changed`; commit `feat(portable): pick newer portable releases from the fork`.

---

### Task 2: Script de instalación (texto puro + lanzamiento)

**Files:**

- Create: `src/main/portable/portable-update-install-script.ts`
- Test: `src/main/portable/portable-update-install-script.test.ts`

**Interfaces:**

- Produces:
  - `export type PortableInstallPlan = { mainPid: number; rootDir: string; dataDir: string; zipPath: string; exePath: string }`
  - `export function buildPortableInstallScript(plan: PortableInstallPlan): string` — PowerShell; todas las rutas como literales `'...'` con `'` escapada como `''`.
  - `export function launchPortableInstall(plan: PortableInstallPlan): void` — `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand <UTF-16LE base64>` detached, `stdio: 'ignore'`, `windowsHide: true`, `unref()`. Antes de escribir el spawn, leer `docs/agents-md-refs/cross-platform-support.md` y reusar el wrapper de procesos Windows si existe uno para procesos detached.

- [ ] **Step 1: Write the failing tests** con `plan = { mainPid: 4242, rootDir: "C:\\Herra mientas\\O'rca", dataDir: "C:\\Herra mientas\\O'rca\\data", zipPath: "C:\\Herra mientas\\O'rca\\data\\updates\\portable-1.4.214-8.zip", exePath: "C:\\Herra mientas\\O'rca\\Orca.exe" }`:
  - `'never mirrors or purges the Orca folder'`: el script no contiene (case-insensitive) `/MIR`, `/PURGE`, ni `Remove-Item` seguido de una ruta que no empiece por `'C:\Herra mientas\O''rca\data\updates`.
  - `'copies the extracted folder over the install root'`: contiene `robocopy 'C:\Herra mientas\O''rca\data\updates\staging\Orca-Portable' 'C:\Herra mientas\O''rca'` seguido de `/E /R:3 /W:2`.
  - `'waits for the main process and for processes running from the folder'`: contiene `4242` y `ExecutablePath` y `last-install-error.txt`.
  - `'relaunches Orca'`: contiene `Start-Process -FilePath 'C:\Herra mientas\O''rca\Orca.exe'`.
- [ ] **Step 2:** test → FAIL.
- [ ] **Step 3:** implementar. Pasos del script, en orden: (1) `Wait-Process -Id <mainPid> -Timeout 600`, si sigue vivo → salir sin hacer nada; (2) hasta 120 s, cada 2 s, buscar `Get-CimInstance Win32_Process` con `ExecutablePath` que empiece por `<rootDir>\`; si quedan → escribir en `last-install-error.txt` `"Close these programs and try again: <nombres únicos>"`, relanzar y salir; (3) borrar `staging` si existe, `tar.exe -x -f <zip> -C <staging>`; si `$LASTEXITCODE -ne 0` → error `"Could not extract the update."`, relanzar, salir; (4) `robocopy … /E /R:3 /W:2 /NFL /NDL /NJH /NJS`; si `$LASTEXITCODE -ge 8` → error `"Could not copy the update (robocopy <code>)."`; (5) borrar `staging` y el zip; (6) `Start-Process -FilePath <exePath>`.
- [ ] **Step 4:** test → PASS.
- [ ] **Step 5:** `pnpm check:changed`; commit `feat(portable): install script that replaces the app but never data`.

---

### Task 3: Servicio `PortableReleaseUpdater`

**Files:**

- Create: `src/main/portable/portable-update-download.ts`
- Create: `src/main/portable/portable-release-updater.ts`

**Interfaces:**

- Consumes: Task 1 (`readPortableBuildManifest`, `selectPortableReleaseOffer`, tipos), Task 2 (`launchPortableInstall`), fase 1 (`getPortableLayout()`), `getMainHttpClient()`.
- Produces:
  - `export async function downloadPortableUpdate(offer: PortableReleaseOffer, zipPath: string, onProgress: (percent: number) => void): Promise<void>` — escribe a `<zipPath>.partial` con `node:fs/promises`/streams, calcula SHA-256 mientras baja; si no coincide con `offer.sha256` borra y lanza `Error('The downloaded update is corrupted.')`; si coincide renombra a `zipPath`.
  - `export class PortableReleaseUpdater` con:
    - `static async create(layout: PortableLayout): Promise<PortableReleaseUpdater | null>` (null si no hay manifiesto)
    - `start(options: { getMainWindow: () => BrowserWindow | null; getAutomaticUpdates: () => boolean }): void`
    - `getStatus(): UpdateStatus`
    - `check(userInitiated: boolean): void`
    - `download(): void`
    - `quitAndInstall(): void`
    - `dismissAvailableUpdate(): void`
    - `isQuittingForUpdate(): boolean`
    - `getInstalledTag(): string`

- [ ] **Step 1:** `downloadPortableUpdate` según Interfaces (progreso por `Content-Length` o `offer.assetSize`).
- [ ] **Step 2:** `PortableReleaseUpdater`: al `start`, si existe `<dataDir>\updates\last-install-error.txt` → estado `{ state: 'error', message: <contenido>, failurePhase: 'install' }` y borrar el archivo; borrar zips viejos de `updates` cuyo nombre no sea el del offer actual. Programar la primera revisión a 60 s y luego cada 6 h (`setInterval` con `unref()`; si el ratchet `recurring-timer-ratchet` lo marca, usar el helper de timers que el ratchet indique).
- [ ] **Step 3:** `check(userInitiated)`: estado `checking` (con `userInitiated`); pedir `/releases/latest` y, si hay tag `portable-*`, `GET /repos/<repo>/commits/<tag>` para el commit; `selectPortableReleaseOffer`. Sin offer → `not-available` (con `userInitiated`). Con offer y `getAutomaticUpdates()` → `available` con `automaticDownload: true`, `changelog: null`, `releaseUrl`, `version: offer.tag`, y arrancar `download()`; sin automáticas → `available` sin `automaticDownload`. Si el zip ya existe y su SHA-256 coincide → `downloaded` directo. **Errores de red/HTTP**: si `userInitiated` → `{ state: 'error', message: 'Could not check for portable updates.', userInitiated: true }`; si no → volver al estado previo sin enviar nada.
- [ ] **Step 4:** `download()`: `downloading` con `percent` (enviar como mucho cada 1 %), luego `downloaded` (`version`, `releaseUrl`, `automaticDownload` si aplica); error → `{ state: 'error', failurePhase: 'download', retryable: true, version, message }`.
- [ ] **Step 5:** `quitAndInstall()`: solo desde `downloaded`; marcar `quittingForUpdate = true`, `launchPortableInstall({ mainPid: process.pid, rootDir, dataDir, zipPath, exePath: process.execPath })`, luego `app.quit()`.
- [ ] **Step 6:** envío de estado: guardar `currentStatus` y `getMainWindow()?.webContents.send('updater:status', status)` solo si cambió (comparar con `JSON.stringify`), protegido contra ventana destruida.
- [ ] **Step 7:** `pnpm tc:node` → sin errores; `pnpm check:changed` (ratchets de fs/timers incluidos); commit `feat(portable): check, download and stage portable releases`.

---

### Task 4: Fachada del updater + IPC

**Files:**

- Modify: `src/main/updater/updater-service.ts`
- Modify: `src/main/updater/lifecycle/main-window-updater.ts` (handler nuevo)
- Modify: `src/preload/api/updater/updater-api.ts`, `src/preload/api/updater/updater-bridge.ts`

**Interfaces:**

- Consumes: Task 3 (`PortableReleaseUpdater`).
- Produces:
  - IPC `updater:getPortableBuild` → `Promise<{ tag: string } | null>` (null si no es portable con manifiesto); en preload `getPortableBuild?: () => Promise<{ tag: string } | null>` (opcional, como `isPortable`).

- [ ] **Step 1:** en `updater-service.ts`, crear el servicio portable una vez (`PortableReleaseUpdater.create(getPortableLayout())` cuando `isPortableMode()`), y en cada función de la fachada delegar si existe: `getUpdateStatus`, `checkForUpdates` (→ `check(false)`), `checkForUpdatesFromMenu` (→ `check(true)`), `downloadUpdate`, `quitAndInstall`, `dismissAvailableUpdate`, `dismissNudge` (no-op), `isQuittingForUpdate`, `setupAutoUpdater` (→ `start({ getMainWindow: opts?.getMainWindow ?? (() => mainWindow), getAutomaticUpdates: opts?.getAutomaticUpdates ?? (() => true) })`). `getRemoteServerUpdateSupport` y el resto quedan como están (remoto sigue "no soportado"). Como `create` es async, `setupAutoUpdater` espera la promesa antes de `start`; el resto de funciones usa el updater de stablyai mientras el portable no esté listo.
- [ ] **Step 2:** handler `updater:getPortableBuild` (remove + handle, junto a `updater:isPortable`) y el bridge/api de preload.
- [ ] **Step 3:** `pnpm tc:node`; `vitest run src/main/updater src/main/portable`; `pnpm check:changed`; commit `feat(portable): route the updater facade to fork releases`.

---

### Task 5: Configuración en el renderer

**Files:**

- Modify: `src/renderer/src/components/settings/updates/GeneralUpdateSettingsSection.tsx`
- Modify: `src/renderer/src/i18n/locales/en.json`, `es.json`

- [ ] **Step 1:** leer `getPortableBuild?.()` junto a `isPortable?.()`. Con build: mostrar el botón normal "Buscar actualizaciones" (sin el texto portable) y, junto a la versión, `t('settings.general.about.portableTag', 'Portable build {{tag}}', { tag })` (es: `"Versión portable {{tag}}"`); ocultar `<UpdateDelaySetting />` y `<ReleaseChannelSection />`. Sin build pero portable: igual que la fase 1.
- [ ] **Step 2:** `pnpm tc:web`; `pnpm check:changed`; commit `feat(portable): show the portable build and hide settings that do not apply`.

---

### Task 6: Workflow semanal, manifiesto en el zip y docs

**Files:**

- Modify: `.github/workflows/portable-win-release.yml`
- Modify: `config/scripts/desktop-distribution/windows/build-win-portable.mjs`
- Modify: `PORTABLE.md`

- [ ] **Step 1:** `build-win-portable.mjs`: si existen `PORTABLE_BUILD_REPOSITORY`, `PORTABLE_BUILD_TAG`, `PORTABLE_BUILD_NUMBER`, `PORTABLE_BUILD_COMMIT`, escribir `dist/Orca-Portable/portable-build.json` (formato de Global Constraints) antes de comprimir; si falta alguna, no escribirlo.
- [ ] **Step 2:** workflow:
  - `on.schedule: [{ cron: '0 11 * * 1' }]`.
  - Variable `SYNC`: `true` si `github.event_name == 'schedule'`, si no `inputs.sync_upstream`. Reemplazar los `if: inputs.sync_upstream` por esa variable (p. ej. un paso inicial que escriba `SYNC` en `$GITHUB_ENV` y `if: env.SYNC == 'true'`).
  - Tras el merge, paso "Skip unchanged weekly build" (solo en `schedule`): `last=$(gh release view --json tagName --jq .tagName 2>/dev/null || true)`; si `last` existe y `git rev-parse "$last^{commit}"` == `git rev-parse HEAD` → `echo SKIP=true >> $GITHUB_ENV`. Todos los pasos siguientes `if: env.SKIP != 'true'`. Requiere `git fetch --tags` (el checkout ya usa `fetch-depth: 0`).
  - Antes del build: `PORTABLE_BUILD_TAG=portable-<version>-<run_number>`, `PORTABLE_BUILD_NUMBER=<run_number>`, `PORTABLE_BUILD_REPOSITORY=<github.repository>`, `PORTABLE_BUILD_COMMIT=$(git rev-parse HEAD)` en `$GITHUB_ENV`; el paso de Release usa `PORTABLE_BUILD_TAG`.
- [ ] **Step 3:** `PORTABLE.md`: sección "Actualizaciones automáticas" (lunes 06:00 Perú, una por semana como máximo, cómo se ve el aviso, que solo reinicia con clic, qué hacer si dice "Close these programs…", que lanzar la Action a mano publica enseguida). Quitar de "Fase 2 (pendiente)".
- [ ] **Step 4:** `pnpm check:changed`; commit `ci(portable): weekly schedule and build identity in the zip`.

---

### Task 7: Verificación de punta a punta (sin commit de tests)

Requiere permiso de Edgar para push. Después de integrar a `main` y subir:

- [ ] Lanzar la Action a mano (`sync_upstream: false`) → Release `portable-…-N` con `portable-build.json` dentro del zip (verificar con `tar -t` + leer el archivo).
- [ ] Instalar ese zip en una carpeta de prueba con nombre distinto (`<scratch>\Orca Prueba`) con el método `curl.exe`/`tar.exe` de `PORTABLE.md`; abrir con `ORCA_BACKGROUND_LAUNCH=1` y `--remote-debugging-port`.
- [ ] Lanzar la Action otra vez a mano (`sync_upstream: false`, mismo commit) → la PC **no** ofrece actualización (CA rebuild).
- [ ] Hacer un commit trivial de docs, push, lanzar la Action → la app de prueba pasa a `available`/`downloading`/`downloaded` (por CDP `updater.getStatus()`) en ≤ 1–2 min tras `updater.check`.
- [ ] Llamar `updater.quitAndInstall()` por CDP → Orca se cierra y reabre; `portable-build.json` muestra el build nuevo; `data\` conserva su número de archivos; `Orca.exe` sin `Zone.Identifier`.
- [ ] CA4: con la red cortada (`--proxy-server=127.0.0.1:9`), una revisión automática no deja estado `error`.
- [ ] Limpiar procesos, carpeta de prueba y copia del daemon de prueba en `%LOCALAPPDATA%\Orca\daemon-host-profiles`.
