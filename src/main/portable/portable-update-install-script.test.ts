import { describe, expect, it } from 'vitest'
import { buildPortableInstallScript } from './portable-update-install-script'

const script = buildPortableInstallScript({
  mainPid: 4242,
  rootDir: "C:\\Herra mientas\\O'rca",
  dataDir: "C:\\Herra mientas\\O'rca\\data",
  zipPath: "C:\\Herra mientas\\O'rca\\data\\updates\\portable-1.4.214-8.zip",
  exePath: "C:\\Herra mientas\\O'rca\\Orca.exe"
})

describe('buildPortableInstallScript', () => {
  it('never mirrors or purges the Orca folder', () => {
    expect(script).not.toMatch(/\/MIR\b/i)
    expect(script).not.toMatch(/\/PURGE\b/i)
    for (const match of script.matchAll(
      /Remove-Item[^\n]*?-LiteralPath\s+'([^']*(?:''[^']*)*)'/g
    )) {
      expect(match[1].startsWith("C:\\Herra mientas\\O''rca\\data\\updates")).toBe(true)
    }
    expect(script).not.toMatch(/Remove-Item(?![^\n]*-LiteralPath)/)
  })

  it('copies the extracted folder over the install root', () => {
    expect(script).toContain(
      "robocopy 'C:\\Herra mientas\\O''rca\\data\\updates\\staging\\Orca-Portable' 'C:\\Herra mientas\\O''rca' /E /R:3 /W:2"
    )
  })

  it('waits for the main process and for processes running from the folder', () => {
    expect(script).toContain('4242')
    expect(script).toContain('ExecutablePath')
    expect(script).toContain('last-install-error.txt')
  })

  it('relaunches Orca', () => {
    expect(script).toContain("Start-Process -FilePath 'C:\\Herra mientas\\O''rca\\Orca.exe'")
  })

  it('escapes typographic quotes PowerShell treats as single quotes', () => {
    const typographic = buildPortableInstallScript({
      mainPid: 1,
      rootDir: 'C:\\Edgar\u2019s Tools\\Orca',
      dataDir: 'C:\\Edgar\u2019s Tools\\Orca\\data',
      zipPath: 'C:\\Edgar\u2019s Tools\\Orca\\data\\updates\\u.zip',
      exePath: 'C:\\Edgar\u2019s Tools\\Orca\\Orca.exe'
    })
    expect(typographic).toContain(
      "Start-Process -FilePath 'C:\\Edgar\u2019\u2019s Tools\\Orca\\Orca.exe'"
    )
    expect(typographic).not.toMatch(/[^\u2019]\u2019[^\u2019]/)
  })

  it('reopens Orca even when a step after the copy fails', () => {
    expect(script).toMatch(/try \{[\s\S]*\} catch \{ Fail \$_\.Exception\.Message \}/)
    const afterCopy = script.slice(script.indexOf('robocopy'))
    for (const removal of afterCopy.match(/Remove-Item[^;]*/g) ?? []) {
      expect(removal).toContain('-ErrorAction SilentlyContinue')
    }
  })

  it('stops the leftover crash reporter, which outlives Orca and would block every install', () => {
    const stop = script.indexOf('--type=crashpad-handler')
    expect(stop).toBeGreaterThan(-1)
    expect(script.slice(stop, script.indexOf('$busy = @()'))).toContain('Stop-Process')
  })

  it('ignores programs running from data, which the install never replaces', () => {
    expect(script).toContain("StartsWith('C:\\Herra mientas\\O''rca\\data\\'")
  })
})
