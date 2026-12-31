import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';

import { speechIn } from '../replyBy/replyByWords.ts';
import { DATE_PICKER_BOARDS } from './DatePickerBoards.ts';
import { STATE_KEYS, startOf, stateKeyOf } from './datePickerStates.ts';

it('opens as the card does, for a state nobody drew', () => {
  expect([stateKeyOf('zzz'), stateKeyOf(undefined), stateKeyOf('sunday')]).toEqual([
    'opens',
    'opens',
    'sunday',
  ]);
});

it('has every state in every language on the list of boards, at the route it names', () => {
  expect(DATE_PICKER_BOARDS).toHaveLength(4 * STATE_KEYS.length);
  expect(new Set(DATE_PICKER_BOARDS.map(({ title }) => title)).size).toBe(4 * STATE_KEYS.length);
  expect(DATE_PICKER_BOARDS[0]?.href).toBe('/demo/date-picker?state=opens');
  expect(DATE_PICKER_BOARDS.at(-1)?.href).toBe(
    '/demo/date-picker?state=event-date-longest-day&words=pt',
  );
  expect(existsSync(new URL('../../../app/demo/date-picker.tsx', import.meta.url))).toBe(true);
});

it('has the title that does not fit in the link’s language', () => {
  expect(startOf('event-date-long-title').begins(speechIn('fr'))).toEqual({
    title: 'Heures dans le fuseau Buenos Aires',
  });
});

it('opens on Johannesburg’s time for the city wider than its line', () => {
  const { form, draft } = startOf('event-date-long-city');
  expect([form, draft?.zone]).toEqual(['newEvent', 'Africa/Johannesburg']);
});
