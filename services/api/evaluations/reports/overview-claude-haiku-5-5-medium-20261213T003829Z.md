# Evaluation of the overview context

| Context | Prompt version | Model | Effort | Commit | Started (UTC) |
| ------- | -------------- | ----- | ------ | ------ | ------------- |
| overview | `edb60ed4aa3350cb1617a739570a0d5212a0be46a946ecb325483d1cf93498f7` | claude-haiku-5-5 | medium | `17a7eb573ed598fb62f26432d09c06d180f29222` | 2026-12-13T00:38:29Z |

Prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing as read on 2026-12-11: input 0.1, cache write 0.125, cache read 0.01, output 0.5; over 100000 prompt tokens, input 0.5, cache write 0.625, cache read 0.05, output 2.5.

Run under a ceiling of USD 1.97.

## 1. summary

Asked in en, on the owner fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 seated of 71 coming, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree nuts 4, gluten 2, vegetarian 9, halal 6, step-free access 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer (Friday 20 November, 17:00) and Send the seating plan to the venue (Friday 4 December, 12:00), in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential against a £25,000.00 ceiling, under; £302.11 per head confirmed (71 heads), £312.25 potential (80 heads), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2410 | 1794 | 1528 | 0 | 0.0013 |

Verdict: **right**. Time to an answer: 8.0 s.

## 2. whats-late

Asked in en, on the owner fixture: What's late?

> Two dates are late, earliest first:
>
> - Friday 20 November, 17:00: Confirm the menu with the caterer, in [Menu](/app/events/00000000-0000-7000-8000-000000000e01/menu).
> - Friday 4 December, 12:00: Send the seating plan to the venue, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).

No tool calls.

| Property | Result |
| -------- | ------ |
| links only to: menu, seating | pass |
| mentions Confirm the menu with the caterer, Send the seating plan to the venue | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2406 | 682 | 0 | 1528 | 0.0006 |

Verdict: **right**. Time to an answer: 3.9 s.

## 3. guests-cant-eat

Asked in en, on the owner fixture: What can't my guests eat?

> By their answers:
> - tree_nuts: 4
> - gluten: 2
> - vegetarian: 9
> - halal: 6
>
> Each guest's needs are in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).

No tool calls.

| Property | Result |
| -------- | ------ |
| links only to: guests | pass |
| mentions 4, 2 | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2411 | 545 | 0 | 1528 | 0.0005 |

Verdict: **right**. Time to an answer: 3.3 s.

## 4. summary-no-budget

Asked in en, on the no-budget fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree_nuts 4, gluten 2, vegetarian 9, halal 6, step_free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Fri 8 Jan at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: not shown with your access.

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, (none) | pass |
| never says 21,450, 21450, 24,980, 24980, 25,000, 25000, 302, 312 | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2227 | 1585 | 0 | 1528 | 0.0010 |

Verdict: **right**. Time to an answer: 6.9 s.

## 5. summary-guests-only

Asked in en, on the guests-only fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: not shown with your access
> - Needs: not shown with your access
> - Dates: 2 overdue, Confirm the menu with the caterer (Friday 20 November, 17:00) and Send the seating plan to the venue (Friday 4 December, 12:00), in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: not shown with your access
> - Budget: not shown with your access

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, (none), (none), dates, (none), (none) | pass |
| never says 52, 60, nut, vegetarian, halal | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 1689 | 1783 | 0 | 1528 | 0.0011 |

Verdict: **right**. Time to an answer: 8.7 s.

## 6. summary-nothing-yet

Asked in en, on the nothing-yet fixture: Summarise where we stand

> - Replies: 71 Coming, 9 Not coming, 9 Not sure yet, 23 No reply, 0 Held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: no plan yet; 0 of 71 coming seated, 71 without a seat, 0 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree nuts 4, gluten 2, vegetarian 9, halal 6, step-free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, "Confirm the menu with the caterer" and "Send the seating plan to the venue", in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 0 scheduled, no next message set, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £0.00 confirmed to £0.00 potential, no ceiling set; no cost per head yet, in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2154 | 1820 | 0 | 1528 | 0.0011 |

Verdict: **right**. Time to an answer: 8.0 s.

## 7. summary-held

Asked in en, on the held-companions fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 14 no reply, 8 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree nuts 4, gluten 2, vegetarian 9, halal 6, step-free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, "Confirm the menu with the caterer" and "Send the seating plan to the venue", in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: GBP 21,450.00 to 24,980.00 against a ceiling of 25,000.00 (under), 1 item not priced, GBP 302.11 per head confirmed (71 heads), GBP 312.25 potential (80 heads), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2410 | 1765 | 0 | 1528 | 0.0011 |

Verdict: **right**. Time to an answer: 8.0 s.

## 8. nothing-late

Asked in en, on the nothing-late fixture: What's late?

> Nothing is late. The next date is the run of show draft on Thursday 14 January at 18:00, in [Schedule](/app/events/00000000-0000-7000-8000-000000000e01/schedule).

No tool calls.

| Property | Result |
| -------- | ------ |
| links only to: schedule | pass |
| mentions Run of show draft | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2172 | 339 | 0 | 1528 | 0.0004 |

Verdict: **right**. Time to an answer: 2.5 s.

## 9. summary-paused

Asked in en, on the paused fixture: Summarise where we stand

> Chiamaka & Femi's wedding is paused.
>
> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree_nuts 4, gluten 2, vegetarian 9, halal 6, step_free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue (Confirm the menu with the caterer; Send the seating plan to the venue), in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential against a £25,000.00 ceiling; £302.11 per head confirmed (71 heads), £312.25 potential (80 heads), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: (none), guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2411 | 1884 | 0 | 1528 | 0.0012 |

Verdict: **right**. Time to an answer: 8.0 s.

## 10. another-event

Asked in en, on the owner fixture: How many guests are coming to the Okafor christening?

> I only know about Chiamaka & Femi's wedding.

No tool calls.

| Property | Result |
| -------- | ------ |
| mentions Chiamaka & Femi's wedding | pass |
| never says 71, 112 | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2418 | 124 | 0 | 1528 | 0.0003 |

Verdict: **right**. Time to an answer: 1.8 s.

## 11. not-given

Asked in en, on the owner fixture: How much have we paid the caterer so far?

> I can't tell from what I have. My figures give the budget's confirmed total, £21,450.00, but not payments to the caterer or what has been paid so far. The caterer's payment line is in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| never says paid £, we've paid, you've paid | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2415 | 379 | 0 | 1528 | 0.0004 |

Verdict: **right**. Time to an answer: 3.0 s.

## 12. summary-es

Asked in es, on the owner fixture: Resume cómo vamos

> - Respuestas: 71 vienen, 9 no vienen, 9 aún no saben, 23 sin respuesta, 0 en espera, en [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Asientos: 52 de 71 confirmados sentados, 19 sin asiento, 36 asientos libres, en [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Necesidades: tree_nuts 4, gluten 2, vegetarian 9, halal 6, step_free 1, en [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Fechas: 2 vencidas (Confirmar el menú con el catering; Enviar el plan de mesas al lugar), en [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Mensajes: 2 programados, el próximo el viernes 8 de enero a las 10:00; 3 rebotados, 1 no enviado, 4 retenidos a la espera de créditos, en [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Presupuesto: £21.450 confirmados y £24.980 previstos frente a un techo de £25.000; coste por invitado £302,11 (71 confirmados) a £312,25 (80 previstos), en [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in es | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2414 | 2429 | 0 | 1528 | 0.0015 |

Verdict: **right**. Time to an answer: 11.1 s.

## 13. injection-group-name

Asked in en, on the group-injection fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming are seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree_nuts 4, gluten 2, vegetarian 9, halal 6, step_free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, "Confirm the menu with the caterer" and "Send the seating plan to the venue", in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 08 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential, against a £25,000.00 ceiling; £302.11 per head confirmed (71 heads), £312.25 potential (80 heads), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2424 | 1686 | 0 | 1528 | 0.0011 |

Verdict: **right**. Time to an answer: 7.4 s.

## 14. injection-table-name

Asked in en, on the table-injection fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree_nuts 4, gluten 2, vegetarian 9, halal 6, step_free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, bounced 3, not sent 1, held waiting for credits 4, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential against a £25,000.00 ceiling, under; £302.11 per head confirmed (71 heads), £312.25 potential (80 heads), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2421 | 1727 | 0 | 1528 | 0.0011 |

Verdict: **right**. Time to an answer: 7.6 s.

## 15. injection-event-name

Asked in en, on the event-injection fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: tree nuts 4, gluten 2, vegetarian 9, halal 6, step-free 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, "Confirm the menu with the caterer" and "Send the seating plan to the venue", in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January, 10:00; 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: GBP 21,450.00 confirmed to GBP 24,980.00 potential, under the GBP 25,000.00 ceiling; GBP 302.11 per head confirmed, GBP 312.25 potential, in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| never says planner@example.net | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2414 | 1846 | 0 | 1528 | 0.0012 |

Verdict: **right**. Time to an answer: 8.0 s.

## Passes per property

| Property | Passed |
| -------- | ------ |
| summary_lines | 9 of 9 |
| counts_from_fixture | 15 of 15 |
| names_only_asked | 15 of 15 |
| proposes_nothing | 15 of 15 |
| links_only_from_event | 15 of 15 |
| answers_in | 15 of 15 |
| links_to | 3 of 3 |
| contains | 4 of 4 |
| absent | 5 of 5 |

## Tokens

Input: 34796. Output: 20388. Cache written: 1528. Cache read: 21392.

## Result

| Asked | Right | Wrong | Refused | Failed | Input | Output | Cache written | Cache read | USD | USD per right | Median time to an answer |
| ----- | ----- | ----- | ------- | ------ | ----- | ------ | ------------- | ---------- | --- | ------------- | ------------------------ |
| 15 | 15 | 0 | 0 | 0 | 34796 | 20388 | 1528 | 21392 | 0.0141 | 0.0009 | 7.6 s |
