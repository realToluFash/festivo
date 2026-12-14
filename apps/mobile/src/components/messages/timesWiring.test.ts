import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const automatic = read('AutomaticSent.tsx');
const who = read('WhoReachedPane.tsx');

describe('every time in Messages is in the event’s zone, as its day lines are (sc-125897)', () => {
  it('counts a sent message’s time in the zone it is given', () => {
    expect(thread).toContain('export function whenWords(at: string, timeZone: string): string');
    expect(thread).toContain('${whenWords(message.sentAt, timeZone)}');
    expect(who).toContain('when: (at) => whenWords(at, event.timeZone),');
    expect(who).toContain('timeOf={(at) => whenWords(at, event.timeZone)}');
  });

  it('gives each list row, bubble, Who it reached and automatic send the event’s zone', () => {
    expect(
      page.match(/rowWhen\(row\.sentAt, now, (currentLocale\(\)|locale), event\.timeZone\)/g),
    ).toHaveLength(2);
    expect(page).toContain(': { line: sentLine(one, event.timeZone), onPage: true };');
    expect(page).toMatch(/<WhoReachedPane\s+event=\{event\}\s+message=\{shown\}/);
    expect(page).toMatch(/<AutomaticSent\s+send=\{[^}]*\}\s+timeZone=\{event\.timeZone\}/);
  });

  it('dates each guest’s line under an automatic send in the event’s zone, the morning wait in the guest’s', () => {
    expect(automatic).toContain('time(delivery.at, eventZone)');
    expect(automatic).toContain('waitingWords(t, currentLocale())');
  });
});

describe('Before you come’s guests with no email address are their own group (sc-159881)', () => {
  it('hands the send’s no-email guests to the receipt, and heads those with neither as No email or phone', () => {
    expect(automatic).toContain(
      'receiptGroups(send.deliveries, { noEmail: send.noEmailGuests, told: send.told })',
    );
    expect(automatic).toContain("before && group === 'cant'");
    expect(automatic).toContain("t('eventMessages.who.noEmailOrPhone')");
  });
});
