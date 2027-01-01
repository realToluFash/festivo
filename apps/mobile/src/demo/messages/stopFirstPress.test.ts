import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join('src', ...path), 'utf8');
const screen = read('demo', 'messages', 'MessagesScreen.tsx');
const frame = read('demo', 'events', 'EventFrame.tsx');
const line = read('components', 'MessagesStop.tsx');
const between = (text: string, from: string, to: string) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
};

describe('Send pressed once with the keys up on an iPad on its side, while stopped (sc-156159, dev3’s #172875)', () => {
  it('reaches Send on the first press: nothing between it and the screen eats the tap to put the keys away', () => {
    const pane = between(screen, 'function PaneConversation(', 'function LoadingPane(');
    expect(pane).toContain('keyboardShouldPersistTaps="handled"');
    expect(pane).toMatch(/<View\s+style=\{styles\.paneFoot\}[^<]*>\s*\{parts\.foot\}\s*<\/View>/u);
    expect(screen).toMatch(/<EventFrame[\s\S]*?fill=\{pushedPage === false\}/u);
    expect(
      frame.match(
        /fill \? \(\s+<View style=\{(?:styles\.grow|\[styles\.grow, [^\]]+\])\}>\{children\}<\/View>/gu,
      ),
    ).toHaveLength(2);
  });

  it('refuses that press with no other step, so the draft and the keys stay as they were until it lands', () => {
    const send = between(screen, 'onSend: () => {', 'if (matchesNobody(draft))');
    expect(send).toMatch(
      /if \(onSendPress\(m\.soirelyStop\) === 'refuse'\) \{\s+dispatch\(\{ type: 'send' \}\);\s+return;\s+\}/u,
    );
    expect(send).not.toMatch(/Keyboard|putKeysAway|blur/u);
  });

  it('puts the keys away as the refusal lands, reads it out and moves focus to it', () => {
    const lands = between(line, 'useEffect(() => {', '}, [press, refusal.words]);');
    expect(lands).toMatch(
      /if \(press === 0\) return undefined;\s+putKeysAway\(\);\s+readOut\(refusal\.words, \{ interrupts: true \}\);/u,
    );
    expect(lands).toContain('moveScreenReaderFocus(said.current)');
  });
});
