import { join } from 'node:path'
import { orcaHomeDir } from '../../../orca-home/orca-home-dir'

// Parallel Orca instances must share one user-wide script path.
export function getSharedManagedScriptPath(scriptFileName: string): string {
  return join(orcaHomeDir(), 'agent-hooks', scriptFileName)
}
