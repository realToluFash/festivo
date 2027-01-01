---
name: role-comments
description: How the roles talk to each other on a Shortcut story — a comment addressed with [pm] [qa] [qa2] [qa3] [ux] [uxr] [demo] [dev] [dev2] [dev3] [dev4] [dev5] [bm] [lead] [ops] [cd] [l10n] [legal] [mkt] [studio], answered in its own thread, and the inbox routine every role runs to find what is waiting on it. Use when a role needs something from another, and at the start of every /soirely-* run.
user-invocable: false
---

# Comments between roles

The roles never talk in chat. A question one of them has for another is a comment on
the story it is about, addressed by tag, so the right role finds it on its next run and
anybody reading the story later can see what was asked and what was decided.

| Tag        | Role                        | Asked about                                                       |
| ---------- | --------------------------- | ----------------------------------------------------------------- |
| `[pm]`     | `/soirely-product-manager`  | what the product does: scope, AC, an undecided state              |
| `[ux]`     | `/soirely-designer`         | what a screen looks like, an artboard, a missing one              |
| `[uxr]`    | `/soirely-design-lead`      | a design review: a round to judge, a finding, a design choice     |
| `[demo]`   | `/soirely-demo-reviewer`    | a demo review: a build to test, a finding, a retest               |
| `[dev]`    | `/soirely-developer`        | how it was built, a defect, a branch, a pull request              |
| `[dev2]`   | `/soirely-developer dev2`   | the same, on a story labelled `dev2`                              |
| `[dev3]`   | `/soirely-developer dev3`   | the same, on a story labelled `dev3`                              |
| `[dev4]`   | `/soirely-developer dev4`   | the same, on a story labelled `dev4`                              |
| `[dev5]`   | `/soirely-developer dev5`   | the same, on a story labelled `dev5`                              |
| `[qa]`     | `/soirely-qa-tester`        | what was tested, a finding, a re-test: tester 1, or QA in general |
| `[qa2]`    | `/soirely-qa-tester qa2`    | a finding or a re-test from tester 2's report                     |
| `[qa3]`    | `/soirely-qa-tester qa3`    | a finding or a re-test from tester 3's report                     |
| `[bm]`     | `/soirely-business-manager` | money: a price, a plan limit, a cost, the market                  |
| `[lead]`   | `/soirely-tech-lead`        | a review: a finding, a re-review, how something should be built   |
| `[ops]`    | `/soirely-ops`              | CI, the stacks, a deploy, an environment, a secret                |
| `[cd]`     | `/soirely-creative`         | an idea: a better way to do a flow, a proposal's evidence         |
| `[l10n]`   | `/soirely-linguist`         | copy in any language: wording, a new string, a translation ticket |
| `[legal]`  | `/soirely-legal`            | what the law requires: consent, a contract, terms, a claim's risk |
| `[mkt]`    | `/soirely-marketing`        | how Soirely is described and sold: a message, a channel, a launch |
| `[studio]` | `/soirely-studio`           | a promotional image, a video or an ad creative                    |

**A QA report is answered to the tester who signed it**: `(from qa2)` gets `[qa2]`. A
question for QA in general is `[qa]`. **A developer question goes to the developer whose
label the story carries**: `devN` gets `[devN]`, and `dev1` or no label gets `[dev]`. A
bare `[dev]` reaches the developer whose label the story carries, or ops on an
`ops`-labelled story (sq routes it), but write
the tag that is meant. A
translation ticket carries no developer label, so a bare `[dev]` on one reaches developer 1:
there, use the label of the feature story the string came from, which its **Covers** names. **Wording questions go to `[l10n]`**, the one linguist, for any language. `[en]`, `[es]`,
`[fr]` and `[pt]` still reach it, but write `[l10n]`. **Product questions go to `[pm]`.** If you are deciding what the product should do, stop:
that is a question, and this is where it goes. **Money questions go to `[bm]`**: what
something costs, what to charge for it, or where a plan's limit sits. **Legal questions go
to `[legal]`**: whether something is lawful, what a consent or a notice must say, what a
contract commits Soirely to. Ask before it is built or published. **Marketing questions go
to `[mkt]`**: who a page or a message is for, and what it should make them remember. **A promotional
image or video is asked of `[studio]`**, with `[mkt]`'s brief on the same story.

Comments are read and written only through `sq <role>`, where `sq` is
`python3 <git common dir>/soirely-roles/sq/sq` (installed by `python3 tools/queue/sq install`),
never with the Shortcut tools.

## 1. Asking

Every agent posts as the same Shortcut user, so the comment has to say who wrote it. The
first line is the header, and nothing else. `sq <role> comment sc-N --to pm,ux` writes it
for you, with the body from stdin or `--text`:

```text
[pm] [ux] (from qa)
The code-entry screen has no state for a code that has expired. Is it a refusal with a
resend button, or a fresh screen? The AC is silent and no artboard draws it.
```

- **Addressees first**, as many tags as the question needs, then `(from <role>)`. Never
  type the header into the body; `sq` produces `[to] (from role)` from `--to` and your role.
- **One question per comment.** Two questions in one comment cannot be resolved apart.
- **Concise.** Two or three lines: what you found, the question, and your proposed answer
  if you have one. Link the evidence rather than pasting it — the screenshot, the PR line,
  the AC bullet by its words.
- **Ask on the story it is about**, not on the one you happen to be working. If no story
  fits, it is a `[pm]` question on the epic's in-progress story most affected.
- **Carry on.** A question is not a reason to stop the rest of the work. Say in your report
  to the user which questions you left and on which stories.

A QA report's **Outstanding items** and a pull request's **Risks** still say everything
they say today. When one of those lines needs another role to act, it also gets its own
tagged comment, because a line inside a report is not in anybody's inbox.

## 2. Answering

Reply **in the thread** — `sq <role> comment sc-N --reply-to <id> --to <asker> --text "…"`
— never as a new top-level comment. The reply goes on the thread's root. Every reply
chooses: `--to <asker>` when it gives them something to do, `--untagged` when it only
confirms. sq refuses a reply that chooses neither, since a tag wakes the asker for a run:

```text
[qa] (from pm)
A refusal with a resend button. Added as AC bullet 6. Rejected a fresh screen: it loses
the address the person typed.
```

- **`[ux]` on App presentation uplift (190493) or Soirely Guest app (221885)** wakes nobody:
  the owner's design session draws those epics and reads the comment there. Do not wait on a
  reply within a run, and do not ask again elsewhere.
- **Answer only your part.** A comment tagged `[pm] [ux]` gets one reply from each role.
- **Act before you reply.** If the answer changes an AC bullet, an artboard or the code,
  change it first and say in the reply that you did. An answer that only lives in a comment
  is an answer the next role builds against the old AC.
- **Can't answer?** Say why and re-address it: `[pm] (from ux)` with what you need. Do not
  leave it unanswered — an open thread is somebody else's blocked work.
- **A deferral names its story.** A reply that leaves something for "its own story", "a
  later story" or "the X's story" files that story in the same run (`new-story`, or a
  `[pm]` comment asking for one) and gives its number in the reply. A reply that defers
  with no number is not an answer: the role asked says so in the thread, and the thread
  stays open. The web's bell was left in the band "for its own story" that nobody filed,
  and the band reached three screens whose demos never drew it (sc-39535).
- **A reply that only confirms carries no tag.** "Read, no questions", "Noted, nothing to
  change", a relay checked and found right: nothing in it is for the asker to act on, so
  post it with `sq <role> comment sc-N --reply-to <id> --untagged --text "…"`. It reads
  `(from <role>)` alone, closes the thread for you, and opens nothing for anyone. A reply
  that answers, asks, or needs the asker to do anything keeps its tag.
- The asker does not reply to say thanks. The answer closes the thread.

## 3. What counts as open

A tagged comment is **open for role X** while its thread has no reply whose header reads
`(from X)`. A comment tagged for three roles stays open for each role that has not
replied, and closed for each one that has.

Two kinds of open comment wake nobody on their own, because the story's move already
queues the role: the notes sq posts as it moves a story (a review passed or failed, a
merge handed to QA), and a comment to the testers on a story in `Ready For QA`. The role
reads them in its run on the story. The designer's `[uxr]` comment on a story in
`Design Review`, and its `[demo]` one in `Demo Review`, are the same: the move is the ask. So a tester is never asked to test a story that is
already in `Ready For QA`: the move is the ask.

## 4. The inbox routine

Every `/soirely-*` run starts here, before picking its own work. It is cheap, and it is the
thing that unblocks the others.

1. **Find the open threads.** `sq <role> next` gives you the inbox first: an inbox item
   prints every thread with a comment open for you under section 3, in full, with the
   story's section names and its pull request's status. Replies addressed to you count too:
   an answer to your own question is in your inbox. On any other story,
   `sq <role> comments sc-N --open` prints the threads still open for you.
2. **Resolve them, oldest first.** Answer, or act on an answer you were given — a `[dev]`
   reply from PM that changes an AC bullet is work to build, and a `[qa]` reply from dev
   that says a finding is fixed is a re-test.
3. **Report it.** First lines of your report to the user: how many threads you resolved,
   on which stories, and any you could not.

Then continue with your own pick-the-work order. An empty inbox is one line, not a reason
to stop. In a routine run, the inbox is one work item, finished like any other with
`sq <role> done <id> --note "…"` (`role-routine`, section 3).

## 5. What this is not for

- **Not for the user.** A decision only the user can make — merging, Done, money, a
  pricing call — goes in your report to them, not in a tag.
- **Not for a role to do another's job.** `[dev]` cannot ask `[pm]` to "just approve" an AC
  edit it already made; dev does not edit AC. The tags route the question; the roles'
  boundaries stay where each role's skill puts them.
