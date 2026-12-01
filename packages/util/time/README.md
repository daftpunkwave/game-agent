---
description: "Strict RFC 3339 instant and IANA time-zone parsing, Duration millisecond spans, and bounded Cron and RRULE recurrence arithmetic."
kind: "package-library"
---

# @game-agent/util-time

English | [中文](README.zh.md)

## Summary

`@game-agent/util-time` provides the shared time vocabulary across **game-agent** scheduling, session migration, time context, and API controllers. Untrusted instant, calendar, zone, Cron, and RFC 5545 `RRULE` inputs return discriminated accepted/rejected results (`InstantResult`, `LocalCalendarResult`, `TimeZoneResult`, `RecurrenceResult`) rather than throwing, leaving domain error codes to callers. `Duration` represents frozen millisecond spans with exact whole-part `decompose()`, while `Cron` and `RRule` compute bounded, zone-aware `next()` and `resolve()` occurrences over four-digit years (`0001`–`9999`) via `@js-temporal/polyfill` and `rrule`.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### When to use it

Use `@game-agent/util-time` (consumed by `@game-agent/schedule`, `@game-agent/time-context`, `@game-agent/api-session-controller`, `@game-agent/sdk-jsonrpc-server`, `@game-agent/session-format-v0-to-v1`, and `@game-agent/subagent`) whenever parsing RFC 3339 instants, canonicalizing IANA `Area/Location` zones, decomposing elapsed milliseconds, or evaluating bounded `Cron` / `RRule` schedules without consulting host process time zones. It is a plain library with no kernel plugin interface.

### Entry point

Parse instants or zones with `parseOffsetInstant`, `fourDigitYearEpoch`, and `canonicalClientTimeZone`, split spans with `Duration.fromMilliseconds(ms).decompose()`, or parse and step recurrences with `Cron.parse` and `RRule.parse`. See [`src/index.ts`](src/index.ts) for all exported functions and types.

```ts
import { Cron, Duration, canonicalClientTimeZone, parseOffsetInstant } from '@game-agent/util-time'

const zone = canonicalClientTimeZone('Asia/Shanghai') // 'Asia/Shanghai'
const instant = parseOffsetInstant('2026-05-01T09:00:00+08:00')
const parts = Duration.fromMilliseconds(90_061_500).decompose() // { days: 1, hours: 1, minutes: 1, seconds: 1, milliseconds: 500 }
const cron = Cron.parse('0 9 * * 1-5', zone ?? 'UTC')
if (cron.kind === 'accepted' && instant.kind === 'accepted') {
  const nextUtc = cron.rule.next(instant.epoch)
}
```

Parsers never throw on malformed or unsupported inputs, returning `{ kind: 'rejected', reason, ... }` instead; `Duration.decompose()` throws `RangeError` on negative spans, and `Cron`/`RRule` `next()` and `resolve()` throw `RangeError` on out-of-range or pre-target instants.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains calendar resolution, DST handling, and bounded recurrence limits; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`instant.ts` enforces four-digit-year UTC instants (`0001-01-01T00:00:00.000Z` through `9999-12-31T23:59:59.999Z`), rejects leap seconds and `-00:00` offsets, canonicalizes IANA zones through `Intl.DateTimeFormat`, and resolves local wall times via `@js-temporal/polyfill` (`disambiguation: 'earlier'`, returning `undefined` inside DST spring-forward gaps). `Duration` stores a signed finite integer or fractional millisecond count within `±Number.MAX_SAFE_INTEGER` and freezes its instances. `Cron` implements strict five-field parsing with Vixie DOM/DOW semantics and caps forward/backward scans at `CRON_SEARCH_HORIZON_YEARS = 400` (one Gregorian cycle). `RRule` parses a two-line `DTSTART`/`RRULE` pair (`MIN_RRULE_YEAR = 100`), rejects excessive density (`MAX_RRULE_COUNT = 1000`, `MAX_PERIOD_CANDIDATES = 10080`, `MAX_SET_POSITIONS = 31`), and runs occurrence arithmetic in bounded windows while preserving committed `scheduledAt` floors across tzdata updates.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting instants, zones, `Duration`, `Cron`, `RRule`, and `canonicalClientTimeZone` |
| [`src/instant.ts`](src/instant.ts) | Strict RFC 3339, local calendar, and IANA zone validation plus `resolveLocalInstant` |
| [`src/duration.ts`](src/duration.ts) | Frozen millisecond `Duration` class and whole-part `DurationParts` decomposition |
| [`src/cron.ts`](src/cron.ts) | Strict five-field `Cron` parser and 400-year-bounded zone-aware `next()` / `resolve()` |
| [`src/rrule.ts`](src/rrule.ts) | Two-line `DTSTART`/`RRULE` validator and bounded occurrence arithmetic via `rrule` |
| [`src/recurrence.ts`](src/recurrence.ts) | Shared `RecurrenceResult`, `RecurrenceOccurrence`, `RecurrenceRejection`, and `recurrenceDecision` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/schedule`](../../schedule/schedule/README.md) — scheduling service consuming `Cron`, `RRule`, and instant parsers.
- [`@game-agent/time-context`](../../context/time-context/README.md) — context provider formatting local wall-clock time.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/util-time` provides deterministic date, zone, duration, and recurrence parsing without generating model-facing prompt sections or tool schemas.

#### KV Cache effect

None, as `@game-agent/util-time` emits no prompt content or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect strict serialization profiles and bounded recurrence protection:

- **Four-digit-year UTC profile (`0001`–`9999`)**: `fourDigitYearEpoch` and `formatFourDigitYearInstant` accept only `0001`–`9999` with `Z` and three millisecond digits; `RRule` further restricts `DTSTART` and `UNTIL` years to `>= 100` (`MIN_RRULE_YEAR`) to avoid `rrule` two-digit-year coercion.
- **Strict zone and recurrence subsets**: `canonicalizeTimeZone` accepts only `'UTC'` or `Area/Location` IANA names (rejecting abbreviations and numeric offsets), `Cron` supports numeric five-field expressions without `@daily` macros or month/weekday names, and `RRule` caps `COUNT <= 1000`, `BYSETPOS <= 31`, and per-period candidates `<= 10080`.
- **Negative `Duration` cannot decompose**: `Duration.fromMilliseconds` stores negative clock deltas, but `decompose()` throws `RangeError` so callers choose clamping policy explicitly.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
