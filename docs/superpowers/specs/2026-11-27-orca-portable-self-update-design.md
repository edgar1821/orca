# Diseño — Orca Portable: actualización desde los Releases del fork (fase 2)

Fecha: 2026-11-27 · Repo: `edgar1821/orca` · Fase 1: `2026-11-27-orca-portable-windows-design.md`

## 1. Intención

Edgar usa Orca portable en varias PCs y quiere actualizarlas sin ir una por una a pegar el comando de
PowerShell. Además no quiere el ritmo de stablyai (2–3 versiones por día): quiere **como mucho una
actualización por semana**. Cada PC debe enterarse sola de la versión nueva, bajarla en segundo plano y
avisar; solo se reinicia cuando él hace clic.

```
Lunes 06:00 (Perú) ─▶ Action en edgar1821/orca: ¿stablyai cambió algo esta semana?
                        no ─▶ termina sin publicar
                        sí ─▶ merge + build + Release portable-<ver>-<n> (con portable-build.json)
Cada PC con Orca abierto ─▶ revisa Releases de su repo al abrir y cada 6 h
                        ─▶ build nuevo: descarga a .\data\updates\, verifica SHA-256
                        ─▶ tarjeta "Actualización lista · Reiniciar"
                        ─▶ clic: Orca se cierra, script reemplaza el programa (no .\data\), reabre
```

## 2. Objetivos

- **O1 — Ritmo semanal.** La Action `Orca Portable` corre sola los lunes a las 11:00 UTC
  (06:00 Perú, `cron: '0 11 * * 1'`). En ejecuciones programadas siempre trae `upstream/main`; después
  del merge, si `HEAD` es el mismo commit que el último Release portable (su `target_commitish`/tag),
  termina con éxito **sin** compilar ni publicar. Así sí se publican los commits propios de Edgar en
  una semana sin cambios de stablyai, y un Release que falló se reintenta el lunes siguiente.
  El botón manual sigue igual (con su casilla de sincronizar) y compila siempre; una ejecución manual
  llega a las PCs enseguida (el límite semanal lo pone el calendario, no las PCs). _(Decisión de Claude.)_
- **O2 — Identidad del build.** La Action escribe `portable-build.json` junto a `Orca.exe`:
  `{ "repository": "edgar1821/orca", "tag": "portable-1.4.214-7", "build": 7, "commit": "<sha>" }`
  (`build` = `github.run_number`, `repository` = `github.repository`). Va dentro del zip.
- **O3 — Detección.** Orca portable con `portable-build.json` consulta
  `https://api.github.com/repos/<repository>/releases/latest` ~1 min después de abrir y cada 6 h
  (y al usar "Buscar actualizaciones" en el menú, la bandeja o Configuración). Hay versión nueva si el
  `build` del tag del Release (`portable-<ver>-<n>` → `n`) es mayor que el propio, **el commit del
  Release es distinto del propio** (un rebuild manual del mismo código no se ofrece) y el Release tiene
  un asset `Orca-Portable-*-win-x64.zip`. _(Decisión de Claude.)_
- **O4 — Descarga.** Automática en segundo plano a `.\data\updates\<tag>.zip`, con progreso, si el
  ajuste existente "Actualizaciones automáticas" está activo; si está apagado, la tarjeta ofrece
  "Descargar" (estado `available` normal). El ajuste "retraso de actualizaciones (días)" y el selector
  oculto de canal/build no aplican al portable y se ocultan en Configuración. _(Decisión de Claude.)_ Antes de
  ofrecerla, verifica el SHA-256 contra el `digest` (`sha256:<hex>`) que la API de GitHub da para el
  asset; si no coincide, se borra y se reporta error.
- **O5 — Aviso.** Reusa la tarjeta y los estados de actualización que Orca ya tiene (`UpdateStatus`:
  `checking` / `available` / `downloading` / `downloaded` / `error` / `not-available`) por el mismo canal
  `updater:status`. La versión que se muestra es el tag (`portable-1.4.214-7`).
- **O6 — Instalación con clic.** "Reiniciar para actualizar" lanza un script de PowerShell separado
  (`detached`) y cierra Orca. Solo un clic en esa PC lo dispara: las solicitudes remotas (móvil u otro
  dispositivo emparejado) siguen viendo "no soportado" como en la fase 1. _(Decisión de Claude.)_
  El script: espera a que termine el proceso principal; luego espera hasta 2 min a que no quede ningún
  proceso cuyo ejecutable esté dentro de la carpeta de Orca (p. ej. `resources\bin\orca.exe` o
  agent-browser corriendo en una terminal del daemon). Si siguen vivos, **no copia nada**: escribe el
  error de O7 nombrando esos procesos ("ciérralos y vuelve a intentar") y reabre la versión vieja. No
  mata procesos (las terminales deben sobrevivir) y no hace copias parciales; `robocopy` usa
  reintentos finitos (`/R:3 /W:2`). _(Decisión de Claude.)_ Después extrae el zip con
  `tar.exe` en `.\data\updates\staging\`; copia `staging\Orca-Portable\*` sobre la carpeta de Orca con
  `robocopy /E` (sin `/MIR`: nunca borra nada, y el zip no trae `data\`); borra `staging` y el zip;
  vuelve a abrir `Orca.exe`. Funciona aunque la carpeta se llame distinto (`C:\Orca`,
  `C:\Orca-Portable`). `tar.exe`/`robocopy` no ponen la marca de internet → sin SmartScreen.
- **O7 — Fallo de instalación.** Si `tar` o `robocopy` fallan (código de robocopy ≥ 8), el script
  escribe `.\data\updates\last-install-error.txt` y reabre Orca igual (la versión vieja, o mezcla si
  robocopy copió a medias — ver §5). Al abrir, Orca muestra ese error en la tarjeta y lo borra.
- **O8 — Configuración.** En modo portable con `portable-build.json`, Configuración → Acerca de muestra
  el botón normal "Buscar actualizaciones" y el tag instalado; desaparece "Versión portable — se
  actualiza recompilando". Un portable compilado en la PC (sin `portable-build.json`) mantiene el texto
  y el updater apagado como en la fase 1.

## 3. No-objetivos

- Rollback automático si la versión nueva no arranca (se resuelve bajando un zip anterior a mano).
- Actualizaciones diferenciales, canales (beta/estable), elegir versión.
- Firma de código.
- Avisar en PCs con Orca cerrado (se entera al abrir).
- Cambiar el comportamiento del Orca no portable o del updater de stablyai.

## 4. Anti-objetivos

- Que una actualización borre o pise algo de `.\data\` (perfil de esa PC).
- Que Orca se reinicie sin el clic de Edgar.
- Avisos repetidos de la misma versión, o una "versión nueva" idéntica a la instalada.
- Tocar muchos archivos del updater de stablyai (cada merge semanal se volvería conflictivo): el
  enganche debe ser la fachada `src/main/updater/updater-service.ts` y poco más.

## 5. Restricciones y riesgos conocidos

- `package.json` dice `1.4.214` en stablyai y en el fork aunque los Releases de stablyai van en
  `1.4.280`: el número de versión no sirve para comparar; se usa el `build` (O2).
- La API de GitHub sin token permite 60 consultas/hora por IP: 4 por día por PC sobra. Errores de red o
  de límite → silencio y reintento en el siguiente ciclo (solo se muestra error si la consulta la pidió
  el usuario).
- GitHub desactiva los workflows programados de repos públicos sin actividad en 60 días. Los merges
  semanales cuentan como actividad; si stablyai se quedara quieto 2 meses habría que reactivarlo.
- `robocopy` no es atómico: un corte a mitad deja una mezcla de archivos viejos y nuevos. Mitigación
  v1: O7 + volver a correr la actualización o el comando de `PORTABLE.md`.
- El daemon de terminales vive fuera de la carpeta (fase 1), así que no bloquea el reemplazo.
- `AGENTS.md`: tests solo para lógica cara si falla en silencio; nombres concretos; los ratchets de
  fs síncrono en main aplican (usar `node:fs/promises`).

## 6. Enfoques considerados

| Enfoque                                                | Qué es                                                                                                                                                    | Pros                                                                                | Contras                                                                                    |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **A. Updater portable detrás de la fachada** (elegido) | Un módulo `src/main/portable/` implementa revisar/descargar/instalar y `updater-service.ts` le delega cuando la app es portable con `portable-build.json` | Reusa tarjeta, menú, bandeja, IPC y textos existentes; 1 archivo de stablyai tocado | Hay que imitar bien los estados que espera la UI                                           |
| B. UI propia para el portable                          | Tarjeta e IPC nuevos                                                                                                                                      | Independiente del updater                                                           | Duplica UI y textos; más superficie en cada merge                                          |
| C. Script externo al abrir                             | Un lanzador revisa y actualiza antes de abrir Orca                                                                                                        | Nada dentro de la app                                                               | No hay aviso dentro de Orca ni "reiniciar con clic"; Edgar abre Orca y espera una descarga |

Edgar describió el resultado; la elección de A es de Claude (reusar antes que reimplementar).

## 7. Cómo funciona hoy (puntos que toca)

- `src/main/updater/updater-service.ts` — fachada de funciones (`getUpdateStatus`, `checkForUpdates`,
  `checkForUpdatesFromMenu`, `downloadUpdate`, `quitAndInstall`, `dismissAvailableUpdate`,
  `dismissNudge`, `setupAutoUpdater`, `isQuittingForUpdate`, …) que usan IPC, menú, bandeja y quit.
- `src/main/updater/lifecycle/updater-status.ts:115` — `sendStatus` y `sendToMainWindow('updater:status')`.
- `src/main/updater/updatable-build.ts` (fase 1) — `isUpdatableBuild()` deja electron-updater apagado
  en portable; no cambia.
- `src/main/portable/portable-mode.ts` (fase 1) — `getPortableLayout()` con `rootDir` / `dataDir`.
- `GeneralUpdateSettingsSection.tsx` + IPC `updater:isPortable` (fase 1) — texto portable.
- `.github/workflows/portable-win-release.yml` y `config/scripts/desktop-distribution/windows/build-win-portable.mjs`.
- HTTP en main: existe un cliente compartido (`getMainHttpClient()`), respeta proxy.

## 8. Diseño

1. **Workflow:** `schedule` semanal; para `schedule`, sincronizar siempre y saltar si
   `git merge-base --is-ancestor upstream/main HEAD`; después del build y antes de comprimir, escribir
   `portable-build.json` (el script de build lo acepta por variables de entorno o argumento; sin ellas no
   lo escribe → build local sin auto-update).
2. **`src/main/portable/`**: manifiesto del build (leer y validar `portable-build.json`), lógica pura de
   releases (parsear tag → build, elegir asset, comparar, parsear `digest`), descarga + verificación,
   generación y lanzamiento del script de instalación, y el servicio que mantiene el `UpdateStatus` y
   el temporizador de 6 h.
3. **Fachada:** `updater-service.ts` delega en el servicio portable cuando `isPortableMode()` y hay
   manifiesto; el resto del updater no se toca.
4. **Renderer:** O8 (botón normal + tag) y ningún componente nuevo.
5. **Docs:** `PORTABLE.md` (ritmo semanal, cómo funciona el aviso, qué hacer si falla).

## 9. Criterios de aceptación

- **CA1** — Con el portable `build n` abierto y un Release `build n+1` publicado: en ≤ 1 min aparece la
  descarga y luego "lista para reiniciar"; nada se reinicia solo.
- **CA2** — Clic en reiniciar: Orca se cierra, se reemplaza, se reabre con `build n+1`; `.\data\`
  intacto (mismo perfil); `Orca.exe` sin marca de internet; carpeta con nombre distinto de
  `Orca-Portable` también funciona.
- **CA3** — Zip con SHA-256 que no coincide → error, no se ofrece reiniciar, el zip se borra.
- **CA4** — Sin conexión → sin errores visibles en revisiones automáticas.
- **CA5** — Ejecución programada sin cambios de stablyai → la Action termina en verde sin Release.
- **CA6** — Portable sin `portable-build.json` → igual que fase 1 (sin consultas a GitHub).
- **CA7** — Orca no portable → comportamiento de stablyai sin cambios.

## 10. Lo que queda al builder

- Forma exacta del servicio (clase o funciones) y cómo reusar `sendToMainWindow`/el canal de estado sin
  duplicar la lógica de `updater-status.ts`.
- Cómo descargar con progreso usando el cliente HTTP existente.
- Texto exacto del script PowerShell (respetando O6/O7) y cómo se lanza detached sin ventana.
- Qué pruebas valen según `AGENTS.md` (candidatas: parseo de tag/digest y comparación; que el script
  nunca use `/MIR` ni toque `data\`).
