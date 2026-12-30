/**
 * Responsibilities: Describe game-defined actions and validate their metadata during discovery.
 * Contracts: Metadata names observable fields, expected changes, and completion hints. Actual receipts and settlements remain authoritative.
 * Constraints: No game-specific vocabulary, executable predicates, transport SDK, or implicit defaults.
 */
import { isJsonObject, type JsonPrimitive } from './json.ts'

/** A comparison or predicted change to a visible field. */
interface FieldOperation<Op extends string> {
  readonly view: string
  readonly field: string
  readonly op: Op
  readonly value: JsonPrimitive
}

/** Planning information for one action. Missing information is unspecified. */
export interface ActionSemantics {
  readonly preconditions?: readonly FieldOperation<'eq' | 'gte' | 'lte'>[]
  readonly costs?: readonly { readonly resource: string; readonly amount: number }[]
  readonly effects?: readonly FieldOperation<'set' | 'delta'>[]
  readonly expectedDurationMs?: number
  readonly exclusiveGroup?: string
  readonly completion?: 'immediate' | 'deferred' | 'either'
  readonly completionEvents?: readonly string[]
}

/** Discovery metadata attached to a tool that supplies action semantics. */
export interface ActionMetadata {
  readonly semantics: ActionSemantics
  readonly consumesResources: boolean
  readonly tags?: readonly string[]
}

/** MCP tools/list metadata key for an action description. */
export const MCP_ACTION_META_KEY = 'game-agent/action'

function invalid(path: string, reason: string): never {
  throw new TypeError(`Invalid ${MCP_ACTION_META_KEY} metadata at ${path}: ${reason}`)
}

function record(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (!isJsonObject(value)) invalid(path, 'expected an object')
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) invalid(path, 'expected a plain object')
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !keys.includes(key)) invalid(`${path}.${String(key)}`, 'unknown field')
    if (value[key] === undefined) invalid(`${path}.${key}`, 'expected a JSON value')
  }
  return value
}

function name(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) invalid(path, 'expected a nonempty name')
  return value
}

function nonnegative(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid(path, 'expected a finite nonnegative number')
  return value
}

function list<T>(value: unknown, path: string, parse: (item: unknown, itemPath: string) => T): T[] {
  if (!Array.isArray(value)) invalid(path, 'expected an array')
  return Array.from(value, (item, index) => parse(item, `${path}[${index}]`))
}

function operation<Op extends string>(item: unknown, path: string, operators: readonly Op[]): FieldOperation<Op> {
  const row = record(item, path, ['view', 'field', 'op', 'value'])
  const op = operators.find(candidate => candidate === row.op)
  if (op === undefined) invalid(`${path}.op`, `expected one of ${operators.join(', ')}`)
  const value = row.value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalid(`${path}.value`, 'expected a finite number')
  } else if (op !== 'eq' && op !== 'set') {
    invalid(`${path}.value`, 'expected a number')
  } else if (value !== null && typeof value !== 'string' && typeof value !== 'boolean') {
    invalid(`${path}.value`, 'expected a JSON primitive')
  }
  return { view: name(row.view, `${path}.view`), field: name(row.field, `${path}.field`), op, value }
}

function cost(item: unknown, path: string) {
  const row = record(item, path, ['resource', 'amount'])
  return { resource: name(row.resource, `${path}.resource`), amount: nonnegative(row.amount, `${path}.amount`) }
}

/** Parse a present metadata envelope. Invalid or unsupported fields fail discovery. */
export function parseActionMetadata(value: unknown): ActionMetadata {
  const { consumesResources, tags, semantics } = record(value, '$', ['consumesResources', 'tags', 'semantics'])
  if (typeof consumesResources !== 'boolean') invalid('consumesResources', 'expected a boolean')
  const { preconditions, costs, effects, expectedDurationMs, exclusiveGroup, completion, completionEvents } = record(semantics, 'semantics', [
    'preconditions', 'costs', 'effects', 'expectedDurationMs', 'exclusiveGroup', 'completion', 'completionEvents',
  ])
  if (completion !== undefined && completion !== 'immediate' && completion !== 'deferred' && completion !== 'either') {
    invalid('semantics.completion', 'expected immediate, deferred, or either')
  }
  return {
    consumesResources,
    ...(tags === undefined ? {} : { tags: list(tags, 'tags', name) }),
    semantics: {
      ...(preconditions === undefined ? {} : {
        preconditions: list(preconditions, 'semantics.preconditions', (item, path) => operation(item, path, ['eq', 'gte', 'lte'])),
      }),
      ...(costs === undefined ? {} : { costs: list(costs, 'semantics.costs', cost) }),
      ...(effects === undefined ? {} : {
        effects: list(effects, 'semantics.effects', (item, path) => operation(item, path, ['set', 'delta'])),
      }),
      ...(expectedDurationMs === undefined ? {} : { expectedDurationMs: nonnegative(expectedDurationMs, 'semantics.expectedDurationMs') }),
      ...(exclusiveGroup === undefined ? {} : { exclusiveGroup: name(exclusiveGroup, 'semantics.exclusiveGroup') }),
      ...(completion === undefined ? {} : { completion }),
      ...(completionEvents === undefined ? {} : { completionEvents: list(completionEvents, 'semantics.completionEvents', name) }),
    },
  }
}
