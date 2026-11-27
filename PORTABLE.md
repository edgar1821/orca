# Orca Portable para Windows

Este fork (`edgar1821/orca`) arma Orca como una carpeta que se copia a cualquier PC con Windows y se
abre con doble clic en `Orca.exe`, sin instalador y sin permisos de administrador.

## Cómo funciona

Si existe `portable.flag` junto a `Orca.exe`, Orca:

- guarda todo su perfil en `.\data\` (en vez de `%APPDATA%\Orca`) y lo que normalmente va a
  `C:\Users\<tú>\.orca` en `.\data\orca-home\`;
- no usa las actualizaciones de stablyai: se actualiza solo desde los Releases de este fork (ver
  "Actualizaciones automáticas"). Una copia compilada en tu PC, sin `portable-build.json`, no se
  actualiza sola y Configuración → Acerca de muestra "Versión portable — se actualiza recompilando";
- no registra el protocolo `orca://` en Windows ni ofrece instalar el comando `orca` en el PATH.

El comando `orca` funciona dentro de las terminales de Orca. Sin `portable.flag`, el mismo programa se
comporta como el Orca normal.

## Actualizaciones automáticas

- **Los lunes a las 06:00 (hora de Perú)** la Action **Orca Portable** corre sola: trae lo que
  stablyai publicó en la semana, compila y publica **una** versión nueva. Si desde el último Release no
  cambió nada (ni stablyai ni tus commits), no publica nada.
- **Cada PC** con Orca abierto revisa los Releases de este fork al abrir (al minuto) y cada 6 horas.
  Si hay una versión nueva la descarga en segundo plano, comprueba su SHA-256 y muestra la tarjeta
  **"Actualización lista · Reiniciar"**. Nunca reinicia sola: solo cuando haces clic.
- Al reiniciar, Orca se cierra, un script reemplaza los archivos del programa (nunca `data\`) y la
  vuelve a abrir. Si algo de la carpeta sigue abierto (por ejemplo el comando `orca` en una terminal),
  no copia nada, vuelve a abrir la versión anterior y dice qué cerrar: ciérralo y pulsa reiniciar de
  nuevo.
- Un rebuild del mismo código (lanzar la Action a mano sin cambios) no se ofrece como actualización.
- Si "Actualizaciones automáticas" está apagado en Configuración, la tarjeta ofrece "Descargar" en vez
  de bajarla sola. Configuración → Acerca de muestra "Versión portable portable-<versión>-<build>".

## Descargar la versión portable desde GitHub

1. En GitHub: **Actions → Orca Portable → Run workflow** (para no esperar al lunes). Deja marcado "Traer los cambios de
   stablyai/orca" para incluir lo último de stablyai.
2. Cuando termine (10–60 min), la versión nueva aparece en **Releases** como
   `Orca-Portable-<versión>-win-x64.zip`. Ojo: el "Source code (zip)" de esa página es el código
   fuente, no la aplicación.
3. En cada PC, instálala o actualízala con el comando de abajo.

### Instalar o actualizar en una PC (recomendado)

Con Orca cerrado, pega esto en PowerShell. No necesita `gh`, git ni permisos de administrador:

```powershell
$destino = 'C:\'   # se crea C:\Orca-Portable
$r = Invoke-RestMethod https://api.github.com/repos/edgar1821/orca/releases/latest
$url = ($r.assets | Where-Object name -like 'Orca-Portable-*-win-x64.zip').browser_download_url
curl.exe -L --fail -o "$env:TEMP\orca-portable.zip" $url
tar.exe -x -f "$env:TEMP\orca-portable.zip" -C $destino
Remove-Item "$env:TEMP\orca-portable.zip"
Write-Host "Listo: $($r.tag_name) en $destino`Orca-Portable"
```

- Baja la última versión de los Releases y la extrae en `C:\Orca-Portable`. Después abre
  `C:\Orca-Portable\Orca.exe`.
- Para actualizar, vuelve a correrlo: reemplaza el programa y no toca `data\`, así que esa PC
  conserva su configuración.
- `curl.exe` y `tar.exe` vienen con Windows 10 y 11 y no marcan los archivos como "descargados de
  internet", así que **no aparece el aviso azul de SmartScreen**.
- Si la PC no deja crear carpetas en `C:\`, usa `$destino = $env:LOCALAPPDATA`, siempre que tu usuario
  de Windows no tenga espacios ni acentos (ver "Dónde ejecutarla").

### Si lo bajas con el navegador

El navegador marca el zip como "descargado de internet" y al abrir `Orca.exe` Windows SmartScreen dice
"Windows protegió su PC", porque el `.exe` no está firmado. Para evitarlo, antes de extraer: clic
derecho en el zip → **Propiedades** → pestaña **General** → marca **Desbloquear** → **Aceptar**. Si ya
lo extrajiste, en PowerShell: `Get-ChildItem "C:\Orca-Portable" -Recurse | Unblock-File`. O, una sola
vez por versión: **Más información → Ejecutar de todas formas**.

En PCs administradas por una empresa con listas blancas de aplicaciones (AppLocker, WDAC, Smart App
Control), ningún exe sin aprobar puede ejecutarse: hay que pedirle a TI que lo autorice.

Si stablyai cambió algo que choca con los cambios de este fork, la Action falla con "Conflictos con
stablyai" y `main` no se toca: resuélvelo en tu PC con `pnpm portable:update`.

### Crear el token (una sola vez)

La Action necesita subir el merge a `main`, y GitHub no deja que su token automático suba cambios en
`.github/workflows/`. Por eso usa un token tuyo:

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens →
   Generate new token**.
2. Repository access: **Only select repositories → edgar1821/orca**.
3. Permissions → Repository: **Contents: Read and write** y **Workflows: Read and write**.
4. Copia el token. En el repo: **Settings → Secrets and variables → Actions → New repository secret**,
   nombre `PORTABLE_PUSH_TOKEN`.

Cuando el token venza, crea otro y reemplaza el secreto.

La Action deja deshabilitados (no borrados) los demás workflows del repo: son de stablyai y fallan sin
sus secretos (firma de código, publicación de releases, tiendas móviles, etc.).

## Compilar en tu PC

Requisitos (una vez): Node 24, `corepack enable` (para pnpm), Python 3 real (no un shim `.bat` de
pyenv), Visual Studio con la carga de trabajo **Desarrollo para el escritorio con C++** y Rust
(`rustup`). Luego:

```powershell
pnpm install --frozen-lockfile
pnpm build:win:portable
```

Resultado: `dist\Orca-Portable\` (lista para usar) y `dist\Orca-Portable-<versión>-win-x64.zip`.

Para traer stablyai y recompilar en un paso (en `main`, sin cambios pendientes):

```powershell
pnpm portable:update
git push origin main
```

`portable:update` avisa si stablyai agregó código que guarda datos en `~/.orca` sin pasar por
`orcaHomeDir()` o que registra un protocolo nuevo, para que lo adaptes.

## Dónde ejecutarla

Siempre desde el disco local de la PC. La USB o Google Drive sirven para llevar el zip, no para correr
Orca desde ahí: Orca mantiene bases SQLite abiertas, y sacar la USB o que Drive sincronice mientras
están abiertas puede dañarlas.

**La ruta de la carpeta debe ser simple**: solo letras sin acento, números, `-`, `_` y `.`, sin espacios
(por ejemplo `C:\Orca` o `D:\Herramientas\Orca-Portable`). Con espacios o acentos (`Mis Programas`,
`Édgar`), algunos hooks de agentes (la barra de estado de Claude Code, el estado de los agentes)
buscan sus scripts en `%USERPROFILE%\.orca` y dejan de funcionar en silencio.

Cada PC tiene su propio perfil: las sesiones y contraseñas guardadas quedan cifradas para el usuario de
Windows de esa PC, así que en cada PC se inicia sesión una vez.

## Lo que todavía se escribe fuera de la carpeta

- **Hooks de agentes**: Orca agrega sus hooks a la configuración de Claude Code, Codex y otros agentes
  (`~/.claude`, `~/.codex`, …). Con una ruta simple, esos hooks apuntan a scripts dentro de
  `.\data\orca-home\`.
- **Daemon de terminales**: para que las terminales sigan vivas al cerrar Orca, una copia del runtime
  queda en `%LOCALAPPDATA%\Orca\daemon-host-profiles\`. Es lo que permite pegar una versión nueva
  encima de la carpeta sin el error de "archivo en uso".
- **Archivos temporales** del sistema (`%TEMP%`).

## Detalles conocidos del actualizador

- Cada 6 horas Orca vuelve a revisar aunque ya tenga una versión descargada: la tarjeta desaparece unos
  segundos mientras comprueba el zip y vuelve a aparecer.
- El enlace "notas de la versión" de la tarjeta apunta a stablyai y da error 404; las notas están en
  los Releases de este fork.
- "Buscar actualizaciones" con el repo sin ningún Release muestra un error en vez de "al día".
- Un Release publicado sin `portable-build.json` se ofrecería en cada arranque: publica solo con la
  Action **Orca Portable**.
