/**
 * Responsibilities: Crop raw game data to what a human player could see, in three fixed stages: field whitelist, value coarsening, size budget.
 * Contracts: Unlisted views and event types are removed entirely (default deny); every removal, coarsening, and truncation is reported in the audit.
 * Constraints: Stage order is immutable so cost pressure can never delete a field before correctness decides it; inputs are never mutated.
 */
import type { JsonObject, JsonValue } from '@game-agent/contracts'
import { isJsonObject } from '@game-agent/contracts'

/** How a numeric value is made less precise before an agent sees it. */
export type Coarsening =
  | { readonly kind: 'bucket'; readonly size: number }
  | { readonly kind: 'bands'; readonly bands: readonly { readonly upTo: number; readonly label: string }[]; readonly above: string }
  | { readonly kind: 'significant'; readonly digits: number }

/** One visible field, addressed by a dotted path. */
export interface FieldRule {
  readonly path: string
  readonly coarsen?: Coarsening
}

/** Visible fields of one view or event type. */
export interface ViewRule {
  readonly fields: readonly FieldRule[]
  /** Allow a game-issued public identity alongside player-authored text on this event type. */
  readonly exposeSpeakerRef?: boolean
  /** Monitoring labels attached to events of this type. */
  readonly tags?: readonly string[]
}

/** Size limits applied after whitelisting and coarsening. */
export interface VisibilityBudget {
  readonly maxStringLength: number
  readonly maxArrayItems: number
  readonly maxFieldsPerView: number
}

/** Complete visibility policy for one game. */
export interface VisibilityPolicy {
  readonly views: Readonly<Record<string, ViewRule>>
  readonly events: Readonly<Record<string, ViewRule>>
  /** Receipt and query fields per action. Scalar outcomes use value, failures use reason. */
  readonly actionResults?: Readonly<Record<string, ViewRule>>
  readonly budget: VisibilityBudget
}

/** What cropping changed. */
export interface CropAudit {
  readonly removed: string[]
  readonly coarsened: string[]
  readonly truncated: string[]
}

function nonNegativeCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function validateCoarsening(value: unknown, path: string): void {
  if (!isJsonObject(value) || typeof value['kind'] !== 'string') throw new TypeError('Invalid visibility coarsening ' + path)
  switch (value['kind']) {
    case 'bucket':
      if (typeof value['size'] !== 'number' || !Number.isFinite(value['size']) || value['size'] <= 0) {
        throw new TypeError('Invalid visibility coarsening ' + path + '.size')
      }
      return
    case 'significant':
      if (typeof value['digits'] !== 'number' || !Number.isSafeInteger(value['digits']) || value['digits'] < 1 || value['digits'] > 100) {
        throw new TypeError('Invalid visibility coarsening ' + path + '.digits')
      }
      return
    case 'bands':
      if (!Array.isArray(value['bands']) || typeof value['above'] !== 'string' || !value['above'].trim() ||
          value['bands'].some((band) => !isJsonObject(band) || typeof band['upTo'] !== 'number' || !Number.isFinite(band['upTo']) ||
            typeof band['label'] !== 'string' || !band['label'].trim())) {
        throw new TypeError('Invalid visibility coarsening ' + path + '.bands')
      }
      return
    default:
      throw new TypeError('Invalid visibility coarsening ' + path + '.kind')
  }
}

function validateRule(value: unknown, name: string): asserts value is ViewRule {
  if (!isJsonObject(value) || !Array.isArray(value['fields']) ||
      value['fields'].some(field => !isJsonObject(field) || typeof field['path'] !== 'string' || !field['path'].trim())) {
    throw new TypeError('Invalid visibility rule ' + name)
  }
  for (const [index, field] of value['fields'].entries()) {
    if (isJsonObject(field) && field['coarsen'] !== undefined) validateCoarsening(field['coarsen'], `${name}.fields[${index}].coarsen`)
  }
  if (value['exposeSpeakerRef'] !== undefined && typeof value['exposeSpeakerRef'] !== 'boolean') {
    throw new TypeError('Invalid visibility rule ' + name + '.exposeSpeakerRef')
  }
  if (value['tags'] !== undefined && (!Array.isArray(value['tags']) || value['tags'].some(tag => typeof tag !== 'string'))) {
    throw new TypeError('Invalid visibility rule ' + name + '.tags')
  }
}

/** Validate a JSON visibility policy at the composition boundary. */
export function validateVisibilityPolicy(value: unknown): asserts value is VisibilityPolicy {
  if (!isJsonObject(value) || !isJsonObject(value['views']) || !isJsonObject(value['events']) ||
      !isJsonObject(value['budget'])) throw new TypeError('Invalid visibility policy')
  const budget = value['budget']
  for (const key of ['maxStringLength', 'maxArrayItems', 'maxFieldsPerView']) {
    if (!nonNegativeCount(budget[key])) throw new TypeError('Invalid visibility budget ' + key)
  }
  for (const [name, rule] of Object.entries(value['views'])) validateRule(rule, 'views.' + name)
  for (const [name, rule] of Object.entries(value['events'])) validateRule(rule, 'events.' + name)
  if (value['actionResults'] !== undefined) {
    if (!isJsonObject(value['actionResults'])) throw new TypeError('Invalid visibility actionResults')
    for (const [name, rule] of Object.entries(value['actionResults'])) validateRule(rule, 'actionResults.' + name)
  }
}

function readPath(source: JsonObject, path: string): JsonValue | undefined {
  let current: JsonValue | undefined = source
  for (const key of path.split('.')) {
    if (!isJsonObject(current) || !Object.hasOwn(current, key)) return undefined
    current = current[key]
  }
  return current
}

/** A game field named __proto__ is ordinary data. Never invoke inherited setters. */
function writeOwn(target: JsonObject, key: string, value: JsonValue): void {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true })
}

function writePath(target: JsonObject, path: string, value: JsonValue): void {
  const keys = path.split('.')
  let current = target
  for (const key of keys.slice(0, -1)) {
    const next = Object.hasOwn(current, key) ? current[key] : undefined
    if (isJsonObject(next)) current = next
    else {
      const child = {}
      writeOwn(current, key, child)
      current = child
    }
  }
  writeOwn(current, keys[keys.length - 1]!, value)
}

function* visibleFields(source: JsonObject, rules: readonly FieldRule[]) {
  for (const rule of rules) {
    const value = readPath(source, rule.path)
    if (value !== undefined) yield { rule, value }
  }
}

/** Reapply path selection and field count only to merged, already cropped values. */
export function retainVisibleFields(source: JsonObject, rule: ViewRule, maxFieldsPerView: number): JsonObject {
  const fields: JsonObject = {}
  let count = 0
  for (const { rule: field, value } of visibleFields(source, rule.fields)) {
    if (count >= maxFieldsPerView) break
    writePath(fields, field.path, structuredClone(value))
    count++
  }
  return fields
}

function collectRemoved(source: JsonObject, rules: readonly FieldRule[], prefix: string, removed: string[]): void {
  for (const [key, value] of Object.entries(source)) {
    const path = prefix === '' ? key : `${prefix}.${key}`
    if (rules.some((rule) => rule.path === path || path.startsWith(`${rule.path}.`))) continue
    if (isJsonObject(value) && rules.some((rule) => rule.path.startsWith(`${path}.`))) {
      collectRemoved(value, rules, path, removed)
    } else {
      removed.push(path)
    }
  }
}

function coarsenValue(value: JsonValue, coarsening: Coarsening): JsonValue {
  if (typeof value !== 'number') return value
  switch (coarsening.kind) {
    case 'bucket':
      return Math.floor(value / coarsening.size) * coarsening.size
    case 'bands':
      return coarsening.bands.find((band) => value <= band.upTo)?.label ?? coarsening.above
    case 'significant':
      return value === 0 ? 0 : Number(value.toPrecision(coarsening.digits))
  }
}

function applyBudget(value: JsonValue, budget: VisibilityBudget, path: string, truncated: string[]): JsonValue {
  if (typeof value === 'string' && value.length > budget.maxStringLength) {
    truncated.push(path)
    return `${value.slice(0, budget.maxStringLength)}...`
  }
  if (Array.isArray(value)) {
    const kept = value.length > budget.maxArrayItems ? value.slice(0, budget.maxArrayItems) : value
    if (kept !== value) truncated.push(path)
    return kept.map((item, index) => applyBudget(item, budget, `${path}[${index}]`, truncated))
  }
  if (isJsonObject(value)) {
    const result: JsonObject = {}
    for (const [key, item] of Object.entries(value)) writeOwn(result, key, applyBudget(item, budget, `${path}.${key}`, truncated))
    return result
  }
  return value
}

/**
 * Crop one object according to a view rule.
 * @param source - raw fields; not mutated.
 * @param rule - visible fields; `undefined` removes everything.
 * @param budget - size limits.
 */
export function cropFields(source: JsonObject, rule: ViewRule | undefined, budget: VisibilityBudget): { fields: JsonObject; audit: CropAudit } {
  const audit: CropAudit = { removed: [], coarsened: [], truncated: [] }
  const rules = rule?.fields ?? []

  // Stage 1: whitelist.
  collectRemoved(source, rules, '', audit.removed)
  const visible = [...visibleFields(source, rules)]

  // Stage 2: coarsen.
  for (const item of visible) {
    if (item.rule.coarsen === undefined) continue
    const next = coarsenValue(item.value, item.rule.coarsen)
    if (next !== item.value) audit.coarsened.push(item.rule.path)
    item.value = next
  }

  // Stage 3: budget.
  const fields: JsonObject = {}
  visible.forEach((item, index) => {
    if (index >= budget.maxFieldsPerView) {
      audit.truncated.push(item.rule.path)
      return
    }
    writePath(fields, item.rule.path, applyBudget(item.value, budget, item.rule.path, audit.truncated))
  })
  return { fields, audit }
}
