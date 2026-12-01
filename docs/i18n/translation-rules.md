# Translation rules

English | [中文](translation-rules.zh.md)

These rules govern how English and Simplified Chinese counterparts are written and synchronized in **game-agent**. Both languages carry equal authority ([README.md](README.md)); updates to either side update the counterpart and re-record the consistency file in the same change.

## Faithfulness

- **Same facts, caveats, and contracts.** The counterpart must state exactly what the source states: no added behavior, prerequisites, flags, or examples, and no omitted limits, exceptions, or error paths.
- **Natural technical prose.** Translate meaning rather than word-by-word syntax, restructuring sentences where target grammar requires it while preserving register and brevity.

## Voice

- Follow [style-samples.md](style-samples.md) for register calibration: concise professional developer English on the English side, and clear institutional technical Chinese on the Chinese side.
- Use explicit actors (`系统`、`门禁`、`网关`、`调度器`) instead of vague passives when translating English passive or abstract subjects into Chinese.
- Use Chinese category names with a first-mention English annotation in parentheses where specified in [terminology.md](terminology.md), while keeping literal directory paths, commands, flags, symbols, and file names in inline code spans.

## Structure preservation

The pairing gate compares heading depths, lists, tables, fenced code blocks, and semantic link destinations. Both files must preserve one-to-one parity in:

- heading hierarchy and order (heading text is translated);
- list kinds, ordered-list start numbers, and item counts;
- table column and row counts;
- fenced code blocks — **byte-identical**, including info strings and code comments;
- inline code spans (identifiers, paths, commands, flags, config keys, event names) — verbatim and untranslated;
- relative document links — identical semantic target and `#fragment`, using `.md` on the English side and `.zh.md` on the Chinese side whenever the target is paired;
- single physical line per prose paragraph (`pnpm run verify:md-wrap`) and exact single trailing newline.

## Terminology

- Load [terminology.md](terminology.md) before authoring or translating. Follow every entry's target column, first-occurrence parenthetical annotation rule, and forbidden translations list.
- When introducing a new domain term that lacks an entry in `terminology.md`, add it to `terminology.md` in the same change instead of inventing inconsistent translations inline.

## Typography

These rules apply to the Simplified Chinese side, following community Chinese technical typography standards:

- Put one half-width space between Chinese characters and Latin letters or digits (`每个 plugin 注册 3 个 tool`), with no extra space adjacent to full-width Chinese punctuation.
- Use full-width Chinese punctuation in Chinese prose (`，。：；？！（）「」` and `、` for parallel enumerations), keeping half-width punctuation inside inline code spans, quoted English phrases, and decimal numbers.
- Never use full-width digits or full-width Latin letters (`123`, never `１２３`).
- Keep proper nouns in canonical casing (`TypeScript`, `GitHub`, `Node.js`, `Typert`, `OpenAI`).
- Use second person `你` rather than `您`.
- Keep `**bold**` emphasis on the corresponding clause without substituting quotation marks.

## Quality bar

A pair is complete only when a bilingual engineer reading either file alone obtains the exact same technical behavior, constraints, commands, and tone, and passes `pnpm check:docs` cleanly.
