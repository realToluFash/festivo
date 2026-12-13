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

    expect(save.indexOf('nobodyTicked(answer, holder, ticked.size)')).toBeLessThan(
      save.indexOf('void send('),
    );
    expect(record.match(/setNobody\(false\);/g)).toHaveLength(2);
  });

  it('refuses Remove in the Chief case under Remove, with nothing saved', () => {
    expect(form).toMatch(
      /if \(editing != null && removeRefused\(editing\.guest, after\)\) \{\s*setKept\(at\);/,
    );
  });
});
