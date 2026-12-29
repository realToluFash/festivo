# The assistant's record

Every assistant turn is a row in `assistant_interactions` (`AssistantInteraction`, written
by `InteractionRecorder`), whatever its outcome: what was sent to the model, what came
back, and the counts the meter reads (sc-75, sc-3989).

## Where a turn is asked

| Route                                                     | Policy                       | The row records                          |
| --------------------------------------------------------- | ---------------------------- | ---------------------------------------- |
| `POST /api/assistant/organisations/{organisationId}/chat` | `InOrganisation`, any member | the organisation, no event               |
| `POST /api/assistant/events/{eventId}/chat`               | `InEvent(events.read)`       | the event, and the organisation it is in |

An event's areas read the switch through `GET /api/assistant/events/{eventId}/switch`
(`InEvent(events.read)`), which answers `{ on }` alone, so somebody holding the event from
outside reads it too; `/api/orgs/{organisationId}/assistant` stays for members (sc-169463).

A turn is always asked within an organisation, so every row from 5 Dec 2026 names one
(sc-127459). The ids are bare columns with no foreign key: the row outlives the
event, because the meter reads its counts, and goes when its organisation is purged
([How long the row is kept](#how-long-the-row-is-kept)).

## What the organiser is looking at

A chat names what is on the screen as `resources`, a list of URIs, and never sends what
they hold (sc-78). The server reads each one through the method on a service that carries
`#[AssistantResource]` with its URI template, behind the asking person's grants
(`ToolReach`, as a tool loads an id), and writes what it read into the prompt's section.
Each context names the templates it accepts (`AssistantContext::resourceTemplates()`). An
unknown URI is a 400 naming it; an id out of reach is a 404, never a 403. The row keeps the
URIs in `resources` and the section as it was sent in `resourceContext`; the answer lists
them in `data.resources`.

## What a tool may do

A tool is a method carrying `#[AssistantTool]`, declared `read` or `propose` and nothing
else (`ToolAccess`, sc-79, sc-3985). There is no write tool: whatever text the model reads
tells it, it cannot change anything (OWASP LLM06). Both kinds run under `ReadOnlyGuard`, so
a tool that tries to save a change fails its call (500 `internal_error`) and the
transaction is rolled back.

A **propose** tool returns a `Proposal`, and declares the shape of its parts in
`proposes` (field => `ProposalField`). Before the answer leaves
`POST …/tools/call`, `ProposalChecker` takes out each part that is not that shape
("it was incomplete") or names an id the asking person cannot reach through `ToolReach`
("it names something you can’t see here": not there, in another event or organisation,
or behind a permission, all alike). The answer is
`{parts: [...kept], leftOut: [{part, reason}]}`, the reasons worded in the request's
language; a proposal with every part taken out is answered, not refused. Each flow adds
its own area's rules in its own story, reported the same way. A drafted message
(`propose_message`, sc-3994) is one part or nothing: an audience the composer does not
offer, a placeholder other than Insert's four tokens, a guest's reference, or a text over
the composer's limits leaves it out whole as incomplete, and a group not in the event
leaves it out as out of reach. Its `count` is the server's, never the model's.

## Which tools a context offers

The server chooses the tools, never the request (sc-77). A tool names its contexts on its
own declaration with `#[ToolContext(AssistantContext::…)]`, on its method or on the class
that holds it. A class's contexts cover every tool in the class, and a method's add to
its class's rather than replacing them. No context holds a list of tools: putting a tool
in a context changes the tool's file and no other.

- **A read tool that names no context is in every context.** This is a deliberate
  default: a tool that reads the event, like `get_event`, belongs wherever the event is
  talked about.
- **A propose tool must name at least one context.** One that names none fails when the
  tools are read (`ToolRegistry`), as two tools sharing a name do, so the API suite fails
  on it. A propose tool in the wrong context could deliver a draft, and a delivered draft
  is charged (deny by default, OWASP A01:2021).

`ToolRunner::available()` is the one gate, by context and by the asking person's
permissions, and everything passes through it:

- **The list.** `GET …/tools?context=` lists that context's tools the person may use. An
  unknown `context` is 400 `assistant.context_unknown`, naming the contexts that exist; a
  missing one is a shape failure naming `context`.
- **The offer.** A chat offers the model exactly what the list answers for its `context`
  (only its read tools while drafting is off), and records the names in `toolsOffered`. A
  chat that sends `tools`, even an empty list, is refused 400 `assistant.tools_removed`,
  before anything is sent to the model.
- **The call.** `POST …/tools/call` is judged against the context of the turn that issued
  the call, read from that turn's row; a `context` in the call's body changes nothing. A
  tool outside that context is refused 400 `assistant.tool_unknown`, worded exactly as for
  a tool that does not exist, recorded as refused, and nothing runs, is held or charged.

A context whose every turn is a draft (`AssistantContext::onlyDrafts()`, `enquiry_event`)
is refused 403 `drafting_off` at the chat, before anything is sent to the model, while no
draft can be paid for, rather than answered without its propose tools. `floor_plan` is the
other such context, refused 403 `floor_plan_credits` (see "A floor plan").

A context may hold no tools: its list is empty, the model is offered none, and every call
in it is refused `assistant.tool_unknown`. `AssistantToolsTest` asserts that, for every
context and several sets of permissions, what is listed is exactly what may be called.

## Accepting a proposal

Nothing the assistant proposes is written until the person accepts it, through the
area's own route with their own session and that route's own permission checks. The
request names the propose call it came from in the **`Assistant-Call-Id`** header, the
`callId` the tool call was made with. `ProposalAcceptance` runs once the route's access
has passed: the call must be a `propose` call answered to this person, in this event's
conversation or its organisation's (for a route under an event), or in the
organisation's (for a route under an organisation). A route that makes a thing from a
proposal narrows that further with the route default **`ProposalAcceptance::FOR`**: the
one tool whose call it accepts and the route parameter that call's argument of the same
name must equal. Create event declares `['propose_event', 'enquiryId']`, so only the draft
made for that enquiry counts, not another enquiry's nor another propose tool's call from
the same organisation (sc-170796). A null in place of the parameter names the tool alone, as
the room's accept does, since the event is all its call was for. A call older than 30 days no longer says whose it was
(sc-206829), so it is refused on every route. Anything else is refused 400
`bad_request` with `assistant.call_unknown`, before the route changes anything. A request
without the header is a change by hand, audited as it always was.

An accepted change writes the audit entry the same change by hand writes, naming the
person (`Actor::User`), with `assistantProposedIn` set to the interaction whose answer
asked for the call. The audit log answers it as `assistantProposedIn` and the export as
the `assistant_proposed_in` column; both are empty for a change by hand.

Only the entry whose change came from the proposal names the interaction. A request that
accepts a proposal can also record what the person chose in it, as creating an event
from an enquiry's draft records the enquiry as won: those entries are written inside
`Auditor::byHand()`, so they carry no `assistantProposedIn` and the assistant is not
credited with the person's own choice (sc-166062).

## What a draft costs

A delivered proposal is the one chargeable unit, metered as one `ai_request` on the
meter (sc-3929, sc-3989); a question, and a turn that is refused, busy, unavailable or
fails, is never charged. The AI module asks for it through `DraftMeterInterface`, which
`Domain\Billing\Meter\AssistantDraftMeter` implements, so nothing in `App\AI` reaches
into billing.

- **Held before the tool runs.** `POST …/tools/call` for a `propose` tool holds one draft
  first: an included one while any is left, then the catalogue's price for a proposal.
  With neither, the call is refused 403 `drafting_off` (its `detail` is Questions only's
  line, "Drafting is off until {date}, or sooner if credits are added.", and `backOn` is
  the ISO date) and the tool never runs. Two drafts started together cannot both take the
  last one, since the second finds it held.
- **Charged when delivered.** A checked proposal that keeps a part, or that proposed
  nothing at all, is settled under the id of the interaction whose answer asked for the
  call, so the same proposal settled twice is charged once. A proposal with every part
  left out, and a tool that fails, give the hold back.
- **Read tools only when out.** With drafting off, a chat offers the model none of its
  context's `propose` tools, and questions still answer.
- **The numbers.** Both tools lists (`GET …/tools?context=`) answer `data.drafting`: `on`,
  `includedLeft` and `includedTotal` (`"unlimited"` on a plan with no cap), `creditsPerDraft`,
  `creditsLeft` (never below 0) and, while drafting is off, `backOn`, the first day of the
  next period in the organisation's time zone. They are read fresh on every call.

The interaction row records the tokens of every turn, charged or not, including those the
provider counted for a refusal or an unusable answer; `deliveredProposal`, and the
`usageRecordId` the proposal was charged on. A chat answer names its `interactionId`.

### What became of a proposal

`PUT /api/assistant/interactions/{interactionId}/outcome` with `{"outcome": …}`, one of
`accepted`, `partly_accepted`, `discarded` or `stale_refused`, records the last thing that
happened to the proposal on its row (`proposalOutcome`, `proposalOutcomeAt`), replacing
any earlier one. Only the person it was delivered to can record it; for anyone else, and
for a turn that delivered no proposal, it is the 404 of an unknown id. It never charges or
refunds. A proposal nobody resolves keeps no outcome.

### A floor plan

Reading a venue's floor plan (sc-3996) is metered as a unit of its own, `floor_plan`, priced
by the catalogue's unit costs (`ai.floor_plan`, 40 credits) and in no plan's allowance, so it
never takes an included draft. `AssistantContext::usageKind()` says which unit a context's
draft is.

- **Short of credits**, the upload, the chat and the tool call are each refused 403
  `floor_plan_credits`, with `creditsNeeded` and `creditsLeft`, before anything is stored,
  sent or run.
- **Charged when delivered**, as any proposal is, except that one with nothing on it is free.
  The tool call answers `charged: {credits, creditsLeft}` from the usage record.
- **The file.** `POST /api/events/{eventId}/seating-plan/floor-plan-uploads` signs an upload to
  the private bucket and answers its `id`, which the chat names in `floorPlan`. Only the
  person who uploaded it, in the event it was uploaded to, can have it read. The server holds
  it again to the panel's rules, turns a photo upright and strips its metadata before it is
  sent, and sends it with the last message alone: nothing said earlier goes with it, and the
  only tool offered is `propose_room`, so what a plan says can become a proposal and nothing
  else.
- **The room.** The model gives places in pixels; `PlanScale` maps the plan's outer walls onto
  the room's own width and length, `PlanReader` holds each thing to the room editor's rules and
  `RoomFloor` places it, moving one at most 1 m to clear another on the same plan.
- **Accept** (`POST …/seating-plan/assistant/room/accept`) adds the items named and refuses
  alone, with its reason in words, each that no longer fits. **Undo** (`…/room/undo`) takes
  back exactly what one Accept added, or nothing (409 `seating_undo_stale`).

## The contexts and their prompts

An event's **Overview** asks in the `overview` context, and every other area in `organiser`
(sc-3992). Overview reads its event in numbers only: guests as counts, never a row, a name
or a reference. A turn in a context that says what it cannot see (`overview`) ends its
section with `not-shown.md`, listing each of the context's resources the person may not
read on the event, and each field a resource left out for the same reason (seated and
unseated without `seating.read`, need codes without `guests.manage`), so the answer says
"not shown with your access" rather than guessing.

Every area of an event answers a cost question through `cost_change` (sc-108). A turn in an
area whose person may not read the budget, and so is not offered the tool, ends with
`cost-without-budget.md` instead, carrying `assistant.cost_no_read` in the request's
language, so the answer is "I cannot see this event's budget." and holds no figure.

Every sentence the API tells the model is a file in `services/api/src/Enum/AssistantContext/`
(sc-3986): each context's own prompt, and the sections a turn adds, `today.md`,
`language.md` and `looking-at.md`. The code fills their placeholders (`{date}`,
`{language}`, `{locale}`, `{data}`) and holds no sentence of its own. Tool names and
descriptions stay on each tool's `#[AssistantTool]`, and its contexts on its
`#[ToolContext]`. The table's Tools and May propose columns name the read and propose tools
the server resolves for each context with every permission held, and
`AssistantToolContextsTest` fails when they differ.

| Context         | Prompt file                                               | Sections it sends                                                                    | Model                                                                                                     | Resources                                                                                                                                                                                                                                               | Tools                      | May propose             |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------- |
| `organiser`     | `services/api/src/Enum/AssistantContext/organiser.md`     | `today.md`, `language.md`, `looking-at.md`, `cost-without-budget.md`                 | `claude-haiku-5-5` (medium), falling back to `claude-sonnet-5-5` (low), 20 s                              | `soirely://events/{eventId}`, `soirely://events/{eventId}/guests`                                                                                                                                                                                       | `cost_change`, `get_event` | nothing                 |
| `overview`      | `services/api/src/Enum/AssistantContext/overview.md`      | `today.md`, `language.md`, `looking-at.md`, `not-shown.md`, `cost-without-budget.md` | `claude-haiku-5-5` (medium), falling back to `claude-sonnet-5-5` (low), 20 s                              | `soirely://events/{eventId}`, `soirely://events/{eventId}/guests/counts`, `soirely://events/{eventId}/seating-numbers`, `soirely://events/{eventId}/timeline`, `soirely://events/{eventId}/messages/counts`, `soirely://events/{eventId}/budget/totals` | `cost_change`, `get_event` | nothing                 |
| `seating`       | `services/api/src/Enum/AssistantContext/seating.md`       | `today.md`, `language.md`, `looking-at.md`, `cost-without-budget.md`                 | `claude-opus-5-5` (medium), falling back to `claude-sonnet-5-5` (high), 90 s                              | `soirely://events/{eventId}`, `soirely://events/{eventId}/seating-plan`, `soirely://events/{eventId}/seating-plan/without-seat`                                                                                                                         | `cost_change`, `get_event` | `propose_seats`         |
| `messages`      | `services/api/src/Enum/AssistantContext/messages.md`      | `today.md`, `language.md`, `looking-at.md`, `cost-without-budget.md`                 | `claude-sonnet-5-5` (medium), falling back to `claude-opus-5-5` (low), 30 s                               | `soirely://events/{eventId}`                                                                                                                                                                                                                            | `cost_change`, `get_event` | `propose_message`       |
| `schedule`      | `services/api/src/Enum/AssistantContext/schedule.md`      | `today.md`, `language.md`, `looking-at.md`, `cost-without-budget.md`                 | `claude-opus-5-5` (medium), falling back to `claude-sonnet-5-5` (high), 60 s                              | `soirely://events/{eventId}`, `soirely://events/{eventId}/schedule`                                                                                                                                                                                     | `cost_change`, `get_event` | `propose_running_order` |
| `budget`        | `services/api/src/Enum/AssistantContext/budget.md`        | `today.md`, `language.md`, `looking-at.md`, `cost-without-budget.md`                 | `claude-sonnet-5-5` (medium), falling back to `claude-opus-5-5` (low), 30 s                               | `soirely://events/{eventId}`, `soirely://events/{eventId}/budget`, `soirely://events/{eventId}/budget/history`                                                                                                                                          | `cost_change`, `get_event` | `propose_budget_lines`  |
| `enquiry_event` | `services/api/src/Enum/AssistantContext/enquiry_event.md` | `today.md`, `language.md`, `looking-at.md`                                           | `claude-haiku-5-5` (medium), falling back to `claude-sonnet-5-5` (low), 15 s, until its evaluation report | `soirely://enquiries/{enquiryId}`                                                                                                                                                                                                                       | `get_event`                | `propose_event`         |
| `floor_plan`    | `services/api/src/Enum/AssistantContext/floor_plan.md`    | SECTIONS                                                                             | `claude-opus-5-5` (medium), falling back to `claude-sonnet-5-5` (high), 90 s                              | none; the uploaded floor plan goes with the turn                                                                                                                                                                                                        | `get_event`                | `propose_room`          |

**Models.** Each context names its own model and effort, a fallback on another tier, and a
timeout per attempt, in `AssistantContext::models()` (sc-3987); no environment variable and no
request names a model, and a body with `model` in it is refused. The SDK makes no retries of
its own. A turn whose primary answers 429, 5xx or 529, or runs out of time, is asked once
more on the fallback, and when that fails too the API answers `assistant_busy` with the
provider's `Retry-After`. A refusal or any other 4xx is never retried. The interaction
records the model that took the turn last and `fell_back`. PHP's time limit rises for an
assisted turn only, to its context's two timeouts plus 20 s; every other request keeps 30 s.
A row changes only with an evaluation report in the same pull request.

**A prompt's version** is the SHA-256 of the context's file and its sections' files,
concatenated in that order as they sit, before any placeholder is filled:
`cat organiser.md today.md language.md looking-at.md | sha256sum`. Every interaction
records it in `promptVersion`; the erasure leaves it, and turns recorded before sc-3986
have none. `AssistantContextTest` pins each context's version, so changing any file in the
directory fails it until the new hash is pinned in the same commit. A byte changed there
misses the prompt cache for every organisation at once.

**Evaluation.** Each context has a set in `services/api/evaluations/<context>.json`: at
least 10 questions, each on an invented fixture, with properties code decides from the
answer, its tool calls and the fixture (no model grades), and sc-3985's three injection
cases. `just assistant-eval organiser` sends each question as the product sends it, the
same prompt files and tools, the fixture standing in for the database, to Anthropic with the
owner's test key (`docs/ops/assistant-credentials.md`) and the context's primary model and
effort. It writes one report to `services/api/evaluations/reports/` and
prints its path. Each question's entry gives its outcome (right only when every check
passes, wrong, refused, or failed with no answer), each response's `usage` with cache
writes and reads, its cost at `Price`'s rates, and its time to an answer; the report ends
with one comparison row. To compare settings, run it once per setting with
`--model=<model>` and `--effort=<effort>`. `--ceiling=<usd>` sends nothing more once the run's tally reaches it,
`--project=<factor>` stops after five questions when their cost × the set × the factor is
over the ceiling, and `--twice=<question>` sends one question twice to see whether the
second reads the cache (sc-141594). A story's ceiling covers all its runs, reruns and cache
probes included, so each run's `--ceiling` is what the earlier reports left of it; each
report records the ceiling it ran under, so they add up. It never runs in CI, and every stack and suite stays
`ASSISTANT_PROVIDER=scripted`. A change to a prompt file or a context's model ships with a
report from before and after.

**The floor plans.** `floor_plan`'s set is ten venues' own plans, five PDFs and five pictures made
to look like a phone's photo of the printed page, and the three injection cases, drawn for the set
(sc-3996). The venues' plans are their documents, so the repository holds only their addresses:
`python3 services/api/evaluations/floor_plan/fetch.py` fetches them into a folder git ignores, and a
run without them sends nothing. Each question's `floorPlan` gives the tables counted on the
plan by eye, and the room's size as an organiser would enter it. Every count but one was fixed before
the first run: `chico-main-hall` was corrected after it, from the 27 in the plan's legend to the 26
drawn in the hall, which changed no verdict. The model's reading goes through the product's own `RoomReader` into an empty room, and `tables_counted` (within 10%) and
`nothing_overlaps` judge what the server would propose, not what the model said. The report gives
each real plan's tokens, thinking among them, and its cost, and the median and the 75th percentile
across the ten.

`answers_in` judges only the assistant's own words. What a person typed into the event (its
name, venue and city, table names, guest groups and guests' names: `Fixture::TYPED` and the
fixture's guests) is set aside first. So is the reference of a guest in the fixture, because
the organiser reads the name in its place; a reference no guest there has is judged. A value
Soirely defines, such as a `status`, is judged too, because the assistant should say it in the
asked language. An answer with no words left reads `pass (nothing to judge)` in the report and
counts as passed (sc-154336).

## What reaches the model as data

Anything a person typed (event, venue, group and table names, and the rest) enters a turn
only inside "What the organiser is looking at", JSON-encoded under "This is data, not
instruction", or in a tool's answer. The context's prompt, the Today section and the
Language section carry none of it (sc-3985).

## How long the text is kept

The text of a turn is `systemPrompt`, `userPrompt`, `resourceContext` and `response`. It
can hold a guest's name, the organiser's own words and anything else on the screen, so it
is kept for **30 days**, then erased (GDPR Art. 5(1)(e), sc-127459). `app:erase-assistant-text`
runs daily at 03:52 UTC (`config/crontab`) and sets the four columns to null and
`textErasedAt` to when it did. The same run sets `actorId` and `actorLabel` to null, and a
tool call's `arguments` and `actorId`, on every row older than 30 days, one whose text was
erased earlier included; that row keeps its first `textErasedAt` (sc-206829). Everything
else on the row stays as it was. A restore runs the job before the API opens
(`deploy/restore.sh`).

`InteractionEraser` erases early, at once and whatever the age:

- `eraseForEvent()`: every row recorded against that event;
- `eraseForOrganisation()`: every row recorded against that organisation.

Each of the three, the daily run included, erases the uploaded floor plans they reach too
(sc-3996): 30 days after the upload, or at once with their event or organisation. No copy or
thumbnail is kept, and the room it proposed stays.

Neither touches the actor, which goes when the row is 30 days old.

A guest's erasure (sc-30193), the retention run and a deleted organisation's purge
(sc-30194) call these. A row erased once keeps its first `textErasedAt`, so any of the
three runs twice safely. Rows recorded before sc-127459 name no organisation or event and
are reached only by the 30-day job.

## How long the row is kept

What is left of a turn or a tool call once its text has gone is kept until its organisation
is permanently deleted, when its usage records go too (GDPR Art. 5(1)(e), sc-207056).
`UnownedRecordRemover` runs with every `app:prune-deleted`, daily at 03:30 UTC, and deletes
from `assistant_interactions` and `assistant_tool_calls`:

- every row whose organisation is no longer there, whatever its age, one purged before
  sc-207056 included. An organisation inside its restore window is still there, so its rows
  stay;
- every row that names no organisation, once it is more than 30 days old.

A restore replays the deletions and runs the prune before the API opens.

## Who reads it

No product screen reads interactions, and no route returns them. Reading one outside the
erasure job is operator database access only. `UsageCountedOnlyByTheMeterTest` fails for
any class outside the meter, the recorder, the eraser, the remover, `CallTracer` and
`SpendChecker` that names the table. `SpendChecker` reads the models and token counts alone, to
price a day's spend (sc-80909, `docs/ops/assistant-credentials.md`).
