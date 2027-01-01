import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { createPickerChoice, PICKER_CHOICE } from './pickerChoice.ts';

describe('a choice waiting for the keyboard to hide', () => {
  it('commits only the first choice once the native hide settles', async () => {
    const keys = Promise.withResolvers<void>();
    const hide = vi.fn(() => keys.promise);
    const commit = vi.fn();
    const choice = createPickerChoice();

    choice.choose(hide, () => commit('NG'));
    choice.choose(hide, () => commit('GB'));
    expect(hide).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();

    keys.resolve();
    await keys.promise;
    expect(commit.mock.calls).toEqual([['NG']]);
  });

  it('drops the choice on Done and allows a new one before the old hide settles', async () => {
    const oldKeys = Promise.withResolvers<void>();
    const newKeys = Promise.withResolvers<void>();
    const commit = vi.fn();
    const choice = createPickerChoice();

    choice.choose(
      () => oldKeys.promise,
      () => commit('NG'),
    );
    choice.cancel();
    choice.choose(
      () => newKeys.promise,
      () => commit('GB'),
    );

    oldKeys.resolve();
    await oldKeys.promise;
    expect(commit).not.toHaveBeenCalled();

    newKeys.resolve();
    await newKeys.promise;
    expect(commit.mock.calls).toEqual([['GB']]);
  });

  it('commits a waiting choice once when Back comes before the hide settles', async () => {
    const keys = Promise.withResolvers<void>();
    const commit = vi.fn();
    const choice = createPickerChoice();
    expect(choice.settle()).toBe(false);

    choice.choose(() => keys.promise, commit);
    expect(choice.settle()).toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);

    keys.resolve();
    await keys.promise;
    expect(commit).toHaveBeenCalledTimes(1);
    expect(choice.settle()).toBe(false);
  });
});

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
  'Add guest’s Group': read('./GuestGroup.tsx'),
  'New enquiry’s Country': read('./ListPicker.tsx'),
};

describe('the rows a tap puts the keys away on (sc-199003)', () => {
  it.each(Object.entries(routes))('marks each choice row on %s', (_, source) => {
    expect(marks(source)).toBeGreaterThan(0);
  });

  it('marks the zone and choice rows, and nothing else in their lists', () => {
    expect(marks(block(routes['Organisation General'], 'ZonePickerList'))).toBe(1);
    expect(marks(routes['Organisation General'])).toBe(1);
    expect(marks(block(routes['Organisation General’s other pickers'], 'PickerList'))).toBe(1);
    const demo = read('../demo/zoneRow/ZoneLists.tsx');
    expect(block(demo, 'ZoneSearchList')).toContain('<ZonePickerList');
    expect(marks(demo)).toBe(0);
    expect(marks(routes['New enquiry’s Country'])).toBe(1);
    expect(element(routes['New enquiry’s Country'], 'testID={`${testID}.${item.code}`}')).toContain(
      'nativeID={PICKER_CHOICE}',
    );
  });

  it('marks event time zone rows only when choosing closes the picker (qa3 #201458)', () => {
    const zones = block(routes['Organisation General'], 'ZoneChoices');
    expect(zones).toContain('nativeID={closesPicker ? PICKER_CHOICE : undefined}');
    expect(zones).toContain('closesPicker = false');
    expect(read('./NewEvent.tsx')).toMatch(/<ZoneChoices\s+closesPicker\b/u);
    const edits = read('./EventEdits.tsx');
    expect(edits).toContain('<ZoneChoices');
    expect(edits).not.toMatch(/<ZoneChoices\b(?:(?!\/>)[\s\S])*closesPicker/u);
    expect(read('./EnquiryConsultations.tsx')).not.toContain('closesPicker');
  });

  it('marks New event’s Type and Currency rows, and no list that stays open (sc-201479)', () => {
    const edits = read('./EventEdits.tsx');
    const choices = block(edits, 'Choices<Key extends string>');
    expect(choices).toContain('closesPicker = false');
    expect(choices).toContain('nativeID={closesPicker ? PICKER_CHOICE : undefined}');
    for (const name of ['TypeChoices', 'CurrencyView']) {
      expect(block(edits, name)).toContain('closesPicker = false');
      expect(block(edits, name)).toContain('closesPicker={closesPicker}');
      expect(read('./NewEvent.tsx')).toMatch(new RegExp(`<${name}\\s+closesPicker\\b`, 'u'));
    }
    expect(read('./EventPartEdits.tsx')).not.toContain('closesPicker');
  });

  it('marks Their role Done, which closes the picker after the role selection (qa3 #201458)', () => {
    const people = read('./PeopleParts.tsx');
    expect(element(people, 'testID="people.add.roles.done"')).toContain('nativeID={PICKER_CHOICE}');
    expect(block(people, 'DoneAction')).toContain('nativeID={nativeID}');
    expect(marks(people)).toBe(1);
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

describe('the mark reaches the native side (sc-199003)', () => {
  it('names the same value as the Android side reads', () => {
    const kotlin = read(
      '../../modules/escape-as-back/android/src/main/java/expo/modules/escapeasback/ChoiceTap.kt',
    );

    expect(/const val PICKER_CHOICE = "([^"]*)"/u.exec(kotlin)?.[1]).toBe(PICKER_CHOICE);
  });

  it('passes a Row’s nativeID on to its view, pressed or plain', () => {
    const row = block(read('./SummaryRows.tsx'), 'Row');
    const pressed = row.slice(row.indexOf('<TapPressable'), row.indexOf('</TapPressable>'));

    expect(row.match(/\n\s*nativeID=\{nativeID\}/gu)?.length).toBe(2);
    expect(pressed).toContain('nativeID={nativeID}');
    expect(read('./TapPressable.tsx')).toMatch(/<Pressable\s+\{\.\.\.props\}/u);
  });
});
