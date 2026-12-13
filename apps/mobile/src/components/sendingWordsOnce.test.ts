import { readFileSync } from 'node:fs';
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
    expect(remove).toContain('onPress: () => void submit(),');
    expect(remove).toContain('onSubmitEditing={() => void submit()}');
    expect(source('FocusNav.tsx')).toContain(
      'useSendingWords(verb?.busy === true ? verb.busyLabel : undefined);',
    );
  });

  it('Mark paid’s sheet button keeps its name, and its words are read out', () => {
    for (const screen of [source('budget', 'MarkPaid.tsx'), source('budget', 'DueNow.tsx')]) {
      expect(screen).toMatch(
        /label=\{t\('eventBudget\.markPaid'\)\}\s*busyLabel=\{t\('eventBudget\.mark\.marking'\)\}/u,
      );
      expect(
        screen.match(
          /useSendingWords\(sending \? t\('eventBudget\.mark\.marking'\) : undefined\);/gu,
        ),
      ).toHaveLength(2);
    }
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
    [source('ShiftClockCard.tsx'), ["t('shiftClock.clockingIn')", "t('shiftClock.clockingOut')"]],
    [source('GuestExport.tsx'), ["t('guestExport.preparing')"]],
    [source('CoverField.tsx'), ["t('eventCover.saving')"]],
    [source('CodeForm.tsx'), ['t(`${copy}.submitting`)']],
    [source('StaffHoursScreen.tsx'), ["t('staffHours.saving')"]],
    [source('EnquiryFormScreen.tsx'), ["t('enquiries.form.saving')"]],
    [source('budget', 'PayerSend.tsx'), ["t('eventBudget.payers.sending')"]],
    [app('phone.tsx'), ["t('verifyPhone.sending')"]],
    [app('reset-password.tsx'), ["t('recovery.saving')", "t('session.retrying')"]],
    [app('(sign-in)', 'forgot-password.tsx'), ["t('recovery.sending')"]],
    [app('(sign-in)', 'sign-in.tsx'), ["t('signIn.submitting')"]],
    [app('register.tsx'), ["t('register.submitting')"]],
    [app('complete-profile.tsx'), ["t('completeProfile.saving')"]],
    [app('lost-two-factor.tsx'), ["t('lostTwoFactor.asking')"]],
    [app('join', '[token].tsx'), ["t('requestToJoin.asking')"]],
    [app('unreachable.tsx'), ["t('session.retrying')"]],
  ])('a button shows its words as busyLabel and reads them out', (screen, words) => {
    expect(screen).toContain('useSendingWords(');
    for (const said of words) {
      expect(screen).toContain(`busyLabel={${said}}`);
      expect(screen).not.toMatch(new RegExp(`label=\\{\\w[\\w.]* \\? ${escape(said)} :`, 'u'));
    }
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
});

function escape(words: string): string {
  return words.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
