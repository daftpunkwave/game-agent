/** Local subprocess fixture with private Git configuration, without mutating process.env. */
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import LocalSubprocessRuntime from '@game-agent/subprocess-local'
import type { Runtime } from './rig.ts'

/** Mount rg's real process provider with a per-test home for native global ignore rules. */
export async function mountSearchSubprocess(rig: Runtime): Promise<string> {
  const home = join(rig.outside, 'home')
  await mkdir(home)
  await rig.ctx.plugin(LocalSubprocessRuntime)
  const spawn = rig.ctx.subprocess.spawn.bind(rig.ctx.subprocess)
  rig.ctx.subprocess.spawn = spec => spawn({
    ...spec,
    env: { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, ...spec.env },
  })
  return home
}
