# Naming, Comments, Language & File Header Conventions

This document defines naming standards, commenting style, English-only repository rules, and source file headers for **game-agent**, subordinate to [AGENTS.md](../../../AGENTS.md).

---

## 1. Intent-Oriented Naming

### 1.1 Core Principles
- **Express Real Responsibility**: Name directories, files, classes, interfaces, types, functions, and variables neutrally and precisely according to domain boundaries and abstraction level.
- **Preserve Concrete Adapter Names**: Adapters should keep their real technical names (e.g., `HttpWsTransportAdapter`, `OpenAiCompatibleAdapter`) rather than vague wrappers.
- **TypeScript Idioms**: Use `PascalCase` for classes, interfaces, types, and enums; `camelCase` for variables, functions, and methods; `UPPER_SNAKE_CASE` for module constants; `kebab-case` for file and directory names.

### 1.2 Forbidden Names (Blacklist)
Never use vague, temporary, or subjective identifiers, including:
- `temp`, `tmp`
- `new_logic`, `old_logic`
- `quick_fix`, `hack`
- `helper2`, `test2`
- `MyManager`, `DataHandler`, `CommonUtil`

### 1.3 High-Risk Generic Terms
Avoid bare generic words unless paired with a clear domain qualifier or nested under a specific domain folder:
- **Generic terms to qualify**: `utils`, `helpers`, `common`, `shared`, `manager`, `service`, `handler`, `processor`, `controller`, `core`, `base`, `misc`, `data`, `logic`.
- **Correct**: `VisibilityFilter`, `IntentLedger`, `PromptInjectionGuard`, `ShardClusterOrchestrator`.
- **Avoid**: `Manager`, `Processor`, `DataHelper`, `Utils`.

---

## 2. Language, Comments & Self-Documenting Code

### 2.1 English Code & Bilingual Documentation Policy
- **Strict English Code & Operations**: All code identifiers, string literals, error messages, comments, file headers, commits, PR titles/descriptions, issues, default agent prompts, and agent instructions (`AGENTS.md`, `.agents/rules/`, `.agents/skills/`) must be written in clear **English**.
- **Prompt & Locale Separation**: Keep model prompt templates and user-facing strings isolated in dedicated prompt/`locale/` resource modules so localization packs mount cleanly without touching business logic.
- **Bilingual Human-Facing Documentation**: Human-facing Markdown documentation (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/`, `packages/**/README.md`, `apps/**/README.md`, `examples/**/README.md`, `scripts/README.md`) is maintained in aligned English (`foo.md`) and Simplified Chinese (`foo.zh.md`) sibling pairs with `foo.i18n.yaml` consistency records under [docs/i18n/README.md](../../../docs/i18n/README.md).

### 2.2 Explain "Why", Not "What"
- Code structure and naming must clearly express **what** the code does.
- Comments should explain **why** (design trade-offs, non-obvious invariants, edge-case constraints, ordering requirements)—never narrate line-by-line execution.

### 2.3 Native Documentation Comments
- Use standard TSDoc/JSDoc (`/** ... */`) for exported APIs, interfaces, and non-obvious behaviors, including `@param`, `@returns`, `@throws` where helpful.

---

## 3. Core Source File Header Convention

Every hand-written source file (core domain packages, adapters, runtime apps, tests, scripts) must open with a TSDoc header that contains three required fields:

1. **Responsibilities**: The exact functional boundary and core task of the file.
2. **Contracts**: Required inputs/dependencies, output guarantees, and runtime assumptions.
3. **Constraints**: Dependency prohibitions, side-effect restrictions, and invariants.

The three fields are a minimum, not a limit:

- Each field starts a comment line with `<Field>:` and must have text, on that line or on the following lines (for example, a bullet list).
- The fields may appear in any order.
- The header may carry any other content: a summary sentence before the fields, further labelled notes, examples, and tags such as `@module`. Tag lines do not count as field text.

`pnpm check:headers` enforces exactly these rules.

Two kinds of packages use other header forms, both listed in `scripts/check-headers.ts`; the zero-leftover rules still apply to them:

- `HEADER_EXEMPT_PREFIXES` (currently the `kernel` group): no file header; every exported API is documented with TSDoc.
- `TSDOC_HEADER_PREFIXES`: each source file opens with a TSDoc module comment that describes the file; test files carry no header.

### Example (TypeScript)
```ts
/**
 * Responsibilities: Enforce 3-stage visibility cropping on inbound game payloads.
 * Contracts: Accepts raw server event type and payload; returns filtered data plus audit diffs.
 * Constraints: Stage order (whitelist -> coarsen -> budget) is immutable; never mutate input DTOs.
 */
```

### Example with additional content
```ts
/**
 * Visibility cropping for inbound game payloads.
 *
 * Responsibilities: Enforce 3-stage visibility cropping on inbound game payloads.
 * Contracts:
 *   - Accepts the raw server event type and payload.
 *   - Returns filtered data plus audit diffs.
 * Constraints: Stage order (whitelist -> coarsen -> budget) is immutable; never mutate input DTOs.
 * Performance: Linear in payload size; no allocation when nothing is cropped.
 * @module @game-agent/gateway/visibility
 */
```

### Independent Readability Rule
- File headers must be understandable to external contributors without access to private notes or internal tracking plans.
- Never link internal milestone IDs or untracked local documents inside file headers.

---

## 4. Objective Facts in Tracked Files

All Git-tracked files must remain strictly factual and neutral:
1. State only verifiable facts, contracts, and measured results—no hype, exaggeration, or filler.
2. Never reference untracked local files or private workspace paths outside the explicit `AGENTS.local.md` convention.
