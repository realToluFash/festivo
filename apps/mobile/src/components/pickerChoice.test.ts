import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const marks = (source: string) => source.match(/nativeID=\{PICKER_CHOICE\}/gu)?.length ?? 0;
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';
/** The JSX element whose props hold `testID`, from its opening tag to the end of its props. */
const element = (source: string, testID: string) => {
  const at = source.indexOf(testID);
  if (at < 0) return '';
  const open = source.lastIndexOf('\n', source.lastIndexOf('<', at));
  const close = source.indexOf('>', at);
  return source.slice(open, close);
};

const routes = {
  'Organisation General': read('./ZoneLists.tsx'),
  'Organisation General’s other pickers': read('./OrganisationPicker.tsx'),
  'the French zone demo': read('../demo/zoneRow/ZoneLists.tsx'),
  'Add guest’s Group': read('./GuestGroup.tsx'),
  'New enquiry’s Country': read('./ListPicker.tsx'),
};

describe('the rows a tap puts the keys away on (sc-199003)', () => {
  it.each(Object.entries(routes))('marks each choice row on %s', (_, source) => {
    expect(marks(source)).toBeGreaterThan(0);
  });

  it('marks the zone and choice rows, and nothing else in their lists', () => {
    expect(marks(block(routes['Organisation General'], 'ZoneSearchList'))).toBe(1);
    expect(marks(routes['Organisation General'])).toBe(1);
    expect(marks(block(routes['Organisation General’s other pickers'], 'PickerList'))).toBe(1);
    expect(marks(block(routes['the French zone demo'], 'ZoneSearchList'))).toBe(1);
    expect(marks(routes['New enquiry’s Country'])).toBe(1);
    expect(element(routes['New enquiry’s Country'], 'testID={`${testID}.${item.code}`}')).toContain(
      'nativeID={PICKER_CHOICE}',
    );
  });

  it('leaves the search fields unmarked', () => {
    for (const source of Object.values(routes)) {
      expect(element(source, '.search`}')).not.toContain('PICKER_CHOICE');
    }
    expect(element(routes['Add guest’s Group'], 'testID="guest.groupPicker.field"')).not.toContain(
      'PICKER_CHOICE',
    );
  });

  it('leaves the headers and their close actions unmarked', () => {
    expect(element(routes['New enquiry’s Country'], 'testID={`${testID}.close`}')).not.toContain(
      'PICKER_CHOICE',
    );
    expect(element(routes['Add guest’s Group'], 'testID="guest.groupPicker.close"')).not.toContain(
      'PICKER_CHOICE',
    );
    expect(block(routes['Add guest’s Group'], 'GroupLayer')).not.toContain('PICKER_CHOICE');
  });

  it('marks Group’s choices only through its pick row, never the scrim or the empty space', () => {
    const group = routes['Add guest’s Group'];

    expect(marks(group)).toBe(1);
    expect(marks(block(group, 'PickRow'))).toBe(1);
  });

  it('gives no list an empty state that is marked', () => {
    for (const source of Object.values(routes)) {
      expect(source).not.toMatch(/ListEmptyComponent[^\n]*PICKER_CHOICE/u);
    }
  });
});
