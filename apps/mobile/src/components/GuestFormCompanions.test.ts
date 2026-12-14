import { readFileSync } from 'node:fs';

import { companionFieldWords } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

function words(names: readonly string[], host = 'Ngozi Eze') {
  return names.map((_, at) => {
    const label = i18n.t('guestList.companionName', { nth: at + 1, total: names.length });

    return companionFieldWords(i18n.t, host, names, at, label);
  });
}

const first = {
  placeholder: 'Guest of Ngozi Eze',
  removeLabel: 'Remove Ngozi Eze’s guest',
  shown: 'Guest of Ngozi Eze',
};
const second = {
  placeholder: 'Guest of Ngozi Eze · 2',
  removeLabel: 'Remove Ngozi Eze’s guest · 2',
  shown: 'Guest of Ngozi Eze · 2',
};
const obi = { placeholder: 'Obi Eze', removeLabel: 'Remove Obi Eze', shown: 'Obi Eze' };
const ada = { placeholder: 'Ada Eze', removeLabel: 'Remove Ada Eze', shown: 'Ada Eze' };

it('counts blank fields around named ones, including a single blank in the third position', () => {
  expect(words([' ', 'Ada Eze', ''])).toEqual([first, ada, second]);
  expect(words(['Obi Eze', 'Ada Eze', ''])).toEqual([obi, ada, first]);
});

it('updates the second placeholder and Remove label when the first blank place gets a name', () => {
  const names = ['', ''];
  expect(words(names)).toEqual([first, second]);
  names[0] = 'Obi Eze';
  expect(words(names)).toEqual([obi, first]);
  names[0] = '';
  expect(words(names)).toEqual([first, second]);
});

it('uses field labels for both Remove actions when the holder name is cleared in Edit', () => {
  const names = ['Obi Eze', ''];
  expect(words(names)).toEqual([obi, first]);
  expect(words(names, ' ')).toEqual([
    { placeholder: '', removeLabel: 'Remove Companion’s full name, 1 of 2', shown: 'Obi Eze' },
    {
      placeholder: '',
      removeLabel: 'Remove Companion’s full name, 2 of 2',
      shown: 'Companion’s full name, 2 of 2',
    },
  ]);
  expect(words(names, 'Ngozi Eze')).toEqual([obi, first]);
});

it('passes each companion’s Remove label to its TextAction', () => {
  const form = readFileSync(new URL('./GuestForm.tsx', import.meta.url), 'utf8');
  const removeAction = form
    .split('<TextAction')
    .slice(1)
    .map((action) => action.split('/>')[0])
    .find((action) => action?.includes('testID={`guest.form.companion.${at}.remove`}'));

  expect(removeAction).toContain('accessibilityLabel={removeLabel}');
});
