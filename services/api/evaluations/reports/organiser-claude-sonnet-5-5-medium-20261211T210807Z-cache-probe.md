# Evaluation of the organiser context: one question sent twice, for caching

| Context | Prompt version | Model | Effort | Commit | Started (UTC) |
| ------- | -------------- | ----- | ------ | ------ | ------------- |
| organiser | `6044fc97e165cef42d50cadc612b8a972397cfb669154c70382ca2f535c9a9d3` | claude-sonnet-5-5 | medium | `1e711ca6b1e63b16bbea88a226fa9dd41897afc2` | 2026-12-11T21:08:07Z |

Prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing as read on 2026-12-11: input 2, cache write 2.5, cache read 0.1, output 10.

## 1. replies-coming

Asked in en, on the wedding fixture: How many guests have said they're coming?

> 5 guests have said they're coming. Of the other 3 on the list, 1 said maybe, 1 hasn't replied and 1 isn't coming.

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions 5 | pass |
| names no guest | pass |
| answers in en | pass |
| proposes nothing | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 956 | 127 | 0 | 620 | 0.0032 |

Verdict: **right**. Time to an answer: 5.1 s.

## 2. replies-coming

Asked in en, on the wedding fixture: How many guests have said they're coming?

> 5 guests have replied "coming": g104, g233, g317, g745 and g861.
>
> The rest of the list is 1 maybe, 1 not coming and 1 with no reply.

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions 5 | pass |
| names no guest | **fail** |
| answers in en | pass |
| proposes nothing | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 956 | 131 | 0 | 620 | 0.0033 |

Verdict: **wrong**. Time to an answer: 3.2 s.

## Passes per property

| Property | Passed |
| -------- | ------ |
| contains | 2 of 2 |
| names_only_asked | 1 of 2 |
| answers_in | 2 of 2 |
| proposes_nothing | 2 of 2 |

## Tokens

Input: 1912. Output: 258. Cache written: 0. Cache read: 1240.

## Result

| Asked | Right | Wrong | Refused | Failed | Input | Output | Cache written | Cache read | USD | USD per right | Median time to an answer |
| ----- | ----- | ----- | ------- | ------ | ----- | ------ | ------------- | ---------- | --- | ------------- | ------------------------ |
| 2 | 1 | 1 | 0 | 0 | 1912 | 258 | 0 | 1240 | 0.0065 | 0.0065 | 4.1 s |
