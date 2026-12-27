import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');
const NAMED =
  /accessibilityLabel=\{(?:accessibilityLabel \?\? )?sendingName\(Platform\.OS, label, sending\)\}/gu;
const SHOWN = /\{sending \?\? label\}/gu;

describe('Sending words heard once with TalkBack (sc-162335)', () => {
  it('the buttons keep their name while they show the words', () => {
    expect(source('Buttons.tsx').match(NAMED)).toHaveLength(2);
    expect(source('Summary.tsx').match(NAMED)).toHaveLength(2);
    expect(source('CreateWalkParts.tsx').match(NAMED)).toHaveLength(1);
    expect(source('FocusNav.tsx')).toMatch(
      /accessibilityLabel=\{sendingName\(\s*Platform\.OS,\s*verb\.label,\s*verb\.busy === true \? verb\.busyLabel : undefined,\s*\)\}/u,
    );
  });

  it('the buttons show the words while they send', () => {
    expect(source('Buttons.tsx').match(SHOWN)).toHaveLength(2);
    expect(source('Summary.tsx').match(SHOWN)).toHaveLength(2);
    expect(source('CreateWalkParts.tsx').match(SHOWN)).toHaveLength(1);
    expect(
      source('CreateWalkWindow.tsx').match(
        /label=\{primaryLabel\}\s*busyLabel=\{t\('createOrganisation\.creating'\)\}/gu,
      ),
    ).toHaveLength(2);
  });

  it('a dialog confirms with its idle name on TalkBack while its sending words are read out', () => {
    const dialog = source('AskLayer.tsx');

    expect(dialog).toContain(
      'accessibilityLabel={sendingName(Platform.OS, confirm.label, confirm.busy)}',
    );
    expect(dialog).toContain('useSendingWords(confirm?.busy)');
  });

  it('the invitation pills keep their name, with the words they show', () => {
    const pills = source('OrgDropDown.tsx');

    for (const [busy, idle, label, words] of [
      ['accept', 'accept', 'acceptLabel', 'joining'],
      ['decline', 'decline', 'declineLabel', 'declining'],
    ]) {
      expect(pills).toMatch(
        new RegExp(
          `label=\\{busy === '${busy}' \\? words\\.${words} : words\\.${idle}\\}\\s*` +
            `accessibilityLabel=\\{sendingName\\(\\s*Platform\\.OS,\\s*` +
            `t\\('invitations\\.${label}', \\{ organisation \\}\\),\\s*` +
            `busy === '${busy}' \\? words\\.${words} : undefined,\\s*\\)\\}`,
          'u',
        ),
      );
    }
  });

  it('Delete hands the header its words, read out from the keys’ Done as from a press', () => {
    const remove = source('DeleteEvent.tsx');

    expect(remove).toMatch(
      /label: t\('eventDelete\.delete'\),\s*busyLabel: t\('eventDelete\.deleting'\),/u,
    );
    expect(remove).toContain('onPress: (sendingSaid) => void submit(sendingSaid),');
    expect(remove).toContain(
      "onSubmitEditing={() => void submit(() => onceSendingSaid(t('eventDelete.deleting')))}",
    );
    expect(source('FocusNav.tsx')).toContain(
      'useSendingWords(verb?.busy === true ? verb.busyLabel : undefined);',
    );
  });

  it('Mark paid’s sheet button keeps its name, and its words are read out', () => {
    for (const screen of [source('budget', 'MarkPaid.tsx'), source('budget', 'DueNow.tsx')]) {
      expect(screen).toMatch(
        /label=\{t\('eventBudget\.markPaid'\)\}\s*busyLabel=\{t\('eventBudget\.mark\.marking'\)\}/u,
      );
      expect(screen.match(/useMarkForm\([^)]*, sending\);/gu)).toHaveLength(2);
    }
    expect(source('budget', 'MarkPaid.tsx')).toContain(
      "useSendingWords(sending ? t('eventBudget.mark.marking') : undefined);",
    );
  });

  it('Resume’s step keeps its name, and its words are read out', () => {
    const resume = source('PauseEvent.tsx');

    expect(source('EventCard.tsx')).toMatch(/label=\{step\.label\}\s*busyLabel=\{sending\}/u);
    expect(resume).toContain(
      "useSendingWords(state === 'pending' ? t('eventPause.resuming') : undefined);",
    );
    expect(resume).toMatch(
      /label=\{t\('eventPause\.resume'\)\}\s*busyLabel=\{t\('eventPause\.resuming'\)\}/u,
    );
  });

  it('a lifecycle sheet’s button keeps its name, and its words are read out', () => {
    const sheet = source('LifecycleSheet.tsx');

    expect(sheet.match(/label=\{label\}\s*busyLabel=\{confirm\.sending\}/gu)).toHaveLength(2);
    expect(sheet).toContain(
      'useSendingWords(confirm?.pending === true ? confirm.sending : undefined);',
    );
  });
});

const app = (...path: string[]) => readFileSync(join('app', ...path), 'utf8');

describe('Every other button’s sending words heard once (sc-166076)', () => {
  it('the pill keeps its name while it shows its words', () => {
    const parts = source('SettingsParts.tsx');

    expect(parts.match(NAMED)).toHaveLength(1);
    expect(parts).toContain('const sending = busy ? busyLabel : undefined;');
    expect(parts).toContain('{shown}');
  });

  it.each([
    [
      'ShiftClockCard.tsx',
      source('ShiftClockCard.tsx'),
      [
        "busy && clock.phase === 'ready' ? t('shiftClock.clockingIn') : busy && clock.phase === 'on' ? t('shiftClock.clockingOut') : undefined",
      ],
      ["t('shiftClock.clockingIn')", "t('shiftClock.clockingOut')"],
    ],
    [
      'GuestExport.tsx',
      source('GuestExport.tsx'),
      ["busy ? t('guestExport.preparing') : undefined"],
      ["t('guestExport.preparing')"],
    ],
    [
      'CoverField.tsx',
      source('CoverField.tsx'),
      ["pending ? t('eventCover.saving') : undefined"],
      ["t('eventCover.saving')"],
    ],
    [
      'CodeForm.tsx',
      source('CodeForm.tsx'),
      ['verifying ? t(`${copy}.submitting`) : undefined'],
      ['t(`${copy}.submitting`)'],
    ],
    [
      'StaffHoursScreen.tsx',
      source('StaffHoursScreen.tsx'),
      ["saving ? t('staffHours.saving') : undefined"],
      ["t('staffHours.saving')"],
    ],
    [
      'EnquiryFormScreen.tsx',
      source('EnquiryFormScreen.tsx'),
      ["busy ? t('enquiries.form.saving') : undefined"],
      ["t('enquiries.form.saving')"],
    ],
    [
      'EnquiryConsultations.tsx',
      source('EnquiryConsultations.tsx'),
      ['saving ? sendingWords : undefined'],
      ['sendingWords'],
    ],
    [
      'WhosHereScreen.tsx',
      source('WhosHereScreen.tsx'),
      ["open.busy ? t('whosHere.adding') : undefined"],
      ["t('whosHere.adding')"],
    ],
    [
      'PayerSend.tsx',
      source('budget', 'PayerSend.tsx'),
      ["busy && sends.offer(payer) === 'first' ? t('eventBudget.payers.sending') : undefined"],
      ["t('eventBudget.payers.sending')"],
    ],
    [
      'phone.tsx',
      app('phone.tsx'),
      ["sending ? t('verifyPhone.sending') : undefined"],
      ["t('verifyPhone.sending')"],
    ],
    [
      'reset-password.tsx',
      app('reset-password.tsx'),
      [
        "status.kind === 'saving' ? t('recovery.saving') : status.kind === 'unread' && status.trying ? t('session.retrying') : undefined",
      ],
      ["t('recovery.saving')", "t('session.retrying')"],
    ],
    [
      'forgot-password.tsx',
      app('(sign-in)', 'forgot-password.tsx'),
      ["status.kind === 'sending' ? t('recovery.sending') : undefined"],
      ["t('recovery.sending')"],
    ],
    [
      'sign-in.tsx',
      app('(sign-in)', 'sign-in.tsx'),
      ["busy && throughProvider == null ? t('signIn.submitting') : undefined"],
      ["t('signIn.submitting')"],
    ],
    [
      'register.tsx',
      app('register.tsx'),
      ["busy ? t('register.submitting') : undefined"],
      ["t('register.submitting')"],
    ],
    [
      'complete-profile.tsx',
      app('complete-profile.tsx'),
      [
        "saving ? t('completeProfile.saving') : undefined",
        "saving && !invited && singleOffer == null && !showOffers ? t('completeProfile.saving') : undefined",
      ],
      ["t('completeProfile.saving')"],
    ],
    [
      'lost-two-factor.tsx',
      app('lost-two-factor.tsx'),
      ['sending ? sendingWords : undefined', "asking ? t('lostTwoFactor.asking') : undefined"],
      ['sendingWords', "t('lostTwoFactor.asking')"],
    ],
    [
      'join/[token].tsx',
      app('join', '[token].tsx'),
      ["busy ? t('requestToJoin.asking') : undefined"],
      ["t('requestToJoin.asking')"],
    ],
    [
      'unreachable.tsx',
      app('unreachable.tsx'),
      ["retrying ? t('session.retrying') : undefined"],
      ["t('session.retrying')"],
    ],
  ])('%s shows its words as busyLabel and reads out those words', (_, screen, said, shown) => {
    expect(sendingWordsCalls(screen)).toEqual(said);
    for (const words of shown) {
      expect(screen).toContain(`busyLabel={${words}}`);
      expect(screen).not.toMatch(new RegExp(`label=\\{\\w[\\w.]* \\? ${escape(words)} :`, 'u'));
    }
  });

  it('the words kept in one place are the ones each step sends with', () => {
    expect(squeezed(app('lost-two-factor.tsx'))).toContain(
      "const sendingWords = t(emailOnly ? 'lostTwoFactor.sendingEmailOnly' : 'lostTwoFactor.sending');",
    );
    expect(squeezed(source('EnquiryConsultations.tsx'))).toContain(
      "const sendingWords = change == null ? t('enquiries.consultations.booking') : t('enquiries.consultations.saving');",
    );
  });

  it('Kitchen sheet’s Download PDF and Download this copy keep their names while they show Downloading', () => {
    const page = source('KitchenSheet.tsx');

    expect(page.match(/useSendingWords\(/gu)).toHaveLength(2);
    expect(page).toContain("const sending = busy ? t('menuPicks.downloading') : undefined;");
    expect(page.match(NAMED)).toHaveLength(1);
    expect(page.match(SHOWN)).toHaveLength(1);
    expect(page).toContain("const label = t('kitchenSheet.download');");
    expect(page).toContain('accessibilityLabel={sendingName(Platform.OS, name, downloading)}');
  });

  it('Who’s here keeps Add’s name, its words no longer the label', () => {
    const screen = source('WhosHereScreen.tsx');

    expect(screen).toMatch(
      /label=\{doorLabel\(t, draft\)\}\s*busyLabel=\{t\('whosHere\.adding'\)\}/u,
    );
    expect(source('..', 'kit', 'whosHere.ts')).not.toContain("t('whosHere.adding')");
  });

  it('Organisation details’ Save reads out its words, with no turning mark', () => {
    expect(source('OrganisationDetails.tsx')).toMatch(
      /label: t\('orgGeneral\.saveVerb'\),\s*busy: saving,\s*busyLabel: t\('orgGeneral\.saving'\),\s*marked: false,/u,
    );
    expect(source('FocusNav.tsx')).toContain(
      'const turning = verb?.busy === true && verb.marked !== false;',
    );
    expect(source('FocusNav.tsx')).toContain('{turning && <TurningMark side={BUSY_MARK} />}');
  });

  it('a button swapped for its sending words reads them out once', () => {
    const contacts = source('GuestsFromContacts.tsx');
    const erased = source('EnquiryErased.tsx');

    expect(sendingWordsCalls(contacts)).toEqual([
      "adding ? t('fromContacts.adding', { count }) : undefined",
    ]);
    expect(squeezed(contacts)).toContain(
      "accessibilityLabel={sendingName(Platform.OS, t('fromContacts.add', { count }), t('fromContacts.adding', { count }))}",
    );
    expect(sendingWordsCalls(erased)).toEqual(["busy ? t('eventDelete.deleting') : undefined"]);
    expect(squeezed(erased)).toContain(
      "accessibilityLabel={sendingName(Platform.OS, t('eventDelete.delete'), t('eventDelete.deleting'))}",
    );
  });

  it('Create shows Creating… only while it sends, not once the event is made', () => {
    const form = source('NewEvent.tsx');

    expect(form).toContain(
      "busyLabel={status === 'sending' ? t('eventForm.creating') : undefined}",
    );
    expect(form).toContain(
      "useSendingWords(status === 'sending' ? t('eventForm.creating') : undefined);",
    );
  });

  it('Reset your password updates the field default only when leaving for Check your email', () => {
    const form = squeezed(app('(sign-in)', 'forgot-password.tsx'));

    expect(form).toContain('defaultValue={initialEmail}');
    expect(form.match(/\bsetInitialEmail\(/gu)).toHaveLength(1);
    expect(form).toContain(
      "await sendingSaid(); setStatus({ kind: 'sent', email, again }); setInitialEmail(submitted);",
    );
    expect(form).toContain('catch (error) { await sendingSaid(); setStatus(refusalFrom(error));');
  });

  it.each([
    ['EventEdits.tsx', "t('eventEdit.saving')"],
    ['ThankYou.tsx', "t('eventEdit.saving')"],
    ['ColoursScreen.tsx', "t('personalisation.saving')"],
    ['EmailDomainsScreens.tsx', "t('emailDomains.record.verifying')"],
    ['MakeDoorCode.tsx', "t('doorCodes.making')"],
  ])('%s hands the header its words, which reads them out', (file, said) => {
    expect(source(file)).toContain(`busyLabel: ${said},`);
  });

  it('the invitations without an organisation keep their names, with the words they show', () => {
    const rows = source('NoOrgInvitations.tsx');

    expect(rows).toContain('useSendingWords(pressed == null ? undefined : t(pressed.busyLabel));');
    expect(rows.match(/busyLabel=\{t\(row\.(?:accept|decline)\.busyLabel\)\}/gu)).toHaveLength(2);
  });

  it.each([
    [['..', '..', 'app', '(sign-in)', 'forgot-password.tsx'], 'await api.forgotPassword(email);'],
    [['..', '..', 'app', 'phone.tsx'], 'await api.setPhone(country, number);'],
    [['..', '..', 'app', 'register.tsx'], 'password));'],
    [['..', '..', 'app', 'reset-password.tsx'], 'typed.current));'],
    [['..', '..', 'app', 'complete-profile.tsx'], 'termsAccepted: terms, });'],
    [['..', '..', 'app', 'lost-two-factor.tsx'], 'await holdRecovery(started.recovery);'],
    [
      ['..', '..', 'app', 'join', '[token].tsx'],
      'await api.askThroughRequestLink(token, message);',
    ],
    [['..', '..', 'app', '(sign-in)', 'sign-in.tsx'], '.then(async (next) => {'],
    [['CreateWalkWindow.tsx'], "if (answer.kind === 'created') {"],
    [['..', '..', 'app', 'unreachable.tsx'], 'answered: () => void', 'sendingSaid().then('],
    [['NewEvent.tsx'], 'await sendingSaid();', "setStatus('created');"],
    [
      ['DeleteEvent.tsx'],
      "if (answered.kind !== 'failed') await sendingSaid();",
      "setPending(false); if (answered.kind === 'deleted') deleted(event.name);",
    ],
    [
      ['DeleteEvent.tsx'],
      "answered.kind === 'refused')) await sendingSaid();",
      "onPending(false); if (answered.kind === 'deleted') { onDeleted(name);",
    ],
    [['AccountPage.tsx'], 'await sendingSaid();', 'await onChanged(); const words ='],
    [
      ['AccountPage.tsx'],
      '} catch (refusal) { await sendingSaid();',
      'const changed = await rereadAfterRefusal(',
    ],
    [['AccountPage.tsx'], 'await sendingSaid();', "await onChanged(); done(t('contacts.added'));"],
    [
      ['SecurityPage.tsx'],
      '} catch (refusal) { await sendingSaid();',
      'if (unlinkProofLapsed(refusal)) {',
    ],
    [['budget', 'DueNow.tsx'], 'await sendingSaid();', "setForm({ ...form, phase: 'refused',"],
    [['budget', 'EventBudget.tsx'], 'await sendingSaid();', 'const name = new Intl.DisplayNames('],
    [
      ['PauseEvent.tsx'],
      "if (latest.status !== 'paused') await sendingSaid();",
      "setState('idle');",
    ],
    [['EnquiryScreen.tsx'], "if (refusal === 'race') await sendingSaid();", 'setAsking(refusal);'],
    [
      ['..', '..', 'app', 'join', '[token].tsx'],
      "if (problem.is('request_link_dead')) { putKeysAway();",
    ],
    [['..', '..', 'app', 'join', '[token].tsx'], "if (problem.is('too_many_attempts')) {"],
    [['..', '..', 'app', 'join', '[token].tsx'], 'if (standing != null) {'],
    [['..', '..', 'app', 'join', '[token].tsx'], "if (problem.is('domain_managed')) {"],
  ])(
    '%s waits for its words to be said before the answer replaces the button (sc-166076)',
    (path, answered, said = 'await sendingSaid();') => {
      expect(squeezed(source(...path))).toContain(`${answered} ${said}`);
    },
  );
});

function squeezed(code: string): string {
  return code.replace(/\s+/gu, ' ').replace(/\( /gu, '(').replace(/,? \)/gu, ')');
}

function sendingWordsCalls(code: string): string[] {
  const calls: string[] = [];
  const opening = 'useSendingWords(';

  for (let at = code.indexOf(opening); at !== -1; at = code.indexOf(opening, at + 1)) {
    let depth = 1;
    let end = at + opening.length;
    while (depth > 0) {
      if (code[end] === '(') depth += 1;
      if (code[end] === ')') depth -= 1;
      end += 1;
    }
    calls.push(squeezed(`(${code.slice(at + opening.length, end)}`).slice(1, -1));
  }
  return calls;
}

function escape(words: string): string {
  return words.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** Callers that need not wait, each with why. */
const SENDING_UNAWAITED: Record<string, string> = {
  'src/components/LifecycleSheet.tsx':
    'says words only given `confirm.sending`, and its one caller in the app, Cancel request in lost-two-factor, gives none',
  'src/components/ShiftClockCard.tsx':
    'the card stays on My night through the answer, and qa3 heard Clocking in… and Clocking out… 2 of 2 on main',
};

function sourcesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file))
    .map((file) => join(folder, file));
}

describe("every button's sending words are awaited before its answer takes it away (sc-166076)", () => {
  const callers = [
    ...sourcesUnder('app'),
    ...sourcesUnder(join('src', 'components')),
    ...sourcesUnder(join('src', 'steps')),
  ]
    .filter((file) => !file.endsWith('ReadOut.tsx'))
    .filter((file) => readFileSync(file, 'utf8').includes('useSendingWords('));

  it('finds the callers', () => {
    expect(callers.length).toBeGreaterThan(20);
  });

  it.each(callers.filter((file) => SENDING_UNAWAITED[file] == null))(
    '%s keeps the wait each useSendingWords returns, and uses it',
    (file) => {
      const code = readFileSync(file, 'utf8');
      const calls = code.match(/useSendingWords\(/gu)?.length ?? 0;
      const kept = code.match(/const sendingSaid = useSendingWords\(/gu)?.length ?? 0;

      expect(kept).toBe(calls);
      expect(code.match(/sendingSaid/gu)?.length ?? 0).toBeGreaterThanOrEqual(kept * 2);
    },
  );

  it('names only callers that still exist', () => {
    for (const file of Object.keys(SENDING_UNAWAITED)) expect(callers).toContain(file);
  });
});

/** Asks and header verbs with sending words whose answer leaves them standing, or whose wait is in the screen named. */
const ASK_UNAWAITED: Record<string, string> = {
  'src/kit/noOrgInvitations.ts': 'words only: the rows hand their wait to answerInvitation',
  'src/kit/makeLive.ts': 'words only: MakeLive.tsx waits for them',
  'src/kit/membersRecovery.ts': 'words only: settings/members.tsx waits for them',
  'src/components/EventEdits.tsx':
    'the shell: EventPartEdits.tsx waits on Save, and Show latest closes its ask as it is pressed',
  'src/components/ColoursScreen.tsx': 'the shell: settings/personalisation.tsx waits on Save',
  'src/components/EmailDomainsScreens.tsx':
    'the shell: settings/data-and-control/email-domains.tsx waits on Verify',
  'src/components/Handover.tsx': 'the shell: MemberHandover.tsx and LeaveHandover.tsx wait',
  'src/components/AccountAdd.tsx': 'passes the wait to onAdd: AccountPage.tsx waits',
  'src/components/EventManageAsks.tsx':
    'passes the wait to go: useLifecycleAction in LifecycleSheet.tsx waits',
  'src/components/seating/ShareTables.tsx':
    'passes the wait to onConfirm: useShareSend in useTableSharing.ts waits',
  'src/components/KitchenSheet.tsx': 'passes the wait to onPress: useKitchenSheet.ts waits',
};

describe('every ask and header verb waits for its sending words (sc-166076)', () => {
  const asking = [...sourcesUnder('app'), ...sourcesUnder('src')]
    .filter((file) => !/(AskLayer|FocusNav)\.tsx$|[/\\]demo[/\\]/u.test(file))
    .filter((file) => /busyWords[:,]|busyLabel: /u.test(readFileSync(file, 'utf8')));

  it('finds the screens that use them', () => {
    expect(asking).toEqual(
      expect.arrayContaining([
        'src/components/DeleteEvent.tsx',
        'src/components/AccountPage.tsx',
        'src/components/AccountAdd.tsx',
        'src/components/MakeDoorCode.tsx',
        'src/components/SecurityPage.tsx',
      ]),
    );
  });

  it.each(asking.filter((file) => ASK_UNAWAITED[file] == null))('%s waits for them', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(/await (?:sendingSaid|onceSendingSaid)\(/u);
  });

  it('names only screens that still use them', () => {
    for (const file of Object.keys(ASK_UNAWAITED)) expect(asking).toContain(file);
  });

  it('AskLayer and FocusNav hand their wait to the verb', () => {
    expect(source('AskLayer.tsx')).toContain('onConfirm?.(sendingSaid);');
    expect(source('FocusNav.tsx')).toContain('() => verb.onPress(sendingSaid)');
  });
});
