import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const view = read('NightView.tsx');
const cards = read('NightCards.tsx');
const sheet = read('NightMove.tsx');
const chosen = cards.slice(
  cards.indexOf('export function ChosenPanel'),
  cards.indexOf('function Panel'),
);

describe('Move on the night (sc-3894)', () => {
  it('shows Move on a chosen Later item only where a place is offered, the places gated on manage', () => {
    expect(chosen).toMatch(
      /\{move\.places\.length > 0 && \(\s*<Big\s+label=\{t\('night\.move'\)\}/u,
    );
    expect(view).toMatch(/nightMovePlaces\(shown\.items, chosen, manage\)/u);
  });

  it('opens the sheet in place of the item’s presses, in every layout', () => {
    expect(chosen).toMatch(/if \(move\.step != null\)[\s\S]*<MovePanel/u);
    expect(cards).toMatch(/export function MovePanel[\s\S]*<NightMoveSheet/u);
    expect(view.match(/\{panel\}/gu)).toHaveLength(2);
  });

  it('applies the place with moveRequest, and takes the schedule the API answers', () => {
    expect(view).toMatch(
      /const request = moveRequest\(shown\.items, was\.id, moving\.place\);[\s\S]*api\.moveScheduleItem\(eventId, was\.id, request\.place, request\.seen\)/u,
    );
    expect(view).toMatch(/\(result\) => \{[\s\S]*night\.took\(result\.schedule\)/u);
  });

  it('on a 412 or a 409 takes the schedule as it stands and shows it again, marked stale', () => {
    expect(view).toMatch(/refusal\.kind === 'stale'\) stale\(refusal\.schedule\)/u);
    expect(view).toMatch(
      /refusal\.kind === 'gone'\)\s*void api\.schedule\(eventId\)\.then\(stale,/u,
    );
    expect(view).toMatch(
      /night\.took\(now\);\s*settle\(\{\s*\.\.\.seenAgain\(now\.items, was, scheduleNow\(now\)\),\s*stale: true,/u,
    );
    expect(sheet).toMatch(/\{step\.stale && \([\s\S]*t\('night\.moveStale'\)/u);
    expect(sheet).toMatch(/step\.changed \?[\s\S]*t\('night\.movePlacesChanged'\)/u);
  });

  it('marks what shows stale when a live update changes its track, before anything closes it', () => {
    expect(view).toMatch(
      /: moveUpdated\(moveShown, moving, scheduleNow\(moveShown\)\);\s*if \(moveUpdate !== moving\) setMoving\(moveUpdate\);/u,
    );
    expect(view).toMatch(/: moveStepOf\(moveShown, moveUpdate\);/u);
    expect(view).not.toMatch(/moveStep != null && moving\.seen/u);
  });

  it('keeps the panel while Move is open on an item that left Later, and Leave it then closes it', () => {
    expect(view).toMatch(/const chosenRow = nightChosenRow\(view, items, chosen, moving\);/u);
    expect(view).toMatch(/onLeave: \(\) => \(inLater \? setMoving\(null\) : close\(\)\),/u);
    expect(view).toMatch(
      /const backOut = \(\) => \(moveStep == null \|\| !inLater \? close\(\) : setMoving\(null\)\);/u,
    );
  });

  it('keeps Move open on its title when its item is deleted under it, and leaving lands beside it', () => {
    expect(view).toMatch(/const deleted = moveStep\?\.kind === 'deleted' \? moveStep : null;/u);
    expect(view).toMatch(/\(chosenRow != null \|\| deleted != null\)/u);
    expect(view).toMatch(/<MovePanel title=\{moving\.title\} step=\{deleted\}/u);
    expect(view).toMatch(
      /if \(deleted != null\) setBack\(\{ id: goneLandsOn\(view\?\.later \?\? \[\], deleted\.back\) \}\);/u,
    );
    expect(view).toMatch(/\?\? laterHeading\.current/u);
    expect(cards).toMatch(/ref=\{heading\}/u);
    expect(view).toMatch(/heading=\{laterHeading\}/u);
    const gone = sheet.slice(
      sheet.indexOf("step.kind === 'deleted'"),
      sheet.indexOf("step.kind === 'outside'"),
    );
    expect(gone).toMatch(
      /accessibilityRole="alert"[\s\S]*t\('night\.moveDeleted', \{ title: step\.title \}\)/u,
    );
    expect(gone).toMatch(/testID="night\.leaveIt"/u);
    expect(gone).not.toMatch(/night\.move\.confirm/u);
  });

  it('keeps the step pressed, from the schedule it was pressed on, until Move’s answer, so the host’s own move is not marked stale', () => {
    expect(view).toMatch(
      /const moveShown = movePressed != null && movePressed\.moving === moving \? movePressed\.on : shown;/u,
    );
    expect(view).toMatch(/moveUpdated\(moveShown, moving, scheduleNow\(moveShown\)\)/u);
    expect(view).toMatch(/moveStepOf\(moveShown, moveUpdate\)/u);
    expect(view).toMatch(
      /setMovePressed\(\{ moving: was, on: shown \}\);\s*void api\.moveScheduleItem/u,
    );
    expect(view.match(/setMovePressed\(null\);/gu)).toHaveLength(2);
  });

  it('lets Move’s answer change only the Move that was pressed, while it is still open', () => {
    expect(view).toMatch(
      /const settle = \(next: MoveOpen \| null\) => setMoving\(\(now\) => \(now === was \? next : now\)\);/u,
    );
    expect(view).toMatch(
      /if \(movingNow\.current !== was\) return;\s*setBack\(\{ id: was\.id \}\);/u,
    );
    expect(view).not.toMatch(/setMoving\(\{ \.\.\.was/u);
  });

  it('keeps the list when Move never reached the API, and says so', () => {
    expect(view).toMatch(/else settle\(\{ \.\.\.was, offline: true \}\)/u);
    expect(sheet).toMatch(/\{step\.offline && \([\s\S]*t\('night\.moveOffline'\)/u);
  });

  it('shows the refusal with only the way out when a start falls outside', () => {
    const outside = sheet.slice(
      sheet.indexOf("step.kind === 'outside'"),
      sheet.indexOf('{step.stale'),
    );

    expect(outside).toMatch(/t\('night\.moveOutsideWhy'\)/u);
    expect(outside).toMatch(/night\.move\.cancel/u);
    expect(outside).not.toMatch(/night\.move\.confirm/u);
  });

  it('flags a fixed-time item the move runs into, as the demo does', () => {
    expect(sheet).toMatch(/step\.collisions\.map[\s\S]*collisionWords\(before, fixed, locale\)/u);
  });

  it('stacks Move above the way out', () => {
    expect(sheet).toMatch(
      /<View style=\{styles\.actions\}>\s*<PrimaryButton[\s\S]*testID="night\.move\.confirm"[\s\S]*<SecondaryButton[\s\S]*testID="night\.move\.cancel"/u,
    );
  });

  it('offers Undo in the toast, which says how many moved, and sends the move’s undo back', () => {
    expect(view).toMatch(
      /<PageToast\s+words=\{t\('night\.moved', \{ count: moved\.count \}\)\}[\s\S]*action=\{\{ label: t\('toast\.undo'\), onPress: \(\) => undoMove\(moved\) \}\}/u,
    );
    expect(view).toMatch(/api\.undoScheduleMove\(eventId, done\.undo\)/u);
  });

  it('says why Undo was refused, naming the item that changed from the move’s own titles', () => {
    expect(view).toMatch(/notUndoneOf\(error, done\.titles, now\)/u);
    expect(view).toMatch(/titles: movedTitles\(shown, result\.undo\)/u);
    expect(view).toMatch(/<UndoRefusedAlert\s+words=\{notUndoneWords\(notUndone, t\)\}/u);
  });

  it('brings the refused Undo’s line into sight and focus, though it is drawn above the cards', () => {
    const alert = cards.slice(cards.indexOf('export function UndoRefusedAlert'));

    expect(alert).toMatch(
      /bringIntoView\(scroll, line\.current, true\);\s*moveScreenReaderFocus\(said\.current\);\s*\}, SETTLED_MS\)/u,
    );
    expect(alert).toMatch(/<View ref=\{line\}[^>]*testID="night\.move\.notUndone"/u);
    expect(alert).toMatch(/<Text ref=\{said\}[^>]*>\s*\{words\}/u);
  });

  it('puts the toast up again when Undo never reached the API', () => {
    expect(view).toMatch(
      /setMoved\(\{ \.\.\.done, tries: done\.tries \+ 1 \}\);\s*refused\('offline'\)/u,
    );
    expect(view).toMatch(/if \(!undoAgain\.current\) setMoved\(null\)/u);
  });

  it('moves screen-reader focus to each step shown, not each render, and reads out the undo', () => {
    expect(sheet).toMatch(
      /moveScreenReaderFocus\(top\.current\), SETTLED_MS[\s\S]*\}, \[shown\]\);/u,
    );
    expect(view).toMatch(/say\(t\('night\.moveUndone'\)\)/u);
  });
});
