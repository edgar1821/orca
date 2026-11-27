import { once } from 'node:events'
import { win32 } from 'node:path'
import {
  spawnDetachedWithoutInheritance,
  type DetachedChild
} from '@orca/process-host/isolated-detached-spawn'
import { windowsPowerShellPath } from '@orca/process-host/windows-system-binary'

export type PortableInstallPlan = {
  mainPid: number
  rootDir: string
  dataDir: string
  zipPath: string
  exePath: string
}

export const PORTABLE_INSTALL_ERROR_FILE = 'last-install-error.txt'

// PowerShell also ends single-quoted strings at U+2018–U+201B, so those double like ASCII '.
function literal(value: string): string {
  return `'${value.replace(/['‘’‚‛]/g, '$&$&')}'`
}

/**
 * One-line PowerShell (passed as -Command, never encoded) that swaps the app files after Orca quits.
 * robocopy runs without /MIR so nothing outside the zip, including data\, is ever removed.
 */
export function buildPortableInstallScript(plan: PortableInstallPlan): string {
  const updatesDir = win32.join(plan.dataDir, 'updates')
  const staging = win32.join(updatesDir, 'staging')
  const root = literal(plan.rootDir)
  const exe = literal(plan.exePath)
  const errorFile = literal(win32.join(updatesDir, PORTABLE_INSTALL_ERROR_FILE))
  const rootPrefix = literal(`${plan.rootDir}\\`)
  // data\ is never replaced, so tools running from it do not block the copy.
  const dataPrefix = literal(`${plan.dataDir}\\`)
  const body = [
    // Still running after 10 min means the quit was cancelled: leave everything as it is.
    `try { Wait-Process -Id ${plan.mainPid} -Timeout 600 -ErrorAction Stop } catch { if (Get-Process -Id ${plan.mainPid} -ErrorAction SilentlyContinue) { exit 0 } }`,
    // Chromium's crash reporter stays alive for the terminal daemon; it is safe to stop and restarts with Orca.
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith(${rootPrefix}, [System.StringComparison]::OrdinalIgnoreCase) -and $_.CommandLine -like '*--type=crashpad-handler*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    '$busy = @()',
    `for ($i = 0; $i -lt 60; $i++) { $busy = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith(${rootPrefix}, [System.StringComparison]::OrdinalIgnoreCase) -and -not $_.ExecutablePath.StartsWith(${dataPrefix}, [System.StringComparison]::OrdinalIgnoreCase) }); if ($busy.Count -eq 0) { break }; Start-Sleep -Seconds 2 }`,
    "if ($busy.Count -gt 0) { Fail ('Close these programs and try again: ' + (($busy | Select-Object -ExpandProperty Name -Unique) -join ', ')) }",
    `if (Test-Path -LiteralPath ${literal(staging)}) { Remove-Item -LiteralPath ${literal(staging)} -Recurse -Force }`,
    `New-Item -ItemType Directory -Path ${literal(staging)} -Force | Out-Null`,
    `& (Join-Path $env:SystemRoot 'System32\\tar.exe') -x -f ${literal(plan.zipPath)} -C ${literal(staging)}`,
    "if ($LASTEXITCODE -ne 0) { Fail 'Could not extract the update.' }",
    `robocopy ${literal(win32.join(staging, 'Orca-Portable'))} ${root} /E /R:3 /W:2 /NFL /NDL /NJH /NJS | Out-Null`,
    "if ($LASTEXITCODE -ge 8) { Fail ('Could not copy the update (robocopy ' + $LASTEXITCODE + ').') }",
    // The app is already replaced: cleanup failures (e.g. a file still being scanned) must not stop the relaunch.
    `Remove-Item -LiteralPath ${literal(staging)} -Recurse -Force -ErrorAction SilentlyContinue`,
    `Remove-Item -LiteralPath ${literal(plan.zipPath)} -Force -ErrorAction SilentlyContinue`,
    `Start-Process -FilePath ${exe}`
  ]
  return [
    "$ErrorActionPreference = 'Stop'",
    `function Fail($message) { Set-Content -LiteralPath ${errorFile} -Value $message -Encoding UTF8; Start-Process -FilePath ${exe}; exit 1 }`,
    `try { ${body.join('; ')} } catch { Fail $_.Exception.Message }`
  ].join('; ')
}

/** Resolves with the started PowerShell, which waits for this process to exit; kill it to disarm. */
export async function launchPortableInstall(plan: PortableInstallPlan): Promise<DetachedChild> {
  const child = spawnDetachedWithoutInheritance({
    program: windowsPowerShellPath(),
    args: [
      '-NoProfile',
      '-NonInteractive',
      '-WindowStyle',
      'Hidden',
      '-Command',
      buildPortableInstallScript(plan)
    ],
    cwd: plan.dataDir
  })
  child.unref()
  await once(child, 'spawn')
  return child
}
