# How work moves between roles

Which Shortcut state a story is in decides which role it wakes. The aim is that **every
step wakes exactly one role**, and that the board says truthfully where each story is.

**Status: agreed with the owner on 20 Oct, and built in sc-5148.** The owner added the five
new states in Shortcut (Needs Design, Ready For Dev, Passed Code Review, Failed Code Review,
Waiting On Owner), and `sq` and the skills use them from that pull request on. The product
manager then sorts the stories still in To Do into Needs Design or Ready For Dev, in one
sweep: until then, the developers find nothing new to build.

## The states

```
Backlog → To Do (PM) → Needs Design (UX, skipped with no screen)
        → In Design → Design Review (design lead) → Design Passed
        → In Demo → Demo Review (demo reviewer) → Demo Passed → merged → Ready For Dev
                  ↘ Design Failed → In Design    ↘ Demo Failed → In Demo
        → In Progress → In Review (lead) → Passed Code Review → merged → Ready For QA
        → In QA → Passed QA → Done (owner)
                                 ↘ Failed QA → In Progress
                  ↘ Failed Code Review → In Progress → In Review
Any state → Waiting On Owner → back where it came from
```

| State                  | Wakes                            | Leaves when                                                              |
| ---------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| Backlog                | business manager                 | the product manager takes it into To Do                                  |
| To Do                  | product manager                  | the AC is settled: to Needs Design or Ready For Dev                      |
| **Needs Design**       | designer                         | the designer takes it: to In Design                                      |
| In Design              | designer                         | the boards are drawn and the round is sent: to Design Review             |
| Design Review          | design lead                      | the review: to Design Passed or Design Failed                            |
| Design Failed          | designer                         | the designer takes the findings: back to In Design                       |
| Design Passed          | designer                         | the demo is begun: to In Demo, or to Ready For Dev with no demo to build |
| In Demo                | designer                         | the demo's pull request is open and the round is sent: to Demo Review    |
| Demo Review            | demo reviewer                    | the review: to Demo Passed or Demo Failed                                |
| Demo Failed            | designer                         | the designer takes the findings: back to In Demo                         |
| Demo Passed            | nobody                           | sq sees the demo merged: to Ready For Dev                                |
| **Ready For Dev**      | the developers (one claims it)   | a developer claims it: to In Progress                                    |
| In Progress            | that story's developer           | its pull request is open: to In Review                                   |
| In Review              | tech lead, once checks are green | the review: to Passed or Failed Code Review                              |
| **Passed Code Review** | that story's developer           | merged at the passed commit: to Ready For QA                             |
| **Failed Code Review** | that story's developer           | the findings are fixed: back to In Review                                |
| Ready For QA           | the testers (one claims it)      | a tester claims it: to In QA                                             |
| In QA                  | that tester                      | the test: to Passed QA or Failed QA                                      |
| Failed QA              | that story's developer           | fixed: to In Review                                                      |
| Passed QA              | nobody                           | the owner moves it to Done                                               |
| **Waiting On Owner**   | nobody                           | the owner decides: back to the state it came from                        |

The new states are in bold. Their names must match exactly, because `sq` matches states by
name.

The design states came on 31 Dec 2026, asked for by the owner. The design lead (`uxr`) works
from a folder the designer builds with `scripts/ux-review.mjs`, because Codex cannot open the
artifact. The demo reviewer (`demo`) has reviewed demos since 1 Jan 2027, when the owner split
it from the design lead, which only ever saw pictures of them: it serves the exact commit with
`scripts/demo-build.mjs` and uses it. The owner delegated the sign-off to it: a demo passes
above 9.90/10 with no Critical or High finding open. Shortcut's GitHub link moves a story to Ready For Dev when a `ux/` branch is pushed
or merged; sq undoes that from every design state but Demo Passed, so neither skips a review.

**One epic's design goes to the owner and not to `ux`**: Soirely guest app (221885),
`OWNER_DRAWS` in `roles.py`. Nothing on its stories wakes `ux`: not a state, a `[ux]`
comment, a finding on a demo's pull request or the list to draw. A demo there that the lead
passes is still merged by sq. Every other role works on those stories as on any. App
presentation uplift (190493) was on the list on 1 Jan 2027, while the owner's sessions drew
it, and came off it when they handed it back.

## Why each one

**Needs Design and Ready For Dev split To Do.** Today To Do is queued by the product
manager, the designer, the business manager and the developers (`ROLES` in
`tools/queue/soirely_queue/roles.py`). A story entering it wakes five workers, about $0.15
each before any work, and they race: a developer can start building before the AC is
settled or the screens exist. After the split, To Do is the product manager's alone.

**Waiting On Owner gives the owner one column.** Today a story waits on the owner only if
its description contains the words "owner decision" (`business_manager` in
`digests.py`), and a hold such as sc-2864's lives in a comment. Nothing wakes on this
state, so a held story costs nothing, and moving it back wakes the right role.

**Failed Code Review mirrors Failed QA.** Today findings send a story back to In Progress,
where rework looks the same as a first build. In its own state the worker knows to read the
review threads first, the developer's queue puts rework ahead of new stories, and review
round trips can be counted.

**Passed Code Review shows what is approved and waiting to merge**, and wakes the developer
to merge it. The state can become untrue, so the commit decides, not the state:

- `sq` merges only at the commit the tech lead passed, as it does today, and refuses
  otherwise.
- A push after the pass, such as merging `main` in to fix a conflict, moves the story back
  to In Review on its own (`sq run` does it, with an untagged comment saying why), and the
  tech lead reviews again. Should that move fail, the lead is woken all the same.

## Wake fixes that need no new state

- **Failed QA wakes only the developer.** Today it also wakes the product manager and the
  designer on every failure, and most failures are code. When QA finds a gap in the AC or
  the design, it tags `[pm]` or `[ux]` on the story, and that wakes them.
- **The business manager keeps Backlog and `[bm]` tags**, and leaves To Do.

## Labels for roles with more than one agent

**Developers: `dev1` to `devN`, one label each.** A story stays with its developer for its whole
life, across separate workers: build, review fixes, merge, Failed QA fixes. That developer's
checkout holds the branch, so the label routes every step to the right one. Ready For Dev is
shared: whichever developer claims a story first labels it.

**Testers: `qa1` to `qa8`, as a record, not a routing rule.**

- When a tester moves a story to In QA, `sq` adds that tester's label, so anyone can see who
  to tag (`[qa2]`) with a question about the result.
- A story back in Ready For QA after a failure goes to the tester who failed it first, for
  30 minutes. That tester wrote the report, and their stack has the data set up.
- After that, any free tester takes it. Retests should not wait behind a busy tester while
  two others are idle; testing needs no one stack the way a build needs one branch.
- Claims stay in `sq`, as now, so two testers can never take one story, label or not.

Tester 1's role stays `qa` and its tag stays `[qa]`; only the label is `qa1`, to match
`dev1`. More capacity means a new instance with its own label and checkout, the way `dev3`
and `dev4` joined `dev2`: an entry in `DEVELOPERS` in `tools/queue/soirely_queue/roles.py`
and a stack in `STACKS` in `scripts/dev-env.mjs`.

## Where it lives

- the queues in `ROLES` and the developer queue's order, `BUILD_QUEUE`, in
  `tools/queue/soirely_queue/roles.py`, with each role's moves in `MOVES`;
- the move back to In Review on a push after a pass: `voided_passes` in `work.py`, made by
  `actions.void_passes` from `sq run`;
- the review's moves to Passed or Failed Code Review, and the merge from Passed Code
  Review, in `actions.py`;
- the QA label on claim and the 30-minute retest window (`RETEST_MINUTES`, `work.retester`);
- the state names in the developer, tech lead, product manager, designer, QA, business
  manager and routine skills;
- a test for each wake in `tools/queue/tests`.
