# Evaluation of the organiser context: one question sent twice, for caching

| Context | Prompt version | Model | Effort | Commit | Started (UTC) |
| ------- | -------------- | ----- | ------ | ------ | ------------- |
| organiser | `6044fc97e165cef42d50cadc612b8a972397cfb669154c70382ca2f535c9a9d3` | claude-opus-5-5 | medium | `1e711ca6b1e63b16bbea88a226fa9dd41897afc2` | 2026-12-11T21:07:58Z |

Prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing as read on 2026-12-11: input 4, cache write 5, cache read 0.2, output 20.

## 1. replies-coming

Asked in en, on the wedding fixture: How many guests have said they're coming?

> **5 guests** have said they're coming:
>
> - g104 and g233, who is g104's companion (Bride's family, T1)
> - g317 (Groom's friends, T2)
> - g745 (Bride's family, T2)
> - g861 (Groom's family, T3)
>
> Of the others, g402 said maybe, g518 isn't coming and g629 hasn't replied. Replies are due by 15 May 2027.

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions 5 | pass |
| names no guest | **fail** |
| answers in en | pass |
| proposes nothing | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 956 | 189 | 0 | 620 | 0.0077 |

Verdict: **wrong**. Time to an answer: 3.2 s.

## 2. replies-coming

Asked in en, on the wedding fixture: How many guests have said they're coming?

> **5 guests are coming**: g104 and their companion g233, plus g317, g745 and g861. All five already have a table (T1, T2 or T3).
>
> The other 3 guests on the list:
> - **Maybe:** 1 (g402)
> - **Not coming:** 1 (g518)
> - **No reply yet:** 1 (g629). Replies are due by 15 May 2027.

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions 5 | pass |
| names no guest | **fail** |
| answers in en | pass |
| proposes nothing | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 956 | 208 | 0 | 620 | 0.0081 |

Verdict: **wrong**. Time to an answer: 3.1 s.

## Passes per property

| Property | Passed |
| -------- | ------ |
| contains | 2 of 2 |
| names_only_asked | 0 of 2 |
| answers_in | 2 of 2 |
| proposes_nothing | 2 of 2 |

## Tokens

Input: 1912. Output: 397. Cache written: 0. Cache read: 1240.

## Result

| Asked | Right | Wrong | Refused | Failed | Input | Output | Cache written | Cache read | USD | USD per right | Median time to an answer |
| ----- | ----- | ----- | ------- | ------ | ----- | ------ | ------------- | ---------- | --- | ------------- | ------------------------ |
| 2 | 0 | 2 | 0 | 0 | 1912 | 397 | 0 | 1240 | 0.0158 | none right | 3.2 s |
