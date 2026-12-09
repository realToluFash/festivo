# The assistant's record

Every assistant turn is a row in `assistant_interactions` (`AssistantInteraction`, written
by `InteractionRecorder`), whatever its outcome: what was sent to the model, what came
back, and the counts the meter reads (sc-75, sc-3989).

## Where a turn is asked

| Route                                                     | Policy                       | The row records                          |
| --------------------------------------------------------- | ---------------------------- | ---------------------------------------- |
| `POST /api/assistant/organisations/{organisationId}/chat` | `InOrganisation`, any member | the organisation, no event               |
| `POST /api/assistant/events/{eventId}/chat`               | `InEvent(events.read)`       | the event, and the organisation it is in |

A turn is always asked within an organisation, so every row from 5 Dec 2026 names one
(sc-127459). The ids are bare columns with no foreign key: the row outlives the
organisation and the event, because billing reads its counts.

## What the organiser is looking at

A chat names what is on the screen as `resources`, a list of URIs, and never sends what
they hold (sc-78). The server reads each one through the method on a service that carries
`#[AssistantResource]` with its URI template, behind the asking person's grants
(`ToolReach`, as a tool loads an id), and writes what it read into the prompt's section.
Each context names the templates it accepts (`AssistantContext::resourceTemplates()`). An
unknown URI is a 400 naming it; an id out of reach is a 404, never a 403. The row keeps the
URIs in `resources` and the section as it was sent in `resourceContext`; the answer lists
them in `data.resources`.

## How long the text is kept

The text of a turn is `systemPrompt`, `userPrompt`, `resourceContext` and `response`. It
can hold a guest's name, the organiser's own words and anything else on the screen, so it
is kept for **30 days**, then erased (GDPR Art. 5(1)(e), sc-127459). `app:erase-assistant-text`
runs daily at 03:52 UTC (`config/crontab`) and sets the four columns to null and
`textErasedAt` to when it did. Everything else on the row stays as it was.

`InteractionEraser` erases early, at once and whatever the age:

- `eraseForEvent()`: every row recorded against that event;
- `eraseForOrganisation()`: every row recorded against that organisation.

A guest's erasure (sc-30193), the retention run and a deleted organisation's purge
(sc-30194) call these. A row erased once keeps its first `textErasedAt`, so any of the
three runs twice safely. Rows recorded before sc-127459 name no organisation or event and
are reached only by the 30-day job.

## Who reads it

No product screen reads interactions, and no route returns them. Reading one outside the
erasure job is operator database access only. `UsageCountedOnlyByTheMeterTest` fails for
any class outside the meter, the recorder and the eraser that names the table.
