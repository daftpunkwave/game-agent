import { Service } from '@game-agent/kernel'

/** Service whose public annotations are intentionally absent. */
export class WritableService extends Service {
  value = 1

  echo(input = 'value') {
    return input
  }
}

declare module '@game-agent/kernel' {
  interface Context {
    writable: WritableService
  }
}

export default WritableService
