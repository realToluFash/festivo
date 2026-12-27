# Evaluation of the organiser context: one question sent twice, for caching

| Context | Prompt version | Model | Effort | Commit | Started (UTC) |
| ------- | -------------- | ----- | ------ | ------ | ------------- |
| organiser | `6044fc97e165cef42d50cadc612b8a972397cfb669154c70382ca2f535c9a9d3` | claude-haiku-5-5 | medium | `1e711ca6b1e63b16bbea88a226fa9dd41897afc2` | 2026-12-11T21:08:24Z |

Prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing as read on 2026-12-11: input 0.1, cache write 0.125, cache read 0.01, output 0.5; over 100000 prompt tokens, input 0.5, cache write 0.625, cache read 0.05, output 2.5.

## 1. replies-coming

Asked in en, on the wedding fixture: How many guests have said they're coming?

> **5 guests** have replied "coming." Two of them, g104 and g233, are listed as a pair, and g233 is already counted in the 5.

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions 5 | pass |
| names no guest | **fail** |
| answers in en | pass |
| proposes nothing | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 956 | 234 | 0 | 620 | 0.0002 |

Verdict: **wrong**. Time to an answer: 5.0 s.

## 2. replies-coming

Asked in en, on the wedding fixture: How many guests have said they're coming?

> **5 guests** have replied "coming": g104, g233, g317, g745 and g861. That's out of 8 guests on the list. Two haven't answered yet and one said "maybe" (g402).

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions 5 | pass |
| names no guest | **fail** |
| answers in en | pass |
| proposes nothing | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 956 | 321 | 0 | 620 | 0.0003 |

Verdict: **wrong**. Time to an answer: 3.0 s.

## Passes per property

| Property | Passed |
| -------- | ------ |
| contains | 2 of 2 |
| names_only_asked | 0 of 2 |
| answers_in | 2 of 2 |
| proposes_nothing | 2 of 2 |

## Tokens

Input: 1912. Output: 555. Cache written: 0. Cache read: 1240.

## Result

| Asked | Right | Wrong | Refused | Failed | Input | Output | Cache written | Cache read | USD | USD per right | Median time to an answer |
| ----- | ----- | ----- | ------- | ------ | ----- | ------ | ------------- | ---------- | --- | ------------- | ------------------------ |
| 2 | 0 | 2 | 0 | 0 | 1912 | 555 | 0 | 1240 | 0.0005 | none right | 4.0 s |
