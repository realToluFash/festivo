import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const pane = read('WhoReachedPane.tsx');
const screen = read('WhoReached.tsx');
const resend = read('ResendCard.tsx');
const thread = read('Thread.tsx');

describe('Who it reached, wired as the demo has it (sc-3966)', () => {
  it('gives the pane messages.manage to send and mark, guests.manage to fix', () => {
    expect(page).toContain('manages={manages}');
    expect(page).toContain("addresses={roleHolds(event, 'guests.manage')}");
    expect(page).toContain('closed={closedWords}');
    expect(pane).toContain('can: { manages, addresses },');
  });

  it('keeps where the Filter landed, so it moves only when the host moves it', () => {
    expect(pane).toContain('if (view.show !== picked) setPicked(view.show);');
  });

  it('saves a fix against the guest as read, with its tag, then offers Send to {name} again', () => {
    expect(pane).toContain('.guest(event.id, guestId)');
    expect(pane).toContain('const edit = fixedGuestOf(guest, fix, typed);');
    expect(pane).toContain('api.updateGuest(event.id, guestId, edit, tag)');
    expect(pane).toMatch(/onChanged\(\);\s+if \(manages\) \{\s+setOffered\(\{ guestId, fix \}\);/);
  });

  it('sends again on the fix’s channels, checked first, and nothing when the check finds nobody to send to, and Not now only drops the offer', () => {
    expect(pane).toContain('const channels = againChannelsOf(offered.fix, person.deliveries);');
    expect(pane).toMatch(
      /\.resendCheck\(event\.id, message\.id, channels, person\.guestId\)\s+\.then\(\(check\) => \{\s+if \(check\.people === 0\) throw new Error\('nobody to send to'\);\s+return api\.resend\(event\.id, message\.id, channels, person\.guestId, check\.rates\);/,
    );
    expect(pane).toMatch(/onNotNow: \(person\) => \{\s+setOffered\(null\);/);
    expect(screen).toContain('testID={`messages.again.${person.guestId}`}');
    expect(screen).toContain('testID={`messages.notNow.${person.guestId}`}');
  });

  it('says Not sent, never Sent, when sending again sent nothing', () => {
    expect(pane).toMatch(
      /refusedByStop\(error\)\s+\? refused\(person\.guestId\)\s+: alert\(person\.guestId, t\('eventMessages\.who\.textNotSent', \{ name: person\.name \}\)\)/,
    );
  });

  it('checks Try SMS instead’s cost before Send by SMS, at the rates it showed', () => {
    expect(pane).toContain('.trySmsCheck(event.id, message.id, person.guestId)');
    expect(pane).toContain('.trySms(event.id, message.id, person.guestId, trying.rates)');
  });

  it('tells billing.manage Try SMS instead’s credits are not added in the app, and anyone else gets Ask an owner', () => {
    expect(page).toContain(
      "billing={organisation != null && roleHolds(organisation, 'billing.manage')}",
    );
    expect(pane).toContain('credits={{ event, billing }}');
    expect(screen).toContain(
      "trying.waits && credits.billing && t('eventMessages.creditsNotInApp')",
    );
    expect(screen).toMatch(
      /\{credits\.billing && \(\s+<Text[^>]*testID=\{`messages\.trySms\.notInApp\.\$\{person\.guestId\}`\}/,
    );
    expect(screen).toMatch(
      /\{trying\.waits != null && !credits\.billing && \(\s+<AskOwner event=\{credits\.event\} testID=\{`messages\.trySms\.\$\{person\.guestId\}`\} \/>/,
    );
  });

  it('refuses a send at once while Soirely has stopped messages', () => {
    expect(pane.match(/if \(refusesAtOnce\(stop\?\.stoppedAt\)\)/g)).toHaveLength(4);
    expect(pane).toContain('<MessagesStopNotice');
  });

  it('opens Resend to the {n} not reached’s check in the conversation, in place of the receipt', () => {
    expect(page).toMatch(
      /onResend=\{\(channels\) =>\s+setOpen\(\{ kind: 'message', id: open\.of, resend: \{ id: open\.id, channels \} \}\)/,
    );
    expect(page.match(/resendOf\((one|shown)\) \?\?/g)).toHaveLength(2);
    expect(resend).toContain('.resendCheck(event.id, messageId, channels)');
    expect(resend).toContain('.resend(event.id, messageId, [...channels], null, check.rates)');
    expect(resend).toContain('error instanceof ApiError && error.status === 409');
    expect(resend).toMatch(
      /resend=\{\{\s+inProgress: check\.leftOutInProgress,\s+held: check\.leftOutHeld,\s+notConfirmed: check\.notConfirmed,\s+\}\}/,
    );
    expect(thread).toContain("t('eventMessages.who.notConfirmedIncluded'");
  });

  it('offers a resend short of credits the role’s way to more credits and no Send without', () => {
    expect(page).toMatch(
      /<ResendCard\s+key=\{resending\.id\}\s+event=\{event\}\s+billing=\{organisation != null && roleHolds\(organisation, 'billing\.manage'\)\}/,
    );
    expect(resend).toContain('waysPast={{ event, billing }}');
    expect(read('WaysPast.tsx')).toContain(
      'const way = onWithout == null ? null : sendWithoutOf(check, channels);',
    );
  });

  it('says who the resend check leaves out, in progress then held, before the Not confirmed line and in the check nobody can be told', () => {
    expect(thread).toContain("t('eventMessages.who.leftOutInProgress', { count: inProgress })");
    expect(thread).toContain("t('eventMessages.who.leftOutHeld', { count: held })");
    expect(thread.indexOf('<LeftOut inProgress={resend.inProgress}')).toBeLessThan(
      thread.indexOf("t('eventMessages.who.notConfirmedIncluded'"),
    );
    expect(resend).toContain('<LeftOut inProgress={leftOut.inProgress} held={leftOut.held} />');
    expect(resend.indexOf('<LeftOut')).toBeLessThan(
      resend.indexOf("t('eventMessages.who.stillCant'"),
    );
  });

  it('draws the check nobody can be told as resendShown has it, its ticks where the Send check has them, opening on the message’s channels or Email', () => {
    expect(resend).toContain('const shown = resendShown(t, found);');
    const none = resend.slice(resend.indexOf('testID="messages.resend.none"'));
    expect(none).toContain(
      '{shown.ticks && <ChannelTicks channels={channels} onChange={setChannels} at="check" />}',
    );
    expect(none.indexOf('<ChannelTicks')).toBeGreaterThan(
      none.indexOf("t('eventMessages.who.addFirst')"),
    );
    expect(none.indexOf('<ChannelTicks')).toBeLessThan(none.indexOf('<LeftOut'));
    expect(resend).toContain("ticked.length > 0 ? [...ticked] : ['email']");
  });

  it('says Soirely tells them, not again, for a message that went on no channel', () => {
    expect(resend).toMatch(
      /instead=\{\s+ticked\.length === 0\s+\? t\('eventMessages\.who\.alreadyOnPageFirstTell'\)\s+: t\('eventMessages\.who\.alreadyOnPage'\)\s+\}/,
    );
  });
});
