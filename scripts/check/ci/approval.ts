/**
 * Responsibilities: Fail closed when native heavy-check approval is not actually protected by reviewers.
 * Contracts: The configured ci-heavy environment must contain at least one required reviewer before certification.
 * Constraints: Read-only API check; creating an unprotected environment from workflow YAML is not authorization.
 */
import { api } from './github.ts'

/** Return whether `ci-heavy` protects certification with at least one valid user or team reviewer. */
export function approvalConfigured(environment: { readonly protection_rules?: readonly { readonly type: string; readonly reviewers?: readonly unknown[] }[] }): boolean {
  return Array.isArray(environment?.protection_rules) && environment.protection_rules.some((rule) =>
    rule?.type === 'required_reviewers' && Array.isArray(rule.reviewers) && rule.reviewers.length > 0
    && rule.reviewers.every((value: unknown) => {
      if (typeof value !== 'object' || value === null) return false
      const item = value as { type?: unknown; reviewer?: { id?: unknown } }
      return (item.type === 'User' || item.type === 'Team') && typeof item.reviewer?.id === 'number'
        && Number.isSafeInteger(item.reviewer.id) && item.reviewer.id > 0
    }))
}

if (import.meta.main) {
  const repository = process.env.GITHUB_REPOSITORY
  if (repository === undefined) throw new Error('GITHUB_REPOSITORY is required')
  const environment = api<Parameters<typeof approvalConfigured>[0]>(`repos/${repository}/environments/ci-heavy`)
  if (!approvalConfigured(environment)) throw new Error('Configure ci-heavy required reviewers before enabling heavy certification')
  process.stdout.write('ci-heavy requires explicit reviewer approval\n')
}
