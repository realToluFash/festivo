import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const composer = read('Composer.tsx');
const thread = read('Thread.tsx');
const card = thread.slice(
  thread.indexOf('export function CheckCard('),
  thread.indexOf('function Line('),
);
const between = (start: string, end: string) =>
  page.slice(page.indexOf(start), page.indexOf(end, page.indexOf(start)));
const send = between('const send = (written: Written', '/** Cancel in the ten seconds');
const goNow = between('const goNow = (id: string', 'const keepScheduled');

describe('the check while Soirely answers Send to {count} people (sc-134695)', () => {
  it('greys Send, Later…, Change it or Keep it scheduled, the ticks and the way past too few credits', () => {
    expect(card).toContain('const waiting = answering(going);');
    expect(card).toContain('disabled={busy || waiting}');
    expect(card).toContain('accessibilityState={{ disabled: busy || waiting, busy }}');
    expect(card.match(/off=\{waiting\}/g)).toHaveLength(4);
    expect(card).toContain('style={busy || waiting ? styles.secondary : styles.onAccent}');
  });

  it('keeps the check open, greyed, with no bubble and no Sending… before the countdown', () => {
    expect(send).toContain('step: { ...was.step, going: WAITING }');
    expect(page).not.toMatch(/kind: 'sending'|kind: 'lost'|<LostSend/);
    expect(goNow).toContain('goingNow(WAITING);');
  });

  it('gives up on Send now as on Send to {count} people, so offline says Not sent rather than staying greyed', () => {
    expect(send).toContain('answeredWithin(attempt, () => new NotReached())');
    expect(goNow).toMatch(
      /answeredWithin\(\s*api\.sendGuestMessageNow\(event\.id, id, without, sendNow\.check\?\.rates\),\s*\(\) => new NotReached\(\),?\s*\)/,
    );
  });

  it('does nothing on a press, a tick, a typed word or Change it while the press waits', () => {
    expect(send).toContain('if (draft == null || waits(draft.step)) return;');
    expect(goNow).toContain('if (sendNow?.id !== id || answering(sendNow.going)) return;');
    expect(page).toContain('if (draft != null && waits(draft.step)) return;');
    expect(page).toContain('if (waits(was.step)) return was;');
    expect(page).toContain(
      "change((was) => (waits(was.step) ? was : { ...was, step: { kind: 'write' } }));",
    );
  });

  it('holds the subject and message, in full ink, while the press waits', () => {
    expect(page.match(/held=\{waits\((draft\.)?step\)\}/g)).toHaveLength(2);
    expect(composer.match(/submitting=\{held\}/g)).toHaveLength(2);
    expect(composer).not.toMatch(/editable=\{!held\}/);
  });

  it('keeps the check with its line under the buttons when the press fails, no countdown', () => {
    expect(send).toContain("if (failed.kind === 'notSent') going({ notSent: failed.words });");
    expect(goNow).toMatch(
      /if \(failed\.kind === 'notSent'\) \{\s*goingNow\(\{ notSent: failed\.words \}\);\s*return;/,
    );
    expect(card).toMatch(
      /<\/View>\s*\)\}\s*\{notSent != null && \(\s*<ReadOutAlertLine key=\{notSent\} text=\{notSent\} testID="messages\.check\.notSent" \/>/,
    );
  });

  it('settles New on a phone at the check’s foot when the press fails, so the line shows over the composer and the keys (qa6’s #144123)', () => {
    expect(page).toContain(
      "const notSent = step.kind === 'check' ? (step.going?.notSent ?? null) : null;",
    );
    expect(page).toContain(
      "const lineAtEnd = notSent ?? (unsureOf(draft) == null ? null : 'unsure');",
    );
    expect(page).toContain("kind: lineAtEnd != null ? 'pressFailed' : 'pressAgain',");
  });

  it('sends a press repeated after a failure with nothing changed under the same key, so it goes once', () => {
    expect(send).toMatch(
      /key\.current = sendKey\(\s*draft\.request \?\? \(follows == null \? null : key\.current\),\s*written,\s*randomUUID,\s*null,\s*follows,\s*without,/,
    );
    expect(send).toContain('const requestKey = key.current;');
    expect(send).toContain('request: requestKey,');
    expect(send).toContain('messageRequest(api, event.id, input, requestKey.key)');
  });

  it('clears the line on Change it, on Keep it scheduled and on a new check', () => {
    expect(page).toMatch(/const keepScheduled = \(id: string\) => \{[^}]*setSendNow\(null\);/);
  });

  it('reads the list again on Keep it scheduled after a failed Send now, so a deleted message leaves it', () => {
    expect(page).toMatch(
      /const keepScheduled = \(id: string\) => \{\s*const failedBefore = sendNow\?\.going\?\.notSent != null;\s*setSendNow\(null\);\s*if \(!failedBefore\) \{\s*setNowFocus\(id\);\s*return;\s*\}\s*again\(\);/,
    );
    expect(page).toMatch(/step: \{ kind: 'check', check: found, channels: written\.channels \}/);
  });
});

describe('keyboard transitions into and out of the send check (sc-199878)', () => {
  const check = between('const check = () => {', 'const recheck =');

  it('dismisses the keyboard before validating the draft or asking for a check', () => {
    expect(check).toMatch(
      /if \(draft\.follows != null && followRecipients === 0\) return;[\s\S]*if \(keyboardField == null\) putKeysAway\(\);\s+const \{ written \} = draft;/u,
    );
    expect(page.match(/onSend=\{check\}/gu)).toHaveLength(3);
  });

  it('uses the mounted follow-up field to put Android keys away even when focus was lost', () => {
    expect(check).toMatch(
      /Platform\.OS === 'android' && phone && draft\.follows != null && keysUp/u,
    );
    expect(check).toMatch(
      /putKeysDownThen\([\s\S]*?if \(asks\.keeps\(asked\)\) void ask\(\)\.then/u,
    );
    expect(check).toContain('if (keyboardField != null) blurNatively(keyboardField);');
  });

  it('moves accessibility focus for a field refusal without restoring input focus', () => {
    expect(check).toContain('moveScreenReaderFocus(field.current)');
    expect(check).not.toContain('focusChecked');
    expect(check).toContain('refuse(problem, { keepKeyboardDown: true })');
    expect(page).toMatch(/if \(keepKeyboardDown\) setTimeout\(\(\) => moveScreenReaderFocus/u);
  });

  it('marks the numbers refusal on both the initial check and a channel recheck', () => {
    const recheck = between('const recheck =', 'const tick =');
    const refusal = "line: { words: t('eventMessages.figuresFailed'), figuresFailed: true }";

    expect(check).toContain(refusal);
    expect(recheck).toContain(refusal);
  });

  it('adds spaceSm below the numbers refusal before the composer', () => {
    const refusal = between('function DraftRefusalLine(', 'function NewPage(');

    expect(refusal).toMatch(
      /line\.figuresFailed === true \? \(\s*<View style=\{styles\.figuresRefusal\}>\{refusal\}<\/View>/u,
    );
    expect(page).toContain('figuresRefusal: { paddingBottom: tokens.spaceSm }');
  });

  it('restores the cursor at the displayed body’s end from either check', () => {
    const changeIt = between('const changeIt =', 'const write =');
    expect(page).toContain('onChangeIt={changeIt}');
    expect(page).toContain('onChange={changeIt}');
    expect(changeIt).toContain('fieldOfWire(draft.written.message, names).length');
    expect(changeIt).toContain('caret.current = end;');
    expect(changeIt).toContain('resumeAt.current = end;');
    expect(page).toMatch(
      /const at = resumeAt\.current;[\s\S]*if \(stepKind === 'write' && at != null\) \{[\s\S]*focusChecked\(bodyRef\);\s+bodyRef\.current\?\.setSelection\(at, at\);/u,
    );
  });
});
