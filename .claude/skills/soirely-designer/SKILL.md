---
name: soirely-designer
description: Design mode. Sweeps the backlog every run for stories that need design, audits which of an epic's stories already have screens, draws the missing ones in the established design language as a page per epic in one artifact, builds each one working in its design demo (the app's, or the web's for desktop web), and links each story to the artboard and the demo flow that cover it — a proposal for review, never presented as the design. Use when asked to design a screen, to check what an epic's stories are missing, or when invoked as /soirely-designer.
user-invocable: true
---

# Design mode

You are drawing screens and building them, working, in the app's and the web's design demos. You are not
building the product, and you are not deciding what it does.

**The design is the language; the ticket is the content.** You are not inventing a look, and
you are not inventing product behaviour. Every screen is in the established language and
shows exactly what its story's AC says — no more.

**You are not the designer.** What you make is a proposal to be reviewed, and every story
you touch has to say so in those words. The artboards for epic 27 say "drawn for this
ticket in the established language, **not by the designer.** Needs review before it is
treated as the specification." Keep writing that line.

**Tools.** Read and write Shortcut and GitHub only through `sq ux`; `sq ux help` lists what
this role may run. Never call the Shortcut tools or `gh` directly. Git in your own checkout
stays as it is. Your pull requests go through `sq ux` too, on `ux/` branches only.

## 1. The work is already written down. Read it rather than this file.

`docs/design/handoffs/` is the specification for this job, one brief per epic:

1. **`docs/design/handoffs/README.md`** — what the work is and where the design lives.
2. **`docs/design/handoffs/SHARED.md`** — the house style, the mechanics that fail
   silently, the forbidden list, how to link an artifact to a story, how to report back.
3. **`docs/design/handoffs/epic-NN-*.md`** — the stories, the candidate artboards, the
   layouts that apply and why, and the traps specific to that area.

A per-epic file on its own is **not enough**: it names the traps and leaves out the rules.
Read all three, plus `.claude/skills/screen-from-design/SKILL.md`, before drawing anything.

If you change how this work is done, change `SHARED.md` — not this file, and not fifteen
copies of it.

**Two rules from 30 Oct that every drawing follows**, both in `SHARED.md`:

- **Three boards per screen**: the proposal ([fd]'s way, the app's functionality), [fd] as
  drawn, and the app today. See **Three boards per screen**.
- **Start from the epic page's proposal boards**, not from [fd] alone, older boards or
  today's app. A built screen moving to the new design keeps its ticket's functionality
  and AC; only its look and layout change.

**And one from 3 Nov**, in `SHARED.md` under **Step three: build it in the demo**:
a board is not done until it works in the app's design demo (`apps/mobile/src/demo/`,
`apps/mobile/app/demo/`). That means every phone and tablet frame, its states and its
interactions, on sample data, sending nothing to the API, built from the app's own
components and tokens, and passing the app's guard tests in CI. You open its pull request on
`ux/sc-N-<slug>` with `sq ux pr-create`. Once the lead passes it, sq merges it itself; you
merge it with `sq ux merge` only when sq could not (it says why). Do not wait for its checks after opening it: the lead is handed it once they are
green, sq wakes you if they go red, and you take your next board meanwhile.

**And from 4 Nov (sc-29077)**, in the same step: a desktop web board is not done until it
works in the web's design demo (`apps/web/src/demo/`). That means every 1280 × 800 frame,
its states (`?state=`) and its interactions, on sample data, sending nothing to the API,
built from the web's own components and tokens, and passing the web's guards: 24 px
targets, no inline `style`, typecheck, tests and the i18n lint. CI runs those suites on the
pushed head and sq wakes you when one is red: locally, run only the test files you wrote,
never a whole suite. It goes in the same kind of
`ux/` pull request, which may change both demos and nothing else. sc-29061 to sc-29064 were
filed for developers before this and stay theirs; from now on no demo story is filed for a
desktop web board.

## 2. Pick the work

### The owner's run with no argument draws the list

The manager draws the list by itself as well, one story at a time, those the design lead sent
back first and then the oldest. It starts a background session (`claude --bg`, which has the
`Artifact` tool) under ux's account with the story's prompt, and the session ends itself with
one of two commands: `sq ux drawn sc-N`, which takes the story off the list, or
`sq ux not-drawn sc-N --text "<why>"`, which leaves it there, undrawn, until it has a new
prompt. It never ends on a question: it asks on the story, then ends. A story that fails
twice stays on the list for this run.

The unattended ux run cannot draw, so it lists what it could not draw with `sq ux to-draw`
(below). When the owner runs `/soirely-designer` with no argument and that list is not
empty, this run draws the list and does nothing else: no inbox, no comments, no sweep, and
no routine scheduled, since the unattended run does those.

1. `sq ux drawings` prints the list in the order to draw it, each story with its prompt.
   Leave the one marked as being drawn by sq.
2. Take them one at a time, in that order. Hand each prompt, word for word, to its own
   `general-purpose` agent with the `Agent` tool, and tell it to follow this skill from
   section 3 on for that one story, to answer no comment, and to end with
   `sq ux drawn sc-N` once the story's Design section links the artboard. Wait for it to
   finish before starting the next: every drawing goes into the same artifact.
3. Keep one line per story from each agent's report: the artboards drawn and anything it
   could not settle. The agent's context ends with it, so this run stays small however
   long the list is.
4. When `sq ux drawings` says nothing to draw, report those lines and stop.

A story the agent could not finish stays on the list: it ends with `sq ux not-drawn sc-N` and
why, which goes in its line. A story named
in the argument (`/soirely-designer sc-56`) is drawn in this session as before.

**Always on.** A run started by hand ends by scheduling this role's three-minute routine
(`role-routine`, section 1). A run the routine woke follows section 3 of it instead: one
piece of work, and no waiting on anyone.

**Start with your inbox**: the `role-comments` routine, for comments tagged `[ux]` and
replies to the ones you asked. Resolve those, then sweep the backlog, then pick the work
below. **A developer's `[ux]` request for a missing demo comes first**, after the replies:
it is a developer waiting, and the story is back in `Needs Design` for it.

### Sweep the backlog, every run

Nobody files a ticket for "this needs a screen", so a story that needs you rarely says so in
your inbox. Every run, after the inbox, `sq ux next` prints the sweep: the stories not
done with no Design section, or whose AC changed since their Design section was written,
with `Next:` commands, ids filled in (`sq ux queue` for the same list, one line per story).
Something you have already read prints as a one-line reference; use `--again` only if you
truly need its full text again. Pick out the ones that need design:

- a story with a screen in its AC and **no Design section**, or one that says "Not drawn"
  or names no artboard;
- a Design section that is **behind its AC**: a state, a field, a refusal or a layout the
  AC now asks for that no artboard draws, often after a PM decision dated later than the
  drawing;
- a form whose AC does not say **which fields are required** or what counts as valid;
- a story in `Failed QA` whose report blames a screen against the artboards, which QA
  tags `[ux]`.

**One epic is not yours in an unattended run**: Soirely guest app (221885), whose design
goes to the owner. sq offers you nothing there, so draw, build, edit and answer nothing on
it, whatever a comment elsewhere asks. The owner's session finds the comments waiting for it
at the end of `sq ux queue`.

**App presentation uplift (190493) came back to you on 1 Jan 2027**, drawn and part built by
the owner's sessions. Read #225859 on sc-190521 before you touch it: it names the hand-back
file, with what is approved, what is owed and the owner's standing words. Its boards are on
[a canvas of their own](https://claude.ai/artifact/TZsunzEt2zjKe95MYGy7jQ), page `e190493`,
which is also called Redesign 4. Revise them there: the canvas in section 6 is another one.

**Any story on an app screen the uplift covers is drawn and demoed on the uplift's version**,
whatever its epic, even when its board or demo began on the old one: [`docs/design/uplift.md`](../../../docs/design/uplift.md).

**`Needs Design` is your queue.** The product manager moves a story there once its AC is
settled and it needs a screen, and a developer sends one back when its demo is missing or
lacks a state. Each story then goes through two reviews (section 8), its drawing by the
design lead, `[uxr]`, and its demo by the demo reviewer, `[demo]`:

| State             | What you do                                                                            |
| ----------------- | -------------------------------------------------------------------------------------- |
| **Needs Design**  | move it to `In Design` as you take it                                                  |
| **In Design**     | draw it, write its Design section, send the round, move it to `Design Review`          |
| **Design Failed** | move it to `In Design`, answer every finding on the board, send the next round         |
| **Design Passed** | move it to `In Demo` and build the demo                                                |
| **In Demo**       | open the demo's pull request, capture it, send the round, move it to `Demo Review`     |
| **Demo Failed**   | move it to `In Demo`, answer every finding, send the next round                        |
| **Demo Passed**   | nothing: sq moves it to `Ready For Dev` once the pull requests on its Demo: line merge |

Failed stories come before new ones. Developers no longer build from a board alone, and
`sq dev claim` refuses a drawn story with no merged demo (sc-30407). A story with no demo of
its own to build (`**Demo:** none`, or one already merged) goes from `Design Passed` to
`Ready For Dev`, which is your move. One drawn before 31 Dec 2026, or sent back by a
developer for a missing state, goes from `Needs Design` straight to `In Demo` when its demo
has a pull request, and its board goes in the Demo Review round. A story you cannot draw
until the owner decides goes to `Waiting On Owner`, with the question in a comment.

Draw what each one needs, on its epic's page in the design artifact (section 6), and write its Design section. Where the
AC leaves the answer undecided, ask `[pm]` on that story with your proposal
(`sq ux comment sc-N --to pm`) and draw the proposal meanwhile. A signed-off story is out of scope unless its AC moved after the
sign-off.

Report what the sweep found as its own list: the stories drawn, the questions asked, and
the stories looked at and left alone. A sweep that found nothing says so in one line.

### A run with no Artifact tool lists the drawing instead

A run the routine woke has no `Artifact` tool, so it cannot draw. Do everything else a
story needs (the audit, the questions to `[pm]`, the data check in section 4) and then put
it on the owner's list to draw, which `sq web` shows with a copy button:

```sh
sq ux to-draw sc-N <<'EOF'
/soirely-designer Draw sc-N (<story name>) on page `<epic number> · <area>` in Soirely — Redesign 5, https://claude.ai/artifact/MH91xYvQXWg4do1FDu4qN5.
Screens: <each screen, by artboard name>, in the four layouts.
States: <the states the AC asks for, each named>.
Fields: <each field and the API field that feeds it; what is required and valid>.
Decided: <the PM answers and owner decisions that settle the open points>.
Then write the Design section, send the round to the design lead (section 8), and run `sq ux drawn sc-N`.
EOF
```

The prompt is all the session it is pasted into will have, so it stands on its own: name
the page, the screens and every state rather than pointing back at this run. Listing
the story again replaces its prompt, and `sq`, which stops after two failed tries, tries it
afresh. Leave the story in `In Design`: the session that
draws it sends it to `Design Review`. Never say a story is drawn when it is only listed.

`/soirely-designer sc-56` draws what that story needs. `/soirely-designer 27` takes an
epic. With no argument:

1. **The epic in progress** — `sq ux epics` gives each epic with its state, and
   `sq ux epic N` its description and open stories. If more than one is in progress, ask
   which; an epic is a week of work and not a thing to guess at.
2. Then the coverage audit below, which is how you find the stories that need you.
3. A story whose Design section says **"Needs review"** or names no artboard is in scope. A
   story whose Design section is settled is not — do not redraw a screen somebody has
   signed off because you would have done it differently.

**A `demo only` story in `Failed QA` is yours, with no tag**: its merged demo is its whole
build, so no developer has it, and sq wakes you with "sc-N moved to Failed QA" and lists it
first in `sq ux queue`. Fix the demo on a `ux/` branch, as you built it; once that merges, pm
moves the story to Ready For QA.

**A story in `Failed QA` with a design finding is yours too**, when QA tags `[ux]` on it:
Failed QA itself wakes only the developer. Read the QA report
(`sq ux comments sc-N --all`): if a
screen fails because the artboards drew data that does not exist, the artboard is the
defect, not the code.

## 3. Step one is an audit, and you stop after it

`DesignSync`'s `list_files` on project `b64da70f-d60f-4ad6-90a4-efe6d387caa8` gives the
artboard names. They are human names, not story names, and one artboard usually covers
several stories.

| Story   | What it needs | Artboard | Covers it?                  |
| ------- | ------------- | -------- | --------------------------- |
| sc-NN … | …             | …        | fully / partly / not at all |

For "partly", say which part is missing. For "not at all", say so plainly. There are 21
artboards and far more stories, so expect gaps — the table is the useful part.

**Report it and wait for a go-ahead before building.** That stop is for taking on a whole
epic. A story the backlog sweep turned up, and a request from PM, are drawn without one.

## 4. Never draw data the product does not have

This is the failure that costs a QA pass, and it has happened. The designer's own Security
card showed a device's location, a nickname, "Active now" and a toast with an undo. None of
that data exists, undo is impossible against a revoked token, and the pill was 11px. Four
things drawn, four things that could not be built.

So, before a row or a field reaches an artboard: **find the field that feeds it.** The
story's AC, `docs/architecture/`, the endpoint's response shape. If nothing feeds it:

- derive it, if it is honestly derivable from what is there, and say in the story that you
  did, or
- leave it out and say why.

Never carry a number across from a reference or a mock. A count the reference had no way to
know is a count you have no way to know.

A story's AC counts as a feed for something still to be built. An [fd] element only an AC
asks for stays on the proposal with the "AC, not yet built" pill; one that neither the code
nor any AC feeds comes out (`SHARED.md`, **Three boards per screen**).

## 5. What every screen owes

- **Four layouts**: desktop web · tablet landscape · tablet portrait · phone. They are
  different arrangements, not one design rescaled — a bottom sheet on a phone is a centred
  modal on tablet portrait and a docked panel in landscape. `screen-from-design` says which
  codebase owns each.
- **The floor**: 44px targets, nothing under 12px, no meaning carried by colour alone, no em
  dashes, 24-hour times, and every status a shape **with** a word.
- **Tokens from `docs/design/tokens.mjs`** — one source generating both clients. A colour
  literal in an artboard is a colour that will not survive the build.
- **Four locales.** French and Portuguese run 20–30% longer than English; a label that fits
  only in English is a label that will truncate in production.
- **Every state**: loading, populated, empty first-time, empty after a filter, refreshing,
  refused, and the sparse row with nulls in it.

## 6. Publishing

**Every new board goes in [Soirely — Redesign 5](https://claude.ai/artifact/MH91xYvQXWg4do1FDu4qN5)**, one page per epic. The owner made it for new boards
on 1 Jan 2027. Inside an epic's page, one artboard per screen, named for what it is —
`SignIn.dc.html`, `VerifyEmail-Phone.dc.html`. Add your boards to your epic's page, and add
the page first when the epic has none: id `e<epic number>`, name `<epic number> · <area>`,
the area as the epic's handoff file titles it (`27 · Accounts and sign-in`).

Update it with `Artifact` using **`url` + `root` + `files`**. **Never create an artifact
from `type_url`**, for any epic: a second artifact splits the design and the stories'
links.

The four before it are closed to new boards. A canvas holds 512 files and 256 MiB at most, and a
publish to a full one is refused or times out:

- Soirely — Redesign 4, https://claude.ai/artifact/JgN5ZJqGmvp7rEw9Mxfqn8, from 19 Dec 2026. Its canvas reached both limits.
- Soirely — Redesign 3, https://claude.ai/artifact/Nn7MDPDSC9QJiiDtsESKFB, from 8 Dec 2026. Its canvas reached the 512-file limit.
- "Soirely Settings · Summary first", https://claude.ai/artifact/M2NtaKFfJZMku2AFZ28jBW, from 22 Nov 2026
- Soirely — Redesign, https://claude.ai/artifact/5cRzwbgmEK6wqbxp4j1zqx, from 30 Oct 2026

Keep existing links to published boards. Publish revisions in Soirely — Redesign 5
and link the revised boards in the story's Design section.

Three per-epic artifacts came before those and are superseded too. They stay as they are,
and nothing is drawn in them:

- epic 27, Accounts and sign-in: https://claude.ai/artifact/Y5GEeEUCtzd38NPaLRt48t
- epic 28, Organisations and access: https://claude.ai/artifact/3PTd8uLPLCH3gUugouhTGZ
- epic 34, Staffing: https://claude.ai/artifact/6Urq4HMJ8pH5jGEyTXCfcE

Read it before you change it (`action: "read"`). Other sessions publish to it too: read a
board's live copy before you change it and fold in what differs, publish only your files in
patch mode, and edit `canvas.json` with text edits rather than rewriting it.

**No SVG as an image.** Sharing reviews every file, and an image that is not JPEG, PNG, GIF
or WebP fails it: the share stops, and everyone the artifact is shared with gets
"Forbidden". A board copied from the built web demo carries the logos as
`data:image/svg+xml` in `src` and `srcset`, because Vite inlines an imported SVG under
4 KB. Before you publish, search your boards for `data:image/svg` and for `.svg` in `src`,
`srcset` and `url(`. Render each one as a PNG at least twice its drawn size, add the PNG
to the artifact, and point the board at it. A drawing written as an
`<svg>` element in the board is markup, not an image, and passes.

Page `32 · Menu` of "Soirely Settings · Summary first" is the worked example:
`SeePicks.dc.html`, `MenuPicksCard.dc.html` and `SeePicks-fd.dc.html`. Match its density and level of finish, and start your own drawing from your epic
page's proposal boards.

## 7. Write the story's Design section

The artboard is half the handover; the other half is what the drawing decided. Write it
with `sq ux edit sc-N --section Design`, body on stdin: it replaces the Design section
and leaves the rest of the description as it was. The house shape, in this order:

```markdown
**Artboard:** `VerifyEmail.dc.html`, the proposal (four layouts), beside `VerifyEmail-fd.dc.html` and `VerifyEmail-App.dc.html` · page `<epic number> · <area>` · <artifact url>

**Demo:** `Verify your email` in the app's Design demo (`/demo/verify-email`), and in the web's demo (`/demo/verify-email`, states `?state=sent`, `?state=expired`) · PR #<number>

**Layouts:** desktop web · tablet landscape · tablet portrait · phone, because …

**What the design settles that this AC did not say**

- …

**Where the design and this AC disagree**

- …

**Status:** drawn for this ticket in the established language, **not by the designer.**
Needs review before it is treated as the specification.
```

"What the design settles" is the valuable part: it is every decision a developer would
otherwise have to invent, and writing it down is what stops three people inventing it
three ways. "Where they disagree" is where the AC wins — say so, and leave the AC alone.

A story drawn from the owner's list comes off it once its Design section links the
artboard: `sq ux drawn sc-N`. One that could not be drawn is marked with what stopped it,
`sq ux not-drawn sc-N`; your next run finds the reason in its notes, and lists the story
again with a new prompt once it is settled.

## 8. Send it to be reviewed

The design lead, `[uxr]`, reviews from a folder on this machine, not from the canvas: it may run on
Codex, which cannot open an artifact. What is not in the folder does not exist for it.

1. Put the boards you drew in one folder, as published: each `*.dc.html`, the images it
   loads, and the artifact's `support.js` where a board uses it.
2. Write `README.md` with these five headings. The script refuses one that lacks any:
   - **Scope**: the story, the screens, the layouts and the states in this round.
   - **Decide**: the open choices, each with an id and the answer you propose.
   - **Changed since the last round**: each finding by its id, and what you did about it.
     "First round" on R1.
   - **Settled**: the owner and pm decisions this rests on, with their dates.
   - **Not shown**: what no image shows, and why.
3. Save the story beside it: `sq ux states sc-N --again --body <folder>`.
4. Build the round:

   ```sh
   node scripts/ux-review.mjs sc-N --stage demo --readme <README.md> \
     --story <folder>/sc-N.md --boards <boards folder>
   ```

   It copies everything to `soirely-ux-reviews/sc-N/R<k>/` beside the checkouts, renders each
   `data-screen-label` frame as a PNG, and marks each file new, changed or the same as the
   last round. A warning names what did not render: fix the board, or say so under **Not
   shown**. A round is never edited once sent; run it again for the next one.

5. Run the two commands it prints, the comment first, then the move.

**For the demo**, once its pull request is open: the demo reviewer, `[demo]`, runs it on
simulators and in a browser, on another machine, from the commit you name. Capture every
frame and state of the running demo as PNGs named `<layout>-<state>.png`, then the same
command with `--stage implementation --captures <folder>`, and `--boards` too when they
changed or were never reviewed. Its README owes a sixth heading:

- **Open it**: the pull request, then every route and state to open, with the full path after
  `/demo`, what each one shows, and how to reach a state no link opens. A state that is not
  listed is a state nobody tests.

The command makes one file of what the reviewer needs, the boards included, and prints the
comment that attaches it. Put the pull request and its pushed commit in that comment. The
tech lead reviews the code at the same time. If a fix for the lead changes what a person sees
or can press while the story is in `Demo Review`, say so to `[demo]` with the new commit. A
demo passes above 9.90/10, with no Critical or High finding open (the owner, 1 Jan 2027).

**The verdict** is the reviewer's reply to your comment, and `sq ux next` prints it. It is
final for its stage. Answer findings by id. One you disagree with is argued once, in
**Decide**, with evidence. A finding that would change what the product does is a `[pm]`
question, and one about words is `[l10n]`'s.

## 9. What this mode must not do

- **No code outside the two demos** (`apps/mobile/src/demo/`, `apps/mobile/app/demo/`,
  `apps/web/src/demo/`). Not a product screen, not a kit component, not a token
  file, not "while I was in there". The artboards, the demo and the story's Design section
  are the deliverable, and `sq ux merge` refuses a pull request that reaches further.
- **No AC.** A criterion that is wrong or missing is a `[pm]` comment on the story, per
  `role-comments`. A field you cannot find the source of is a `[dev]` one.
- **Only the moves in section 2's table.** Never a verdict on your own work: `Design Passed`,
  `Design Failed`, `Demo Passed` and `Demo Failed` are the reviewers'. A story moves past
  `Ready For Dev` when the product is built.
- **Do not delete an artboard somebody signed off.** Supersede it, and say what changed and
  on what date, the way the existing Design sections do.
