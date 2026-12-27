import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const details = read('GuestDetails.tsx');
const record = read('GuestRecord.tsx');
const form = read('GuestForm.tsx');

describe('a household on the app’s host screens (sc-164526)', () => {
  it('shows Answered as a household under the reply, then Household before Details', () => {
    expect(details).toMatch(
      /title=\{t\('guestList\.answeredAsHousehold'\)\}\s*lead=\{<LineIcon name="house" \/>\}/,
    );
    expect(details.indexOf('<HouseholdBlock guest={guest} />')).toBeLessThan(
      details.indexOf("title={t('guestList.details')}"),
    );
  });

  it('lists a household’s companions under Household and not again under Details', () => {
    expect(details).toContain('...(household ? [] : guest.companions).map(');
  });

  it('sends the named guest’s toggle only with Coming on a household', () => {
    expect(record).toContain("...(household && chosen === 'coming' ? { coming: holder } : {}),");
  });

  it('refuses Coming with nobody ticked before anything is sent, and clears on the next press', () => {
    const save = record.slice(
      record.indexOf('function save()'),
      record.indexOf('return (\n    <FocusedScreen'),
    );

    expect(save.indexOf('nobodyTicked(answer, ticked.size + (holder ? 1 : 0))')).toBeLessThan(
      save.indexOf('void send('),
    );
    expect(record.match(/setNobody\(false\);/g)).toHaveLength(3);
  });

  it('reads the refusal out, from Save and from the API’s 422 alike', () => {
    expect(record).toMatch(
      /function tickWho\(\) \{\s*setNobody\(true\);\s*readOut\(t\('guestList\.householdTickWho'\), \{ interrupts: true \}\);/,
    );
    expect(record.match(/tickWho\(\);/g)).toHaveLength(2);
    expect(record).not.toContain('setNobody(true);\n      return;');
  });

  it('refuses Remove in the Chief case under Remove, with nothing saved', () => {
    expect(form).toMatch(
      /stored != null &&\s*householdRefused\(stored, \{ household: true, companions: after \}\)\s*\) \{\s*setKept\(at\);/,
    );
  });

  it('judges Remove against their record after Use theirs', () => {
    expect(form).toMatch(
      /setValues\(valuesOf\(theirs, startCountry\)\);\s*setStored\(theirs\);\s*setKept\(null\);/,
    );
  });

  it('sends the group judged against their record after Use theirs', () => {
    expect(form).toContain('editOf(values, allowDuplicate, stored?.group ?? null)');
  });

  it('lets the refusal under Remove go on any change to the form', () => {
    const set = form.slice(form.indexOf('function set(next: Partial<Values>)'));

    expect(set.slice(0, set.indexOf('\n  }\n'))).toContain('setKept(null);');
  });
});
