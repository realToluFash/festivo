import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const guests = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');
const messages = readFileSync(join('src', 'demo', 'messages', 'MessagesList.tsx'), 'utf8');
const paneRow = readFileSync(join('src', 'demo', 'events', 'PaneTitleRow.tsx'), 'utf8');
const seating = readFileSync(join('src', 'demo', 'seating', 'SeatingTablet.tsx'), 'utf8');
const budget = readFileSync(join('src', 'demo', 'budget', 'BudgetParts.tsx'), 'utf8');

describe('Assistant counts in the title row’s fit on an iPad on its side (sc-3983)', () => {
  it('adds Assistant to the bell’s end in Guests’ sum', () => {
    expect(guests).toMatch(
      /const ends = !bell\s*\?\s*0\s*:\s*pane == null\s*\?\s*tokens\.sizeHit\s*:\s*tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth;/u,
    );
    expect(guests).toMatch(/bell: ends,/u);
    expect(guests).toMatch(/onLayout=\{widthOf\(setAssistantWidth\)\}\s*>\s*\{pane\.assistant\}/u);
  });

  it('adds Assistant to the bell’s end in Messages’ sum', () => {
    expect(messages).toMatch(
      /bell: bellInRow \? tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth : assistantWidth,/u,
    );
    expect(messages).toMatch(/onLayout=\{widthOf\(setAssistantWidth\)\}>\{pane\.assistant\}/u);
  });

  it('puts Export, the + and then Assistant under the title, the bell staying beside it', () => {
    expect(guests).toMatch(
      /\{heading\}\s*\{pane == null \? <PaneBell \/> : pane\.bell\}\s*<\/View>\s*<View[^>]*testID="guests\.actionsRow"\s*>\s*\{actions\}\s*\{assistant\}/u,
    );
    expect(guests).toMatch(/\{extra != null && \([\s\S]*?\{plus && \(/u);
    expect(messages).toMatch(
      /\{titleSlot\}\s*\{bellInRow && head\}\s*<\/View>\s*<View[^>]*testID="messages\.actionsRow">\s*\{newAction\}\s*\{assistant\}/u,
    );
  });

  it('fits Messages beside Assistant while Now working in shows, the bell alone beside the notice', () => {
    expect(messages).toMatch(/const besideAssistant = pane != null && head != null;/u);
    expect(messages).toMatch(/const bellInRow = said == null;/u);
    expect(messages).toMatch(/\{said\}\s*\{titleRow\}\s*<\/View>\s*\{head\}\s*<\/View>/u);
    expect(messages).not.toMatch(/testID="messages\.ends"/u);
  });

  it('counts what sits beside the title, Assistant and the bell in Seating’s and Budget’s fit', () => {
    expect(paneRow).toMatch(/extra: beside == null \|\| beside === false \? 0 : besideWidth,/u);
    expect(paneRow).toMatch(/bell: tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth,/u);
    expect(seating).toMatch(/<PaneTitleRow[\s\S]*?beside=\{<HeadBeside m=\{m\} go=\{go\} \/>\}/u);
    expect(budget).toMatch(/<PaneTitleRow[\s\S]*?beside=\{right\}/u);
  });

  it('keeps the bell beside the title and puts the rest, then Assistant, under it', () => {
    expect(paneRow).toMatch(
      /\{under \? \(\s*<View style=\{styles\.stack\}>\s*<View style=\{rowStyle\}>\s*\{title\}\s*\{pane\.bell\}\s*<\/View>\s*<View[^>]*>\s*\{drawn\}\s*\{assistant\}/u,
    );
  });

  it('says nothing passed beside the title: every copy is drawn silent, and Seating says its save word once, outside the row', () => {
    expect(paneRow).toMatch(
      /const drawn = <ReadsAloud\.Provider value=\{false\}>\{beside\}<\/ReadsAloud\.Provider>;/u,
    );
    expect(paneRow.match(/\{beside\}/gu)).toHaveLength(1);
    expect(paneRow.match(/\{drawn\}/gu)).toHaveLength(4);
    expect(seating).toMatch(
      /testID="seating\.titleRow"\s*\/>\s*\{headHasLines\(m\) && <ReadOut words=\{SAVE_WORD\[m\.save\]\} \/>\}/u,
    );
  });
});
