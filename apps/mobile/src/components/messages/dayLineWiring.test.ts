import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const rule = thread.slice(
  thread.indexOf('export function DayRule('),
  thread.indexOf('export function Bubble('),
);

describe('the day line in an open conversation (sc-124596)', () => {
  it('sits above an open message, in the event’s zone', () => {
    expect(page).toContain('<DayRule message={message} now={now} timeZone={event.timeZone} />');
  });

  it('reads Today from the catalogue and any other day from the domain’s words', () => {
    expect(rule).toContain("t('eventMessages.dayToday')");
    expect(rule).toContain('dayLineWords(messageDayAt(message), now, currentLocale(), timeZone)');
  });

  it('is reached by a screen reader, its drawn rules aside', () => {
    expect(rule).not.toMatch(
      /accessibilityElementsHidden|importantForAccessibility|accessible=\{false\}/,
    );
    expect(page).not.toMatch(/<DayRule[^>]*accessibilityElementsHidden/);
  });
});
