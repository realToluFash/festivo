import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('./EventMessages.tsx');
const thread = read('./Thread.tsx');
const between = (from: string, to: string) => {
  const start = page.indexOf(from);
  expect(start, from).toBeGreaterThan(-1);

  return page.slice(start, page.indexOf(to, start));
};

describe('New’s unconfirmed send, on the page (sc-203546)', () => {
  it('looks up without sending, one lookup at a time', () => {
    const lookup = between('const checkStatus = () => {', 'const send = (written');

    expect(lookup).toContain('if (lookingUp.current.has(request.key)) return;');
    expect(lookup).toContain('.finally(() => lookingUp.current.delete(request.key))');
    expect(lookup).not.toMatch(/sendGuestMessage|messageRequest|request\.attempt/u);
  });

  it('keeps an attempt before it leaves, and a lost answer before any refusal is read', () => {
    const send = between('const send = (written', 'const cancelUnconfirmed =');

    expect(send).toContain('sendKept(deviceOnline, keep, request.attempt)');
    expect(send.indexOf('mayBeAccepted(error)')).toBeLessThan(
      send.indexOf("settled({ state: 'refused'"),
    );
  });

  it('sends or schedules a draft once, however quickly it is pressed again', () => {
    for (const press of [
      between('const send = (written', 'const cancelUnconfirmed ='),
      between('const scheduleNew = (at', 'const editWrite ='),
    ]) {
      const taken = press.indexOf(
        'if (beingScheduled(draft) || !takesPress(takenDraft, draft)) return;',
      );

      expect(taken).toBeGreaterThan(-1);
      expect(taken).toBeLessThan(press.indexOf('sendKey('));
      expect(taken).toBeLessThan(press.indexOf('messageRequest('));
    }
    expect(between('const openLater = (', 'const laterRefused =')).toContain(
      '(takenDraft.current === draft || beingScheduled(draft))',
    );
    expect(page).toMatch(
      /currentDraft\.current = draft;\s*takenDraft\.current = null;\s*\}, \[draft\]\);/u,
    );
  });

  it('holds a draft from the press on Schedule until that request is answered', () => {
    const schedule = between('const scheduleNew = (at', 'const editWrite =');
    const held = schedule.indexOf('schedulesOut.current.add(requestKey.key);');

    expect(held).toBeGreaterThan(-1);
    expect(held).toBeLessThan(schedule.indexOf('.attempt()'));
    expect(schedule).toContain('answeredWithin(request.attempt(), () => new NotReached())');
    expect(schedule).toContain('.finally(() => schedulesOut.current.delete(requestKey.key))');
    expect(between('const beingScheduled =', 'const send = (written')).toContain(
      'schedulesOut.current.has(one.request.key)',
    );
  });

  it('says the first status behind the move to Check status, in the app and the demo', () => {
    expect(read('./useUnconfirmedSend.ts')).toMatch(
      /moment === 'appeared'\s*\? moveThenSay\(unsureLine\(unsure, t\), toStatus\)/u,
    );
    expect(read('../../demo/messages/useUnsureSend.ts')).toMatch(
      /moment === 'appeared'\s*\? moveThenSay\(words, /u,
    );
  });

  it('says what a finished record came to before focus moves to its title', () => {
    expect(between('const newWent = (', 'setOpen({')).toMatch(
      /if \(opening\) \{\s*if \(message != null && !counts\) \{\s*setDetail\(message\);\s*const words = foundLine\(message, t,/u,
    );
    expect(between('const focusOnArrival =', 'focusConversationHeading, focusMessage')).toMatch(
      /visible\.current\.id === said\.id\)\s*sayThenMove\(said\.words, land\);\s*else land\(\);/u,
    );
  });

  it('keeps a phone’s check on screen, bar and all, until the record is drawn over it', () => {
    expect(between('const newWent = (', 'if (countdownFocus == null)')).toContain(
      'check: phone ? (currentDraft.current ?? undefined) : undefined,',
    );
    expect(page).toContain("const newDraft = open?.kind === 'new' ? draft : (givingWay ?? null);");
    expect(page).toContain('headRef={givingWay == null ? headRef : givingWayHeadRef}');
    expect(between('const checkGaveWay =', 'const toast =')).toContain(
      '{ ...was, check: undefined }',
    );
  });

  it('rests a new message’s box where a follow-up’s rests with the keys down on a phone', () => {
    expect(page).toContain(
      'const newBoxAtRest = newDraft != null && !keysUp && (previewing == null || people == null);',
    );
    expect(page).toContain('const pageFoot = newBoxAtRest ? tokens.spaceXs : tokens.spaceMd;');
    expect(page).toContain('{ paddingBottom: underTabs + pageFoot }');
  });

  it('leaves the conversation being read alone when the lookup ends after a move to it', () => {
    expect(between('const checkStatus = () => {', 'const send = (written')).not.toContain(
      'setDetail(',
    );
  });

  it('takes the answer of a send from a page since left, and never its own twice', () => {
    const elsewhere = between('const settledElsewhere =', 'const checkStatus = () => {');

    expect(elsewhere).toContain('if (outcome.by === thisPage) return;');
    expect(elsewhere).toContain('newWent(id, message, sendsAt != null, request);');
    expect(elsewhere).toContain('withGoing(was, { notSent: outcome.notSent })');
    expect(elsewhere).toContain('watchAttempts(accountId, event.id,');
  });

  it('drops every saved message once a lookup finds access lost', () => {
    expect(page).toMatch(
      /found\.state === 'forbidden'\) \{\s*tellRefused\(accountId, event\.id\);\s*return;/u,
    );
    const refused = between('useEffect(() => failing.stop', 'const keysUp =');
    expect(refused).toContain('watchRefused(accountId, event.id, () => {');
    for (const change of [
      "failing.answered('list');",
      'setDraft(null);',
      'setWaitingNews([]);',
      'setOpen(null);',
      "setList({ kind: 'forbidden' });",
    ])
      expect(refused).toContain(change);
  });

  it('takes no answer from a list read that a refusal overtook (sc-217042)', () => {
    const reading = between(
      "failing.answered('list');\n      return undefined;",
      'const replyBy =',
    );

    expect(reading).toMatch(
      /const unwatch = watchRefused\(accountId, event\.id, \(\) => \{\s*current = false;\s*\}\);\s*gate\(/u,
    );
    expect(reading.match(/if \(!current\) return;/gu)).toHaveLength(2);
    expect(reading).toMatch(/current = false;\s*unwatch\(\);/u);
  });

  it('brings the kept attempts back after a refusal, for when access returns (sc-217042)', () => {
    expect(between('void keptAttempts(accountId, event.id)', 'const [sendNow,')).toContain(
      '[accountId, event.id, manages, refusals]',
    );
    expect(between('useEffect(() => failing.stop', 'const keysUp =')).toContain(
      'setRefusals((was) => was + 1);',
    );
  });

  it('leaves the refusal under the frame’s own Back, bell and tabs', () => {
    expect(page).toContain("const forbidden = !reads || list.kind === 'forbidden';");
    expect(page).toMatch(/const goesBack =\s*!forbidden && \(pushes \|\|/u);
    expect(between('const latestBack =', 'const swipe =')).toMatch(
      /onBack\(\s*goesBack && backKey !== ''\s*\? \{[^}]*ownBar,\s*\}\s*: null,/u,
    );
  });

  it('keeps the refusal when the next read of the list fails', () => {
    expect(page).toMatch(
      /was\.kind === 'loaded' \|\| was\.kind === 'forbidden' \? was : \{ kind: 'failed' \}/u,
    );
  });

  it('opens on the refusal again after another tab, until a read of the list succeeds (sc-212500)', () => {
    const reading = between('api.guestMessages(event.id, { signal })', 'const replyBy =');

    expect(page).toContain("kind: wasRefused(accountId, event.id) ? 'forbidden' : 'loading',");
    expect(page.match(/letIn\(accountId, event\.id\)/gu)).toHaveLength(1);
    expect(reading.indexOf('letIn(')).toBeLessThan(reading.indexOf('(error: unknown) =>'));
    expect(reading).toMatch(
      /error\.status === 403\) \{\s*keepRefused\(accountId, event\.id\);\s*failing\.answered\('list'\);/u,
    );
  });

  it('says the refusal however it comes on screen, the return from another tab included (sc-212500)', () => {
    expect(page).toMatch(
      /useReadOut\(forbidden \? `\$\{t\('forbidden\.title'\)\}\. \$\{t\('forbidden\.body'\)\}` : null, \{\s*interrupts: true,/u,
    );
  });

  it('centres the refusal on the whole page, clear of whatever covers its foot', () => {
    const refusal = between('if (forbidden)', 'const pendingNew =');

    expect(refusal).toContain("bodyEdges(kind).filter((edge) => edge !== 'bottom')");
    expect(refusal).toContain('[styles.refusalRoom, { height: footRoom }]');
    expect(refusal).toContain('[styles.refusalRoom, { height: footRoom, minHeight: footRoom }]');
    expect(page).toContain('refusalRoom: { flexGrow: 1, flexShrink: 1 },');
    expect(refusal).not.toContain('flexBasis');
  });

  it('keeps the check as far from the screen’s edge and the message box as the demo does', () => {
    const compose = between('const streamFoot =', '{hasPageScroller ? (');

    expect(page).toContain(
      'const UNDER_CHECK = { phone: tokens.spaceLg + tokens.spaceXs, tablet: 28 };',
    );
    expect(compose).toContain('phone && (checking ? styles.phoneStream : styles.phonePad)');
    expect(compose).toContain('{ paddingBottom: streamFoot + underFoot }');
    expect(compose).toContain('<KeysClear style={styles.fill}>');
  });

  it('draws the refusal as the demo does: ruled off from the tabs upright, with no bell of its own', () => {
    const refusal = between('if (forbidden)', 'const pendingNew =');

    expect(refusal).toContain("kind === 'tabletPortrait' && styles.panesUp");
    expect(refusal).not.toMatch(/Bell/u);
  });

  it('reopens an unconfirmed row without moving focus off its status', () => {
    expect(between('const focusOnArrival =', 'focusConversationHeading, focusMessage')).toContain(
      'unsureOf(currentDraft.current) != null) return;',
    );
    expect(page).toContain(
      "if (stepKind !== 'check' || unsureOf(currentDraft.current) != null) return undefined;",
    );
  });

  it('starts another message from New rather than reopening the unconfirmed one', () => {
    expect(between('const startNew =', 'leaveWriting();')).toMatch(
      /latestWaitingNew\(\s*waitingNews\.filter\(\(row\) => unsureOf\(row\.draft\) == null\),?\s*\)/u,
    );
  });

  it('puts Check status in place of Send, Later… and Change it, with no costs or morning wait above it', () => {
    const card = thread.slice(thread.indexOf('export function CheckCard'));

    expect(card).toMatch(/unsure != null \? \(\s*<UnconfirmedSend/u);
    expect(card).toContain('waysPast != null && unsure == null');
    expect(card).toContain('!onlyPages && unsure == null ? creditLines');
    expect(card).toContain('told && unsure == null ? morningWait(');
  });
});
