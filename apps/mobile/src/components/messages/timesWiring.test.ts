import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const thread = read('Thread.tsx');
const automatic = read('AutomaticSent.tsx');
const preview = read('WriteItOnce.tsx');
const who = read('WhoReachedPane.tsx');

describe('every time in Messages is in the event’s zone, as its day lines are (sc-125897)', () => {
  it('counts a sent message’s time in the zone it is given', () => {
    expect(thread).toContain('export function whenWords(at: string, timeZone: string): string');
    expect(thread).toContain('${sentMessageTime(message, now, timeZone, currentLocale())}');
    expect(who).toMatch(
      /when: \(at, group\) =>\s+before && group === 'reached'\s+\? beforeDeliveryWhen\(at, now, event\.timeZone, currentLocale\(\)\)\s+: before\s+\? whenWords\(at, event\.timeZone\)\s+: reachWhen\(at, now, event\.timeZone, currentLocale\(\)\)/,
    );
    expect(who).toContain('timeOf={(at) => reachWhen(at, now, event.timeZone, currentLocale())}');
  });

  it('gives each list row, bubble, Who it reached and automatic send the event’s zone', () => {
    expect(
      page.match(/rowWhen\(row\.sentAt, now, (currentLocale\(\)|locale), event\.timeZone\)/g),
    ).toHaveLength(2);
    expect(page).toContain(': { line: sentLine(one, now, event.timeZone), onPage: true };');
    expect(page).toMatch(/<WhoReachedPane\s+event=\{event\}\s+message=\{shown\}/);
    expect(page).toMatch(/<AutomaticSent\s+send=\{[^}]*\}\s+timeZone=\{event\.timeZone\}/);
  });

  it('dates each guest’s line under an automatic send in the event’s zone, the morning wait in the guest’s', () => {
    expect(automatic).toContain('formatEventClock(delivery.at, eventZone, currentLocale())');
    expect(automatic).toContain('waitingWords(t, currentLocale())');
  });
});

describe('Guest-page first looks use the same event clock (sc-186366)', () => {
  it('uses the conversation clock for sent times and all page receipts', () => {
    const conversation = read('PersonConversation.tsx');
    expect(conversation).toContain('const { id: eventId, timeZone } = event;');
    expect(conversation).toContain('withDayLines(conversation.items, timeZone)');
    expect(conversation).toContain(
      'const clock = (at: string) => formatEventClock(at, timeZone, locale);',
    );
    expect(conversation).toContain('clock(item.at)');
    expect(
      conversation.match(/<PageSeenLine at=\{item\.pageSeenAt\} clock=\{clock\} \/>/gu),
    ).toHaveLength(3);
    expect(conversation).toMatch(
      /item\.deliveries\.length === 0 &&\s*item\.pageSeenAt !== undefined && \(\s*<View style=\{styles\.metaBit\}>[\s\S]*?<PageSeenLine at=\{item\.pageSeenAt\} clock=\{clock\} \/>/u,
    );
    expect(conversation).toMatch(
      /item\.deliveries\.length > 0 && \(\s*<PageSeenLine at=\{item\.pageSeenAt\} clock=\{clock\} \/>/u,
    );
    expect(conversation).toContain("t('eventMessages.pageSeenAt', { time: clock(at) })");
  });

  it('passes the current event zone to the first-look row in Who it reached', () => {
    const reached = read('WhoReached.tsx');
    expect(who).toMatch(/<WhoReached\b[\s\S]*?timeZone=\{event\.timeZone\}/u);
    expect(reached).toMatch(/<Person\b[\s\S]*?timeZone=\{timeZone\}/u);
    expect(reached).toContain('formatEventClock(person.pageSeenAt, timeZone, currentLocale())');
  });

  it('labels the guest-page receipt and marks it delivered once seen', () => {
    const reached = read('WhoReached.tsx');
    const receipt = reached.match(
      /person\.pageSeenAt !== undefined && \(\s*<ReachLineRow\s+line=\{\{([\s\S]*?)\}\}\s*\/>/u,
    )?.[1];

    expect(receipt, 'the guest-page receipt row').toBeDefined();
    expect(receipt).toContain("word: t('guestList.conversationTheirPage')");
    expect(receipt).toContain("mark: person.pageSeenAt === null ? 'none' : 'delivered'");
  });
});

describe('Before you come uses the interactive receipt', () => {
  it('opens the same reach pane on each app layout', () => {
    expect(page).toContain("open.row.name === 'beforeYouCome'");
    expect(page).toMatch(/<WhoReachedPane\s+key=\{open.row.id\}/);
  });
});

describe('the automatic send and page preview use the padded event clock (sc-179451)', () => {
  it('uses the event zone and the displayed language at each call site', () => {
    expect(automatic).toContain('formatEventMoment(at, timeZone, currentLocale())');
    expect(preview).toContain('formatEventClock(event.startsAt, event.timeZone, guest.language)');
  });
});
