import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const rule = thread.slice(
  thread.indexOf('export function DayRule('),
  thread.indexOf('export function FailedMessageLine('),
);

describe('the day line in an open conversation (sc-124596)', () => {
  it('sits above an open message, in the event’s zone', () => {
    expect(page).toMatch(
      /\{firstDayAt != null && <DayRule at=\{firstDayAt\} now=\{now\} timeZone=\{event\.timeZone\} \/>\}\s*<ConversationOnScreen/,
    );
  });

  it('reads Today from the catalogue and any other day from the domain’s words', () => {
    expect(rule).toContain("t('eventMessages.dayToday')");
    expect(rule).toContain('dayLineWords(at, now, currentLocale(), timeZone)');
  });

  it('is reached by a screen reader, its drawn rules aside', () => {
    expect(rule).not.toMatch(
      /accessibilityElementsHidden|importantForAccessibility|accessible=\{false\}/,
    );
    expect(page).not.toMatch(/<DayRule[^>]*accessibilityElementsHidden/);
  });
});

describe('the countdown day line (sc-176547)', () => {
  it('gives New a line from the send response before the read has the message', () => {
    expect(page).toContain(
      "const pendingNew = sent != null && sent.id === openId && open?.kind === 'message' ? sent : null;",
    );
    expect(page).toContain(
      'const firstDayAt = first == null ? pendingNew?.sentAt : messageDayAt(first);',
    );
  });

  it('places a follow-up’s line before its bubble only when it starts a day in the event zone', () => {
    expect(page).toMatch(
      /opensDay\(\s*first == null \? datedFollowUps : \[first, \.\.\.datedFollowUps\],\s*event\.timeZone,?\s*\)\.slice\(first == null \? 0 : 1\)/,
    );
    expect(page).toMatch(/state: 'countdown' as const,\s*sentAt: pendingFollow\.sentAt/);
    expect(page).toMatch(
      /dayOpeners\[index\] === true \? \(\s*<DayRule at=\{messageDayAt\(one\)\}/,
    );
    expect(page).toMatch(
      /<Fragment key=\{pendingFollow\.id\}>\s*\{dayRuleBefore\(shownFollowUps\.length\)\}\s*<FollowLine/,
    );
    expect(page).toMatch(/<Fragment key=\{one\.id\}>\s*\{dayRuleBefore\(index\)\}\s*<FollowLine/);
  });

  it('uses the accepted timestamp during countdown and the domain timestamp after it goes', () => {
    expect(page).toMatch(
      /one\.state === 'countdown' && sent\?\.id === one\.id \? \{ \.\.\.one, sentAt: sent\.sentAt \} : one;/,
    );
    expect(page).toContain('const first = shown == null ? null : withAcceptedSendTime(shown);');
    expect(page).toContain('...shownFollowUps.map(withAcceptedSendTime)');
  });
});
