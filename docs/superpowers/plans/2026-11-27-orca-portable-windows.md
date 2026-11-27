# Orca Portable para Windows — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `Orca.exe` con un `portable.flag` al lado guarde todo (userData y `~/.orca`) en `.\data\`, no muestre actualizaciones, no escriba registro/PATH, y que un script local traiga upstream y genere `Orca-Portable-<version>-win-x64.zip`.

**Architecture:** Un módulo `src/main/portable/portable-mode.ts` decide si la app es portable y calcula las rutas. El main process lo aplica muy temprano (userData + variable `ORCA_HOME_DIR`); un resolver único `orcaHomeDir()` reemplaza los `join(homedir(), '.orca')` dispersos; los procesos hijos (CLI, daemon reubicado) heredan las rutas por entorno. El updater trata la build portable como una build sin actualizaciones. El empaquetado usa el target `dir` de electron-builder + un script que agrega el flag y comprime.

**Tech Stack:** Electron, TypeScript, Vitest, electron-builder, Node `.mjs` scripts, git.

**Spec:** `docs/superpowers/specs/2026-11-27-orca-portable-windows-design.md`

## Global Constraints

- Solo cambia comportamiento cuando `process.platform === 'win32'`, `app.isPackaged` y existe `portable.flag` junto a `Orca.exe`. Sin flag, el build NSIS se comporta exactamente igual.
- Nombre del flag: `portable.flag`. Carpeta de datos: `<dir de Orca.exe>\data`. Raíz `.orca` portable: `<dir de Orca.exe>\data\orca-home`.
- Variable de entorno de la raíz `.orca`: `ORCA_HOME_DIR`. La de userData ya existe: `ORCA_USER_DATA_PATH`.
- Texto en la UI de actualizaciones: `Versión portable — se actualiza recompilando`.
- Zip: `dist/Orca-Portable-<version>-win-x64.zip`, con la carpeta `Orca-Portable/` adentro y sin `data\`.
- Feeds de datos (`agent-state-rules-live-update`, `release-asset-policy-live-update`) quedan activos.
- El daemon de terminales y su relocalización a `%LOCALAPPDATA%\Orca\daemon-host-profiles\` no se tocan.
- `AGENTS.md`: `pnpm check:changed` como gate final de cada tarea; mientras se itera, `pnpm test <archivo> --maxWorkers=2`, `pnpm tc:node`; comentarios de 1 línea solo si explican un porqué; nada de `utils`/`helpers`; tests solo para invariantes de rutas/perfil (las de este plan), nunca de UI ni wiring.
- Trabajar en la rama `feat/windows-portable` creada desde `main`; un commit por tarea. Se integra a `main` al final.

## Review Focus

1. **Ruta con espacios y acentos** (`C:\Users\Édgar\Mis Programas\Orca Ñ\Orca.exe`): data y orca-home deben quedar bajo esa carpeta sin alterar los caracteres → test en Task 1.
2. **Un Orca instalado lanzado desde una terminal del portable** hereda `ORCA_HOME_DIR`: debe ignorarlo y usar `~/.orca` → test en Task 3 (`applyOrcaHomeDirEnv` borra la variable heredada cuando no es portable).
3. **El daemon reubicado** corre desde `%LOCALAPPDATA%`, donde no hay `portable.flag`: debe seguir usando la raíz portable vía la variable heredada → test en Task 3 (`orcaHomeDir` prefiere la variable sobre `homedir()`).
4. **`--user-data-dir` explícito con flag presente**: el switch explícito gana → test en Task 2.
5. **Carpeta sin permiso de escritura** (p. ej. dentro de `C:\Program Files`): falla al arrancar con un mensaje que nombra la carpeta y sugiere moverla → Task 2, paso 3 (mensaje exacto ahí).

---

### Task 0: Rama y documentos

- [ ] **Step 1:** `git switch -c feat/windows-portable`
- [ ] **Step 2:** Commit de spec y plan:

```bash
git add docs/superpowers/specs/2026-11-27-orca-portable-windows-design.md docs/superpowers/plans/2026-11-27-orca-portable-windows.md
git commit -m "docs: design and plan for Windows portable Orca"
```

---

### Task 1: Detección del modo portable

**Files:**

- Create: `src/main/portable/portable-mode.ts`
- Test: `src/main/portable/portable-mode.test.ts`

**Interfaces:**

- Produces:
  - `export const PORTABLE_FLAG_FILE = 'portable.flag'`
  - `export type PortableLayout = { rootDir: string; dataDir: string; orcaHomeDir: string }`
  - `export function resolvePortableLayout(input: { platform: NodeJS.Platform; isPackaged: boolean; execPath: string; fileExists: (path: string) => boolean }): PortableLayout | null` (pura, usa `node:path` `win32`)
  - `export function getPortableLayout(): PortableLayout | null` (cacheada; usa `app.isPackaged`, `process.execPath`, `existsSync`)
  - `export function isPortableMode(): boolean`

- [ ] **Step 1: Write the failing test** — `portable-mode.test.ts`, llama a `resolvePortableLayout` con `fileExists` falso controlado:

```ts
const exe = 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\Orca.exe'
const flag = 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\portable.flag'

it('lays out data next to Orca.exe when the flag exists', () => {
  expect(
    resolvePortableLayout({
      platform: 'win32',
      isPackaged: true,
      execPath: exe,
      fileExists: (p) => p === flag
    })
  ).toEqual({
    rootDir: 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ',
    dataDir: 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\data',
    orcaHomeDir: 'C:\\Users\\Édgar\\Mis Programas\\Orca Ñ\\data\\orca-home'
  })
})

it.each([
  ['no flag', { platform: 'win32', isPackaged: true, fileExists: () => false }],
  ['not Windows', { platform: 'darwin', isPackaged: true, fileExists: () => true }],
  ['unpackaged', { platform: 'win32', isPackaged: false, fileExists: () => true }]
] as const)('is not portable with %s', (_label, input) => {
  expect(resolvePortableLayout({ ...input, execPath: exe })).toBeNull()
})
```

- [ ] **Step 2:** `pnpm test src/main/portable/portable-mode.test.ts --maxWorkers=2` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar las 4 exportaciones de Interfaces en `portable-mode.ts`.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** `pnpm check:changed` → sin fallos. Commit `feat(portable): detect portable.flag next to Orca.exe`.

---

### Task 2: userData en `.\data\`

**Files:**

- Modify: `src/main/startup/windows-startup/windows-app-data-path.ts:34-54`
- Test: `src/main/startup/windows-startup/windows-app-data-path.test.ts` (crear si no existe; si existe, agregar casos)

**Interfaces:**

- Consumes: `PortableLayout`, `getPortableLayout()` (Task 1)
- Produces: `ensureWindowsAppDataPath(host, env?, platform?, portable: PortableLayout | null = getPortableLayout()): void` — los llamadores actuales (`main-process-preflight.ts:128` y los dos `startup/uninstall/*-preflight.ts`) no cambian.

- [ ] **Step 1: Write the failing tests** con un `host` falso que registra `setPath` y un `mkdir` real sobre un directorio temporal:
  - `'puts userData in the portable data folder'`: con `portable = { dataDir: <tmp>\\data, ... }` y sin switch → `setPath('userData', <tmp>\\data)` y la carpeta existe.
  - `'keeps an explicit --user-data-dir over the portable flag'`: `hasSwitch('user-data-dir') === true` → no hay `setPath('userData', ...)`.
- [ ] **Step 2:** `pnpm test src/main/startup/windows-startup/windows-app-data-path.test.ts --maxWorkers=2` → FAIL.
- [ ] **Step 3:** Después del chequeo `hasSwitch('user-data-dir')` y antes del `setPath` normal: si `portable`, `mkdirSync(portable.dataDir, { recursive: true })` y `host.setPath('userData', portable.dataDir)`; return. Si `mkdirSync` lanza, relanzar `new Error(\`Portable Orca cannot write its data folder ${portable.dataDir}. Move the Orca folder somewhere you can write to, such as Documents.\`)`.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** `pnpm check:changed`. Commit `feat(portable): keep userData in the portable data folder`.

---

### Task 3: Raíz `.orca` única y redirigible

**Files:**

- Create: `src/main/orca-home/orca-home-dir.ts`
- Test: `src/main/orca-home/orca-home-dir.test.ts`
- Modify: `src/main/startup/configure-process.ts:243-257` (`configureOrcaUserDataPathEnv`)
- Modify (reemplazar `join(<home>, '.orca')` por `orcaHomeDir(<home>)`, una línea cada uno):
  `agent-hooks/installation/locking/managed-hook-install-lock.ts:52`, `agent-hooks/installation/scripts/managed-hook-script-path.ts:6`, `bitbucket/credential-store.ts:50`, `bots/bot-tool-credentials.ts:54`, `claude/theme-sync/claude-code-theme-ownership.ts:26`, `credentials/encrypted-api-key-file-store.ts:45`, `daemon/admission/host-terminal-policy.ts:27`, `dsh/hook-settings.ts:56`, `google/google-credential-store.ts:64`, `grok/grok-hook-owners.ts:13`, `jcode/hook-settings.ts:40`, `jira/site-credential-store.ts:32`, `keybindings/keybinding-file.ts:29`, `kimi/hook-service.ts:251`, `linear/accounts/linear-credential-paths.ts:9`, `minimax/minimax-cookie-store.ts:24`, `orcad/credentials/orcad-plaintext-credential-migration.ts:51`, `runtime/terminal/launch/claude-agent-teams-shim-env.ts:105`, `speech/openai-api-key-store.ts:24`, `zcode/zcode-plan-api-key-store.ts:24`, `composio/composio-key-store.ts` (todas bajo `src/main/`).
- **No tocar:** `bots/bot-home.ts` (ya usa `<userData>/bots` para un userData no estándar), `uninstall/*`, `managed-server/install/orcad-remote-context.ts`, `codex/hooks/installation/codex-wsl-hook-install-plan.ts`, `orcad/host-runtime/orcad-app-paths.ts` (son homes remotos/WSL/Linux), y todo `.orca` relativo a un repo/carpeta (`workspace-hooks`, `plugins`, `mcp-servers`, `src/cli`).

**Interfaces:**

- Consumes: `getPortableLayout()` (Task 1)
- Produces:
  - `export const ORCA_HOME_DIR_ENV = 'ORCA_HOME_DIR'`
  - `export function orcaHomeDir(home: string = homedir()): string` — `env.ORCA_HOME_DIR` (trim, no vacío) o `join(home, '.orca')`.
  - `export function applyOrcaHomeDirEnv(env: NodeJS.ProcessEnv, portable: PortableLayout | null): void` — portable → setea la variable; si no → la borra (Orca instalado lanzado desde un portable no debe heredarla).

- [ ] **Step 1: Write the failing test** `orca-home-dir.test.ts` (restaurar `process.env` en `afterEach`):

```ts
it('prefers the inherited portable root over the home folder', () => {
  process.env.ORCA_HOME_DIR = 'D:\\Orca\\data\\orca-home'
  expect(orcaHomeDir('C:\\Users\\e')).toBe('D:\\Orca\\data\\orca-home')
})
it('falls back to ~/.orca', () => {
  delete process.env.ORCA_HOME_DIR
  expect(orcaHomeDir('/home/e')).toBe(join('/home/e', '.orca'))
})
it('drops a root inherited from a portable Orca when this one is not portable', () => {
  const env: NodeJS.ProcessEnv = { ORCA_HOME_DIR: 'D:\\Orca\\data\\orca-home' }
  applyOrcaHomeDirEnv(env, null)
  expect(env.ORCA_HOME_DIR).toBeUndefined()
})
it('exports the portable root for child processes', () => {
  const env: NodeJS.ProcessEnv = {}
  applyOrcaHomeDirEnv(env, {
    rootDir: 'D:\\O',
    dataDir: 'D:\\O\\data',
    orcaHomeDir: 'D:\\O\\data\\orca-home'
  })
  expect(env.ORCA_HOME_DIR).toBe('D:\\O\\data\\orca-home')
})
```

- [ ] **Step 2:** `pnpm test src/main/orca-home/orca-home-dir.test.ts --maxWorkers=2` → FAIL.
- [ ] **Step 3:** Implementar `orca-home-dir.ts`. En `configureOrcaUserDataPathEnv`, junto a `process.env.ORCA_USER_DATA_PATH = userDataPath`, llamar `applyOrcaHomeDirEnv(process.env, getPortableLayout())`. Verificar con `rg -n "configureOrcaUserDataPathEnv" src/main` que se ejecuta antes de que arranquen el daemon, las terminales y los hooks; si no, mover la llamada a `ensureWindowsAppDataPath` (Task 2) y documentar el porqué en una línea.
- [ ] **Step 4:** Reemplazar los 21 llamadores listados. Luego `rg -n "join\((homedir\(\)|home|homePath|paths\.home|host\.homeDir), '\.orca'" src/main` solo debe devolver los archivos de "No tocar".
- [ ] **Step 5:** Mismo test → PASS; `pnpm test` de los `*.test.ts` vecinos de cada archivo modificado (`--maxWorkers=2`) → PASS.
- [ ] **Step 6:** `pnpm check:changed`. Commit `feat(portable): route ~/.orca through one overridable root`.

---

### Task 4: Updater apagado en modo portable

**Files:**

- Create: `src/main/updater/updatable-build.ts`
- Modify: cada guarda `app.isPackaged` del updater que decide chequear/descargar/avisar: `lifecycle/updater-setup.ts:173`, `lifecycle/updater-menu-checks.ts:22`, `lifecycle/updater-scheduling.ts:78`, `lifecycle/updater-remote-status.ts:20`, `lifecycle/updater-download-install.ts:174`, `nudges/updater-nudge.ts:8`, `releases/updater-build-selection.ts:93`, y el `isPackaged` que recibe `releases/updater-emergency-policy.ts:67`.
- Modify: el panel del renderer que muestra el estado de actualización (encontrarlo con `rg -l "checkForUpdates" src/renderer/src`), y el IPC existente que ya le pasa la versión de la app al renderer, para exponer `portable: boolean`.

**Interfaces:**

- Consumes: `isPortableMode()` (Task 1)
- Produces: `export function isUpdatableBuild(): boolean` → `app.isPackaged && !isPortableMode()`

- [ ] **Step 1:** Crear `updatable-build.ts` y sustituir en cada sitio listado `app.isPackaged` por `isUpdatableBuild()` (y `!app.isPackaged` por `!isUpdatableBuild()`). No tocar `agent-state-rules-live-update` ni `release-asset-policy-live-update`.
- [ ] **Step 2:** En el panel de actualizaciones, cuando `portable` es true, reemplazar el botón/estado de "buscar actualizaciones" por el texto `Versión portable — se actualiza recompilando`, con los tokens y primitivas de `docs/STYLEGUIDE.md` (texto secundario, sin color nuevo).
- [ ] **Step 3:** `pnpm tc:node && pnpm tc:web` → sin errores; `pnpm test src/main/updater --maxWorkers=2` → PASS (los tests existentes corren con `isPackaged` falso y sin flag: no deben cambiar).
- [ ] **Step 4:** `pnpm check:changed`. Commit `feat(portable): turn off app updates for portable builds`.

---

### Task 5: Sin registro ni PATH

**Files:**

- Modify: `src/main/startup/open-routing/orca-protocol-registration.ts:8-14` y su llamada en `src/main/index.ts:203-206`
- Modify: `src/main/cli/cli-installer.ts:33` (`getStatus`)

**Interfaces:**

- Consumes: `isPortableMode()` (Task 1)
- Produces: `registerOrcaProtocolClient(app, options: { platform; desktopLaunch; portable: boolean })` — devuelve `false` sin tocar el registro si `portable`.

- [ ] **Step 1:** Agregar `portable` a las opciones y al `if` inicial de `registerOrcaProtocolClient`; `index.ts` pasa `portable: isPortableMode()`. Si existe `orca-protocol-registration.test.ts`, actualizar los llamadores con `portable: false`.
- [ ] **Step 2:** Al inicio de `CliInstaller.getStatus()`, si `isPortableMode()`, devolver el mismo objeto `unsupported` que el caso `!defaultSpec`, con `unsupportedReason: 'launch_mode_unavailable'` y `detail: 'Portable Orca: the orca command works inside Orca terminals only.'`.
- [ ] **Step 3:** `rg -n "setAsDefaultProtocolClient|setLoginItemSettings|reg(\.exe)? add|\.install\(\)" src/main --glob '!*.test.ts'`. Cualquier otra escritura de registro o registro automático del CLI al arrancar: aplicar la misma guarda si es una línea; si no, anotarla para `PORTABLE.md` (Task 6).
- [ ] **Step 4:** `pnpm check:changed`. Commit `feat(portable): skip registry and PATH writes in portable mode`.

---

### Task 6: Build portable, `portable:update` y `PORTABLE.md`

**Files:**

- Create: `config/scripts/desktop-distribution/windows/build-win-portable.mjs`
- Create: `config/scripts/desktop-distribution/windows/portable-update.mjs`
- Modify: `package.json` (scripts)
- Create: `PORTABLE.md`

**Interfaces:**

- Produces: `pnpm build:win:portable`, `pnpm portable:update`.

- [ ] **Step 1:** `package.json`:
  - `"build:win:portable": "pnpm run build:release && node config/scripts/native-build/node-addons/ensure-native-runtime.mjs --runtime=electron && node config/scripts/desktop-distribution/windows/build-win-portable.mjs"`
  - `"portable:update": "node config/scripts/desktop-distribution/windows/portable-update.mjs"`
- [ ] **Step 2:** `build-win-portable.mjs`: sale con error si no es win32; corre `pnpm exec electron-builder --config config/electron-builder.config.cjs --win dir --publish never`; borra y recrea `dist/Orca-Portable/` copiando `dist/win-unpacked/`; escribe `dist/Orca-Portable/portable.flag` con la línea `Orca keeps its data in .\data next to Orca.exe while this file exists.`; genera `dist/Orca-Portable-<version de package.json>-win-x64.zip` con `tar.exe -a -c -f <zip> -C dist Orca-Portable` (tar viene con Windows 10+); imprime la ruta y el tamaño del zip.
- [ ] **Step 3:** `portable-update.mjs`: aborta si `git status --porcelain` no está vacío o la rama no es `main`; `git fetch upstream`; `git merge upstream/main --no-edit` (si falla: imprime "Hay conflictos: resuélvelos, haz commit y vuelve a correr pnpm portable:update" y sale con 1); `pnpm install --frozen-lockfile`; avisa (sin fallar) si `rg "join\(homedir\(\), '\.orca'" src/main` encuentra archivos fuera de la lista "No tocar" de Task 3, o si aparece un `setAsDefaultProtocolClient` nuevo; corre `pnpm build:win:portable`; termina imprimiendo `Listo. Sube los cambios con: git push origin main`. No hace push solo.
- [ ] **Step 4:** `PORTABLE.md` (en español): qué es; cómo compilar la primera vez (prerrequisitos que pida `build:release`, anotados al correrlo en el Step 5); cómo traer upstream (`pnpm portable:update`); cómo llevarlo a otra PC y actualizarla (extraer el zip encima, con Orca cerrado; `data\` se conserva); que se ejecute desde el disco local, nunca desde USB ni desde una carpeta sincronizada por Drive; limitaciones: hooks en `~/.claude`/`~/.codex`, copia del daemon en `%LOCALAPPDATA%\Orca\daemon-host-profiles\`, cada PC con su propio inicio de sesión, lo anotado en Task 5 Step 3; que los workflows de upstream quedan deshabilitados (no borrados) por la Action de Task 6b porque fallan sin los secretos de stablyai.
- [ ] **Step 5:** `pnpm build:win:portable` (foreground, `timeout 900` o más si hace falta) → existe `dist/Orca-Portable/Orca.exe`, `dist/Orca-Portable/portable.flag` y el zip.
- [ ] **Step 6:** `pnpm check:changed`. Commit `build(portable): local portable zip and upstream update scripts`.

---

### Task 6b: GitHub Action que publica el zip como Release

**Files:**

- Create: `.github/workflows/portable-win-release.yml`
- Modify: `PORTABLE.md` (sección "Descargar desde GitHub" y "Crear el token")

**Interfaces:**

- Consumes: `pnpm build:win:portable` (Task 6), zip en `dist/Orca-Portable-<version>-win-x64.zip`.
- Produces: Release `portable-<version>-<run_number>` en `edgar1821/orca` con el zip adjunto.

- [ ] **Step 1:** Workflow con `on: workflow_dispatch` e input `sync_upstream` (boolean, default `true`); `permissions: { contents: write, actions: write }`; `concurrency: portable-win-release`; un job en `windows-latest`.
- [ ] **Step 2:** Pasos, copiando de `.github/workflows/dev-channel-win-build.yml` el setup de pnpm/Node, toolchains nativas y caché de electron-builder (líneas ~180-230), sin los pasos de SignPath, tokens de stablyai ni `--publish always`:
  1. `actions/checkout` con `fetch-depth: 0` y `token: ${{ secrets.PORTABLE_PUSH_TOKEN }}`.
  2. Si `sync_upstream`: `git config user.name/email` con `github-actions[bot]`; `git remote add upstream https://github.com/stablyai/orca.git`; `git fetch upstream`; `git merge upstream/main --no-edit`. Si falla: `::error::` con "Conflictos con upstream: resuélvelos en tu PC con pnpm portable:update" y salir con 1.
  3. `pnpm install --frozen-lockfile`, luego `pnpm build:win:portable`.
  4. `gh release create "portable-$VERSION-${{ github.run_number }}" dist/Orca-Portable-*-win-x64.zip --title "Orca Portable $VERSION" --notes "Upstream: <sha de upstream/main>. Fork: <sha de HEAD>."` con `GH_TOKEN: ${{ github.token }}`.
  5. Si `sync_upstream`: `git push origin HEAD:main` (después del Release, así un build roto nunca llega a `main`).
  6. Deshabilitar cualquier otro workflow habilitado: `gh workflow list --json name,path,state` → `gh workflow disable` en cada uno con `state == active` y `path != .github/workflows/portable-win-release.yml`.
- [ ] **Step 3:** `PORTABLE.md`: cómo crear el PAT fine-grained (solo repo `edgar1821/orca`, permisos Contents: Read and write y Workflows: Read and write, expiración a elección) y guardarlo como secreto `PORTABLE_PUSH_TOKEN`; cómo lanzar la Action (Actions → Orca Portable → Run workflow); dónde bajar el zip (Releases); aviso de SmartScreen la primera vez ("Más información → Ejecutar de todas formas").
- [ ] **Step 4:** `pnpm check:changed`. Commit `ci(portable): build and publish the portable zip as a release`.
- [ ] **Step 5 (después de integrar a `main` en Task 7, con permiso de Edgar para hacer push):** lanzar la Action con `sync_upstream: false` y `gh run watch <id> --compact --exit-status` → existe el Release con el zip; descargarlo y repetir CA1 con ese zip.

---

### Task 7: Verificación de aceptación (sin commit de tests)

Usar el zip de Task 6 extraído en una carpeta temporal con espacios, p. ej. `%TEMP%\Orca Portable Test\`. Lanzar con `ORCA_BACKGROUND_LAUNCH=1` y validar la UI por capturas CDP (skill `$electron`), sin traer ventanas al frente.

- [ ] **CA1:** `Orca.exe` abre (captura CDP de la ventana principal).
- [ ] **CA2 / CA3c:** anotar antes y comparar después el `LastWriteTime` de `%APPDATA%\Orca` y `%USERPROFILE%\.orca`: no se crean ni cambian; `.\data\` y `.\data\orca-home\` existen.
- [ ] **CA4:** `reg query HKCU\Software\Classes /s /f orca` antes y después: sin entradas nuevas.
- [ ] **CA5:** dentro de una terminal de Orca, `orca --help` responde; en un `cmd` externo, `orca` no se reconoce (salvo que ya hubiera un Orca instalado en el PATH).
- [ ] **CA6:** el panel de actualizaciones muestra `Versión portable — se actualiza recompilando`; en el log de main no hay peticiones de chequeo de actualización.
- [ ] **CA3:** cerrar, mover la carpeta a otra ruta, abrir: misma configuración.
- [ ] **CA3b:** con Orca cerrado y el daemon vivo, extraer el mismo zip encima: sin errores de "archivo en uso"; abre con la misma configuración.
- [ ] Reportar cualquier escritura inesperada fuera de la carpeta en `PORTABLE.md` y hacer commit `docs(portable): record verified limitations` si hubo cambios.
- [ ] Integrar: skill superpowers:finishing-a-development-branch (merge de `feat/windows-portable` a `main` del fork).
