/**
 * Responsibilities: Read a replacement account directory from a JSON file.
 * Contracts: The file holds `{ "accounts": [AccountProfile, ...] }`; every problem is reported at once with `SIM_ACCOUNTS_INVALID`.
 * Constraints: Reads only the given path; validation rules live in the simulated game package.
 */
import { readFile } from 'node:fs/promises'
import { isJsonObject, type JsonValue } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import { validateAccountDirectory, type AccountProfile } from '@game-agent/simulated-game'

/** Load and validate an account directory file. */
export async function loadAccountDirectory(path: string): Promise<AccountProfile[]> {
  let parsed: JsonValue
  try {
    parsed = JSON.parse(await readFile(path, 'utf8')) as JsonValue
  } catch (error) {
    throw new GameAgentError(`cannot read the account directory ${path}: ${error instanceof Error ? error.message : String(error)}`, 'SIM_ACCOUNTS_INVALID')
  }
  const accounts = isJsonObject(parsed) ? parsed['accounts'] : undefined
  if (!Array.isArray(accounts) || !accounts.every((item) => isJsonObject(item) && typeof item['accountId'] === 'string' && typeof item['displayName'] === 'string')) {
    throw new GameAgentError(`${path} must contain { "accounts": [{ "accountId", "displayName", ... }] }`, 'SIM_ACCOUNTS_INVALID')
  }
  const profiles = accounts as unknown as AccountProfile[]
  const problems = validateAccountDirectory(profiles)
  if (problems.length > 0) throw new GameAgentError(`${path}: ${problems.join('; ')}`, 'SIM_ACCOUNTS_INVALID')
  return profiles
}
