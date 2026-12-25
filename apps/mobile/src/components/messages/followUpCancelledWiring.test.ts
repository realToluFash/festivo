import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = page.indexOf(from);
  const end = page.indexOf(to, start + from.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return page.slice(start, end);
};
const stopped = between('const stopped = (', 'const overAfterMissed');
const followUp = between('} else if (snapshot.follows != null) {', '} else {');

describe('a Cancel that stops a follow-up shows it was cancelled, as New’s does (sc-161764)', () => {
  it('shows the banner on a phone and the line above the field on a tablet', () => {
    expect(followUp).toMatch(
      /follows: \{ id: follows, people: recipients \},\s*cancelled: !phone,/,
    );
    expect(followUp).toContain("if (phone) tell(t('eventMessages.cancelledBack'));");
    expect(page).toMatch(
      /<FollowLine count=\{followCount\} \/>\s*\{draft\.cancelled === true && draft\.step\.kind === 'write' && \(\s*<StatusLine words=\{t\('eventMessages\.cancelledBack'\)\} \/>/,
    );
  });

  it('shows it only once Soirely has answered the Cancel', () => {
    expect(page).toContain(
      'const cancel = gate.write(() => api.stopGuestMessageCountdown(event.id, id));',
    );
    expect(page).toContain(
      "const isFollowUp = snapshot?.follows != null && message?.goes !== 'later';",
    );
    expect(page).toMatch(
      /cancelAnswered\(cancel, \(\) => countdownRunOut\(counting\), \{\s*late: \(\) => stopped\(message, id, snapshot\),\s*lateAfterShortWait: isFollowUp,\s*\}\)\s*\.then\(\s*\(\) => stopped\(message, id\),/,
    );
  });

  it('puts it back once, also when Soirely answers yes after the Cancel stopped waiting (sc-182335)', () => {
    expect(stopped).toMatch(
      /\) => \{\s*if \(!firstStopped\(backInTheBoxOnce\.current, message, id\)\) return;\s*clearUnconfirmed\(id\);/,
    );
    expect(page).toMatch(/if \(readAsStopped\(found\)\) stopped\(message, id\);/);
    expect(page).toMatch(
      /if \(outcome === 'cancelled'\) \{\s*stopped\(null, id, pending\.snapshot\);/,
    );
    expect(page).toContain('onCancel={() => stopCountdown(null, pendingFollow)}');
  });

  it('says “Cancelled…” once, after the field: the banner on a phone, aloud on a tablet', () => {
    expect(followUp).toContain('setTimeout(() => focusField(bodyRef.current), SETTLED_MS);');
    expect(followUp.match(/eventMessages\.cancelledBack/g)).toHaveLength(2);
    expect(followUp).toMatch(/if \(phone\) tell\([^;]+\);\s*else readOut\(/);
  });

  it('draws one banner afresh for a second Cancel while the first is up, so it is heard once more, for a follow-up and for New', () => {
    expect(page).toMatch(
      /setTold\(\(was\) => \(\{ words, n: \(was\?\.n \?\? 0\) \+ 1, at: Date\.now\(\), shown: false \}\)\)/u,
    );
    expect(page).toMatch(/<Toast\s+key=\{told\.n\}\s+words=\{told\.words\}/u);
    expect(page.match(/<Toast\s/g)).toHaveLength(1);
    const newBranch = stopped.slice(
      stopped.indexOf('} else {', stopped.indexOf('follows != null')),
    );
    expect(newBranch).toContain("if (phone) tell(t('eventMessages.cancelledBack'));");
    expect(followUp).toContain("if (phone) tell(t('eventMessages.cancelledBack'));");
  });

  it('shows no cancelled line after a Cancel that does not stop it, or after Send now’s Cancel', () => {
    expect(page).toMatch(
      /if \(after\.stopped\) stopped\(message, id\);\s*else if \([\s\S]*?followUpCancelUnconfirmed\(counting, error\)\s*\) \{\s*cancelUnconfirmed\(snapshot, after\.missed\.tries\);\s*\} else setMissed\(after\.missed\);/,
    );
    const later = between("if (message?.goes === 'later') {", '} else if');
    expect(later).not.toMatch(/tell\(|setTold|cancelled:/);
    expect(stopped.match(/cancelled: !phone/g)).toHaveLength(1);
  });
});

describe('a follow-up confirmed sent after the Cancel wait expires (sc-185392)', () => {
  it('clears uncertainty and supplies the sent receipt to the list and conversation on reread', () => {
    const reread = between('const rereadUnconfirmed =', 'const readWent =');
    expect(reread).toMatch(
      /else if \(outcome != null\) \{\s*clearUnconfirmed\(id\);\s*setMissed\(\{ id, line: 'went', tries: pending\.tries \}\);\s*setSent\(\(one\) => \(one\?\.id === id \? null : one\)\);\s*setNewMessages\(\(was\) => \[outcome, \.\.\.was\.filter\(\(one\) => one\.id !== id\)\]\);\s*setFollowed\(\(was\) =>\s*was\?\.of === outcome\.follows\s*\? \{ \.\.\.was, messages: was\.messages\.map\(\(one\) => \(one\.id === id \? outcome : one\)\) \}/,
    );
  });

  it('shows the went outcome and requests its receipt when a late Cancel returns 409 sent', () => {
    const late = between('void cancel.catch(', 'cancelAnswered(cancel,');
    expect(late).toMatch(
      /if \(error\.status === 404 \|\| \(error\.status === 409 && error\.problem\.state === 'cancelled'\)\) \{\s*stopped\(message, id, snapshot\);\s*\} else if \(error\.status === 409\) \{\s*clearUnconfirmed\(id\);\s*setMissed\(\{ id, line: 'went', tries: \(was\?\.id === id \? was\.tries : 0\) \+ 1 \}\);\s*readWent\(message, id\);/,
    );
  });
});

describe('a Cancel into a follow-up box already holding words keeps both (Decided, 14 Dec, on lead’s #172096 on sc-134137)', () => {
  it('puts the cancelled words first, then what this conversation’s box held, read when the Cancel lands', () => {
    expect(followUp).toContain('const was =');
    expect(followUp).toContain('currentDraft.current');
    expect(followUp).toMatch(
      /message: backInTheBox\(\s*written\.message,\s*was != null && !waits\(was\.step\) && !was\.scheduling \? was\.written\.message : '',/,
    );
  });

  it('keeps the restored draft when the outstanding send starts its countdown', () => {
    const send = between('const send = (written:', 'const stopCountdown =');
    expect(stopped).toContain('cancelledChecks.current.set(follows,');
    expect(send).toContain("const beforeSend = cancelledChecks.current.get(follows ?? '') ?? 0;");
    expect(send).toMatch(
      /cancelledChecks\.current\.get\(follows\) \?\? 0\) === beforeSend &&\s*currentDraft\.current\?\.request === requestKey/,
    );
  });

  it('keeps the restored composer open after Schedule and preserves a newer retry key', () => {
    const schedule = between('const scheduleNew =', 'const editWrite =');
    expect(schedule).toContain('scheduling: true');
    expect(schedule).toMatch(
      /cancelledChecks\.current\.get\(follows \?\? ''\) \?\? 0\) === beforeSend &&\s*currentDraft\.current\?\.request === requestKey/,
    );
    for (const handler of [schedule, between('const send = (written:', 'const stopCountdown =')]) {
      expect(handler).toContain('const requestKey = key.current;');
      expect(handler).toContain('if (key.current === requestKey) key.current = null;');
    }
  });
});

describe('a follow-up Cancel answered away from its conversation (sc-172489)', () => {
  it('leaves New and another conversation’s draft and focus alone, and announces once', () => {
    expect(followUp).toContain("const here = active?.kind === 'message' && active.id === follows;");
    expect(followUp).toMatch(
      /restored\.current\.set\(follows, \{ draft: returned, awaitingOpen: !here, cancelled: true \}\);\s*setCancelledMessages[^;]+;\s*if \(!here\) \{\s*readOut\(t\('eventMessages\.cancelledSaid'\)\);\s*return;\s*\}\s*setLater/,
    );
    const beforeReturn = followUp.slice(0, followUp.indexOf('if (!here)'));
    expect(beforeReturn).not.toMatch(/setDraft\(|setParked\(|setOpen\(|tell\(|focusField\(/);
  });

  it('takes the held words from the same conversation and puts the latest answer first', () => {
    expect(followUp).toMatch(
      /const saved = restored\.current\.get\(follows\);\s*const was =\s*!saved\?\.awaitingOpen && currentDraft\.current\?\.follows\?\.id === follows\s*\? currentDraft\.current\s*: saved\?\.draft;/,
    );
    expect(followUp).toContain('message: backInTheBox(\n            written.message,');
  });

  it('can open a previously read sent conversation while Cancel holds its read', () => {
    const openRow = between('const cached =', 'setOpen((was) => ({');
    expect(openRow).toMatch(
      /first\.state === 'sent' && stopping\.current\.size > 0\s*\? sentDetails\.current\.get\(first\.id\)/,
    );
    expect(openRow).toContain('if (cached != null) setDetail(cached);');
  });

  it('opens the restored box from its own row and shows the banner there on a phone', () => {
    expect(page).toMatch(
      /restoreFollowUp\(first\.id\);\s*setOpen\(\(was\) => \(\{\s*kind: 'message',\s*id: first\.id,/,
    );
    const restore = between('const restoreFollowUp =', 'const backFromReached =');
    expect(restore).toContain('restored.current.set(id, { ...saved, awaitingOpen: false });');
    expect(restore).toContain('setDraft(saved.draft);');
    expect(restore).toContain(
      "if (phone && saved.cancelled) tell(t('eventMessages.cancelledBack'));",
    );
    expect(page).toMatch(
      /rowsWithNewMessages\(\s*list\.kind === 'loaded'\s*\? withoutPending\(list\.rows, [^;]+\)\s*: null,[^;]+\)\.filter\(\(row\) => !cancelledMessages\.has\(row\.id\)\)/,
    );
    expect(page).toContain('followed?.messages.filter((one) => !cancelledMessages.has(one.id))');
  });

  it('opens and focuses a pending cancelled draft when Back leaves Who it reached', () => {
    expect(page).toMatch(/open.kind === 'reached'\s*\? \(\) => backFromReached\(open.of\)/);
    const back = between('const backFromReached =', 'const leavesReminder');
    expect(back).toContain('if (restoreFollowUp(id)) focusBody.current = true;');
    expect(back).toContain("setOpen({ kind: 'message', id });");
    expect(page).toContain('return saved.awaitingOpen && saved.cancelled;');
    const reached = between('const reachedHead =', 'page =');
    expect(reached.match(/onPress=\{\(\) => latestBack.current\?\.\(\)\}/g)).toHaveLength(2);
  });
});

describe('a follow-up refused after Cancel replaced its check (sc-134137)', () => {
  it('keeps the failed Send with the request from the replaced check', () => {
    const send = between('const send = (written:', 'const stopCountdown =');
    expect(send).toMatch(
      /if \(follows != null && \(cancelledChecks\.current\.get\(follows\) \?\? 0\) !== beforeSend\) \{\s*keepFailed\(request, written, error\);\s*return;/,
    );
  });

  it('keeps the failed Schedule with the request from the replaced check', () => {
    const schedule = between('const scheduleNew =', 'const editWrite =');
    expect(schedule).toMatch(
      /if \(\(cancelledChecks\.current\.get\(follows \?\? ''\) \?\? 0\) !== beforeSend\) \{\s*if \(follows != null\) keepFailed\(request, written, error\);\s*return;/,
    );
  });

  it('retries the saved request even when a newer draft has changed the composer key', () => {
    const retry = between('const retryFollowUp =', 'const newWent =');
    expect(retry).toContain('answeredWithin(failed.attempt(),');
    expect(retry).not.toMatch(/key\.current/);
  });
});
