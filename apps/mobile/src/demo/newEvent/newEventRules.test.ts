import { describe, expect, it } from 'vitest';

import { type Draft, listed } from '../editPart/partRules.ts';
import type { Language } from '../replyBy/replyByWords.ts';
import {
  createdFrom,
  isTyped,
  needsFixing,
  refusedAt,
  stillRefused,
  summaryOf,
  wrongsOf,
} from './newEventRules.ts';
import { BLANK, FILLED, PLACES, enquired, inFull, LAGOS_VENUE } from './newEventSample.ts';
import { newEventSpeech } from './newEventWords.ts';

const en = newEventSpeech('en');
const wrong = (draft: Draft) => wrongsOf(draft).map(({ field, key }) => `${field} ${key}`);

describe('what stops an event being created', () => {
  it('is every required field of an empty form, and not the host it starts with', () => {
    expect(wrong(BLANK)).toEqual([
      'name eventForm.nameBlank',
      'type eventForm.typeMissing',
      'starts eventForm.startMissing',
      'ends eventForm.endMissing',
    ]);
    expect(wrong(FILLED)).toEqual([]);
  });

  it('is told in the order the page has its fields, with the hosts before the currency', () => {
    const draft = { ...FILLED, name: '', note: 'x'.repeat(501), currency: '' };

    expect(wrong({ ...draft, hosts: listed(['Adaeze Obi', '']) })).toEqual([
      'name eventForm.nameBlank',
      'note eventForm.arrivalNoteTooLong',
      'host2 eventHosts.blank',
      'currency orgGeneral.currencyBlank',
    ]);
    expect(wrong({ ...FILLED, zone: '', currency: '' })).toEqual([
      'timeZone timeZone.choose',
      'currency orgGeneral.currencyBlank',
    ]);
  });

  it('names a host said twice', () => {
    const [twice] = wrongsOf({ ...FILLED, hosts: listed(['Adaeze Obi', 'adaeze obi ']) });

    expect(twice).toMatchObject({
      field: 'host2',
      key: 'eventHosts.duplicate',
      values: { name: 'Adaeze Obi' },
      label: { position: 2 },
    });
  });
});

describe('after a refused press', () => {
  const two = { ...FILLED, name: '', type: '' } as const;
  const refused = refusedAt(two);

  it('a field put right leaves the summary, and another left empty since waits for the next press', () => {
    const named = { ...two, name: 'Adaeze & Tunde’s wedding', endDate: '' };

    expect(stillRefused(two, refused).map(({ field }) => field)).toEqual(['name', 'type']);
    expect(stillRefused(named, refused).map(({ field }) => field)).toEqual(['type']);
  });

  it('the summary counts what is missing and names it', () => {
    expect(summaryOf(en, wrongsOf(two))).toEqual({
      title: '2 required fields are missing',
      line: 'Event name, Type.',
    });
    expect(
      summaryOf(en, wrongsOf({ ...FILLED, endDate: '', hosts: listed(['Adaeze Obi', '']) })),
    ).toEqual({ title: '2 required fields are missing', line: 'Ends, Host 2.' });
  });

  it('the summary names what has to be put right too', () => {
    const draft = { ...FILLED, type: '', endDate: '2026-11-04' } as const;

    expect(summaryOf(en, wrongsOf(draft))).toEqual({
      title: '1 required field is missing',
      line: 'Type. Also fix: Ends.',
    });
    expect(needsFixing(en, wrongsOf(draft))).toBeNull();
  });

  it('says so over the button where nothing is missing', () => {
    const early = wrongsOf({ ...FILLED, endDate: '2026-11-04' });

    expect(summaryOf(en, early)).toBeNull();
    expect(needsFixing(en, early)).toBe('1 field needs fixing, so nothing was sent.');
    expect(needsFixing(en, [])).toBeNull();
  });

  it.each<[Language, string]>([
    ['es', 'Faltan 2 campos obligatorios'],
    ['fr', 'Il manque 2 champs obligatoires'],
    ['pt', 'Falta preencher 2 campos obrigatórios'],
  ])('is counted in %s', (language, title) => {
    expect(summaryOf(newEventSpeech(language), wrongsOf(two))?.title).toBe(title);
  });
});

describe('what would be lost', () => {
  it('is anything typed, and neither a space nor a host row left empty', () => {
    expect(isTyped(BLANK, BLANK)).toBe(false);
    expect(isTyped({ ...BLANK, name: ' ', hosts: listed(['', '']) }, BLANK)).toBe(false);
    expect(isTyped({ ...BLANK, zone: 'Africa/Lagos' }, BLANK)).toBe(true);
    expect(isTyped({ ...BLANK, hosts: listed(['Tunde Bakare']) }, BLANK)).toBe(true);
  });

  it('is only what was changed on a form filled from an enquiry', () => {
    const first = enquired((type) => type);

    expect(isTyped(first, first)).toBe(false);
    expect(isTyped({ ...first, startTime: '18:00' }, first)).toBe(true);
  });
});

describe('the event created', () => {
  it('is a draft of what was typed, at the times of its own zone', () => {
    const { hosts, venue, ...event } = createdFrom({ ...FILLED, zone: 'Africa/Lagos' }, false);

    expect(event).toMatchObject({
      name: 'Adaeze & Tunde’s wedding',
      status: 'draft',
      timeZone: 'Africa/Lagos',
      startsAt: '2026-11-05T17:00:00.000Z',
      endsAt: '2026-11-07T14:00:00.000Z',
    });
    expect(hosts).toEqual(['Adaeze Obi', 'Tunde Bakare']);
    expect(venue?.name).toBe('The Ashcombe Rooms');
  });

  it('has no host where the one row was left empty', () => {
    expect(createdFrom({ ...FILLED, hosts: listed(['']) }, true)).toMatchObject({
      hosts: [],
      photo: true,
    });
  });
});

describe('the sample’s places', () => {
  it('are found from three characters on, and fill in the address alone', () => {
    expect(PLACES.find('Wr')).toEqual([]);
    expect(PLACES.find('wrenfield').map(inFull)).toEqual([
      'Wrenfield Square, London W1',
      'Wrenfield Road, London SW6',
      'Wrenfield Gardens, Edgware HA8',
    ]);
    expect(PLACES.fills(LAGOS_VENUE)).toEqual({ address: '18 Admiralty Way, Lekki, Lagos' });
  });
});
