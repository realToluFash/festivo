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
