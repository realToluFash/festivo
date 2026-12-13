import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const guests = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');
const messages = readFileSync(join('src', 'demo', 'messages', 'MessagesList.tsx'), 'utf8');

describe('Assistant counts in the title row’s fit on an iPad on its side (sc-3983)', () => {
  it('adds Assistant to the bell’s end in Guests’ sum', () => {
    expect(guests).toMatch(
      /const ends = !bell\s*\?\s*0\s*:\s*pane == null\s*\?\s*tokens\.sizeHit\s*:\s*tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth;/u,
    );
    expect(guests).toMatch(/bell: ends,/u);
    expect(guests).toMatch(/onLayout=\{widthOf\(setAssistantWidth\)\}>\{pane\.assistant\}/u);
  });

  it('adds Assistant to the bell’s end in Messages’ sum', () => {
    expect(messages).toMatch(/bell: tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth,/u);
    expect(messages).toMatch(/onLayout=\{widthOf\(setAssistantWidth\)\}>\{pane\.assistant\}/u);
  });

  it('puts Export, the + and then Assistant under the title, the bell staying beside it', () => {
    expect(guests).toMatch(
      /\{heading\}\s*\{pane == null \? <PaneBell \/> : pane\.bell\}\s*<\/View>\s*<View[^>]*testID="guests\.actionsRow"\s*>\s*\{actions\}\s*\{assistant\}/u,
    );
    expect(guests).toMatch(/\{extra != null && \([\s\S]*?\{plus && \(/u);
    expect(messages).toMatch(
      /\{titleSlot\}\s*\{head\}\s*<\/View>\s*<View[^>]*testID="messages\.actionsRow">\s*\{newAction\}\s*\{assistant\}/u,
    );
  });

  it('keeps Assistant beside the bell while Now working in shows', () => {
    expect(messages).toMatch(
      /\{said\}\s*\{titleRow\}\s*<\/View>\s*\{pane == null \? \(\s*head\s*\) : \(\s*<View style=\{styles\.ends\} testID="messages\.ends">\s*\{pane\.assistant\}\s*\{head\}/u,
    );
  });
});
