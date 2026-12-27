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
    expect(add).toMatch(/busy: sending,\s*busyLabel: t\('contacts\.adding'\),/u);
  });

  it('shows and names the verb by them while busy, and reads them out once', () => {
    expect(nav).toContain('verb?.busy === true ? (verb.busyLabel ?? verb.label) : verb?.label');
    expect(nav).toContain('useSendingWords(verb?.busy === true ? verb.busyLabel : undefined);');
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
  it('reads the words out after a press on Add as after the keys’ Done', () => {
    expect(add).toContain('onPress: (sendingSaid) => void add(sendingSaid),');
    expect(add).toContain(
      "onSubmitEditing={() => void add(() => onceSendingSaid(t('contacts.adding')))}",
    );
    expect(add).toContain("onSubmit={() => void add(() => onceSendingSaid(t('contacts.adding')))}");
  });
});

describe('Add a phone number refused for a number no code can reach (sc-201615)', () => {
  const page = readFileSync(join('src', 'components', 'AccountPage.tsx'), 'utf8');

  it('puts the refusal in the help line’s place', () => {
    expect(phoneEntry).toContain("help={error?.closed === true ? '' : t(keys.help)}");
  });

  it('sends the id of the number the new one replaces, and only for a number being edited', () => {
    expect(page).toContain('api.addPhoneNumber(country, typed, draft?.replaces ?? undefined)');
    expect(page).toContain("draft={kind === 'phone' ? draft : null}");
    expect(page).toMatch(/onAdd=\{\(\) => \{\s*setDraft\(null\);/u);
  });

  it('asks before discarding an edited number only once it has changed', () => {
    expect(add).toContain('typed !== heldNumber || country !== heldCountry');
  });
});
