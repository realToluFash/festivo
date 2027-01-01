import { describe, expect, it } from 'vitest';

import { NO_NEEDS, NW } from '../guests/GuestNeeds.ts';
import {
  afterNeeds,
  eventCheck,
  eventEmpty,
  eventFieldRequired,
  eventFootLine,
  eventLabelOf,
  eventOrder,
  eventStart,
  formOf,
  guestCheck,
  guestErrors,
  guestFieldRequired,
  guestReadLine,
  guestStart,
  hostsRequired,
  refusedOffset,
  SERVER_REFUSED_MOBILE,
  serverRefusesMobile,
  stateOf,
  summaryOf,
} from './requiredFieldsRules.ts';

const filled = eventStart('filled');

describe('New event', () => {
  it('marks what the domain refuses when empty, and nothing it lets through', () => {
    expect(
      (['name', 'type', 'startsAt', 'endsAt', 'currency'] as const).every(eventFieldRequired),
    ).toBe(true);
    expect(
      (['venueName', 'venueAddress', 'arrivalNote', 'timeZone'] as const).some(eventFieldRequired),
    ).toBe(false);
  });

  it('lists the blank required fields in form order and leaves optional ones out', () => {
    expect(eventCheck(eventStart('start'))).toEqual({
      missing: ['Event name', 'Type', 'Starts', 'Ends'],
      others: [],
    });
  });

  it('marks the hosts only once a second row is added, and then refuses a blank one', () => {
    const two = [
      { key: 0, name: 'Adaeze Obi' },
      { key: 1, name: '' },
    ];

    expect(hostsRequired(filled.hosts)).toBe(false);
    expect(hostsRequired(two)).toBe(true);
    expect(eventCheck({ ...filled, hosts: two }).missing).toEqual(['Host 2']);
  });

  it('refuses a name over the limit though nothing is missing', () => {
    const long = { ...filled, name: 'a'.repeat(121) };

    expect(eventCheck(long)).toEqual({ missing: [], others: ['Event name'] });
    expect(eventFootLine(eventCheck(long))).toBe('1 field needs fixing, so nothing was sent.');
  });

  it('says the missing and the refused apart in one notice', () => {
    const mixed = {
      ...filled,
      name: '',
      start: { date: '2027-03-13', time: '18:00' },
      end: { date: '2027-03-13', time: '15:00' },
    };
    const check = eventCheck(mixed);

    expect(check).toEqual({ missing: ['Event name'], others: ['Ends'] });
    expect(summaryOf(check)).toEqual({
      title: '1 required field is missing',
      body: 'Event name. Also fix: Ends.',
    });
    expect(eventFootLine(check)).toBeNull();
  });

  it('has nothing to refuse once filled, with the venue empty', () => {
    expect(eventCheck({ ...filled, venueName: '', venueAddress: '', note: '' })).toEqual({
      missing: [],
      others: [],
    });
  });
});

describe('New event refusals (sc-190501)', () => {
  it('orders focus as the form shows it: about, each host row, then the rest', () => {
    const typed = {
      ...filled,
      hosts: [
        { key: 0, name: '' },
        { key: 3, name: '' },
      ],
    };

    expect(eventOrder(typed).slice(0, 5)).toEqual(['name', 'type', 'host-0', 'host-3', 'startsAt']);
    expect(eventLabelOf(typed, 'host-3')).toBe('Host 2');
  });

  it('keeps a required error until the value is there, and Starts until both its date and time are', () => {
    expect([...eventEmpty(eventStart('refused'))]).toEqual(
      expect.arrayContaining(['name', 'type', 'startsAt', 'endsAt']),
    );
    expect(eventEmpty(eventStart('oneFixed')).has('name')).toBe(false);
    const halfStart = { ...filled, start: { date: '2027-03-13', time: '' } };
    expect(eventEmpty(halfStart).has('startsAt')).toBe(true);
  });

  it('starts with only Ends missing for the check from lower down', () => {
    expect([...eventEmpty(eventStart('endsMissing'))]).toEqual(['endsAt']);
    expect(eventCheck(eventStart('endsMissing'))).toEqual({ missing: ['Ends'], others: [] });
  });

  it('asks a lone blank Host 1 for nothing, and a blank second row for a name', () => {
    expect(eventEmpty(eventStart('start')).has('host-0')).toBe(false);
    const two = {
      ...filled,
      hosts: [
        { key: 0, name: 'Adaeze Obi' },
        { key: 1, name: '' },
      ],
    };
    expect(eventEmpty(two).has('host-1')).toBe(true);
  });
});

describe('Add guest', () => {
  it('needs only Full name', () => {
    expect(guestFieldRequired('fullName')).toBe(true);
    expect(['greetAs', 'email', 'mobile'].some(guestFieldRequired)).toBe(false);
    expect(guestCheck(guestStart('refused')).missing).toEqual(['Full name']);
    expect(guestCheck({ ...guestStart('start'), companions: [''] }).missing).toEqual(['Full name']);
    expect(guestCheck(guestStart('filled'))).toEqual({ missing: [], others: [] });
  });

  it('still refuses a typed email by its shape', () => {
    const check = guestCheck({ ...guestStart('filled'), email: 'bimpe@gmail' });

    expect(check).toEqual({ missing: [], others: ['Email address'] });
    expect(guestReadLine(check)).toBe('One field needs fixing. Nothing was saved.');
  });
});

describe('Needs on Add guest', () => {
  const filledGuest = guestStart('filled');
  const otherAllergy = { ...NO_NEEDS, allergies: ['other'] as const };

  it('requires the box under a ticked Other, after Full name and before the companions', () => {
    const draft = { ...guestStart('refused'), companions: ['A'.repeat(201)] };
    const check = guestCheck(draft, otherAllergy);

    expect(check).toEqual({
      missing: ['Full name', 'Allergies › Other allergy'],
      others: ['Companion 1'],
    });
    expect(summaryOf(check)).toEqual({
      title: '2 required fields are missing',
      body: 'Full name, Allergies › Other allergy. Also fix: Companion 1.',
    });
  });

  it('names each blank Other by its group, with one mark at the end', () => {
    const needs = { ...otherAllergy, diet: ['other'] as const, access: ['other'] as const };

    expect(summaryOf(guestCheck(filledGuest, otherAllergy))?.body).toBe(
      'Allergies › Other allergy.',
    );
    expect(summaryOf(guestCheck(filledGuest, needs))?.body).toBe(
      'Allergies › Other allergy, Diet › Other, Access › Other.',
    );
  });

  it('asks for nothing once Other is unticked', () => {
    const errors = guestErrors(filledGuest, otherAllergy);

    expect(errors.otherAllergy).toEqual({ kind: 'required', line: NW.sayWhich });
    expect(afterNeeds(errors, NO_NEEDS)).toEqual({});
    expect(guestCheck(filledGuest, NO_NEEDS).missing).toEqual([]);
  });

  it('stops counting a box as missing once it is filled, even past its limit', () => {
    const errors = guestErrors(filledGuest, otherAllergy);
    const long = { ...otherAllergy, otherAllergy: 'a'.repeat(500) };

    expect(afterNeeds(errors, { ...otherAllergy, otherAllergy: ' ' })).toEqual(errors);
    expect(afterNeeds(errors, long)).toEqual({});
  });

  it('keeps an error about the words until they pass', () => {
    const long = { ...otherAllergy, otherAllergy: 'a'.repeat(500) };
    const errors = guestErrors(filledGuest, long);

    expect(errors.otherAllergy).toEqual({ kind: 'format', line: NW.otherTooLong });
    expect(afterNeeds(errors, { ...long, otherAllergy: 'a'.repeat(499) })).toEqual(errors);
    expect(afterNeeds(errors, { ...long, otherAllergy: 'Kiwi' })).toEqual({});
  });
});

describe('the summary', () => {
  it('says the exact count, singular or plural, and the labels', () => {
    expect(summaryOf({ missing: ['Full name'], others: [] })).toEqual({
      title: '1 required field is missing',
      body: 'Full name.',
    });
    expect(summaryOf({ missing: ['Event name', 'Type'], others: [] })?.title).toBe(
      '2 required fields are missing',
    );
    expect(summaryOf({ missing: [], others: ['Ends'] })).toBeNull();
  });
});

describe('the route', () => {
  it('reads the form and the state, falling back to the start', () => {
    expect(formOf('addGuest')).toBe('addGuest');
    expect(formOf('other')).toBeNull();
    expect(stateOf('refused')).toBe('refused');
    expect(stateOf('endsMissing')).toBe('endsMissing');
    expect(stateOf(undefined)).toBe('start');
  });
});

describe('the server stand-in for Mobile (sc-190501)', () => {
  it('lets a United Kingdom mobile through however it is written', () => {
    for (const mobile of [
      '07700 900123',
      '+44 7700 900123',
      '7700 900123',
      '0044 7700 900123',
      '+44 (0)7700 900123',
    ]) {
      expect(serverRefusesMobile(mobile)).toBe(false);
    }
  });

  it('refuses only the landline and what is no number at all', () => {
    expect(serverRefusesMobile(SERVER_REFUSED_MOBILE)).toBe(true);
    expect(serverRefusesMobile('+44 1632 960000')).toBe(true);
    expect(serverRefusesMobile('')).toBe(false);
  });
});

describe('the scroll of a refused save', () => {
  const summary = { contentY: 20, height: 80 };
  const field = { contentY: 120, height: 100, offset: 600, shown: 400, margin: 16 };

  it('shows the summary with the field where both fit', () => {
    expect(refusedOffset(field, summary)).toBe(4);
    expect(refusedOffset({ ...field, shown: 200 }, summary)).toBe(20);
  });

  it('shows the field alone where they do not fit, or nothing is missing', () => {
    expect(refusedOffset({ ...field, shown: 190 }, summary)).toBe(104);
    expect(refusedOffset({ ...field, contentY: 900, offset: 1200 }, summary)).toBe(884);
    expect(refusedOffset(field, null)).toBe(104);
  });

  it('holds with the field already in sight', () => {
    expect(refusedOffset({ ...field, offset: 110 }, summary)).toBeNull();
  });
});
