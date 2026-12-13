import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const add = readFileSync(join('src', 'components', 'AccountAdd.tsx'), 'utf8');
const addEntry = add.slice(add.indexOf('<PhoneEntry'));
const phoneEntry = addEntry.slice(0, addEntry.indexOf('/>'));

describe('A new number survives a live text-size change (sc-78438)', () => {
  it('hands the number typed so far to PhoneEntry', () => {
    expect(phoneEntry).toContain('number={typed}');
  });
});

describe('Add a phone number opens on Mobile number to add (sc-91027)', () => {
  it('has PhoneEntry focus the number once the screen has settled', () => {
    expect(phoneEntry).toContain('opensFocused');
  });
});

describe('Add reads Adding… while its request is out (sc-149967)', () => {
  const nav = readFileSync(join('src', 'components', 'FocusNav.tsx'), 'utf8');

  it('hands the header its busy words', () => {
    expect(add).toMatch(/busy: sending,\s*busyLabel: t\('contacts\.adding'\),\s*pressed,/u);
  });

  it('shows and names the verb by them while busy, and reads them out once', () => {
    expect(nav).toContain('verb?.busy === true ? (verb.busyLabel ?? verb.label) : verb?.label');
    expect(nav).toContain('useSendingWords(verb?.busy === true ? verb.busyLabel : undefined, {');
    expect(nav).toContain('accessibilityLabel={verbLabel}');
  });

  it('with the words in all four catalogues, ending in one ellipsis character', () => {
    for (const locale of ['en', 'es', 'fr', 'pt']) {
      const { contacts } = JSON.parse(
        readFileSync(join('src', 'i18n', 'locales', `${locale}.json`), 'utf8'),
      ) as { contacts: Record<string, string> };
      expect(contacts.adding).toMatch(/^[^…]*[^.…]…$/u);
    }
  });
});

describe('Adding… heard once with TalkBack (sc-162335)', () => {
  const nav = readFileSync(join('src', 'components', 'FocusNav.tsx'), 'utf8');

  it('leaves the words to TalkBack after a press on Add, and reads them after the keys’ Done', () => {
    expect(add).toContain('onPress: () => void add(true),');
    expect(add).toContain('onSubmitEditing={() => void add(false)}');
    expect(add).toContain('onSubmit={() => void add(false)}');
    expect(nav).toContain('pressedInPlace: verb?.pressed === true,');
  });
});
