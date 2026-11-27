# Diseño — Orca Portable para Windows

Fecha: 2026-11-27 · Repo: `edgar1821/orca` (fork de `stablyai/orca`, MIT)

## 1. Intención

Edgar quiere usar Orca en varias PCs con Windows sin instalarlo: una carpeta con `Orca.exe` que se
lleva en USB, disco externo o Google Drive (como zip), se copia al disco de cada PC, se abre con
doble clic desde ahí y guarda todo dentro de su propia carpeta. La USB/Drive es solo transporte:
Orca nunca se ejecuta desde un medio externo.

**Cada PC tiene su propio perfil** (Caso A). Al llevar una versión nueva, se pega el programa
encima de la carpeta existente y `.\data\` de esa PC se conserva. El perfil no viaja entre PCs, así
que el cifrado DPAPI de `safeStorage` (atado a usuario + PC) y el MachineGuid del lock de perfil no
son un problema: no se tocan.

Ejecutar desde código fuente con el Node del sistema se descartó: Orca es Electron (necesita su
propio Chromium + Node), y desde fuente cada PC necesitaría `pnpm install`, varios GB de
`node_modules` y Build Tools para los módulos nativos. El exe empaquetado trae su runtime y no
interfiere con el Node instalado. Quiere seguir recibiendo las mejoras de `stablyai/orca`, pero
controladas por él: él decide cuándo traerlas, compila en su PC y copia el resultado. No quiere que
la app le muestre avisos de actualización de stablyai.

Dos flujos:

```
stablyai/orca ──merge──▶ edgar1821/orca (main) ──build en su PC──▶ Orca-Portable.zip ──▶ USB / Drive / HDD
Edgar (cambios propios) ──push──▶ edgar1821/orca (main) ──(próximo build los incluye)
```

## 2. Objetivos

- **O1** — Un script en su PC produce la carpeta `Orca-Portable/` (contenido de `win-unpacked` +
  `portable.flag`) y un `Orca-Portable-<version>-win-x64.zip`.
- **O2** — Con `portable.flag` junto a `Orca.exe`, todo el `userData` vive en `.\data\` (relativo a
  `Orca.exe`). Nada en `%APPDATA%\Orca`.
- **O2b** — En modo portable, lo que hoy va a `homedir()/.orca` (credenciales Linear/Jira/Bitbucket/
  Google, API keys, keybindings, bots, agent-hooks, etc.) va a `.\data\home-orca\` (nombre a elección
  del builder) mediante **un único punto de override** de la raíz `.orca`, no tocando cada store.
  Así un Orca instalado en la misma PC y el portable no comparten nada.
- **O2c** — Actualizar en una PC = extraer el zip nuevo encima de la carpeta. El zip nunca trae
  `data\`, así que el perfil de esa PC sobrevive.
- **O3** — En modo portable el auto-update **de la app** está apagado: sin chequeos, descargas ni
  avisos (electron-updater, feed de prerelease, update nudges). Los feeds de datos
  (`agent-state-rules-live-update`, `release-asset-policy-live-update`) siguen activos. En la
  pantalla de actualización/About se lee "Versión portable — se actualiza recompilando".
- **O3b** — El daemon de terminales se mantiene como hoy (sobrevive al cierre de la app y se
  relocaliza a `%LOCALAPPDATA%\Orca\daemon-host-profiles\`). Esa relocalización es lo que permite
  sobrescribir la carpeta con la versión nueva sin "archivo en uso". Se documenta como escritura
  fuera de la carpeta.
- **O4** — En modo portable no se escribe en el registro de Windows (protocolo `orca://`, "Abrir con")
  ni en el PATH del usuario/sistema.
- **O8** — Una GitHub Action manual (`workflow_dispatch`) en `edgar1821/orca`, en `windows-latest`:
  opcionalmente trae `upstream/main` (merge), compila el zip portable, lo publica como **GitHub
  Release** del fork y, solo si todo salió bien, sube el merge a `main`. Si hay conflictos, falla sin
  tocar `main`. Usa un PAT propio (`PORTABLE_PUSH_TOKEN`, Contents + Workflows write) porque
  `GITHUB_TOKEN` no puede subir cambios en `.github/workflows/`. Ningún secreto de stablyai es
  necesario; el `.exe` va sin firmar (SmartScreen avisa la primera vez). Al final desactiva cualquier
  otro workflow habilitado del fork (los de upstream fallan sin sus secretos), sin borrar archivos.
- **O5** — El CLI `orca` funciona dentro de las terminales de Orca (PATH inyectado solo en el `env`
  de los procesos hijos).
- **O6** — Mover la carpeta a otra ruta dentro de la misma PC mantiene la configuración.
- **O7** — Un script `pnpm portable:update` hace: `git fetch upstream` → `git merge upstream/main`
  en `main` → `pnpm install` → build portable. Si el merge tiene conflictos, se detiene y lo dice.

## 3. No-objetivos (v1)

- macOS / Linux.
- Un solo `.exe` autoextraíble (target `portable` de electron-builder): descomprime cientos de MB en
  `%TEMP%` en cada arranque y cambia las rutas de los binarios auxiliares (`bin\orca.exe`,
  `bin\orca-agent-hook.exe`, agent-browser) en cada ejecución.
- Auto-actualización desde `edgar1821/orca`: **fase 2 acordada**, con diseño propio cuando v1 funcione.
  Comportamiento elegido: consultar solo los Releases del fork, bajar el zip en segundo plano, avisar
  "Nueva versión portable lista · [Actualizar y reiniciar]" y reiniciar solo con el clic de Edgar (un
  script espera a que Orca salga, extrae encima sin tocar `.\data\` y relanza).
- Quitar código de otras plataformas o features: el fork conserva todo; solo se agrega el modo portable.
- Firma de código (SignPath).
- Hooks que Orca instala en la config de los agentes (`~/.claude/`, `~/.codex/`, etc.): se documentan
  como limitación conocida, no se tocan (son configuración de otras herramientas).
- Que el perfil viaje entre PCs (cada PC tiene el suyo).
- App móvil, modo VPS/serve.

## 4. Anti-objetivos (fallaría aunque "funcione")

- Que el build normal (NSIS, sin `portable.flag`) cambie de comportamiento.
- Que los cambios estén repartidos por todo el código: cada merge de upstream se volvería una pelea
  de conflictos. Todo debe pasar por un módulo pequeño y unos pocos puntos de enganche.
- Que la app portable lea o escriba la instalación normal de Orca en `%APPDATA%\Orca` de esa PC
  (mezclaría perfiles).

## 5. Restricciones

- Respetar `AGENTS.md`: gate `pnpm check:changed`, nada de nombres vagos (`utils`, `helpers`),
  comentarios mínimos, tests solo para lógica donde una regresión silenciosa es cara (aquí: la
  resolución de rutas portables cuenta como "cross-platform paths").
- Sin permisos de administrador.
- Orca se ejecuta siempre desde el disco local de la PC, nunca desde USB ni desde una carpeta que
  Google Drive esté sincronizando (SQLite abierto + sincronización = corrupción). Se documenta en
  `PORTABLE.md`.

## 6. Enfoques considerados

| Enfoque                              | Qué es                                       | Pros                                                            | Contras                                                                             |
| ------------------------------------ | -------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **A. Carpeta + zip** (elegido)       | `win-unpacked` + `portable.flag`, comprimido | Arranque rápido; rutas de binarios estables; datos en `.\data\` | Se lleva una carpeta, no un archivo                                                 |
| B. `.exe` único autoextraíble        | target `portable` de electron-builder        | Un solo archivo                                                 | Lento al abrir; rutas cambian por arranque (rompe CLI y hooks); escribe en `%TEMP%` |
| C. Instalador NSIS en carpeta custom | El build actual                              | Cero cambios                                                    | Escribe en registro/PATH; no es portable                                            |

Edgar describió el resultado ("un ejecutable que porto en USB/Drive/HDD"); la elección de A es de
Claude por las razones de la tabla.

Ramas: los cambios de Edgar viven en `main` de su fork; upstream entra con `git merge upstream/main`
(no rebase) para no forzar push y resolver cada conflicto una sola vez. Decisión de Claude.

## 7. Cómo funciona hoy (puntos que toca el cambio)

- `config/electron-builder.config.cjs:632` — `win:` sin `target` → solo NSIS. `publish:` (línea 875)
  apunta a `owner: 'stablyai'`.
- `src/main/startup/main-process-preflight.ts:128` — `ensureWindowsAppDataPath(app)` es lo primero
  que fija `userData`, antes del lock de instancia y la recuperación de perfil.
- `src/main/startup/windows-startup/windows-app-data-path.ts` — si viene `--user-data-dir` no toca
  `userData`; si no, lo fija a `%APPDATA%\<name>`. También lo llaman
  `startup/uninstall/agent-hooks-uninstall-preflight.ts` y `wsl-holder-uninstall-preflight.ts`.
- `src/main/startup/cli-launch/cli-launch-redirect.ts:116` — el CLI lee la identidad del perfil de
  `ORCA_USER_DATA_PATH`, no de `--user-data-dir`.
- `src/main/startup/open-routing/orca-protocol-registration.ts` — `setAsDefaultProtocolClient('orca')`.
- `src/main/windows/windows-native-registry.ts`, `src/main/startup/shell-environment/windows-shell-path-ownership.ts`
  — solo **leen** registro/PATH. La única escritura de registro al arrancar es el protocolo `orca://`;
  el PATH solo se escribe si el usuario ejecuta la acción "instalar CLI".
- O5 ya existe: `prependOrcaCliDirToChildPath` antepone `resources\bin` al PATH de los hijos en
  win32, y `configure-process.ts:254` ya exporta `ORCA_USER_DATA_PATH`.
- `daemon-host-relocation.ts` — el daemon de terminales copia el runtime de Electron a
  `%LOCALAPPDATA%\Orca\daemon-host-profiles\<hash de userData>` y sobrevive al cierre de la app.
- Muchas stores viven en `homedir()/.orca` (credenciales Linear/Jira/Bitbucket/Google, API keys,
  keybindings, bots, agent-hooks), fuera de `userData`.
- En Windows, `safeStorage` cifra con DPAPI (atado a usuario + PC) y el lock de perfil guarda el
  MachineGuid (`profile-state-access-identity.ts`).
- Además del updater, la app descarga datos de releases de stablyai (`agent-state-rules-live-update.ts`,
  `release-asset-policy-live-update.ts`, feed de prerelease, "update nudges").
- `src/main/updater/updater-service.ts` — servicio de auto-update (electron-updater).
- `config/nsis/*.nsh` — PATH y "Abrir con" del instalador (no aplica al portable: no hay instalador).

## 8. Diseño

1. **Módulo `src/main/portable/portable-mode.ts`**: `isPortableMode()` (Windows + empaquetado +
   existe `portable.flag` en `dirname(process.execPath)`) y `portableDataDir()`
   (`<dir de Orca.exe>\data`). Calculado una vez y cacheado. Es la única fuente de verdad.
2. **userData**: en `ensureWindowsAppDataPath`, si `isPortableMode()`, fijar `userData` a
   `portableDataDir()` (crearlo si no existe) y exportar `ORCA_USER_DATA_PATH` al `process.env` para
   que los hijos (CLI, daemon, terminales) hereden el mismo perfil.
3. **Updater**: `updater-service` no arranca en modo portable; el estado que ve la UI es
   "portable/deshabilitado" con el texto de O3.
   3b. **Raíz `.orca`**: localizar cómo se resuelve hoy `homedir()/.orca` y centralizarlo (o reutilizar
   un resolver existente) para que en modo portable apunte dentro de `.\data\`. Los procesos hijos
   (CLI, daemon, hooks de agentes) deben resolver la misma raíz (p. ej. vía variable de entorno
   heredada). Si algún consumidor no se puede redirigir sin tocar mucho código, se documenta.
4. **Registro y PATH**: guarda `if (isPortableMode()) return` en `orca-protocol-registration.ts`
   (única escritura de registro al arrancar) y ocultar/deshabilitar la acción "instalar CLI en PATH"
   en modo portable. El PATH de los hijos ya incluye `resources\bin` (`prependOrcaCliDirToChildPath`).
5. **Build**: `scripts/build-win-portable.*` corre el build de Windows con target `dir` (sin NSIS),
   copia `win-unpacked` a `dist/Orca-Portable/`, agrega `portable.flag` y genera el zip.
   `package.json`: `build:win:portable` y `portable:update`.
6. **Docs**: `PORTABLE.md` — uso, cómo traer upstream, limitaciones (hooks en `~/.claude` y
   `~/.orca`, Drive solo como transporte, rutas absolutas de repos, cualquier otra escritura fuera de
   la carpeta que se descubra).

## 9. Criterios de aceptación

- **CA1** — PC Windows 11 sin admin: descomprimir → doble clic en `Orca.exe` → abre.
- **CA2** — Tras usarla, `%APPDATA%\Orca` no se creó (o no cambió si ya existía una instalación) y
  `.\data\` existe.
- **CA3** — Mover la carpeta a otra ruta en la misma PC → abre con la misma configuración.
- **CA3b** — Extraer un zip más nuevo encima de la carpeta (con Orca cerrado y el daemon vivo) →
  abre con la misma configuración, sin errores de "archivo en uso".
- **CA3c** — Tras usarla e iniciar sesión en una integración, `C:\Users\<user>\.orca` no se creó (o
  no cambió si ya existía) y los datos están bajo `.\data\`.
- **CA4** — `reg query HKCU\Software\Classes /s /f orca` no muestra entradas nuevas.
- **CA5** — `orca --help` funciona en una terminal de Orca y no en un `cmd` externo.
- **CA6** — Nunca aparece aviso de actualización.
- **CA7** — `pnpm check:changed` pasa; hay un test para la resolución de `isPortableMode` /
  `portableDataDir` (rutas Windows, flag presente/ausente).

## 10. Lo que queda al builder

- Cómo saltarse NSIS en el build portable (target `dir` vs. `--win dir` en CLI) y cómo comprimir
  (PowerShell `Compress-Archive`, 7-Zip, o librería Node).
- Dónde exactamente engancha cada guarda de registro/PATH y cómo se inyecta PATH a los PTY,
  reutilizando el código existente.
- Si hay otros procesos (daemon `orcad`, sidecars) que resuelven `userData` por su cuenta y necesitan
  la misma ruta: encontrarlos y alinearlos, o documentarlos en `PORTABLE.md`.
- Cómo se muestra el estado "portable" en la UI del updater, siguiendo `docs/STYLEGUIDE.md`.
