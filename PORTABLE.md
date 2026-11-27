# Orca Portable para Windows

Este fork (`edgar1821/orca`) arma Orca como una carpeta que se copia a cualquier PC con Windows y se
abre con doble clic en `Orca.exe`, sin instalador y sin permisos de administrador.

## Cómo funciona

Si existe `portable.flag` junto a `Orca.exe`, Orca:

- guarda todo su perfil en `.\data\` (en vez de `%APPDATA%\Orca`) y lo que normalmente va a
  `C:\Users\<tú>\.orca` en `.\data\orca-home\`;
- no busca, no descarga y no avisa de actualizaciones (Configuración → Acerca de muestra
  "Versión portable — se actualiza recompilando");
- no registra el protocolo `orca://` en Windows ni ofrece instalar el comando `orca` en el PATH.

El comando `orca` funciona dentro de las terminales de Orca. Sin `portable.flag`, el mismo programa se
comporta como el Orca normal.

## Descargar la versión portable desde GitHub

1. En GitHub: **Actions → Orca Portable → Run workflow**. Deja marcado "Traer los cambios de
   stablyai/orca" para incluir lo último de stablyai.
2. Cuando termine (30–60 min), baja `Orca-Portable-<versión>-win-x64.zip` desde **Releases**.
3. En la PC: con Orca cerrado, extrae el zip y copia el contenido de `Orca-Portable\` encima de tu
   carpeta de Orca (o en una carpeta nueva la primera vez). El zip nunca trae `data\`, así que esa PC
   conserva su configuración.
4. La primera vez Windows SmartScreen dice "Windows protegió tu PC" porque el `.exe` no está firmado:
   **Más información → Ejecutar de todas formas**.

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

## Fase 2 (pendiente)

Actualizador propio: Orca portable consulta los Releases de este fork, baja el zip en segundo plano y
ofrece "Actualizar y reiniciar"; solo reinicia cuando lo aceptas.
