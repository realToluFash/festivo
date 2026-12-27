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

  it('focuses the no-recipients heading on phone and tablet', () => {
    expect(page).toContain('const noRecipientsLeft = shown?.noRecipientsLeft === true;');
    expect(page).toContain('ref={noRecipientsLeft ? undefined : headRef}');
    expect(page).toContain('headRef={phone && !noRecipientsLeft ? undefined : headRef}');
    expect(page).toMatch(
      /const heading = headRef\.current;\s*if \(focusConversationHeading\) \{\s*void focusScreenReaderWithFallback\(\s*heading,/,
    );
    expect(page).toContain('moveScreenReaderFocus(heading ?? chipRef.current)');
    expect(pane).toContain('const listHead = headRef ?? ownHead;');
    expect(pane).toMatch(
      /noRecipientsLeft=\{message\.noRecipientsLeft === true\}\s+sending=\{message\.sending === true\}\s+head=\{head\}\s+headRef=\{listHead\}/,
    );
    expect(screen).toMatch(
      /const title = noRecipientsLeft\s+\? t\('eventMessages\.noRecipientsLeft'\)/,
    );
    expect(screen).toMatch(
      /<Text\s+ref=\{noRecipientsLeft \? headRef : undefined\}[^>]*accessibilityRole="header"[^>]*>\s*\{title\}/,
    );
  });

  it('hides the filter, guest rows and Resend when no recipients remain', () => {
    expect(pane).toContain('open={filtering && !message.noRecipientsLeft}');
    expect(screen).toMatch(
      /\{!noRecipientsLeft && \(\s*<View>\s*<View style=\{styles\.headRow\}>[\s\S]*?testID="messages\.reached\.filter"[\s\S]*?\{view\.sections\.map\([\s\S]*?<Person[\s\S]*?\)\}\s*<\/ScrollView>/,
    );
    expect(screen).toMatch(
      /\{!noRecipientsLeft && view\.resend > 0 && \([\s\S]*?testID="messages\.resend"/,
    );
  });

  it('saves a fix against the guest as read, with its tag, then offers Send to {name} again', () => {
    expect(pane).toContain('.guest(event.id, guestId)');
    expect(pane).toContain('const edit = fixedGuestOf(guest, fix, typed);');
    expect(pane).toContain('api.updateGuest(event.id, guestId, edit, tag)');
    expect(pane).toMatch(
      /onChanged\(\);\s+if \(canSendAgain\(guestId\)\) \{\s+setOffered\(\{ guestId, fix, address: typed\.trim\(\) \}\);/,
    );
  });

  it('sends again on the fix’s channels, checked first, and nothing when the check finds nobody to send to, and Not now only drops the offer', () => {
    expect(pane).toContain('const channels = againChannelsOf(offered.fix, person.deliveries);');
    expect(pane).toMatch(
      /if \(check\.people === 0\) throw new Error\('nobody to send to'\);\s+return api\.resend\(event\.id, message\.id, channels, person\.guestId, check\.rates\);/,
    );
    expect(pane).toMatch(/onNotNow: \(person\) => \{\s+setOffered\(null\);/);
    expect(screen).toContain('testID={`messages.again.${person.guestId}`}');
    expect(screen).toContain('testID={`messages.notNow.${person.guestId}`}');
  });

  it('offers Send to {name} again and Try SMS instead only on a row still not reached', () => {
    expect(pane).toContain(
      'offered: canSendAgain(guestId) && notReached(group) && offered?.guestId === guestId,',
    );
    expect(pane).toContain(
      'trying: sends && notReached(group) && trying?.guestId === guestId ? trying.words : null,',
    );
    expect(screen).toContain('state={rows(person.guestId, section.group)}');
  });

  it('says Not sent, never Sent, when sending again sent nothing', () => {
    expect(pane).toContain('if (refusedByStop(error)) refused(guestId);');
    expect(pane).toContain('else alert(guestId, words);');
    expect(pane).toContain("t('eventMessages.who.textNotSent', { name: person.name })");
  });

  it('closes a refused SMS preview, rereads reach and focuses the guest’s country alert', () => {
    expect(pane).toMatch(
      /const destination = smsDestinationRefusal\(error, currentLocale\(\)\);\s+if \(destination != null\) \{\s+const \{ key, \.\.\.values \} = destination;\s+setTrying\(null\);\s+alert\(guestId, t\(`eventMessages\.\$\{key\}`, values\)\);\s+onChanged\(\);\s+focus\(`sms-destination\.\$\{guestId\}`\);/,
    );
    expect(screen).toContain('ref={refFor(`sms-destination.${person.guestId}`)}');
    expect(screen).toMatch(/<ReadOutAlertLine\s+key=\{state\.alert\}\s+text=\{state\.alert\}/u);
  });

  it('closes stale Before you come recovery checks and refreshes the receipt', () => {
    expect(page).toMatch(/onConflict=\{\(\) => \{\s+closeResend\(\);\s+again\(\);/);
    expect(resend).toContain('!checkConflict(error)');
    expect(pane).toMatch(
      /else if \(before && error instanceof ApiError && error.status === 409\) \{\s+setOffered\(null\);\s+setTrying\(null\);\s+onChanged\(\);/,
    );
  });

  it('puts a screen reader back on the tick pressed when the resend check redraws around it', () => {
    expect(resend).toMatch(
      /const channel = pressed\.current;\s+if \(channel == null\) return undefined;\s+const later = setTimeout\(\s*\(\) =>\s+moveScreenReaderFocus\(\s+ticks\.current\[channel\] \?\?/,
    );
    expect(resend).toMatch(/\}, \[shown\.kind, headRef\]\);/);
    expect(resend.match(/tickRef=\{tickRef\}/g)).toHaveLength(2);
  });

  it('puts a screen reader on what the check says when a recount takes the ticks away', () => {
    expect(resend).toContain("(shown.kind === 'failed' ? failLine.current : headRef.current)");
    expect(resend).toMatch(/<View ref=\{failLine\} accessible>\s+<ReadOutAlertLine/);
  });

  it('keeps Fix email address and its reason after Cancel, until a new address is saved', () => {
    expect(pane).not.toMatch(/setOffered\(null\);\s+setRefix\(null\);/);
    expect(pane).toContain('if (refix !== person.guestId) alert(person.guestId, null);');
    expect(pane).toMatch(
      /setFixOpen\(false\);\s+setRefix\(\(was\) => \(was === guestId \? null : was\)\);\s+alert\(guestId, null\);/,
    );
    expect(pane).toContain(
      'alert: fixOpen && fixing?.guestId === guestId ? null : (alerts[guestId] ?? null),',
    );
  });

  it('says why and offers Fix email address again when Soirely can’t email the fixed address', () => {
    expect(pane).toMatch(
      /const reason = suppressedOf\(check, person\.guestId\);\s+if \(check\.people === 0 && reason != null && channels\.includes\('email'\)\) \{\s+setOffered\(null\);\s+setRefix\(person\.guestId\);/,
    );
    expect(pane).toContain("t('eventMessages.who.textSuppressed', {");
    expect(pane).toContain('focus(`${person.guestId}.fixEmail`);');
    expect(pane).toMatch(/locale: currentLocale\(\),\s+refix,\s+\}\);/);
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
    const leftOut = thread.indexOf('<LeftOut inProgress={resend.inProgress}');
    expect(leftOut).toBeGreaterThanOrEqual(0);
    expect(thread.indexOf('{notConfirmed}')).toBeGreaterThan(leftOut);
    expect(resend).toContain('<LeftOut inProgress={leftOut.inProgress} held={leftOut.held} />');
    expect(resend.indexOf('<LeftOut')).toBeLessThan(
      resend.indexOf("t('eventMessages.who.stillCant'"),
    );
  });

  it('draws the check nobody can be told as resendShown has it, its ticks where the Send check has them, opening on the message’s channels or Email', () => {
    expect(resend).toContain('const shown = resendShown(t, found);');
    const none = resend.slice(resend.indexOf('testID="messages.resend.none"'));
    expect(none).toMatch(
      /\{shown\.ticks && \(\s+<ChannelTicks channels=\{channels\} onChange=\{tick\} at="check" tickRef=\{tickRef\} \/>/,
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
