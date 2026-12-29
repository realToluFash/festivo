import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const unsent = read('Unsent.tsx');
const scheduled = unsent.slice(unsent.indexOf("if (message.state === 'scheduled')"));
const pausedPart = scheduled.slice(0, scheduled.indexOf("if (message.state === 'nobody_matched')"));

describe('Send and Later in the app (sc-3963)', () => {
  it('sends through the ten seconds, never at once, a Send without leaving its channels out', () => {
    expect(page).toMatch(
      /\{\s*\.\.\.inputOf\(written, follows\),\s*\.\.\.\(without\.length > 0 \? \{ without \} : \{\}\),\s*\.\.\.\(draft\.step\.kind === 'check' && draft\.step\.check\.rates != null\s*\? \{ rates: draft\.step\.check\.rates \}\s*: \{\}\),\s*goes: 'countdown',?\s*\}/,
    );
    expect(page).not.toMatch(/sendGuestMessage\(event\.id, inputOf\(written\)/);
  });

  it('schedules with Later at the time chosen, with no countdown', () => {
    expect(page).toContain("{ ...inputOf(written, follows), goes: 'later', at }");
  });

  it('keeps one key for a Schedule retried after a lost answer, never a fresh one per press', () => {
    expect(page).toMatch(
      /key\.current = sendKey\(\s*draft\.request \?\? \(follows == null \? null : key\.current\),\s*written,\s*randomUUID,\s*at,\s*follows,/,
    );
    expect(page).toMatch(
      /goes: 'later', at \};\s*const request = messageRequest\(api, event\.id, input, requestKey\.key\)/,
    );
    expect(page).not.toMatch(/sendGuestMessage\([^;]*randomUUID\(\)/);
  });

  it('saves an edit against the version it opened, so a colleague’s save since is refused', () => {
    expect(page).toMatch(/editGuestMessage\(event\.id, editing\.id, editing\.version,/);
  });
});

describe('the edit box of a Scheduled message', () => {
  const edit = page.slice(page.indexOf('if (editingOpen && previewing != null'));

  it('keeps Preview beside Change when and Save, as the demo draws it', () => {
    expect(edit).toContain('onPreview={openPreview}');
    expect(edit).not.toContain('onPreview={() => undefined}');
    expect(edit).not.toContain('previewOff={{ quiet: true }}');
  });

  it('previews the words being edited, with Edit and Save under them', () => {
    expect(edit).toMatch(
      /subject=\{editing\.written\.subject\}\s*wire=\{editing\.written\.message\}/,
    );
    expect(edit).toMatch(/<PreviewBar\s*onEdit=\{editAgain\}/);
    expect(edit).toContain('testID="messages.preview.saveScheduled"');
  });
});

describe('a Scheduled message while its event is paused', () => {
  it('has no "Goes …" line, the paused line in its place, and Editing. with no time', () => {
    expect(pausedPart).toMatch(/!paused && \(\s*<Text[^>]*>\s*\{zone\.t\('eventMessages\.goesAt'/);
    expect(pausedPart).toMatch(
      /\{paused && \(editing == null \|\| !held\.phone\) && \(\s*<PausedLine/,
    );
    expect(unsent).toMatch(/message\.paused\s*\?\s*t\('eventMessages\.editingPaused'\)/);
  });

  it('on a phone, puts Editing. on the box alone, the paused line out of the stream (qa4, #129149)', () => {
    expect(pausedPart).toContain('!held.phone && <EditingLine');
    expect(page).toMatch(
      /phone && editing\.refused == null && edited != null && \(\s*<EditingLine message=\{asShown\(edited\)\} timeZone=\{event\.timeZone\} overBox \/>/,
    );
  });

  it('keeps Edit, Send now and Cancel…', () => {
    expect(pausedPart).toContain('testID="messages.sched.edit"');
    expect(pausedPart).toContain('testID="messages.sched.now"');
    expect(pausedPart).toContain('testID="messages.sched.cancel"');
  });
});

describe('the ten seconds on the message (qa4, #129149)', () => {
  it('keeps the time under the bubble while it counts down', () => {
    expect(page).toMatch(
      /countingDown\(one\)\s*\? \{\s*line: laterParts\(unconfirmed\.get\(one\.id\)\?\.snapshot\.sentAt \?\? one\.sentAt, event\.timeZone\)\s*\.time,\s*\}/,
    );
    expect(page).toMatch(
      /const shownProgress =\s*shown == null \? null : countingDown\(shown\) \? \(\s*<CountingOn/,
    );
    expect(page).toMatch(/\{\.\.\.linesOf\(shown\)\}\s*>\s*\{shownProgress\}/);
  });

  it('says Cancel put the message back on screen on a phone, not only aloud', () => {
    expect(page).toContain("if (phone) tell(t('eventMessages.cancelledBack'));");
    expect(page).toMatch(
      /<Toast\s+key=\{told\.n\}\s+words=\{told\.words\}[\s\S]*?onClose=\{\(\) => setTold\(null\)\}\s*\/>/,
    );
  });

  it('says it under the box on an iPad, and drops it once Check, Send or Later moves on (#5438)', () => {
    expect(page).toContain('cancelled: true, rowId: id');
    expect(page).toMatch(
      /!phone &&\s*draft\.cancelled === true &&\s*step\.kind === 'write' && \(\s*<StatusLine words=\{t\('eventMessages\.cancelledBack'\)\} \/>/,
    );
    expect(page).toMatch(
      /step: \{ kind: 'checking' \},\s*refused: \{\},\s*line: null,\s*cancelled: false,/,
    );
    expect(page).toMatch(
      /step: \{ \.\.\.was\.step, going: WAITING \},\s*line: null,\s*cancelled: false,?\s*\}/,
    );
    expect(page).toMatch(/line: \{ words: t\('eventMessages\.lost'\) \},\s*cancelled: false,/);
  });

  it('drops it on every refusal that puts the box back, Check, Send and Later alike (#5438)', () => {
    expect(page).toContain("step: { kind: 'write' }, cancelled: false }));");
    expect(page).toMatch(/step: \{ kind: 'write' \},\s*refused: problem,\s*cancelled: false/);
    expect(page).toMatch(/step: \{ kind: 'write' \},\s*line: \{ words \},\s*cancelled: false/);
  });

  it('stands Write a follow-up off under a message sent from here before it is read (pm, 6 Dec)', () => {
    expect(page).toMatch(
      /justSent != null\s*\?\s*followFoot\(\{ state: 'countdown' \}, \{ state: 'countdown' \}, manages\)/,
    );
    expect(page).toContain('chip(justSent.written.to)');
  });
});

describe('a Scheduled message that goes or ends while Edit is open', () => {
  it('stays on screen as Edit opened it, so the refused save shows over the box until Reload (qa4, #129149)', () => {
    expect(page).toContain(
      "editing?.id === one.id && one.state !== 'scheduled' ? editing.was : one;",
    );
    expect(page).toContain('const shown = conversation == null ? null : asShown(conversation);');
    expect(page).toMatch(/version: one\.version,\s*was: one,/);
    expect(page).toMatch(/unsent\(shown\.state\)[\s\S]*?<UnsentHere message=\{shown\}/);
  });
});

describe('a message that ended without going', () => {
  const ended = unsent.slice(unsent.indexOf("if (message.state === 'nobody_matched')"));

  it('has nothing to do: no Edit, Send now or Cancel…', () => {
    expect(ended).not.toContain('messages.sched.');
  });
});

describe('Past too few credits in the app (sc-114844)', () => {
  const ways = read('WaysPast.tsx');
  const thread = read('Thread.tsx');

  it('puts the ways past under the wait lines, above Send', () => {
    expect(thread.indexOf('<WaysPast')).toBeGreaterThan(
      thread.indexOf('creditLines(check, channels)'),
    );
    expect(thread.indexOf('<WaysPast')).toBeLessThan(thread.indexOf('testID="messages.check.go"'));
  });

  it('sends a Send without on Send now’s check through the ten seconds, leaving the channel out', () => {
    expect(page).toContain('onWithout: (without) => kit.onGo(message.id, without)');
    expect(page).toContain('onGo: goNow,');
    expect(page).toContain('.sendGuestMessageNow(event.id, id, without, sendNow.check?.rates)');
  });

  it('tells whoever holds billing.manage credits are not added in the app, with no button, and asks for anyone else', () => {
    expect(page).toContain(
      "billing: organisation != null && roleHolds(organisation, 'billing.manage')",
    );
    expect(ways).toContain("t('eventMessages.creditsNotInApp')");
    expect(ways).not.toContain('addCredits');
    expect(ways).toContain('api.askOwnersForCredits(event.organisationId, event.id)');
  });

  it('turns the text Ask an owner while it sends (qa8, #171197)', () => {
    expect(ways).toMatch(
      /<TextAction\s*label=\{t\('eventMessages\.askOwner'\)\}\s*checking=\{ask\.now === 'sending' \? t\('eventMessages\.sending'\) : null\}/,
    );
  });
});

describe('Waiting for credits on an upright iPad (qa8, #171197)', () => {
  it('is pushed under Messages, as Automatic messages is', () => {
    expect(page).toMatch(
      /const pushes =\s*phone \|\|\s*\(kind === 'tabletPortrait' && \(open\?\.kind === 'automatic' \|\| open\?\.kind === 'held'\)\);/,
    );
  });

  it('puts the screen reader back on its row after ‹ Messages', () => {
    expect(page).toMatch(/open\.kind === 'automatic' \? autoRowRef : heldRowRef/);
    expect(page).toMatch(
      /<Row\s*ref=\{heldRowRef\}\s*title=\{t\('eventMessages\.held\.waitingForCredits'\)\}/,
    );
  });
});

describe('Later’s sheet on every layout (sc-3963, #120020)', () => {
  it('mounts When it goes on the phone, a pushed page and the iPad’s two panes', () => {
    expect(page.match(/\{whenItGoes\}/g)).toHaveLength(3);
    const panes = page.slice(
      page.indexOf("const landscape = kind === 'tabletLandscape';"),
      page.indexOf('interface UnsentKit'),
    );
    const twoPanes = panes.slice(panes.lastIndexOf('return ('));

    expect(twoPanes).toContain('styles.panes');
    expect(twoPanes).toContain('{whenItGoes}');
  });
});

describe('a refused save (qa4, #130201)', () => {
  const refused = page.slice(page.indexOf('const editRefused'), page.indexOf('const saveEdit'));
  const saved = page.slice(page.indexOf('const saveEdit'));

  it('puts the keys down so the alert shows above the box, then moves focus to it', () => {
    expect(refused).toMatch(
      /refused: refusal, busy: false \}\)\);\s*putKeysAway\(\);\s*setTimeout\(\(\) => moveScreenReaderFocus\(alertRef\.current\)/,
    );
    expect(saved).toMatch(
      /editing\.refused != null\) \{\s*putKeysAway\(\);\s*moveScreenReaderFocus\(alertRef\.current\);/,
    );
  });
});

describe('the list of messages (qa4, #130209)', () => {
  it('titles Done whenever it has a row, Scheduled or not', () => {
    expect(page).toContain("const doneItems = sectionItems('done');");
    expect(page).toContain("...listed.filter((one) => sectionOf(one) === 'sending').map(itemOf)");
    expect(page).toMatch(
      /\{list\.kind === 'loaded' && doneItems\.length > 0 && \(\s*<View>\s*<SectionTitle word=\{t\('eventMessages\.doneHeading'\)\} \/>/,
    );
  });

  it('keeps each heading on its rows, outside the list’s gap (sc-217356)', () => {
    expect(
      page.match(/<View>\s*<SectionTitle [^>]*\/>\s*<View\s+nativeID=[^>]*styles\.bleed\}/g),
    ).toHaveLength(3);
  });
});

describe('a Scheduled follow-up in the app (pm, 7 Dec, on qa3’s #135881)', () => {
  const here = page.slice(
    page.indexOf('function UnsentHere('),
    page.indexOf('function SectionTitle('),
  );

  it('draws under its follow line as a first message does, with its own lines and actions', () => {
    expect(page).toContain('...shownFollowUps.map((one, index) => (');
    expect(page).toMatch(
      /<FollowLine count=\{one\.people \?\? followPeople\} \/>[\s\S]*?unsent\(one\.state\) \? \(\s*<UnsentHere message=\{one\} kit=\{unsentKit\} \/>/,
    );
  });

  it('edits, sends now and checks that message, not the conversation’s first', () => {
    expect(here).toContain('kit.editing?.id === message.id');
    expect(here).toContain('onEdit: () => kit.onEdit(message)');
    expect(here).toContain('onSendNow: () => kit.onSendNow(message.id)');
    expect(here).toContain('{sendNow?.id === message.id &&');
    expect(here).toContain('onGo={() => kit.onGo(message.id)}');
    expect(here).toContain('going={sendNow.going}');
    expect(page).toContain('(followUps.find((one) => one.id === editing.id) ?? null)');
    expect(page).toMatch(/subject: edited\.subject,\s*message: edited\.message,/);
  });
});

describe('focus after Send now is stopped (pm, 7 Dec, on dev2’s #134916)', () => {
  it('goes to that message’s own Send now after Keep scheduled and after Cancel in the ten seconds', () => {
    expect(page).toContain('onChange={() => kit.onKeep(message.id)}');
    expect(page).toMatch(
      /const keepScheduled = \(id: string\) => \{\s*const failedBefore = sendNow\?\.going\?\.notSent != null;\s*setSendNow\(null\);\s*if \(!failedBefore\) \{\s*setNowFocus\(id\);\s*return;\s*\}/,
    );
    expect(page).toMatch(
      /if \(message\?\.goes === 'later'\) \{\s*readOut\(t\('eventMessages\.cancelledSaid'\)\);\s*setNowFocus\(id\);/,
    );
    expect(page).toContain('focusNow: kit.nowFocus === message.id,');
  });

  it('goes to the head after Keep scheduled once Send now has failed, since the row may have gone', () => {
    expect(page).toMatch(
      /return;\s*\}\s*again\(\);\s*setTimeout\(\(\) => moveScreenReaderFocus\(headRef\.current\), SETTLED_MS\);\s*\};/,
    );
  });

  it('moves focus to the Send now of the row it names, once the row shows it', () => {
    expect(unsent).toMatch(/moveScreenReaderFocus\(nowRef\.current\);\s*onFocused\(\);/);
    expect(scheduled).toMatch(
      /<TextAction\s*ref=\{nowRef\}\s*label=\{t\('eventMessages\.sendNow'\)\}/,
    );
  });
});
