import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { EVENT } from '../writeToGuests/writeSample.ts';
import { LANGUAGES, type Language } from '../writeToGuests/writeWords.ts';
import {
  type Previewed,
  type Rendered,
  arrived,
  asksFor,
  channelIn,
  lateSends,
  previewOf,
  renderedFor,
  tabsOf,
} from './automaticPreview.ts';
import type { Due, Guest, Message, Setup } from './automaticRules.ts';
import { BASE, GUESTS, tableOf, withChanges } from './automaticSample.ts';
import { SEND_WORDS, type SendKey } from './automaticSends.ts';
import { STARTS, type StateKey } from './automaticStates.ts';
import { sendWord, speechIn } from './automaticWords.ts';

const setup = (state: StateKey): Setup => STARTS[state]().setup;
const whoOf = (previewed: Previewed) =>
  previewed.kind === 'guest'
    ? [previewed.guest.name, previewed.dues, tabsOf(previewed)]
    : [previewed.why];

function shown(of: Setup, message: Message, channel: Rendered['channel']): Rendered {
  const previewed = previewOf(of, message);
  const table = previewed.kind === 'guest' ? tableOf(previewed.guest.id) : null;

  return renderedFor(of, message, previewed, channel, { ...EVENT, table });
}

const opened = (state: StateKey): Rendered => {
  const { setup: of, sheet } = STARTS[state]();
  if (sheet?.kind !== 'preview') throw new Error(`${state} opens no preview`);

  return shown(of, sheet.message, channelIn(previewOf(of, sheet.message), sheet.channel ?? null));
};

const only = (id: string, change: Partial<Guest>): Setup => ({
  ...BASE,
  courses: [null],
  guests: withChanges(
    GUESTS.filter((guest) => guest.id === id),
    { [id]: change },
  ),
});

describe('whose message is shown', () => {
  it('is the first by name the next send reaches', () => {
    expect(whoOf(previewOf(BASE, 'reminders'))).toEqual([
      'Abimbola Lawal',
      ['reply'],
      ['email', 'sms'],
    ]);
    expect(whoOf(previewOf(BASE, 'before'))).toEqual(['Abena Owusu', [], ['email', 'sms']]);
    expect(whoOf(previewOf(setup('whatsapp-follow-up'), 'reminders'))).toEqual([
      'Ayo Balogun',
      ['notSure'],
      ['email', 'whatsapp'],
    ]);
    expect(whoOf(previewOf(setup('meals'), 'reminders')).slice(0, 2)).toEqual([
      'Amara Okafor',
      ['meals'],
    ]);
    expect(whoOf(previewOf(setup('requested-off'), 'reminders')).slice(0, 2)).toEqual([
      'Tariq Aziz',
      ['requested'],
    ]);
  });

  it('is of a later day where the next one has nobody on it', () => {
    const maybes = GUESTS.filter(({ standing }) => standing === 'maybe');

    expect(whoOf(previewOf({ ...BASE, guests: maybes }, 'reminders')).slice(0, 2)).toEqual([
      'Ayo Balogun',
      ['notSure'],
    ]);
  });

  it('passes over a guest nothing reaches, and settles a shared name by id', () => {
    const guests = withChanges(GUESTS, { 'abimbola-lawal': { email: null, mobile: false } });
    expect(whoOf(previewOf({ ...BASE, guests }, 'reminders'))[0]).not.toBe('Abimbola Lawal');
    const twins = withChanges(GUESTS, { 'uzoma-okpara': { name: 'Abimbola Lawal' } });
    for (const all of [twins, [...twins].reverse()]) {
      const previewed = previewOf({ ...BASE, guests: all }, 'reminders');
      expect(previewed.kind === 'guest' ? previewed.guest.id : null).toBe('abimbola-lawal');
    }
  });

  it('is an example with no send scheduled, or with nobody due (boards 27 and 28)', () => {
    const why = (state: StateKey, message: Message = 'reminders') =>
      whoOf(previewOf(setup(state), message))[0];

    expect([why('example-no-send'), why('draft', 'before'), why('turned-off')]).toEqual([
      'noSend',
      'noSend',
      'noSend',
    ]);
    expect(why('example-nobody')).toBe('nobody');
    expect(tabsOf(previewOf(setup('example-nobody'), 'reminders'))).toEqual([]);
    const unreached = GUESTS.map((guest) => ({ ...guest, email: null, mobile: false }));
    expect(whoOf(previewOf({ ...BASE, guests: unreached }, 'before'))).toEqual(['nobody']);
  });

  it('is in the guest’s language, or else in the event’s', () => {
    const language = (of: Setup) => previewOf(of, 'reminders').language;
    const spanish = withChanges(GUESTS, { 'abimbola-lawal': { language: 'es' } });
    const french = { ...BASE.event, language: 'fr' as const };

    expect(language(BASE)).toBe('en');
    expect(language({ ...BASE, guests: spanish })).toBe('es');
    expect(language({ ...BASE, event: french })).toBe('fr');
    expect(language({ ...BASE, guests: spanish, event: french })).toBe('es');
    expect(language({ ...setup('example-nobody'), event: french })).toBe('fr');
  });
});

describe('the tabs', () => {
  it('are the channels that would deliver it, and none for one', () => {
    expect(tabsOf(previewOf(setup('whatsapp-no-reply'), 'reminders'))).toEqual([
      'email',
      'whatsapp',
    ]);
    expect(tabsOf(previewOf(setup('before-text-alone'), 'before'))).toEqual([]);
    expect(channelIn(previewOf(setup('before-text-alone'), 'before'), 'email')).toBe('sms');
  });

  it('fall back to the first when the one chosen no longer delivers', () => {
    const noSms = { ...BASE, switches: { ...BASE.switches, remindersSms: false } };

    expect(channelIn(previewOf(BASE, 'reminders'), 'sms')).toBe('sms');
    expect(channelIn(previewOf(noSms, 'reminders'), 'sms')).toBe('email');
  });
});

describe('what the guest receives', () => {
  it('is the reply reminder’s email with its three answers (board 03)', () => {
    expect(opened('preview')).toMatchObject({
      subject: 'Adaeze & Tunde’s wedding: please reply by 4 November',
      greeting: 'Dear Abimbola Lawal,',
      body: 'There is still time to reply to your invitation to Adaeze & Tunde’s wedding on 5 November. Replies close on 4 November.',
      buttons: ["Yes, I'll be there", "Sorry, I can't", "I'm not sure yet"],
      footer: 'To answer Adaeze and Tunde, reply on your page. This email cannot take replies.',
    });
  });

  it('ends a text as a whole sentence, with no link (boards 08, 34 and 45)', () => {
    const before =
      "Adaeze and Tunde: Adaeze & Tunde's wedding is on 5 November, 18:00 at The Ashcombe Rooms.";

    expect(opened('before-by-sms')).toMatchObject({ body: before, buttons: [], stop: null });
    expect(opened('before-text-alone').body).toBe(before);
    expect(opened('preview-sms').body).toBe(
      "Adaeze and Tunde: Abimbola Lawal, can you come to Adaeze & Tunde's wedding on 5 November? Please reply by 4 November.",
    );
  });

  it('is Before you come’s email (board 09)', () => {
    expect(opened('before-by-email')).toMatchObject({
      subject: 'Adaeze & Tunde’s wedding on 5 November: before you come',
      greeting: 'Dear Abena,',
      body: 'Adaeze & Tunde’s wedding is on 5 November. Here is everything you need on the day.',
      details: [
        { word: 'When', value: '5 November at 18:00' },
        { word: 'Where', value: 'The Ashcombe Rooms' },
        { word: 'Your table', value: 'Table 3' },
      ],
      buttons: ['Show my check-in code'],
    });
  });

  it('is WhatsApp with the answers it has buttons for (boards 29 to 33)', () => {
    const { buttons, body } = opened('whatsapp-no-reply');
    expect(buttons).toEqual(['Yes, I’ll be there', 'Sorry, I can’t', 'I’m not sure yet']);
    expect(body).toContain('Please use the buttons below to tell us whether you can come.');
    expect(opened('whatsapp-follow-up').buttons).toEqual(['Yes, I’ll be there', 'Sorry, I can’t']);
    expect(opened('whatsapp-names')).toMatchObject({
      body: 'A reminder from Adaeze and Tunde about Adaeze & Tunde’s wedding on 5 November. We still need the names of the people coming with you. Open your page to finish. Please do not forward this message.',
      buttons: ['Open your page'],
    });
    expect(opened('whatsapp-page').buttons).toEqual(['Open your page']);
    expect(opened('whatsapp-page').body).toContain('We still need your answer. Open your page');
    expect(opened('before-by-whatsapp').buttons).toEqual(['My page']);
  });

  it('is an example with a stand-in for the name (boards 27 and 28)', () => {
    for (const state of ['example-no-send', 'example-nobody'] as const)
      expect(opened(state)).toMatchObject({ channel: 'email', greeting: 'Dear [Sample name],' });
    const inFrench = { ...BASE.event, language: 'fr' as const };
    expect(shown({ ...setup('draft'), event: inFrench }, 'before', 'email').greeting).toBe(
      'Bonjour [Nom d’exemple],',
    );
    expect(shown(setup('needs-a-date'), 'reminders', 'email').body).not.toContain('until');
  });

  it('keeps every request of a combined reminder', () => {
    const both = only('anjali-mehta', { invitedBy: ['email', 'sms'] });
    const { subject, items, buttons } = shown(both, 'reminders', 'email');

    expect([subject, items, buttons]).toEqual([
      'Adaeze & Tunde’s wedding: we still need your answer',
      ['The names of the people coming with you', 'Your meal choices, by 4 November'],
      ['Open your invitation'],
    ]);
    expect(shown(both, 'reminders', 'sms').body).toMatch(
      /: we still need the names of the people coming with you and your meal choices\.$/u,
    );
    expect(shown(both, 'reminders', 'whatsapp').buttons).toEqual(['Open your page']);
    expect(shown(only('amara-okafor', {}), 'reminders', 'email').buttons).toEqual([
      'Choose your meals',
    ]);
    expect(shown({ ...both, courses: [] }, 'reminders', 'email').buttons).toEqual([
      'Add their names',
    ]);
  });

  it('adds the way to stop texts only where it stands without a link', () => {
    const stop = (of: Setup) => shown(of, 'reminders', 'sms').stop;

    expect([stop(BASE), stop({ ...BASE, textTakesStop: true })]).toEqual([
      null,
      'Reply STOP to opt out.',
    ]);
  });
});

describe('a text’s ending in each language', () => {
  const ending = (language: Language, dues: Due, dated: boolean): string => {
    const guests = withChanges(
      GUESTS.filter(({ id }) => id === (dues === 'reply' ? 'abimbola-lawal' : 'wole-adeyinka')),
      { 'abimbola-lawal': { language }, 'wole-adeyinka': { language } },
    );
    const of = dated ? BASE : setup('no-date-far-off');

    return (
      shown({ ...of, guests }, 'reminders', 'sms')
        .body.split(/(?<=[.?]) /u)
        .at(-1) ?? ''
    );
  };

  it.each([
    [
      'en',
      'Please reply by 4 November.',
      'If you know now, please reply by 4 November.',
      'If you know now, please reply.',
    ],
    [
      'es',
      'Responda antes del 4 de noviembre.',
      'Si ya lo sabe, responda antes del 4 de noviembre.',
      'Si ya lo sabe, responda.',
    ],
    [
      'fr',
      'Merci de répondre avant le 4 novembre.',
      'Si vous le savez maintenant, merci de répondre avant le 4 novembre.',
      'Si vous le savez maintenant, merci de répondre.',
    ],
    [
      'pt',
      'Responda até 4 de novembro.',
      'Se agora souber, responda até 4 de novembro.',
      'Se agora souber, responda.',
    ],
  ] as const)('is the linguist’s in %s', (language, reply, notSure, undated) => {
    expect([
      ending(language, 'reply', true),
      ending(language, 'notSure', true),
      ending(language, 'notSure', false),
    ]).toEqual([reply, notSure, undated]);
  });

  it('is the venue for Before you come', () => {
    const text = (language: Language) => {
      const guests = withChanges(GUESTS, { 'abena-owusu': { language } });

      return shown({ ...BASE, guests }, 'before', 'sms').body;
    };

    expect(LANGUAGES.map((language) => text(language).split('nov').at(-1))).toEqual([
      expect.stringMatching(/18:00 at The Ashcombe Rooms\.$/u),
      'iembre, a las 18:00, en The Ashcombe Rooms.',
      'embre à 18:00, à The Ashcombe Rooms.',
      'embro, às 18:00, em The Ashcombe Rooms.',
    ]);
  });
});

describe('the send catalogue', () => {
  const LINK_LEAD: Readonly<Partial<Record<SendKey, RegExp>>> = {
    textReply: / (at|en|sur|em) \{link\}$/u,
    textNotSure: / (at|en|sur|em) \{link\}$/u,
    textNotSureNoDate: / (at|en|sur|em) \{link\}$/u,
    textMany: / \{link\}$/u,
    beforeText: / [^.]+\{link\}$/u,
  };
  const everything = (language: Language): string[] => {
    const values = (node: unknown): string[] =>
      typeof node === 'string' ? [node] : Object.values(node as object).flatMap(values);

    return ['messages', 'messages+intl-icu'].flatMap((name) => {
      const file = `../../../../../services/api/translations/${name}.${language}.json`;

      return values(JSON.parse(readFileSync(join(import.meta.dirname, file), 'utf8')));
    });
  };

  it.each(LANGUAGES)(
    'is the API’s own in %s, a text without the words before its link',
    (language) => {
      const sent = everything(language);
      const cut = (key: SendKey) => {
        const lead = LINK_LEAD[key];
        if (lead == null) return sent;

        return sent
          .filter((one) => lead.test(one))
          .map((one) => one.replace(lead, '').replace(/\.?$/u, '.'));
      };

      for (const key of Object.keys(SEND_WORDS.en) as SendKey[])
        expect(cut(key)).toContain(SEND_WORDS[language][key].replace(/\{\{(\w+)\}\}/gu, '{$1}'));
    },
  );

  it('is asked in the guest’s speech', () => {
    expect(sendWord(speechIn('pt').t, 'myPage')).toBe('A minha página');
  });
});

describe('a guest who confirms late', () => {
  const guest = { email: true, text: true, zones: ['Europe/London'], creditsFrom: '2026-10-01' };
  const event = { ...BASE.event, startsAt: '2026-11-05T18:00:00Z' };
  const at = (time: string) => Date.parse(time);

  it('gets the email at once, and a text at once inside the window', () => {
    const now = '2026-11-05T09:30:00Z';

    expect(lateSends(event, { ...guest, at: now })).toEqual({
      email: at(now),
      text: { goes: at(now) },
    });
  });

  it('gets the text when the window opens where they are', () => {
    const night = { ...guest, at: '2026-11-04T21:15:00Z' };

    expect(lateSends(event, night)).toEqual({
      email: at('2026-11-04T21:15:00Z'),
      text: { goes: at('2026-11-05T09:00:00Z') },
    });
    expect(lateSends(event, { ...night, zones: ['America/New_York'] }).text).toEqual({
      goes: at('2026-11-04T21:15:00Z'),
    });
    expect(
      lateSends(event, { ...night, zones: ['America/New_York', 'Europe/London'] }).text,
    ).toEqual({ goes: at('2026-11-05T14:00:00Z') });
  });

  it('goes at 20:00 the next morning, never at 20:00', () => {
    const last = { ...guest, at: '2026-11-04T19:59:00Z' };

    expect(lateSends(event, last).text).toEqual({ goes: at('2026-11-04T19:59:00Z') });
    expect(lateSends(event, { ...last, at: '2026-11-04T20:00:00Z' }).text).toEqual({
      goes: at('2026-11-05T09:00:00Z'),
    });
  });

  it('waits for credits, and expires a second before the event starts', () => {
    const now = { ...guest, at: '2026-11-05T09:30:00Z' };
    const expires = { expires: at('2026-11-05T17:59:59Z') };

    expect(lateSends(event, { ...now, creditsFrom: '2026-11-05T12:00:00Z' }).text).toEqual({
      goes: at('2026-11-05T12:00:00Z'),
    });
    expect(lateSends(event, { ...now, creditsFrom: null }).text).toEqual(expires);
    expect(lateSends(event, { ...now, creditsFrom: '2026-11-05T18:30:00Z' }).text).toEqual(expires);
  });

  it('gets no text where the window opens after the event starts', () => {
    const morning = { ...event, startsAt: '2026-11-05T08:30:00Z' };

    expect(lateSends(morning, { ...guest, at: '2026-11-05T07:00:00Z' })).toEqual({
      email: at('2026-11-05T07:00:00Z'),
      text: { expires: at('2026-11-05T08:29:59Z') },
    });
  });

  it('gets nothing of the kind before the day’s send, once it has started, or by a channel they lack', () => {
    for (const when of ['2026-11-04T09:59:00Z', '2026-11-05T18:00:00Z'])
      expect(lateSends(event, { ...guest, at: when })).toEqual({ email: null, text: null });
    const now = '2026-11-05T09:30:00Z';
    expect(lateSends(event, { ...guest, at: now, email: false }).email).toBeNull();
    expect(lateSends(event, { ...guest, at: now, text: false }).text).toBeNull();
  });
});

describe('a preview that loads', () => {
  it('drops the answer to another event, message or try', () => {
    const second = asksFor('second/reminders/1');

    expect(arrived(second, 'first/reminders/1', true)).toBe(second);
    expect(arrived(second, 'second/before/1', true)).toBe(second);
    expect(arrived(second, 'second/reminders/1', true).status).toBe('ready');
    const failed = arrived(second, 'second/reminders/1', false);
    expect(failed.status).toBe('failed');
    expect(arrived(failed, 'second/reminders/1', true)).toBe(failed);
  });
});
