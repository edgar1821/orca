#!/usr/bin/env node
// Switches off every workflow in the fork except the portable release (upstream's need stablyai secrets).
import { execFileSync } from 'node:child_process'

const KEEP = '.github/workflows/portable-win-release.yml'

const workflows = JSON.parse(
  execFileSync('gh', ['workflow', 'list', '--all', '--limit', '500', '--json', 'id,path,state'], {
    encoding: 'utf8'
  })
)
for (const workflow of workflows) {
  if (workflow.state !== 'active' || workflow.path === KEEP) {
    continue
  }
  try {
    execFileSync('gh', ['workflow', 'disable', String(workflow.id)], { stdio: 'inherit' })
  } catch {
    console.log(`::warning::could not disable ${workflow.path}`)
  }
}
