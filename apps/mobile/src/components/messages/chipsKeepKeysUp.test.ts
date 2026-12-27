import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const at = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const messages = at('EventMessages.tsx');
const composer = at('Composer.tsx');
const ticks = at('LetThemKnowBy.tsx');
const page = messages.slice(messages.indexOf('function NewPage('));
const between = (text: string, from: string, to: string) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
};

describe('A chip tapped with the keys up on a phone (sc-126757, ux’s #131510)', () => {
  it('changes only the ticks: nothing on the way puts the keys away', () => {
    expect(ticks).not.toMatch(/putKeysAway|Keyboard|blur/);
    expect(ticks).toContain('onPress={() => press(channel)}');
    const tick = between(messages, 'const recheck = ', 'const send = ');
    expect(tick).not.toMatch(/putKeysAway|Keyboard|blur|focus/);
  });

  it('leaves To the one press that puts the keys away, as it opens the people sheet', () => {
    expect(composer.match(/putKeysAway\(\)/g)).toHaveLength(1);
    expect(between(composer, '<ToChip\n          ref={chipRef}', '/>')).toContain(
      'if (phone) putKeysAway();',
    );
  });

  it('keeps To and its chips in the stream above the composer, which keeps a handled tap’s keys', () => {
    expect(page).toContain('const toFixed = !sendOnPage && !(phone && keysUp);');
    const start = page.lastIndexOf('<ScrollView', page.indexOf('ref={stream}'));
    const stream = page.slice(start, page.indexOf('</ScrollView>', start));
    expect(stream).toContain('keyboardShouldPersistTaps="handled"');
    expect(stream).toContain('{!toFixed && !toFolded && toHead}');
  });

  it('refreshes both paid channels on a tick and keeps the last reach until To changes or an answer arrives', () => {
    const hook = between(ticks, 'export function useTextsReach(', 'const styles = ');
    expect(hook).toContain(
      'const key = writing ? JSON.stringify([eventId, audienceInput(to)]) : null;',
    );
    expect(hook).toContain("const ticks = channels.join(',');");
    expect(hook).toContain('}, [key, ticks]);');
    expect(hook).toContain('return answerFor(got, key);');
    expect(hook.match(/setGot\(null\)/g)).toHaveLength(1);
    expect(hook).toContain('if (got != null && got.key !== key) setGot(null);');
    expect(hook).toContain('channels: [...PAID]');
    expect(ticks).toContain("const PAID: readonly GuestMessageChannel[] = ['sms', 'whatsapp'];");
    expect(between(messages, 'useTextsReach(', ');')).toContain('draft?.written.channels ?? [],');
  });
});
