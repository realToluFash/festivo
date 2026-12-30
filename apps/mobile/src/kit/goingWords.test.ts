import type { RoomAlertRead } from '@soirely/domain';
import { init, t } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import { alertWords } from './goingWords.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const allergy = (name: string | null): RoomAlertRead => ({
  kind: 'allergy',
  id: 'allergy:p1',
  table: 'table:9',
  plate: 'p1',
  guest: {
    id: 'g1',
    name,
    seat: '3',
    flags: { allergens: ['peanuts'], allergenOther: null, diet: [], dietOther: null },
  },
  since: '2026-12-14T12:00:00Z',
});

describe('an allergy concern’s line', () => {
  it('names the guest beside the table', () => {
    expect(alertWords(t, allergy('Adaora Eze'), () => 'Table 9').line).toBe('Table 9 · Adaora Eze');
  });

  it('names an unnamed guest by their seat', () => {
    expect(alertWords(t, allergy(null), () => 'Table 9').line).toBe('Table 9 · Seat 3');
  });
});

describe('a paused tray’s alert', () => {
  const paused = (waiter: string | null): RoomAlertRead => ({
    kind: 'paused',
    id: 'paused:t9',
    table: 'table:9',
    tray: 't9',
    waiter: waiter === null ? null : { id: 'u1', name: waiter },
    pausedBy: { id: 'lead', name: 'Ifeoma Nduka' },
    since: '2026-12-14T12:00:00Z',
  });

  it('names the waiter whose tray it is', () => {
    expect(alertWords(t, paused('Kunle Ajayi'), () => 'Table 9').title).toBe(
      'Kunle Ajayi’s tray is paused',
    );
  });

  it('names nobody once the waiter is erased, and keeps the table and who paused it', () => {
    expect(alertWords(t, paused(null), () => 'Table 9')).toEqual({
      title: 'The tray is paused',
      line: 'Table 9 · paused by Ifeoma Nduka',
    });
  });
});
