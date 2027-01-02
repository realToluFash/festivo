# The app's screens are being uplifted

The owner's **App presentation uplift** (epic 190493) replaces how the app's event screens look and read, on the phone and both iPad layouts. It started on 17 Dec 2026 and is drawn first, then built screen by screen. Until a screen is built, the app and the older demo still show the old one.

**A story that adds to or changes one of these app screens is designed, demoed and built on its uplift version, whatever epic the story is in.** The owner asked for this on 1 Jan 2027, after stories in other epics were still being drawn on the old screens.

## Which version to start from

The boards are on [the uplift's own canvas](https://claude.ai/artifact/TZsunzEt2zjKe95MYGy7jQ), page `e190493`. Messages and Budget are on the same page of [Redesign 5](https://claude.ai/artifact/MH91xYvQXWg4do1FDu4qN5). Every screen uses the page pattern in sc-190494, `/demo/page-pattern`.

| App screen                                           | Its uplift story                | Start from the demo                                                                   | Not from                             |
| ---------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------ |
| Today                                                | sc-203809                       | `/demo/today`                                                                         |                                      |
| Events list                                          | sc-204075                       | `/demo/events`                                                                        |                                      |
| Calendar                                             | sc-204992                       | `/demo/calendar`                                                                      |                                      |
| Event overview                                       | sc-190512                       | `/demo/overview-stages`                                                               | `/demo/events/<event>`               |
| New event and the event forms                        | sc-190509, sc-190515            | `/demo/new-event`, `/demo/edit-part`                                                  |                                      |
| Cover photo                                          | sc-190510                       | `/demo/cover-editor`                                                                  |                                      |
| Guest list                                           | sc-190518                       | `/demo/guest-list`                                                                    | `/demo/guests`, `?area=guests`       |
| Add guest, import                                    | sc-190516, sc-190517            | `/demo/add-guest`, `/demo/adding-guests`                                              |                                      |
| A guest's page                                       | sc-190519                       | `/demo/guest-page`                                                                    |                                      |
| New message, its **To** sheet and its check          | sc-190522, sc-190523            | `/demo/write-to-guests`                                                               | `?area=messages`                     |
| Automatic messages                                   | sc-190521                       | `/demo/automatic-timeline`                                                            | `?area=messages`                     |
| Messages list, a conversation, a sent message        | sc-213302                       | demo not built yet; boards `MessagesList`, `MessagesConversation`, `MessagesSent`     | `?area=messages`                     |
| Seating                                              | sc-190524, sc-190527, sc-190528 | `/demo/seating-room`                                                                  | `/demo/seating`, `?area=seating`     |
| Budget                                               | sc-213301                       | demo not built yet; boards `Budget`, `BudgetPayers`, `BudgetMarkPaid`, `BudgetDueNow` | `?area=budget`                       |
| Service, Scan a code and the remaining event screens | sc-190529                       | `/demo/service-next`, `/demo/service-station`, `/demo/scan-code`                      | `/demo/service`, `/demo/guests/scan` |

`?area=…` is the older event demo, `/demo/events/<event>?area=…`. The uplift stories' own Design sections win over this table when they name something newer.

## What each role does

- **Product manager.** A story that touches a row above links to its uplift story, and is blocked by it when it needs a screen that is not built yet. A story for the web as well is split, or says that its web part goes ahead.
- **Designer.** Start from the uplift board, and build the change in the uplift demo. Section 6 of the designer skill says which canvas takes it. Where the row says **demo not built yet**, draw from the boards it names, and build that screen's demo before a change to it. A board or demo already made on the old screen is moved across: what it settled about behaviour and words stays.
- **Design lead and demo reviewer.** A phone or iPad drawing, or an app demo, on the old version of a row above is not ready to pass, however well it scores.
- **Developer and tech lead.** Do not build new app UI on the old version of a row above. Send the story back to `[ux]` with the row.

## What this does not change

- **A defect in the app as it is today** is fixed on today's screen. Name the fix in a comment on the row's uplift story, so the new screen keeps it.
- **The web.** Desktop web has its own pages, and its uplift comes later.
- **App screens with no row**, such as Settings, sign-in and the Assistant.
