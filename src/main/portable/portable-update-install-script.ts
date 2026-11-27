import { once } from 'node:events'
import { win32 } from 'node:path'
import { spawnDetachedWithoutInheritance } from '@orca/process-host/isolated-detached-spawn'
import { windowsPowerShellPath } from '@orca/process-host/windows-system-binary'

export type PortableInstallPlan = {
  mainPid: number
  rootDir: string
  dataDir: string
  zipPath: string
  exePath: string
}

export const PORTABLE_INSTALL_ERROR_FILE = 'last-install-error.txt'

function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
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
  const statements = [
    "$ErrorActionPreference = 'Stop'",
    `function Fail($message) { Set-Content -LiteralPath ${errorFile} -Value $message -Encoding UTF8; Start-Process -FilePath ${exe}; exit 1 }`,
    // Still running after 10 min means the quit was cancelled: leave everything as it is.
    `try { Wait-Process -Id ${plan.mainPid} -Timeout 600 -ErrorAction Stop } catch { if (Get-Process -Id ${plan.mainPid} -ErrorAction SilentlyContinue) { exit 0 } }`,
    '$busy = @()',
    `for ($i = 0; $i -lt 60; $i++) { $busy = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith(${rootPrefix}, [System.StringComparison]::OrdinalIgnoreCase) }); if ($busy.Count -eq 0) { break }; Start-Sleep -Seconds 2 }`,
    "if ($busy.Count -gt 0) { Fail ('Close these programs and try again: ' + (($busy | Select-Object -ExpandProperty Name -Unique) -join ', ')) }",
    `if (Test-Path -LiteralPath ${literal(staging)}) { Remove-Item -LiteralPath ${literal(staging)} -Recurse -Force }`,
    `New-Item -ItemType Directory -Path ${literal(staging)} -Force | Out-Null`,
    `& (Join-Path $env:SystemRoot 'System32\\tar.exe') -x -f ${literal(plan.zipPath)} -C ${literal(staging)}`,
    "if ($LASTEXITCODE -ne 0) { Fail 'Could not extract the update.' }",
    `robocopy ${literal(win32.join(staging, 'Orca-Portable'))} ${root} /E /R:3 /W:2 /NFL /NDL /NJH /NJS | Out-Null`,
    "if ($LASTEXITCODE -ge 8) { Fail ('Could not copy the update (robocopy ' + $LASTEXITCODE + ').') }",
    `Remove-Item -LiteralPath ${literal(staging)} -Recurse -Force`,
    `Remove-Item -LiteralPath ${literal(plan.zipPath)} -Force`,
    `Start-Process -FilePath ${exe}`
  ]
  return statements.join('; ')
}

/** Resolves once PowerShell has started; the script then waits for this process to exit. */
export async function launchPortableInstall(plan: PortableInstallPlan): Promise<void> {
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
}
