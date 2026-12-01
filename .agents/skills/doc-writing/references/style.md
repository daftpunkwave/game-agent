# Page style

## Summary

Page-level style rules make game-agent documentation scannable and unambiguous: a concise Summary, controlled technical English, `-----` separators between major sections, `<details>` folds with visible titles, and disciplined emphasis.

## Table of Contents

- [Short summary](#short-summary)
- [Controlled technical English](#controlled-technical-english)
- [Section separators](#section-separators)
- [Foldable content sections](#foldable-content-sections)
- [Emphasis discipline](#emphasis-discipline)
- [Dev Note](#dev-note)

## Short summary

Open every authored page with a concise `Summary`: three to five sentences in one paragraph stating what the reader can do or observe, why it matters, the operating model, and the main boundary. English package README Summaries must not exceed 100 `wc -w`-style words (`verify-package-readme-summaries`).

## Controlled technical English

Write clear technical English that agents, translators, and non-native readers can parse reliably:

- Name the actor and action; prefer active voice when the actor matters.
- Use one stable term per concept; never rotate synonyms across sentences.
- Prefer direct verbs over nominalizations.
- Keep one physical line per prose paragraph (`verify-md-wrap`); never hard-wrap prose across multiple lines.
- Preserve exact obligation words (`must`, `may`, `never`), numeric bounds, error codes, and edge conditions.

## Section separators

Separate major page sections with a `-----` horizontal rule on its own line surrounded by blank lines. Do not place `-----` inside `## Model Experience` or `## Known Limitations and Deferred Work`.

## Foldable content sections

Fold heavy implementation internals and `Dev Note` blocks inside `<details>`/`<summary>` tags. Keep the section heading (`##` or `###`) and `<a id="..."></a>` anchor outside `<details>` so links resolve cleanly, leave a blank line after `<summary>`, keep Markdown lines at column 0, and leave a blank line before `</details>`.

## Emphasis discipline

Reserve bold for clauses that change behavior or key comparison headings rather than decorative emphasis.

## Dev Note

None.
