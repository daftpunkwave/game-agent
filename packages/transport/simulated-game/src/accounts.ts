/**
 * Responsibilities: Describe the accounts of the simulated game (the account directory) and provide the bundled mock directory.
 * Contracts: Account ids match `ACCOUNT_ID_PATTERN` so they are safe in URL paths and file names; `validateAccountDirectory` reports every problem before a world is created.
 * Constraints: Plain data; login, credentials, and which agent controls an account are outside this module.
 */
import type { ResourceKind } from './rules.ts'

/** Allowed account ids: lowercase letters, digits, `-` and `_`, starting with a letter or digit. */
export const ACCOUNT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/

/** One account in the directory. */
export interface AccountProfile {
  readonly accountId: string
  /** Name other players see. */
  readonly displayName: string
  /** Optional public identity issued by the game directory and retained on rename. */
  readonly speakerRef?: string
  /** Alliance the account belongs to; accounts in the same alliance share the alliance chat. */
  readonly alliance?: string
  readonly startingResources?: Partial<Readonly<Record<ResourceKind, number>>>
  readonly startingTroops?: number
}

/** Bundled mock directory: three accounts, two alliances. */
export const DEFAULT_ACCOUNTS: readonly AccountProfile[] = [
  { accountId: 'account-1', displayName: 'Northwatch', speakerRef: 'player:fa715b39', alliance: 'river-pact', startingResources: { food: 120, wood: 150, stone: 60 }, startingTroops: 10 },
  { accountId: 'account-2', displayName: 'Ashford', speakerRef: 'player:d3ca08e4', alliance: 'river-pact', startingResources: { food: 80, wood: 60, stone: 20 } },
  { accountId: 'account-3', displayName: 'Greycliff', speakerRef: 'player:68b247ce', alliance: 'stone-circle', startingResources: { food: 200, wood: 40, stone: 120 }, startingTroops: 25 },
]

/** Every problem in a directory; empty when it is usable. */
export function validateAccountDirectory(accounts: readonly AccountProfile[]): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  const privateIds = new Set(accounts.map(account => account.accountId))
  const publicRefs = new Set<string>()
  if (accounts.length === 0) problems.push('the account directory is empty')
  accounts.forEach((account, index) => {
    const where = `accounts[${index}]`
    if (!ACCOUNT_ID_PATTERN.test(account.accountId)) problems.push(`${where}.accountId must match ${ACCOUNT_ID_PATTERN}`)
    else if (seen.has(account.accountId)) problems.push(`${where}.accountId ${account.accountId} is duplicated`)
    seen.add(account.accountId)
    if (account.displayName.trim() === '') problems.push(`${where}.displayName must not be empty`)
    const ref = account.speakerRef
    if (ref !== undefined) {
      if (typeof ref !== 'string' || !/^player:[a-z0-9_-]{1,64}$/.test(ref) || privateIds.has(ref.slice('player:'.length))) {
        problems.push(`${where}.speakerRef must be an independent public player reference`)
      } else if (publicRefs.has(ref)) problems.push(`${where}.speakerRef is duplicated`)
      else publicRefs.add(ref)
    }
    for (const [resource, amount] of Object.entries(account.startingResources ?? {})) {
      if (!Number.isFinite(amount) || amount < 0) problems.push(`${where}.startingResources.${resource} must be a non-negative number`)
    }
    if (account.startingTroops !== undefined && (!Number.isInteger(account.startingTroops) || account.startingTroops < 0)) {
      problems.push(`${where}.startingTroops must be a non-negative integer`)
    }
  })
  return problems
}
