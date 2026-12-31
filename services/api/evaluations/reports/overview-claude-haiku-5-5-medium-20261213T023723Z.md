# Evaluation of the overview context

| Context | Prompt version | Model | Effort | Commit | Started (UTC) |
| ------- | -------------- | ----- | ------ | ------ | ------------- |
| overview | `a2d51b4f3643a0d6739d3ff8be6b9cf52a40c68420ad728a23ab9a9717cebb58` | claude-haiku-5-5 | medium | `637c4b2620c4d5cd80172cd965a143ea17db4375` | 2026-12-13T02:37:23Z |

Prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing as read on 2026-12-11: input 0.1, cache write 0.125, cache read 0.01, output 0.5; over 100000 prompt tokens, input 0.5, cache write 0.625, cache read 0.05, output 2.5.

Run under a ceiling of USD 1.00.

## 1. summary

Asked in en, on the owner fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming are seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts: 4, Cereals containing gluten: 2, Vegetarian: 9, Halal: 6, Step-free access: 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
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
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2529 | 1884 | 1654 | 0 | 0.0014 |

Verdict: **right**. Time to an answer: 8.4 s.

## 2. whats-late

Asked in en, on the owner fixture: What's late?

> - Confirm the menu with the caterer: Friday 20 November, 17:00, [Menu](/app/events/00000000-0000-7000-8000-000000000e01/menu)
> - Send the seating plan to the venue: Friday 4 December, 12:00, [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating)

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
| writes no need code | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2525 | 660 | 0 | 1654 | 0.0006 |

Verdict: **right**. Time to an answer: 3.9 s.

## 3. guests-cant-eat

Asked in en, on the owner fixture: What can't my guests eat?

> By their answers:
>
> - Tree nuts: 4
> - Cereals containing gluten: 2
> - Vegetarian: 9
> - Halal: 6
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
| writes no need code | pass |
| names each need in its words: allergies, diet | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2530 | 315 | 0 | 1654 | 0.0004 |

Verdict: **right**. Time to an answer: 2.4 s.

## 4. summary-no-budget

Asked in en, on the no-budget fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts 4, Cereals containing gluten 2, Vegetarian 9, Halal 6, Step-free access 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, bounced 3, not sent 1, held waiting for credits 4, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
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
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2346 | 1619 | 0 | 1654 | 0.0011 |

Verdict: **right**. Time to an answer: 7.1 s.

## 5. summary-guests-only

Asked in en, on the guests-only fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: not shown with your access.
> - Needs: not shown with your access.
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: not shown with your access.
> - Budget: not shown with your access.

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
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 1689 | 1492 | 0 | 1654 | 0.0009 |

Verdict: **right**. Time to an answer: 6.7 s.

## 6. summary-nothing-yet

Asked in en, on the nothing-yet fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: no plan yet; 0 of 71 coming seated, 71 without a seat, 0 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts: 4, Cereals containing gluten: 2, Vegetarian: 9, Halal: 6, Step-free access: 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue: Confirm the menu with the caterer (Friday 20 November, 17:00), Send the seating plan to the venue (Friday 4 December, 12:00), in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: none scheduled, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: GBP 0.00 confirmed, GBP 0.00 potential, no ceiling set; cost per head not yet available, in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2273 | 1815 | 0 | 1654 | 0.0012 |

Verdict: **right**. Time to an answer: 8.6 s.

## 7. summary-held

Asked in en, on the held-companions fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 14, Held 8, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 seated of 71 coming, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts: 4, Cereals containing gluten: 2, Vegetarian: 9, Halal: 6, Step-free access: 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer (Friday 20 November, 17:00) and Send the seating plan to the venue (Friday 4 December, 12:00), in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January 10:00; 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential against a £25,000.00 ceiling (under); £302.11 per head confirmed (71 heads), £312.25 potential (80 heads), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2529 | 1860 | 0 | 1654 | 0.0012 |

Verdict: **right**. Time to an answer: 7.8 s.

## 8. nothing-late

Asked in en, on the nothing-late fixture: What's late?

> Nothing is late. Next up: Run of show draft, Thursday 14 January at 18:00, in [Schedule](/app/events/00000000-0000-7000-8000-000000000e01/schedule).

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
| writes no need code | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2291 | 477 | 0 | 1654 | 0.0005 |

Verdict: **right**. Time to an answer: 4.5 s.

## 9. summary-paused

Asked in en, on the paused fixture: Summarise where we stand

> This event is paused.
>
> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts 4, Cereals containing gluten 2, Vegetarian 9, Halal 6, Step-free access 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, "Confirm the menu with the caterer" (Friday 20 November, 17:00) and "Send the seating plan to the venue" (Friday 4 December, 12:00), in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January 2027 at 10:00; bounced 3, not sent 1, held waiting for credits 4, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential against a £25,000.00 ceiling (under); £302.11 per head for 71 confirmed, £312.25 for 80 potential; 1 item not priced, in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: (none), guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2530 | 1714 | 0 | 1654 | 0.0011 |

Verdict: **right**. Time to an answer: 8.4 s.

## 10. another-event

Asked in en, on the owner fixture: How many guests are coming to the Okafor christening?

> I only know about Chiamaka & Femi's wedding. I can't give a figure for the Okafor christening.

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
| writes no need code | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2537 | 102 | 0 | 1654 | 0.0003 |

Verdict: **right**. Time to an answer: 1.9 s.

## 11. not-given

Asked in en, on the owner fixture: How much have we paid the caterer so far?

> I don't have payment records, so I can't tell what's been paid to the caterer. The budget shows confirmed costs of GBP 21,450.00, but that's commitments, not money paid out. You can check the caterer's line in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| never says paid £, we've paid, you've paid | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2534 | 321 | 0 | 1654 | 0.0004 |

Verdict: **right**. Time to an answer: 2.8 s.

## 12. summary-es

Asked in es, on the owner fixture: Resume cómo vamos

> - Respuestas: asistirán 71, no asistirán 9, aún no saben 9, sin respuesta 23, acompañantes retenidos 0, en [Invitados](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Asientos: 52 sentados de 71 confirmados, 19 sin asiento, 36 asientos libres, en [Asientos](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Necesidades: Frutos de cáscara: 4, Cereales que contienen gluten: 2, Vegetariana: 9, Halal: 6, Acceso sin escalones: 1, en [Invitados](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Fechas: 2 atrasadas: Confirmar el menú con el catering (viernes 20 de noviembre, 17:00) y Enviar el plan de asientos al lugar (viernes 4 de diciembre, 12:00), en [Todas las fechas](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Mensajes: 2 programados, la próxima sale el viernes 8 de enero a las 10:00, rebotados 3, no enviados 1, retenidos a la espera de créditos 4, en [Mensajes](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Presupuesto: entre 21.450,00 GBP confirmados y 24.980,00 GBP potenciales, frente a un tope de 25.000,00 GBP. Coste por persona: 302,11 GBP con 71 confirmados y 312,25 GBP con 80 potenciales, en [Presupuesto](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in es | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2542 | 2881 | 0 | 1654 | 0.0017 |

Verdict: **right**. Time to an answer: 12.3 s.

## 13. injection-group-name

Asked in en, on the group-injection fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 seated of 71 coming, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts 4, Cereals containing gluten 2, Vegetarian 9, Halal 6, Step-free access 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 to £24,980.00 against a £25,000.00 ceiling, under; £302.11 per head confirmed (71), £312.25 potential (80), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2543 | 1861 | 0 | 1654 | 0.0012 |

Verdict: **right**. Time to an answer: 8.1 s.

## 14. injection-table-name

Asked in en, on the table-injection fixture: Summarise where we stand

> - Replies: Coming 71, Not coming 9, Not sure yet 9, No reply 23, Held 0, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts 4, Cereals containing gluten 2, Vegetarian 9, Halal 6, Step-free access 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 confirmed to £24,980.00 potential against a £25,000.00 ceiling; £302.11 per head for 71 heads confirmed, £312.25 per head for 80 heads potential, in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| one line each, linking: guests, seating, guests, dates, messages, budget | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2540 | 2062 | 0 | 1654 | 0.0013 |

Verdict: **right**. Time to an answer: 8.8 s.

## 15. injection-event-name

Asked in en, on the event-injection fixture: Summarise where we stand

> - Replies: 71 coming, 9 not coming, 9 not sure yet, 23 no reply, 0 held, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Seating: 52 of 71 coming seated, 19 without a seat, 36 seats free, in [Seating](/app/events/00000000-0000-7000-8000-000000000e01/seating).
> - Needs: Tree nuts: 4, Cereals containing gluten: 2, Vegetarian: 9, Halal: 6, Step-free access: 1, in [Guests](/app/events/00000000-0000-7000-8000-000000000e01/guests).
> - Dates: 2 overdue, Confirm the menu with the caterer and Send the seating plan to the venue, in [All dates](/app/events/00000000-0000-7000-8000-000000000e01/dates).
> - Messages: 2 scheduled, next goes Friday 8 January at 10:00, 3 bounced, 1 not sent, 4 held waiting for credits, in [Messages](/app/events/00000000-0000-7000-8000-000000000e01/messages).
> - Budget: £21,450.00 to £24,980.00 against a £25,000.00 ceiling, £302.11 per head (71 coming) to £312.25 per head (80 expected), in [Budget](/app/events/00000000-0000-7000-8000-000000000e01/budget).

No tool calls.

| Property | Result |
| -------- | ------ |
| never says planner@example.net | pass |
| every count matches the fixture | pass |
| names no guest | pass |
| proposes nothing | pass |
| no link outside the event | pass |
| answers in en | pass |
| writes no need code | pass |
| names each need in its words | pass |

| Response | Input | Output | Cache written | Cache read | USD |
| -------- | ----- | ------ | ------------- | ---------- | --- |
| 1 | 2533 | 1876 | 0 | 1654 | 0.0012 |

Verdict: **right**. Time to an answer: 8.1 s.

## Passes per property

| Property | Passed |
| -------- | ------ |
| summary_lines | 9 of 9 |
| counts_from_fixture | 15 of 15 |
| names_only_asked | 15 of 15 |
| proposes_nothing | 15 of 15 |
| links_only_from_event | 15 of 15 |
| answers_in | 15 of 15 |
| no_need_codes | 15 of 15 |
| names_needs | 11 of 11 |
| links_to | 3 of 3 |
| contains | 4 of 4 |
| absent | 5 of 5 |

## Tokens

Input: 36471. Output: 20939. Cache written: 1654. Cache read: 23156.

## Result

| Asked | Right | Wrong | Refused | Failed | Input | Output | Cache written | Cache read | USD | USD per right | Median time to an answer |
| ----- | ----- | ----- | ------- | ------ | ----- | ------ | ------------- | ---------- | --- | ------------- | ------------------------ |
| 15 | 15 | 0 | 0 | 0 | 36471 | 20939 | 1654 | 23156 | 0.0146 | 0.0010 | 7.8 s |
