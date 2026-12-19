import {
  ApiError,
  ApiUnreachableError,
  type AutomaticMessageRow,
  type BeforeYouComeRow,
} from '@soirely/api-client';
import { createInstance, type TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  beforeView,
  confirmWords,
  entryLineOf,
  pressOf,
  rowView,
  saidWords,
  switchRefusal,
} from './automaticMessages.ts';

let t: TFunction;

beforeAll(async () => {
  const i18n = createInstance();
  await i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
  t = i18n.t;
});

const ROW: AutomaticMessageRow = {
  key: 'reminders',
  on: true,
  available: true,
  unavailable: false,
  noReplyBy: false,
  time: '10:00',
  next: { date: '2026-12-04', count: 61 },
  waiting: 130,
  texts: false,
};

const BEFORE: BeforeYouComeRow = {
  key: 'beforeYouCome',
  on: true,
  available: true,
  texts: false,
  time: '10:00',
  next: { date: '2026-12-18', count: 9 },
  sent: null,
  waiting: 9,
};

const card = (row: Partial<AutomaticMessageRow> = {}, published = true) => ({
  published,
  rows: [{ ...ROW, ...row }],
});

const refusal = (status: number) =>
  new ApiError({ type: 'about:blank', title: 'Said by the API', status });

describe('the Messages list’s Automatic messages row (sc-3974)', () => {
  it('names the one switch and whether it is on', () => {
    expect(entryLineOf(t, { kind: 'loaded', card: card() })).toBe('Reminders to answer · On');
    expect(entryLineOf(t, { kind: 'loaded', card: card({ on: false }) })).toBe(
      'Reminders to answer · Off',
    );
  });

  it('names Before you come beside it once the card has its row (sc-4329)', () => {
    expect(
      entryLineOf(t, {
        kind: 'loaded',
        card: { published: true, rows: [ROW, { ...BEFORE, on: false }] },
      }),
    ).toBe('Reminders to answer · On · Before you come · Off');
  });

  it('reads Off while the row is unavailable, whatever was stored', () => {
    expect(
      entryLineOf(t, { kind: 'loaded', card: card({ available: false, unavailable: true }) }),
    ).toBe('Reminders to answer · Off');
  });

  it('says the card’s draft line while the event is a draft', () => {
    expect(
      entryLineOf(t, { kind: 'loaded', card: card({ on: false, available: false }, false) }),
    ).toBe('These are off while the event is a draft, and turn on when you publish it.');
  });

  it('has no line while the card loads or has failed to', () => {
    expect(entryLineOf(t, { kind: 'loading' })).toBeUndefined();
    expect(entryLineOf(t, { kind: 'failed' })).toBeUndefined();
  });
});

describe('the Reminders to answer row (sc-3974)', () => {
  it('says when, the limit and the send time', () => {
    const view = rowView(t, ROW, 'en-GB', true);

    expect(view.name).toBe('Reminders to answer');
    expect(view.when).toContain('3 days before replies close.');
    expect(view.limit).toBe('At most one a day and four per event to each guest.');
    expect(view.time).toBe('Sent at 10:00, the event’s time.');
  });

  it('asks Maybe guests 14 days before the event with no reply-by date', () => {
    expect(rowView(t, { ...ROW, noReplyBy: true }, 'en-GB', true).when).toContain(
      '14 days before the event.',
    );
  });

  it('says the next send only while on, counting guests', () => {
    expect(rowView(t, ROW, 'en-US', true).next).toBe(
      'Next on Friday, Dec 4, to 61 guests as things stand.',
    );
    expect(rowView(t, { ...ROW, next: { date: '2026-12-04', count: 1 } }, 'en-US', true).next).toBe(
      'Next on Friday, Dec 4, to 1 guest as things stand.',
    );
    expect(rowView(t, { ...ROW, next: { date: '2026-12-04', count: 0 } }, 'en-US', true).next).toBe(
      'Next on Friday, Dec 4, to nobody as things stand.',
    );
    expect(rowView(t, { ...ROW, on: false }, 'en-US', true).next).toBeNull();
    expect(rowView(t, { ...ROW, next: null }, 'en-US', true).next).toBeNull();
  });

  it('shows the next send again once switched back on', () => {
    const off = rowView(t, { ...ROW, on: false }, 'en-US', true);
    const on = rowView(t, ROW, 'en-US', true);

    expect(off.shownOn).toBe(false);
    expect(off.next).toBeNull();
    expect(on.shownOn).toBe(true);
    expect(on.next).not.toBeNull();
  });

  it('asks for a reply-by date when unavailable, and cannot be pressed', () => {
    const view = rowView(
      t,
      { ...ROW, available: false, unavailable: true, noReplyBy: true, next: null },
      'en-GB',
      true,
    );

    expect(view.unavailable).toBe('Set a reply-by date to use this.');
    expect(view.shownOn).toBe(false);
    expect(view.disabled).toBe(true);
    expect(view.next).toBeNull();
  });

  it('cannot be pressed while a draft', () => {
    expect(rowView(t, { ...ROW, on: false, available: false }, 'en-GB', true).disabled).toBe(true);
    expect(pressOf({ ...ROW, on: false, available: false }, true)).toEqual({ kind: 'none' });
  });

  it('without messages.manage shows On and says why it cannot be pressed', () => {
    const view = rowView(t, ROW, 'en-GB', false);

    expect(view.shownOn).toBe(true);
    expect(view.disabled).toBe(true);
    expect(view.hint).toBe(
      `Only someone who can change Messages can turn these on or off. ${view.when}`,
    );
    expect(pressOf(ROW, false)).toEqual({ kind: 'none' });
  });

  it('with messages.manage gives the when line as its hint', () => {
    const view = rowView(t, ROW, 'en-GB', true);

    expect(view.disabled).toBe(false);
    expect(view.hint).toBe(view.when);
  });
});

describe('pressing the switch (sc-3974)', () => {
  it('asks before turning off with messages waiting', () => {
    expect(pressOf(ROW, true)).toEqual({ kind: 'confirm' });
    expect(confirmWords(t, 'reminders', 130)).toEqual({
      title: 'Turn off reminders to answer?',
      body: 'The 130 messages waiting to go are cancelled.',
    });
    expect(confirmWords(t, 'reminders', 1).body).toBe('The message waiting to go is cancelled.');
  });

  it('asks before turning off Before you come with guests waiting (sc-4329)', () => {
    expect(confirmWords(t, 'beforeYouCome', 9)).toEqual({
      title: 'Turn off Before you come?',
      body: '9 guests who are coming will not get it.',
    });
    expect(confirmWords(t, 'beforeYouCome', 1).body).toBe('1 guest who is coming will not get it.');
  });

  it('turns off at once with nothing waiting', () => {
    expect(pressOf({ ...ROW, waiting: 0 }, true)).toEqual({ kind: 'switch', on: false });
  });

  it('turns on at once', () => {
    expect(pressOf({ ...ROW, on: false }, true)).toEqual({ kind: 'switch', on: true });
  });

  it('says the switch’s new state', () => {
    expect(saidWords(t, true)).toBe('Reminders to answer is on.');
    expect(saidWords(t, false)).toBe('Reminders to answer is off.');
  });

  it('reads a 403 or 409 in the API’s words and anything else as nothing', () => {
    expect(switchRefusal(refusal(403))).toBe('Said by the API');
    expect(switchRefusal(refusal(409))).toBe('Said by the API');
    expect(switchRefusal(refusal(500))).toBeNull();
    expect(switchRefusal(new ApiUnreachableError())).toBeNull();
  });
});

describe('Before you come’s row (sc-4329)', () => {
  it('shows its texts switch, and the next send with whom it can reach, while it is on', () => {
    const view = beforeView(t, BEFORE, 'en', true);
    expect(view.texts).toEqual({
      name: 'Also by SMS and WhatsApp',
      on: false,
      credits: null,
      hint: null,
    });
    expect(view.next).toBe('Next on Friday, Dec 18, to 9 guests as things stand.');
    expect(view.gone).toBeNull();
  });

  it('once the day’s send has gone, says when and to how many, in place of the next line', () => {
    const view = beforeView(
      t,
      { ...BEFORE, next: null, sent: { date: '2026-12-18', count: 13 } },
      'en',
      true,
    );
    expect(view.gone).toBe('Sent on Friday, Dec 18, to 13 guests.');
    expect(view.next).toBeNull();
  });

  it('hides its texts switch while it is off, and cannot be pressed in a draft', () => {
    expect(beforeView(t, { ...BEFORE, on: false }, 'en', true).texts).toBeNull();
    expect(beforeView(t, { ...BEFORE, available: false }, 'en', true).disabled).toBe(true);
  });
});

describe('what the automatic messages will take (sc-5937)', () => {
  it('puts Reminders to answer’s figure beside its Also by SMS switch, on or off (sc-163997)', () => {
    const texts = rowView(t, { ...ROW, textsCredits: 18 }, 'en', true).texts;
    expect(texts).toMatchObject({ name: 'Also by SMS', on: false, credits: 'About 18 credits' });
    expect(texts?.hint).toBe('About 18 credits');
    expect(rowView(t, { ...ROW, texts: true, textsCredits: 1 }, 'en', true).texts).toMatchObject({
      on: true,
      credits: 'About 1 credit',
    });
    expect(rowView(t, { ...ROW, textsCredits: 18 }, 'en', true).hint).not.toContain('credit');
  });

  it('shows no figure at none or when the card gives none, and no SMS switch while off', () => {
    expect(rowView(t, { ...ROW, textsCredits: 0 }, 'en', true).texts?.credits).toBeNull();
    expect(rowView(t, ROW, 'en', true).texts?.credits).toBeNull();
    const off = rowView(t, { ...ROW, on: false, textsCredits: 18 }, 'en', true);
    expect(off.texts).toBeNull();
    expect(off.hint).not.toContain('credit');
  });

  it('puts Before you come’s figure beside its texts switch, and in that switch’s hint', () => {
    const texts = beforeView(t, { ...BEFORE, textsCredits: 6 }, 'en', true).texts;
    expect(texts?.credits).toBe('About 6 credits');
    expect(texts?.hint).toBe('About 6 credits');
    const viewOnly = beforeView(t, { ...BEFORE, textsCredits: 6 }, 'en', false).texts;
    expect(viewOnly?.credits).toBe('About 6 credits');
    expect(viewOnly?.hint?.endsWith(' About 6 credits')).toBe(true);
    expect(beforeView(t, { ...BEFORE, textsCredits: 0 }, 'en', true).texts?.credits).toBeNull();
  });
});

describe('Reminders to answer by WhatsApp, its own switch (sc-181859)', () => {
  it('puts its own figure beside its own switch, apart from SMS’s', () => {
    const view = rowView(t, { ...ROW, textsCredits: 256, whatsAppCredits: 12 }, 'en', true);
    expect(view.whatsApp).toMatchObject({
      name: 'Also by WhatsApp',
      on: false,
      credits: 'About 12 credits',
      note: null,
      canTurnOn: true,
      hint: 'About 12 credits',
    });
    expect(view.texts?.credits).toBe('About 256 credits');
  });

  it('shows no figure at a calculated zero, and can still be turned on', () => {
    expect(rowView(t, { ...ROW, whatsAppCredits: 0 }, 'en', true).whatsApp).toMatchObject({
      credits: null,
      note: null,
      canTurnOn: true,
    });
  });

  it('says the cost is being worked out, or unavailable, in the figure’s place, and then cannot be turned on', () => {
    expect(
      rowView(t, { ...ROW, whatsAppCredits: 12 }, 'en', true, true, true).whatsApp,
    ).toMatchObject({ credits: null, note: 'Working out the cost…', canTurnOn: false });
    expect(rowView(t, ROW, 'en', true).whatsApp).toMatchObject({
      credits: null,
      note: 'Credit estimate unavailable.',
      canTurnOn: false,
    });
    expect(rowView(t, { ...ROW, whatsApp: true }, 'en', false).whatsApp?.hint).toBe(
      'Only someone who can change Messages can turn these on or off. Credit estimate unavailable.',
    );
  });

  it('stays with the reminders off while a saved ask is due, with a notice for each day, or while it is on', () => {
    const saved = rowView(
      t,
      {
        ...ROW,
        on: false,
        whatsAppCredits: 2,
        savedAsks: [
          { date: '2026-12-05', count: 1 },
          { date: '2026-12-08', count: 2 },
        ],
      },
      'en-GB',
      true,
    );
    expect(saved.texts).toBeNull();
    expect(saved.whatsApp?.name).toBe('Also by WhatsApp');
    expect(saved.savedAsks).toEqual([
      'The reminder requested by 1 guest is still scheduled for Saturday 5 Dec.',
      'The reminder requested by 2 guests is still scheduled for Tuesday 8 Dec.',
    ]);
    expect(rowView(t, { ...ROW, on: false, whatsApp: true }, 'en', true).whatsApp?.on).toBe(true);
    expect(rowView(t, { ...ROW, on: false }, 'en', true).whatsApp).toBeNull();
    expect(rowView(t, ROW, 'en', true, false).whatsApp).toBeNull();
    expect(
      rowView(t, { ...ROW, savedAsks: [{ date: '2026-12-05', count: 1 }] }, 'en', true).savedAsks,
    ).toEqual([]);
  });
});
