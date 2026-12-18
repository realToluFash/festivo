import { describe, expect, it } from 'vitest';

import {
  emailShapeWrong,
  eventMarks,
  eventStart,
  formOf,
  guestMarks,
  guestStart,
  missingOf,
  spokenLabel,
  stateOf,
  summaryOf,
} from './requiredFieldsRules.ts';

describe('New event', () => {
  it('lists the blank required fields in form order and leaves optional ones out', () => {
    expect(missingOf(eventMarks(eventStart('start')))).toEqual([
      'Event name',
      'Type',
      'Starts',
      'Ends',
    ]);
  });

  it('marks the hosts only once a second row is added', () => {
    const one = eventMarks(eventStart('start'));
    const two = eventMarks({ ...eventStart('start'), hosts: ['Adaeze Obi', ''] });

    expect(one.find((mark) => mark.key === 'host-0')?.required).toBe(false);
    expect(two.filter((mark) => mark.key.startsWith('host-')).map((mark) => mark.required)).toEqual(
      [true, true],
    );
    expect(missingOf(two)).toContain('Host 2');
  });

  it('needs both the date and the time of a moment', () => {
    const draft = { ...eventStart('filled'), endTime: null };

    expect(missingOf(eventMarks(draft))).toEqual(['Ends']);
  });

  it('has nothing missing once filled, with the venue still empty', () => {
    expect(missingOf(eventMarks({ ...eventStart('filled'), venueName: '' }))).toEqual([]);
  });
});

describe('Add guest', () => {
  it('needs only Full name', () => {
    expect(missingOf(guestMarks(guestStart('refused')))).toEqual(['Full name']);
    expect(missingOf(guestMarks({ ...guestStart('start'), companions: [''] }))).toEqual([
      'Full name',
    ]);
    expect(missingOf(guestMarks(guestStart('filled')))).toEqual([]);
  });

  it('refuses a typed email by its shape only', () => {
    expect(emailShapeWrong('')).toBe(false);
    expect(emailShapeWrong('bimpe@gmail')).toBe(true);
    expect(emailShapeWrong('bimpe.adeyemi@gmail.com')).toBe(false);
  });
});

describe('the summary', () => {
  it('says the exact count, singular or plural, and the labels', () => {
    expect(summaryOf(['Full name'])).toEqual({
      title: '1 required field is missing',
      body: 'Full name.',
    });
    expect(summaryOf(['Event name', 'Type'])).toEqual({
      title: '2 required fields are missing',
      body: 'Event name, Type.',
    });
    expect(summaryOf([])).toBeNull();
  });

  it('says Required after a required label only', () => {
    expect(spokenLabel('Type', true)).toBe('Type, required');
    expect(spokenLabel('Greet as', false)).toBe('Greet as');
  });
});

describe('the route', () => {
  it('reads the form and the state, falling back to the start', () => {
    expect(formOf('addGuest')).toBe('addGuest');
    expect(formOf('other')).toBeNull();
    expect(stateOf('refused')).toBe('refused');
    expect(stateOf(undefined)).toBe('start');
  });
});
