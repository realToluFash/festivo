import { visibleLength } from '@soirely/domain';
import { describe, expect, it, vi } from 'vitest';

import { heardOf, openingOf, unsentRow } from './unsentRow.ts';
import { nameAlone, writtenTo } from './writeFlow.ts';
import { draftLine } from './writeLines.ts';
import { BEGUN, WIRE } from './writeSample.ts';
import { type StateKey, STARTS } from './writeStates.ts';
import { LANGUAGES, type Language, speechIn } from './writeWords.ts';

const en = speechIn('en');
const heard = (text: string, language: Language = 'en') => heardOf(speechIn(language), text);
const MORE = 'Then so much more follows that all of it could never be read out in one go here.';
/** So many letters, in words of nine and a gap. */
const letters = (count: number) => 'abcdefghi '.repeat(20).slice(0, count - 1) + 'z';

function rowOf(state: StateKey, language: Language = 'en') {
  const speech = speechIn(language);
  const { flow } = STARTS[state]();
  const written = flow.drafts[0]?.written;
  if (written == null) throw new Error('no draft');
  const row = unsentRow(speech, written.title, written.wire);
  const line = draftLine(
    speech,
    written,
    writtenTo(flow, written).length,
    flow.saved,
    nameAlone({ people: flow.people, written }),
  );

  return { ...row, line: line.shown, said: `${row.heard} ${line.said}` };
}

describe('a message not sent yet, in Messages (sc-190522)', () => {
  it.each([
    [
      'unsent',
      BEGUN.asks,
      'To Abimbola Lawal · not sent yet',
      'We would love to know whether you can join us. To Abimbola Lawal. Not sent yet.',
    ],
    [
      'unsent-titled',
      'Your reply by Thursday',
      'To Abimbola Lawal · not sent yet',
      'Your reply by Thursday. To Abimbola Lawal. Not sent yet.',
    ],
    [
      'unsent-long-name',
      BEGUN.kitchen,
      'To Chief Mrs Folasade Okonkwo-Williams · not sent yet',
      'The kitchen needs final numbers by Thursday… To Chief Mrs Folasade Okonkwo-Williams. Not sent yet.',
    ],
    [
      'unsent-chosen',
      BEGUN.shuttle,
      'To chosen guests · 3 guests · not sent yet',
      'The shuttle from the hotel now leaves at 16:15… To chosen guests, 3 guests. Not sent yet.',
    ],
    [
      'unsent-empty',
      'New message',
      'To Abimbola Lawal · not sent yet',
      'New message. To Abimbola Lawal. Not sent yet.',
    ],
    [
      'unsent-greeting',
      'Greeting, we would love to know whether you can join us. You can reply from your invitation, and it takes a minute.',
      'To Abimbola Lawal · not sent yet',
      'Greeting, we would love to know whether you can join us. To Abimbola Lawal. Not sent yet.',
    ],
    [
      'unsent-greeting-alone',
      'Greeting',
      'To Abimbola Lawal · not sent yet',
      'Greeting. To Abimbola Lawal. Not sent yet.',
    ],
  ] as const)('is seen and heard as drawn: %s', (state, title, line, said) => {
    expect(rowOf(state)).toMatchObject({ title, line, said });
  });

  it.each([
    ['en', 'Greeting. To Abimbola Lawal. Not sent yet.'],
    ['es', 'Saludo. A Abimbola Lawal. Aún sin enviar.'],
    ['fr', 'Salutation. À Abimbola Lawal. Pas encore envoyé.'],
    ['pt', 'Saudação. Para Abimbola Lawal. Ainda por enviar.'],
  ] as const)('names a field and one guest: %s', (language, said) => {
    expect(rowOf('unsent-greeting-alone', language).said).toBe(said);
  });

  it.each([
    ['en', 'To chosen guests, 3 guests. Not sent yet.'],
    ['es', 'Para los invitados elegidos, 3 invitados. Aún sin enviar.'],
    ['fr', 'Aux invités choisis, 3 invités. Pas encore envoyé.'],
    ['pt', 'Para os convidados escolhidos, 3 convidados. Ainda por enviar.'],
  ] as const)('names several by how many: %s', (language, said) => {
    expect(rowOf('unsent-chosen', language).said).toContain(said);
  });

  it.each([
    ['unsent-link', ['A link.', 'Un enlace.', 'Un lien.', 'Uma ligação.']],
    [
      'unsent-address',
      [
        'An email address.',
        'Una dirección de correo electrónico.',
        'Une adresse e-mail.',
        'Um endereço de e-mail.',
      ],
    ],
    [
      'unsent-long-word',
      ['A long word.', 'Una palabra larga.', 'Un mot long.', 'Uma palavra comprida.'],
    ],
  ] as const)('reads no part of a first word too long to read: %s', (state, words) => {
    expect(LANGUAGES.map((language) => rowOf(state, language).heard)).toEqual(words);
  });

  it('shows the start in place of a title of spaces, and as a start', () => {
    expect(unsentRow(en, '  ', 'Hello')).toEqual({ title: 'Hello', opens: true, heard: 'Hello.' });
    expect(unsentRow(en, 'Shuttles', 'Hello').opens).toBe(false);
    expect(unsentRow(en, '', ' \n ').title).toBe('New message');
  });

  it('puts paragraphs on one line and leaves a French space unbroken', () => {
    expect(openingOf(en.t, 'Bonjour\u00A0!\n\nÀ  jeudi ')).toBe('Bonjour\u00A0! À jeudi');
  });

  it('falls back on how many where the one guest has no name', () => {
    const { flow } = STARTS.unsent();
    const written = flow.drafts[0]?.written;
    if (written == null) throw new Error('no draft');
    const people = flow.people.map((one) => ({ ...one, name: '' }));

    expect(nameAlone({ people, written })).toBeNull();
    expect(draftLine(en, written, 1, flow.saved, null).shown).toBe(
      'To chosen guests · 1 guest · not sent yet',
    );
  });
});

describe('how much of it is heard', () => {
  it('reads 80 characters whole and shortens 81', () => {
    expect(heard(letters(80))).toBe(letters(80));
    const cut = heard(letters(81));
    expect(cut).toMatch(/abcdefghi…$/u);
    expect(visibleLength(cut)).toBeLessThanOrEqual(80);
  });

  it('reads a first sentence of 80 whole, its mark with it, and not one of 81', () => {
    const rest = ' And more after it, as there always is.';
    expect(heard(`${letters(79)}!${rest}`)).toBe(`${letters(79)}!`);
    expect(heard(`${letters(80)}!${rest}`)).toMatch(/…$/u);
  });

  it('counts what a reader sees as one character once', () => {
    const family = '👨‍👩‍👧‍👦';
    expect(heard(family.repeat(80))).toBe(family.repeat(80));
    expect(heard(`${family.repeat(40)} ${family.repeat(60)}`)).toBe('A long word.');
  });

  it.each([
    ['a comma', `${letters(40)}, ${letters(90)}`, `${letters(40)}…`],
    ['a semicolon', `${letters(44)}; ${letters(90)}`, `${letters(44)}…`],
    ['a French colon', `${letters(40)}\u00A0: ${letters(90)}`, `${letters(40)}…`],
    [
      'the last of them',
      `One, ${letters(40)}; three: ${letters(90)}`,
      `One, ${letters(40)}; three…`,
    ],
  ])('ends at %s in place of a sentence too long', (_, text, words) => {
    expect(heard(text)).toBe(words);
  });

  it('goes on past a pause that comes before 40 characters, to the last whole word', () => {
    const after39 = heard(`${letters(39)}, ${letters(90)}`);
    expect(after39.startsWith(`${letters(39)}, abcdefghi`)).toBe(true);
    expect(after39).toMatch(/abcdefghi…$/u);
    expect(visibleLength(after39)).toBeLessThanOrEqual(80);

    const { asks } = BEGUN;
    const greeted = heard(
      `Greeting, ${asks.slice(0, 1).toLowerCase()}${asks.slice(1).replace('. You', ' and you')}`,
    );
    expect(greeted).toBe(
      'Greeting, we would love to know whether you can join us and you can reply from…',
    );
  });

  it('passes the comma after a greeting, and reads who it goes to in full', () => {
    const { flow } = STARTS['unsent-greeting']();
    const written = {
      ...flow.written,
      title: '',
      wire: WIRE,
      to: { kind: 'preset' as const, preset: 'all' as const },
    };
    const line = draftLine(en, written, writtenTo(flow, written).length, flow.saved, null);
    expect(`${unsentRow(en, written.title, written.wire).heard} ${line.said}`).toBe(
      'Greeting, two shuttles leave the car park at The Ashcombe Rooms for the… To All guests, 105 guests. Not sent yet.',
    );
  });

  it('takes no pause and no end from inside a word', () => {
    const link = 'https://example.com/a,b;c:d.e?f';
    const cut = heard(`See ${link} ${letters(90)}`);
    expect(cut.startsWith(`See ${link} `)).toBe(true);
    expect(heard(`See ${link}${letters(90).replaceAll(' ', '-')}`)).toBe('See…');
  });

  it.each([
    ['en', 'Dr. Ada and Mrs. Bello will meet you at the gate. '],
    ['es', 'La Sra. Bello y el Dr. Ruiz le esperan en la puerta. '],
    ['fr', 'M. Dupont et Mme Bello vous attendent à l’entrée. '],
    ['pt', 'A Sra. Bello e o Dr. Reis esperam por si à entrada. '],
  ] as const)('does not end a sentence at a title: %s', (language, sentence) => {
    expect(heard(`${sentence}${MORE}`, language)).toBe(sentence.trim());
  });

  it.each([
    ['en', 'Meet at St. Mary’s with Messrs. Cole and Bello. '],
    ['es', 'Nos vemos en la Avda. Mayor. '],
    ['es', 'Las Sras. Bello y Ruiz le esperan. '],
    ['fr', 'Rendez-vous au 12, av. Foch. '],
    ['pt', 'A Srta. Reis espera por si na Av. Central. '],
  ] as const)('does not end a sentence at a short word before a name: %s, %s', (language, said) => {
    expect(heard(`${said}${MORE}`, language)).toBe(said.trim());
  });

  it.each([
    ['en', 'The bus is No. 12 from the hotel. '],
    ['en', 'We meet on Sat. 12 Dec. 2026 at the gate. '],
    ['es', 'El autobús es el núm. 12 del hotel. '],
    ['fr', 'Le bus est le no. 12 de l’hôtel. '],
    ['pt', 'O autocarro é o núm. 12 do hotel. '],
  ] as const)(
    'does not end a sentence at a short word before a figure: %s, %s',
    (language, said) => {
      expect(heard(`${said}${MORE}`, language)).toBe(said.trim());
    },
  );

  it.each([
    ['Ends 17:40.', '2 buses leave after it.'],
    ['We waited in the sun.', '2 buses came.'],
    ['Still on Friday, you ask, and no.', 'We moved it.'],
  ])('ends a sentence at a full stop that is one: %s', (said, next) => {
    expect(heard(`${said} ${next} ${MORE}`)).toBe(said);
  });

  it.each([
    ['🎉 https://www.example.com/', 'A link.'],
    ['- https://www.example.com/', 'A link.'],
    ['🎉https://www.example.com/', 'A link.'],
    ['🎉 someone@example.com', 'An email address.'],
    ['🎉 ', 'A long word.'],
  ])('looks past what is no word for the first word: %s', (start, words) => {
    const long = 'a'.repeat(90);
    expect(heard(start.includes('@') ? start.replace('someone', long) : `${start}${long}`)).toBe(
      words,
    );
  });

  it('reads on past dots that end no sentence', () => {
    expect(heard(`Well… we moved it by an hour. ${MORE}`)).toBe('Well… we moved it by an hour.');
    expect(heard(`1. Bring a coat. ${MORE}`)).toBe('1. Bring a coat.');
  });

  it('carries a sentence on past a full stop before a small letter', () => {
    expect(heard(`Doors open at 2 p.m. at the gate, not the hall. ${MORE}`)).toBe(
      'Doors open at 2 p.m. at the gate, not the hall.',
    );
  });

  it('keeps the closing quotation mark with its sentence', () => {
    expect(heard(`« Venez\u00A0!\u00A0» Merci ${MORE}`, 'fr')).toBe('« Venez\u00A0!\u00A0»');
    expect(unsentRow(en, '', `“Come early.” ${MORE}`).heard).toBe('“Come early.”');
  });

  it('counts the same with no Intl.Segmenter, as on a phone', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    expect(heard(letters(80))).toBe(letters(80));
    expect(heard(BEGUN.kitchen)).toBe('The kitchen needs final numbers by Thursday…');
    vi.unstubAllGlobals();
  });
});
