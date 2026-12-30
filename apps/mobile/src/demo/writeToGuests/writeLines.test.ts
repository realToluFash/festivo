import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  barLine,
  runOn,
  cancelQuestion,
  channelNames,
  chipWord,
  checkRows,
  contextLine,
  creditWords,
  deliveryLine,
  draftLine,
  eventLine,
  explanation,
  goesLines,
  guestCount,
  headLine,
  leaveQuestion,
  noticeWords,
  plannedLines,
  titleOr,
  toLine,
  totalsLine,
} from './writeLines.ts';
import { type Message, type Written, FRESH, reduce, startFlow } from './writeFlow.ts';
import {
  type Channel,
  type To,
  EVERYONE,
  audienceOf,
  checkOf,
  excludedFrom,
  planOf,
} from './writeRules.ts';
import { ADDED, CHOSEN, NOW, SAVED, TITLE, WIRE, byName } from './writeSample.ts';
import {
  type Language,
  LANGUAGES,
  NOTICE_WORDS,
  STORY_WORDS,
  speechIn,
  story,
} from './writeWords.ts';

const NB = '\u00a0';
const EVENT = byName(ADDED);
const COMING: To = { kind: 'preset', preset: 'coming' };
const FILTER: To = {
  kind: 'filter',
  conditions: [{ type: 'inGroup', groupId: 'bride' }, { type: 'hasMobile' }],
};
const en = speechIn('en');
const each = (say: (language: Language) => string) => LANGUAGES.map(say);
const written = (part: Partial<Written>): Written => ({
  ...FRESH,
  to: COMING,
  title: TITLE,
  wire: WIRE,
  ...part,
});
const audience = audienceOf(EVENT, COMING, SAVED);
const planned = (channels: readonly Channel[]) =>
  plannedLines(en, planOf(audience, channels), channels, excludedFrom(audience, channels)).map(
    ({ shown }) => shown,
  );
const check = (channels: readonly Channel[], balance: number) =>
  checkOf(audience, channels, balance, ADDED);
const rows = (channels: readonly Channel[]) =>
  checkRows(en, check(channels, 6), channels, excludedFrom(audience, channels)).map(
    ({ words, count, under }) => [words, count, under],
  );

describe('the words', () => {
  it('has every string in all four languages, with one more plural out of English', () => {
    for (const words of [STORY_WORDS, NOTICE_WORDS]) {
      const keys = Object.keys(words.es).sort();

      expect(Object.keys(words.fr).sort()).toEqual(keys);
      expect(Object.keys(words.pt).sort()).toEqual(keys);
      expect(Object.keys(words.en).sort()).toEqual(keys.filter((key) => !key.endsWith('_many')));
    }
  });

  it('picks the plural of none, one, two and a million', () => {
    const at = (language: Language) =>
      [0, 1, 2, 1_000_000].map((count) => story(speechIn(language).t, 'sendTo', { count }));

    expect(at('en')).toEqual([
      'Send to 0 guests',
      'Send to 1 guest',
      'Send to 2 guests',
      'Send to 1,000,000 guests',
    ]);
    expect(at('fr')).toEqual([
      'Envoyer à 0 invité',
      'Envoyer à 1 invité',
      'Envoyer à 2 invités',
      'Envoyer à 1\u202f000\u202f000 d’invités',
    ]);
    expect(at('es')[3]).toBe('Enviar a 1.000.000 de invitados');
    expect(at('pt')[3]).toBe(`Enviar a 1${NB}000${NB}000 de convidados`);
  });
});

describe('a scheduled message in the box', () => {
  const at = '2026-10-31T11:00:00Z';
  const scheduled = (part: Partial<Written>): Message => ({
    id: 'one',
    state: 'scheduled',
    written: written(part),
    left: 0,
    goesAt: at,
    sentAt: null,
    people: 64,
    reached: 0,
    told: [],
    waits: [],
    turn: 0,
    cameFrom: { written: written(part), draft: null, scheduled: null },
  });

  it('asks before a change is lost, by the title and the time that are saved', () => {
    expect(
      LANGUAGES.map((language) => leaveQuestion(speechIn(language), scheduled({ title: TITLE }))),
    ).toEqual([
      {
        title: 'Save your changes to “Shuttle times”?',
        line: 'It goes Sat 31 Oct at 11:00 either way.',
      },
      {
        title: '¿Guardar los cambios en «Shuttle times»?',
        line: 'En ambos casos, se enviará el sáb, 31 oct a las 11:00.',
      },
      {
        title: `Enregistrer les modifications du message «${NB}Shuttle times${NB}»${NB}?`,
        line: 'Dans les deux cas, l’envoi reste prévu le sam. 31 oct. à 11:00.',
      },
      {
        title: 'Guardar as alterações à mensagem «Shuttle times»?',
        line: 'Em ambos os casos, o envio mantém-se agendado para sábado, 31/10 às 11:00.',
      },
    ]);
  });

  it('asks without a title where the message has none', () => {
    expect(
      each((language) => leaveQuestion(speechIn(language), scheduled({ title: '  ' })).title),
    ).toEqual([
      'Save your changes?',
      '¿Guardar los cambios?',
      `Enregistrer les modifications${NB}?`,
      'Guardar as alterações?',
    ]);
    expect(cancelQuestion(en.t, scheduled({ title: '' }))).toEqual({
      title: 'Cancel “New message”?',
      line: 'It will not be sent, and this cannot be undone.',
    });
  });

  it('names its channels in one order, and the page where it has none', () => {
    const named = (channels: readonly Channel[]) =>
      each((language) => channelNames(speechIn(language), channels));

    expect(named(['email'])).toEqual(['Email', 'Correo electrónico', 'E-mail', 'E-mail']);
    expect(named(['whatsapp', 'sms', 'email'])).toEqual([
      'Email, SMS and WhatsApp',
      'Correo electrónico, SMS y WhatsApp',
      'E-mail, SMS et WhatsApp',
      'E-mail, SMS e WhatsApp',
    ]);
    expect(named([])).toEqual([
      'Page only',
      'Solo en su página',
      'Uniquement sur leur page',
      'Só na página de cada um',
    ]);
  });
});

describe('the line under the title while To is out of sight', () => {
  const under = (to: To, count: number) =>
    each((language) => barLine(speechIn(language), to, SAVED, count).join(' · '));
  const ticked: To = { kind: 'chosen', ids: CHOSEN };

  it('says a named audience with its count, and All guests short', () => {
    expect(under(EVERYONE, 105)).toEqual([
      'To All guests · 105 guests',
      'Para: Todos · 105 invitados',
      `À${NB}: Tous · 105 invités`,
      'Para: Todos · 105 convidados',
    ]);
    expect(under(COMING, 0)[0]).toBe('To Coming · 0 guests');
    expect(under(COMING, 64)).toEqual([
      'To Coming · 64 guests',
      'Para: Viene · 64 invitados',
      `À${NB}: Vient · 64 invités`,
      'Para: Vem · 64 convidados',
    ]);
    expect(under({ kind: 'saved', id: 'evening' }, 9)[0]).toBe('To Evening guests · 9 guests');
  });

  it('keeps the count of a saved audience with a dot in its name', () => {
    const lagos = { ...SAVED[0]!, id: 'lagos', name: 'Family · Lagos' };

    expect(barLine(en, { kind: 'saved', id: 'lagos' }, [lagos], 9)).toEqual([
      'To Family · Lagos',
      '9 guests',
    ]);
  });

  it('says when a count that cannot be made again was made, and nothing where none is shown', () => {
    const offline = (to: To, count: number) =>
      each((language) => barLine(speechIn(language), to, SAVED, count, null, '09:36').join(' · '));

    expect(offline(COMING, 64)).toEqual([
      'To Coming · 64 guests · as of 09:36',
      'Para: Viene · 64 invitados · actualizado: 09:36',
      `À${NB}: Vient · 64 invités · mis à jour à 09:36`,
      'Para: Vem · 64 convidados · atualizado: 09:36',
    ]);
    expect(offline(FILTER, 31)[0]).toBe('To 31 matching guests · as of 09:36');
    expect(offline(ticked, 3)[0]).toBe('To 3 selected guests');
    expect(offline({ kind: 'filter', conditions: [] }, 0)[0]).toBe('To filtered guests');
  });

  it('says the day of a count made on an earlier one, and runs on where it cannot fit a line', () => {
    const read = '2026-10-23T23:58';
    const offline = (to: To, count: number) =>
      each((language) =>
        runOn(barLine(speechIn(language), to, SAVED, count, null, read), read).join(' / '),
      );

    expect(offline(COMING, 64)).toEqual([
      `To Coming · 64 guests ·${NB}as of Friday 23${NB}Oct at${NB}23:58`,
      `Para: Viene · 64 invitados ·${NB}actualizado: viernes, 23${NB}oct, 23:58`,
      `À${NB}: Vient · 64 invités ·${NB}mis à jour le vendredi 23${NB}oct. à${NB}23:58`,
      `Para: Vem · 64 convidados ·${NB}atualizado: sexta-feira, 23/10, 23:58`,
    ]);
    expect(offline(ticked, 3)[0]).toBe('To 3 selected guests');
    expect(runOn(['64 guests', 'as of 09:36'], '09:36')).toEqual(['64 guests', 'as of 09:36']);
  });

  it('counts chosen guests and a filter’s, and says a filter alone until it has a condition', () => {
    expect(under(ticked, 1)).toEqual([
      'To 1 selected guest',
      'Para: 1 seleccionado',
      'À 1 invité sélectionné',
      'Para: 1 selecionado',
    ]);
    expect(under(ticked, 3)).toEqual([
      'To 3 selected guests',
      'Para: 3 seleccionados',
      'À 3 invités sélectionnés',
      'Para: 3 selecionados',
    ]);
    expect(under(FILTER, 31)).toEqual([
      'To 31 matching guests',
      'Para 31 invitados del filtro',
      'À 31 invités filtrés',
      'Para 31 convidados do filtro',
    ]);
    expect(under(FILTER, 1_000_000)[2]).toBe('À 1\u202f000\u202f000 d’invités filtrés');
    expect(under({ kind: 'filter', conditions: [] }, 0)).toEqual([
      'To filtered guests',
      'Para: Invitados con filtro',
      `À${NB}: Invités filtrés`,
      'Para: Convidados com filtro',
    ]);
  });
});

describe('who it is to', () => {
  it('names the chip', () => {
    expect(
      [EVERYONE, COMING, { kind: 'saved', id: 'evening' } as const, FILTER].map((to) =>
        chipWord(en.t, to, SAVED),
      ),
    ).toEqual(['All guests', 'Coming', 'Evening guests', 'Filter guests…']);
  });

  it('says one selected guest and three', () => {
    const chosen = (ids: readonly string[]) => toLine(en.t, { kind: 'chosen', ids }, []).shown;

    expect(chosen(CHOSEN.slice(0, 1))).toBe('To 1 selected guest');
    expect(chosen(CHOSEN)).toBe('To 3 selected guests');
  });

  it('names the one guest who was ticked, whole and once, in the box and the check', () => {
    const ticked: To = { kind: 'chosen', ids: ['one'] };
    const name = 'Chief Mrs Folasade Okonkwo-Williams · Lagos';
    const named = [`To ${name}`, `A ${name}`, `À ${name}`, `Para ${name}`];
    const says = (word: 'shown' | 'said') =>
      each((language) => toLine(speechIn(language).t, ticked, SAVED, name)[word]);

    expect(says('shown')).toEqual(named);
    expect(says('said')).toEqual(named);
    expect(contextLine(en.t, written({ to: ticked }), SAVED, name)).toEqual({
      shown: `Shuttle times · To ${name}`,
      said: `Shuttle times. To ${name}`,
    });
    expect(contextLine(en.t, written({ to: ticked, title: ' ' }), SAVED, name).said).toBe(
      `To ${name}`,
    );
  });

  it('puts every condition in the check’s line, with a pause for each when spoken', () => {
    const line = contextLine(en.t, written({ to: FILTER, title: '   ' }), SAVED);

    expect(line.shown).toBe('To guests matching Is in group: Bride’s side · Has a mobile number');
    expect(line.said).toBe('To guests matching Is in group: Bride’s side. Has a mobile number');
  });

  it('puts the title first where there is one, in each language', () => {
    expect(each((language) => contextLine(speechIn(language).t, written({}), SAVED).shown)).toEqual(
      [
        'Shuttle times · To Coming',
        'Shuttle times · Para: Viene',
        `Shuttle times · À${NB}: Vient`,
        'Shuttle times · Para: Vem',
      ],
    );
  });

  it('counts the event in the same words on both tabs', () => {
    const totals = { guests: 105, people: 148, notYetInvited: 4 };

    expect(each((language) => totalsLine(speechIn(language).t, totals))).toEqual([
      '105 guests, 148 people',
      '105 invitados, 148 personas',
      '105 invités, 148 personnes',
      '105 convidados, 148 pessoas',
    ]);
    expect(guestCount(en.t, 1)).toBe('1 guest');
  });
});

describe('under By', () => {
  it('joins the ticked channels in the order of the chips', () => {
    expect(deliveryLine(en, [])).toBe('The message appears on each guest’s page.');
    expect(deliveryLine(en, ['whatsapp', 'email', 'sms'])).toBe(
      'The message appears on each guest’s page, with a notice by email, SMS and WhatsApp.',
    );
    expect(deliveryLine(speechIn('es'), ['email', 'sms'])).toBe(
      'El mensaje aparece en la página de cada invitado, con un aviso por correo electrónico y SMS.',
    );
  });

  it('speaks of one page for one ticked guest, with each choice of ways and in each language', () => {
    const says = (channels: readonly Channel[]) =>
      each((language) => deliveryLine(speechIn(language), channels, true));

    expect(says([])).toEqual([
      'The message appears on their page.',
      'El mensaje aparece en su página.',
      'Le message s’affiche sur sa page.',
      'A mensagem aparece na sua página.',
    ]);
    expect(says(['email'])).toEqual([
      'The message appears on their page, with a notice by email.',
      'El mensaje aparece en su página, con un aviso por correo electrónico.',
      'Le message s’affiche sur sa page, avec une notification par e-mail.',
      'A mensagem aparece na sua página, com um aviso por e-mail.',
    ]);
    expect(says(['sms', 'email'])[0]).toBe(
      'The message appears on their page, with a notice by email and SMS.',
    );
    expect(says(['whatsapp', 'sms', 'email'])[2]).toBe(
      'Le message s’affiche sur sa page, avec une notification par e-mail, SMS et WhatsApp.',
    );
  });

  it('counts the planned notices as the boards do', () => {
    expect(planned(['email'])).toEqual([]);
    expect(planned(['email', 'sms'])).toEqual([
      '58 of 64 planned by SMS · 6 have no mobile number',
    ]);
    expect(planned(['whatsapp'])).toEqual([
      '23 of 64 planned by WhatsApp · 6 have no mobile number and 35 haven’t agreed to WhatsApp',
    ]);
    expect(planned(['email', 'sms', 'whatsapp'])).toEqual([
      '35 planned by SMS · 23 planned by WhatsApp',
      '6 have no mobile number',
    ]);
  });
});

describe('the check', () => {
  it('has the page templates for email alone', () => {
    expect(rows(['email'])).toEqual([
      ['Page and email', '63', null],
      ['Page only', '1', null],
    ]);
  });

  it('has a row for each ticked channel, and says why SMS is fewer only where Page only does not', () => {
    expect(rows(['email', 'sms'])).toEqual([
      ['Email', '63', null],
      ['SMS', '58', '6 have no mobile number'],
      ['Page only', '1', null],
    ]);
    expect(rows(['sms'])).toEqual([
      ['SMS', '58', null],
      ['Page only', '6', null],
    ]);
    expect(rows(['email', 'sms', 'whatsapp'])).toEqual([
      ['Email', '63', null],
      ['SMS', '35', '23 by WhatsApp instead of SMS'],
      ['WhatsApp', '23', null],
      ['Page only', '1', null],
    ]);
    expect(rows([])).toEqual([]);
  });

  it('keeps a ticked channel nobody can get, and leaves Page only out at nobody', () => {
    const one = audience.filter((person) => person.name === 'Amara Okafor');
    const channels: readonly Channel[] = ['email', 'whatsapp'];
    const shown = checkRows(
      en,
      checkOf(one, channels, 6, ADDED),
      channels,
      excludedFrom(one, channels),
    );

    expect(shown.map(({ words, count }) => [words, count])).toEqual([
      ['Email', '1'],
      ['WhatsApp', '0'],
    ]);
  });

  it('keeps e-mail whole at the end of a row’s line, and says it as written', () => {
    const [row] = checkRows(speechIn('pt'), check(['email'], 6), ['email'], {
      noMobile: 0,
      notAgreed: 0,
    });

    expect(row?.words).toBe('Na página de cada um e por e-\u2060mail');
    expect(row?.said).toContain('por e-mail. ');
  });

  it('says what the credits cover, then what waits', () => {
    expect(creditWords(en, check(['email'], 6), ['email'])).toEqual({
      credits: 'Email uses no credits.',
      email: null,
      waits: null,
    });
    expect(creditWords(en, check(['email', 'sms'], 6), ['email', 'sms'])).toEqual({
      credits: '6 credits cover 6 SMS messages.',
      email: 'Email goes either way.',
      waits: '52 SMS messages will wait for credits.',
    });
    expect(
      creditWords(en, check(['email', 'sms', 'whatsapp'], 6), ['email', 'sms', 'whatsapp']),
    ).toEqual({
      credits: '6 credits cover 4 SMS messages and 2 WhatsApp messages.',
      email: 'Email goes either way.',
      waits: '21 WhatsApp messages will wait for credits. 31 SMS messages will wait for credits.',
    });
    expect(creditWords(en, check(['sms'], 0), ['sms'])).toEqual({
      credits: null,
      email: null,
      waits: '58 SMS messages will wait for credits. Nobody will get a notice yet.',
    });
    expect(creditWords(en, check(['sms'], 60), ['sms']).credits).toBe(
      'Texts use 58 credits. Credits after sending: 2.',
    );
  });

  it('says what part of the credits goes each way in four languages', () => {
    const ways: Channel[] = ['sms', 'whatsapp'];
    const line = (language: Language, balance: number, channels = ways) =>
      creditWords(speechIn(language), check(channels, balance), channels).credits;

    expect((['es', 'fr', 'pt'] as const).map((language) => line(language, 6))).toEqual([
      '6 créditos cubren 4 SMS y 2 mensajes de WhatsApp.',
      '6 crédits couvrent 4 SMS et 2 messages WhatsApp.',
      '6 créditos cobrem 4 SMS e 2 mensagens de WhatsApp.',
    ]);
    expect(LANGUAGES.map((language) => line(language, 1, ['whatsapp']))).toEqual([
      '1 credit covers 1 WhatsApp message.',
      '1 crédito cubre 1 mensaje de WhatsApp.',
      '1 crédit couvre 1 message WhatsApp.',
      '1 crédito cobre 1 mensagem de WhatsApp.',
    ]);
  });

  it('explains the page alone when nobody gets a notice yet', () => {
    expect(explanation(en, ['sms'], check(['sms'], 0))).toBe(
      'The message appears on each guest’s page.',
    );
    expect(explanation(en, ['email', 'sms'], check(['email', 'sms'], 0))).toBe(
      'Your message goes on their page. Soirely tells them it is there by email and text.',
    );
    expect(explanation(en, [], check([], 0))).toContain('Soirely tells nobody it is there.');
  });
});

describe('a message', () => {
  const start = startFlow({ people: EVENT, added: ADDED, saved: SAVED, balance: 0 });
  const counting = (part: Partial<Written>) => {
    const flow = reduce(
      { ...start, page: { kind: 'compose' }, written: written(part), sheet: 'check' },
      { do: 'confirm', at: NOW, without: null },
    );

    return flow;
  };
  const heads = (part: Partial<Written>) => {
    let flow = counting(part);
    const before = flow.messages[0];
    for (let second = 0; second < 10; second += 1) flow = reduce(flow, { do: 'tick' });
    const after = flow.messages[0];
    if (before == null || after == null) throw new Error('no message');

    return [headLine(en, before, SAVED), headLine(en, after, SAVED)];
  };

  it('is not sent while it counts, and names a channel only once a notice went', () => {
    expect(heads({ channels: ['email'] }).map(({ shown }) => shown)).toEqual([
      'To Coming · 64 guests · Not sent yet',
      'To Coming · 64 · on their page · told by Email',
    ]);
    expect(heads({ channels: ['sms'] })[1]?.shown).toBe('To Coming · 64 · on their page');
    expect(heads({ channels: ['email'] })[0]?.said).toBe('To Coming. 64 guests. Not sent yet.');
    expect(heads({ to: { kind: 'chosen', ids: CHOSEN } })[0]?.shown).toBe(
      'To chosen guests · 3 guests · Not sent yet',
    );
  });

  it('counts in the settled words of each language', () => {
    const [message] = counting({}).messages;
    if (message == null) throw new Error('no message');

    expect(each((language) => headLine(speechIn(language), message, SAVED).shown)).toEqual([
      'To Coming · 64 guests · Not sent yet',
      'Para: Viene · 64 invitados · Aún sin enviar',
      `À${NB}: Vient · 64 invités · Pas encore envoyé`,
      'Para: Vem · 64 convidados · Ainda por enviar',
    ]);
  });

  it('is a row in the list while it is unfinished', () => {
    expect(draftLine(en.t, written({}), 64, SAVED).shown).toBe(
      'To Coming · 64 guests · not sent yet',
    );
  });

  it('counts nobody in the list until a filter has a condition', () => {
    const to = { kind: 'filter', conditions: [] } as const;

    expect(draftLine(en.t, written({ to }), 0, SAVED).shown).toBe(
      'To Filter guests… · not sent yet',
    );
  });

  it('goes at its time, and speaks of credits only with a paid channel', () => {
    const at = '2026-10-31T10:00:00Z';

    expect(goesLines(en, at, ['email'])).toEqual({
      when: expect.stringContaining('10:00 London time.') as string,
      then: 'Soirely checks who matches again when the message goes.',
    });
    expect(goesLines(en, at, ['email', 'sms']).then).toBe(
      'Who gets it and the credits are worked out again when it goes. Until then, the credits are an estimate.',
    );
  });

  it('names the event and its first day, on its own clock, with the day in one piece', () => {
    const day = (language: Language) => eventLine(speechIn(language)).split(' · ')[1];

    expect(eventLine(en)).toBe(`Adaeze & Tunde’s wedding · Thu${NB}5${NB}Nov`);
    expect(LANGUAGES.map(day).every((one) => one != null && !one.includes(' '))).toBe(true);
    expect(eventLine({ ...en, event: { ...en.event, zone: 'Pacific/Auckland' } })).toContain(
      `Fri${NB}6${NB}Nov`,
    );
  });

  it('gives the notice in the guest’s language', () => {
    expect(noticeWords(speechIn('en'), 'Abena', 'Ire Events')).toEqual({
      subject: 'Adaeze & Tunde’s wedding: a message from Adaeze and Tunde',
      dear: 'Dear Abena,',
      body: 'Adaeze and Tunde sent you a message about Adaeze & Tunde’s wedding. It is on your page.',
      button: 'Read it on your page',
    });
    expect(noticeWords(speechIn('pt'), 'João', 'Ire Events').dear).toBe('Olá, João,');
  });
});

it('says each goes line whole in every language', () => {
  const said = each((language) => {
    const { when, then } = goesLines(speechIn(language), '2026-10-31T10:00:00Z', ['sms']);

    return `${when} ${then}`;
  });
  const app = each((language) =>
    speechIn(language)
      .t('eventMessages.goesAt', { when: '#' })
      .replace(/^[^#]*#\.\s*/, ''),
  );

  said.forEach((line, at) => expect(line.endsWith(app[at] ?? '?')).toBe(true));
});

it('lists a saved message by its title, and as a new message only without one', () => {
  const { t } = speechIn('en');

  expect(titleOr(t, TITLE)).toBe(TITLE);
  expect(titleOr(t, '  ')).toBe('New message');
  expect(readFileSync(join('src', 'demo', 'writeToGuests', 'WriteList.tsx'), 'utf8')).toMatch(
    /const title = titleOr\(t, draft\.written\.title\);/u,
  );
});

it('ends the check with Send, Later and Change it, in that order and once each', () => {
  const check = readFileSync(join('src', 'demo', 'writeToGuests', 'WriteCheck.tsx'), 'utf8');
  const ends = [...check.matchAll(/demo\.write\.check\.(send|later|change)"/gu)].map(
    ([, name]) => name,
  );

  expect(ends).toEqual(['send', 'later', 'change']);
  expect(check.indexOf('creditsNotInApp')).toBeLessThan(check.indexOf('demo.write.check.send'));
});
