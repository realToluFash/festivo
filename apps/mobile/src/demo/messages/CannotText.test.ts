import { changeLanguage, init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';

import {
  ALL_CLOSED,
  CANNOT_TEXT_STATES,
  type CannotTextState,
  TWO_CLOSED,
  cannotTextNote,
  routesOf,
  routesSaid,
  smsWhyWords,
} from './CannotText.ts';
import { CTW } from './CannotTextWords.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  type Draft,
  type Messages,
  checkOf,
  checkSaid,
  quietOf,
  headNamesOf,
  reachLines,
  reduce,
  resultOf,
  smsNamesOf,
  startOf,
} from './MessagesModel.ts';
import { reachViewOf, resendOf } from './Reach.ts';
import { matching } from './ToAudience.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    interpolation: { escapeValue: false },
  }),
);

const RYAN = 'Ryan Cole · SMS unavailable (United States)';
const TOLA = 'Tola Bakare · SMS unavailable (Nigeria)';

function draftOf(m: Messages): Draft {
  if (m.draft == null) throw new Error('no draft');

  return m.draft;
}
const draftIn = (state: CannotTextState) => draftOf(startOf(state, false));
const ticked = (m: Messages, times: number) =>
  Array.from({ length: times }).reduce<Messages>((now) => reduce(now, { type: 'tick' }), m);
const rowsOf = (m: Messages) =>
  reachViewOf(m, 'draft').groups.map((group) => ({
    group: group.word,
    people: group.people.map((one) => ({
      name: one.name,
      lines: one.lines.map((line) => [line.word, line.reason].filter(Boolean).join(' · ')),
      fixes: one.fixes,
      trySms: one.trySms === true,
    })),
  }));

describe('sc-201616’s states', () => {
  it('each opens from ?state= and has its board on the demo home', () => {
    for (const state of CANNOT_TEXT_STATES)
      expect(MESSAGES_BOARDS.find((board) => board.state === state)?.href).toBe(
        `/demo/events/evt-wed-4?area=messages&state=${state}`,
      );
  });

  it('keep the demo’s own notes to the two that need one', () => {
    const notes = CANNOT_TEXT_STATES.map((state) => {
      const m = startOf(state, false);

      return cannotTextNote(m.draft?.cannotText, m.clock);
    });

    expect(notes.filter((note) => note != null)).toEqual([
      CTW.early,
      CTW.shuts('the United Kingdom'),
    ]);
    expect(cannotTextNote(undefined, startOf('cannotTextCheck', false).clock)).toBeNull();
  });
});

describe('while SMS is ticked', () => {
  it('counts who a text reaches and names the rest with their country', () => {
    const draft = draftIn('cannotTextLine');

    expect(reachLines(draft).sms).toBe('SMS reaches 1 of 3 · 2 in countries we can’t text');
    expect(smsNamesOf(draft)).toEqual([RYAN, TOLA]);
  });

  it('names nobody once SMS is unticked, or the audience is one it can text', () => {
    const m = startOf('cannotTextLine', false);
    const off = reduce(m, { type: 'channel', key: 'sms' });
    const all = reduce(m, { type: 'chooseTo', to: 'all' });

    expect(smsNamesOf(draftOf(off))).toEqual([]);
    expect(smsNamesOf(draftOf(all))).toEqual([]);
  });

  it('leaves the names to the check while the check is open', () => {
    expect(headNamesOf(draftIn('cannotTextLine'))).toEqual([RYAN, TOLA]);
    expect(headNamesOf(draftIn('cannotTextCheck'))).toEqual([]);
    expect(smsNamesOf(draftIn('cannotTextCheck'))).toEqual([RYAN, TOLA]);
  });

  it('lists the state’s guests in Choose guests', () => {
    startOf('cannotTextLine', false);

    expect(matching('Tola Bakare', false).map((one) => one.id)).toEqual(['ct-tola']);
  });

  it('lists Grace Mensah once, as the state opened last has them', () => {
    const graces = () => matching('Grace Mensah', false).map((one) => one.stopped === true);

    startOf('cannotTextLine', false);
    startOf('cannotTextStopped', false);
    expect(graces()).toEqual([true]);

    startOf('cannotTextLine', false);
    expect(graces()).toEqual([false]);
  });
});

describe('the check', () => {
  it('counts only the texts that go, their credits and the one that waits', () => {
    const m = startOf('cannotTextCheck', false);
    const check = checkOf(draftOf(m));

    expect(check).toMatchObject({
      count: 3,
      told: [
        { key: 'email', count: 3 },
        { key: 'sms', count: 1 },
      ],
      cantTell: 0,
      smsNames: [RYAN, TOLA],
      credits: 9,
      after: '1,491',
      nobody: false,
    });
    expect(quietOf(draftOf(m), m.clock)).toBe(
      'The text to 1 person waits until 09:00, their time.',
    );
  });

  it('says nobody can be told by SMS alone once every country is closed, each named once', () => {
    expect(checkOf(draftIn('cannotTextNobody'))).toMatchObject({
      smsReach: 'SMS reaches 0 of 3 · 3 in countries we can’t text',
      told: [{ key: 'sms', count: 0 }],
      cantTell: 3,
      names: ['Grace Mensah · SMS unavailable (United Kingdom)', RYAN],
      seeAll: true,
      smsNames: [],
      nobody: true,
      credits: 0,
    });
  });

  it('gives Stopped texts as the one reason, while the country is closed and once it opens', () => {
    expect(checkOf(draftIn('cannotTextStopped'))).toMatchObject({
      smsReach: 'SMS reaches 0 of 3 · 1 stopped texts and 2 in countries we can’t text',
      names: ['Grace Mensah · Stopped texts', RYAN],
    });
    expect(checkOf(draftIn('cannotTextReopened'))).toMatchObject({
      smsReach: 'SMS reaches 2 of 3 · 1 stopped texts',
      names: ['Grace Mensah · Stopped texts'],
      cantTell: 1,
      credits: 64,
      nobody: false,
    });
  });

  it('reads out the reach line and the names as SMS is ticked again', () => {
    const draft = draftIn('cannotTextCheck');
    const without = { ...draft, channels: { ...draft.channels, sms: false } };

    expect(checkSaid(draft, 'sms', checkOf(draft))).toBe(
      [
        'Email · 3',
        'SMS · 1',
        'SMS reaches 1 of 3 · 2 in countries we can’t text',
        RYAN,
        TOLA,
        '0 can’t be told · it is on their page if they open it',
      ].join('. '),
    );
    expect(checkSaid(without, 'sms', checkOf(without))).not.toContain('SMS reaches');
    expect(checkSaid(draft, 'email', checkOf(draft))).not.toContain('SMS reaches');
  });

  it('finds the last country closed only once Send is answered', () => {
    const m = startOf('cannotTextCloses', false);
    const pressed = reduce(m, { type: 'confirm' });
    const answered = ticked(pressed, 2);

    expect(resultOf(draftOf(m)).reached).toBe(1);
    expect(draftOf(pressed).cannotText?.closed).toEqual(TWO_CLOSED);
    expect(draftOf(answered)).toMatchObject({
      step: 'countdown',
      cannotText: { closed: ALL_CLOSED },
    });
    expect(resultOf(draftOf(answered))).toMatchObject({ count: 3, reached: 0 });
  });
});

describe('who it reached', () => {
  it('counts each guest once, reached by email whatever their text did', () => {
    const m = startOf('cannotTextNotSent', false);

    expect(reachViewOf(m, 'draft')).toMatchObject({
      title: 'Reached 2 of 4',
      line: '1 bounced · 1 can’t be told',
      resend: 2,
    });
    expect(resultOf(draftOf(m)).reached).toBe(2);
    expect(rowsOf(m)).toEqual([
      {
        group: 'Bounced',
        people: [
          {
            name: 'Tola Bakare',
            lines: [
              'Email · Bounced · This address doesn’t exist (5.1.1)',
              'SMS · Not sent · SMS unavailable (Nigeria)',
              'Their page · Not seen yet',
            ],
            fixes: ['Fix email address', 'Mark as told in person'],
            trySms: false,
          },
        ],
      },
      {
        group: 'Can’t be told',
        people: [
          {
            name: 'Sade Okafor',
            lines: [
              'No email address',
              'SMS · Not sent · SMS unavailable (Nigeria)',
              'Their page · Not seen yet',
            ],
            fixes: ['Add an email address', 'Mark as told in person'],
            trySms: false,
          },
        ],
      },
      {
        group: 'Reached',
        people: [
          {
            name: 'Grace Mensah',
            lines: [
              'Email · Delivered · 09:41',
              'SMS · Delivered · 09:42',
              'Their page · Not seen yet',
            ],
            fixes: [],
            trySms: false,
          },
          {
            name: 'Ryan Cole',
            lines: [
              'Email · Delivered · 09:41',
              'SMS · Not sent · SMS unavailable (United States)',
              'Their page · Seen 09:42',
            ],
            fixes: [],
            trySms: false,
          },
        ],
      },
    ]);
  });

  it('reads Failed, with Twilio’s code, when Twilio refused the country', () => {
    const m = startOf('cannotTextFailed', false);

    expect(reachViewOf(m, 'draft').line).toBe('1 bounced · 1 failed');
    expect(rowsOf(m).map((one) => one.group)).toEqual(['Bounced', 'Failed', 'Reached']);
    expect(rowsOf(m)[1]?.people[0]).toMatchObject({
      name: 'Sade Okafor',
      lines: [
        'No email address',
        'SMS · Failed · SMS unavailable (Nigeria, 21408)',
        'Their page · Not seen yet',
      ],
      trySms: false,
    });
  });

  it.each([
    ['es', 'Estados Unidos', 'Nigeria'],
    ['fr', 'États-Unis', 'Nigeria'],
    ['pt', 'Estados Unidos', 'Nigéria'],
  ])(
    'uses the %s catalogue for country and provider-code reasons',
    async (language, us, nigeria) => {
      await changeLanguage(language);

      try {
        expect(smsNamesOf(draftOf(startOf('cannotTextLine', false)))).toContain(
          `Ryan Cole · ${t('eventMessages.smsCountryUnavailable', { country: us })}`,
        );
        expect(rowsOf(startOf('cannotTextFailed', false))[1]?.people[0]?.lines).toContain(
          `SMS · Failed · ${t('eventMessages.smsCountryUnavailableCode', { country: nigeria, code: '21408' })}`,
        );
      } finally {
        await changeLanguage('en');
      }
    },
  );

  it('offers Try SMS instead again once their country is open, each Not sent line kept', () => {
    const [bounced, cant, reached] = rowsOf(startOf('cannotTextNotSentReopened', false));

    expect(bounced?.people).toEqual([
      {
        name: 'Tola Bakare',
        lines: [
          'Email · Bounced · This address doesn’t exist (5.1.1)',
          'SMS · Not sent · SMS unavailable (Nigeria)',
          'Their page · Not seen yet',
        ],
        fixes: ['Fix email address', 'Mark as told in person'],
        trySms: true,
      },
    ]);
    expect(cant?.people).toMatchObject([
      {
        name: 'Sade Okafor',
        fixes: ['Add an email address', 'Mark as told in person'],
        trySms: true,
      },
    ]);
    expect(reached?.people.map((one) => one.trySms)).toEqual([false, false]);
  });

  it('texts nobody by itself; the host’s own Send by SMS goes, and uses its credits', () => {
    const m = startOf('cannotTextNotSentReopened', false);
    expect(m.texted ?? {}).toEqual({});

    const open = reduce(m, { type: 'trySms', key: 'guest:ct-sade' });
    const sent = reduce(open, { type: 'sendBySms', key: 'guest:ct-sade' });

    expect(sent.balance).toBeLessThan(m.balance);
    expect(rowsOf(sent)[0]).toMatchObject({
      group: 'In progress',
      people: [
        {
          name: 'Sade Okafor',
          lines: [
            'No email address',
            'SMS · Not sent · SMS unavailable (Nigeria)',
            'SMS · Sent · 09:41',
            'Their page · Not seen yet',
          ],
          trySms: false,
        },
      ],
    });
  });

  it('counts them for a text in a resend once their country is open', () => {
    const sms = { email: false, sms: true, wa: false };

    expect(resendOf(startOf('cannotTextNotSent', false), 'draft', sms).texts).toBe(0);
    expect(resendOf(startOf('cannotTextNotSentReopened', false), 'draft', sms)).toMatchObject({
      n: 2,
      count: 2,
      texts: 2,
    });
  });

  it('leaves them out of a resend by text once their country closes again', () => {
    const sms = { email: false, sms: true, wa: false };

    expect(resendOf(startOf('cannotTextNotSentCloses', false), 'draft', sms)).toMatchObject({
      n: 2,
      count: 0,
      texts: 0,
      credits: 0,
      names: ['Tola Bakare · SMS unavailable (Nigeria)', 'Sade Okafor · SMS unavailable (Nigeria)'],
    });
  });

  it('refuses Send by SMS when the country closed while it was open: nothing sent, no credits', () => {
    const m = startOf('cannotTextNotSentCloses', false);
    const sadeIn = (now: Messages) =>
      reachViewOf(now, 'draft')
        .groups.flatMap((group) => group.people)
        .find((one) => one.name === 'Sade Okafor');
    expect(sadeIn(m)?.trying?.credits).toBeGreaterThan(0);

    const refused = reduce(m, { type: 'sendBySms', key: 'guest:ct-sade' });

    expect(refused.balance).toBe(m.balance);
    expect(refused.texted ?? {}).toEqual({});
    expect(sadeIn(refused)).toMatchObject({ textRefused: 'SMS unavailable (Nigeria)' });
    expect(sadeIn(refused)?.trying).toBeUndefined();
    expect(rowsOf(refused).flatMap((group) => group.people.map((one) => one.trySms))).toEqual([
      false,
      false,
      false,
      false,
    ]);

    const again = reduce(refused, { type: 'open', open: { kind: 'reached', of: 'draft' } });
    expect(sadeIn(again)?.textRefused).toBeUndefined();
  });

  it('can tell Sade Okafor by email once an address is added, and never by text', () => {
    const m = startOf('cannotTextNotSent', false);
    const added = reduce(m, {
      type: 'fixed',
      key: 'guest:ct-sade',
      address: 'sade.okafor@gmail.com',
      how: 'addEmail',
    });

    expect(resendOf(m, 'draft')).toMatchObject({
      n: 2,
      count: 0,
      names: [
        'Tola Bakare · This address doesn’t exist (5.1.1) · SMS unavailable (Nigeria)',
        'Sade Okafor · No email address · SMS unavailable (Nigeria)',
      ],
    });
    expect(resendOf(added, 'draft')).toMatchObject({ n: 2, count: 1, texts: 0 });
  });

  it.each(['cannotTextCloses', 'cannotTextNobody', 'cannotTextStopped'] as const)(
    'can resend by email to a guest whose text could not go, from %s',
    (state) => {
      const sent = ticked(reduce(startOf(state, false), { type: 'confirm' }), 30);
      const email = { email: true, sms: false, wa: false };

      expect(draftOf(sent).step).toBe('sent');
      expect(resendOf(sent, 'draft', email)).toMatchObject({
        n: 3,
        count: 2,
        texts: 0,
        names: ['Tola Bakare · Address is bouncing'],
      });
      expect(resendOf(sent, 'draft', { ...email, email: false, sms: true }).count).toBe(0);
    },
  );

  it('counts a text that waits for morning as in progress in the receipt too', () => {
    const byText = reduce(startOf('cannotTextCheck', false), { type: 'channel', key: 'email' });
    const sent = ticked(reduce(byText, { type: 'confirm' }), 30);

    expect(draftOf(sent)).toMatchObject({ step: 'sent', channels: { email: false, sms: true } });
    expect(reachViewOf(sent, 'draft').title).toBe('Reached 0 of 3 so far');
    expect(resultOf(draftOf(sent))).toMatchObject({ count: 3, reached: 0 });
  });

  it('is still on its way while Soirely sends it', () => {
    const sending = ticked(reduce(startOf('cannotTextCheck', false), { type: 'confirm' }), 12);

    expect(draftOf(sending).step).toBe('sending');
    expect(reachViewOf(sending, 'draft')).toMatchObject({
      title: 'Reached 0 of 3 so far',
      line: '3 in progress',
    });
  });
});

describe('a follow-up', () => {
  const followIn = (state: CannotTextState) => {
    const draft = draftOf(reduce(startOf(state, false), { type: 'followUp', base: null }));

    return { ...draft, channels: { ...draft.channels, sms: true } };
  };

  it('counts the countries as they are now, not as they were at the send', () => {
    expect(followIn('cannotTextNotSent').step).toBe('write');
    expect(reachLines(followIn('cannotTextNotSent')).sms).toBe(
      'SMS reaches 1 of 4 · 3 in countries we can’t text',
    );
    expect(smsNamesOf(followIn('cannotTextNotSent'))).toContain(RYAN);
    expect(reachLines(followIn('cannotTextNotSentReopened')).sms).toBe('SMS reaches 4 of 4');
    expect(followIn('cannotTextNotSentCloses').cannotText).toEqual({ closed: [], closes: ['NG'] });
  });

  it('names the country that closes while its own check is open', () => {
    expect(cannotTextNote(followIn('cannotTextNotSentCloses').cannotText, undefined)).toBe(
      CTW.shuts('Nigeria'),
    );
  });
});

describe('an invitation’s reach', () => {
  const guest = (name: string, country: string | null, email: boolean) => ({
    name,
    email,
    mobile: country != null,
    ...(country == null ? {} : { country }),
  });

  it('is left out while no guest’s country is closed', () => {
    expect(routesOf([guest('Ana Cruz', null, false)], ALL_CLOSED)).toBeNull();
    expect(routesOf([guest('Ryan Cole', 'US', true)], [])).toBeNull();
  });

  it('says 1 in a country, and that only an email address helps', () => {
    expect(routesOf([guest('Tola Bakare', 'NG', true)], TWO_CLOSED)).toEqual({
      line: 'SMS reaches 0 of 1 · 1 in a country we can’t text',
      names: [TOLA],
      more: null,
      onlyEmailHelps: true,
    });
  });

  it('is read out whole once refused: the line, the names, then how many more', () => {
    const guests = [
      guest('Ryan Cole', 'US', false),
      guest('Tola Bakare', 'NG', false),
      guest('Grace Mensah', 'GB', false),
    ];
    const routes = routesOf(guests, ALL_CLOSED);

    expect(routes == null ? null : routesSaid(routes)).toBe(
      ['SMS reaches 0 of 3 · 3 in countries we can’t text', RYAN, TOLA, 'and 1 more'].join('. '),
    );
  });

  it('puts Stopped texts before the country', () => {
    expect(smsWhyWords({ mobile: true, country: 'GB', stopped: true }, ALL_CLOSED)).toBe(
      'Stopped texts',
    );
  });
});
