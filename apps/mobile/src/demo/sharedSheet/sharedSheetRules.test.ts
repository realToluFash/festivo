import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { TYPE_WORDS, currencyRows } from '../events/EventsSample.ts';
import { W } from '../events/EventsWords.ts';
import { fullGroups } from '../guests/GuestNeeds.ts';
import { ZONE_LISTS, pickerRows } from '../zoneRow/zoneRows.ts';
import { SHARED_SHEET_BOARDS } from './SharedSheetBoards.ts';
import {
  ABSENT_CURRENCY,
  DRAFT,
  FAR_DOWN,
  PICKERS,
  STATES,
  boxesOf,
  chosenAt,
  docksRight,
  openingOf,
  pickerOf,
  scrollToChosen,
  searchHeight,
  sheetCap,
  sheetFocus,
  stateOf,
} from './sharedSheetRules.ts';

/** iOS's largest text. */
const LARGEST = 3.571;

describe('shared sheet demo (sc-190499)', () => {
  it('opens each state its board links to, and the first for anything else', () => {
    for (const state of STATES) expect(stateOf(state)).toBe(state);
    expect(stateOf('nonsense')).toBe('below');
    expect(stateOf(undefined)).toBe('below');
    expect(pickerOf('group')).toBe('group');
    expect(pickerOf('other')).toBeNull();
  });

  it('links every state from the demo list, each to a state the route knows', () => {
    const linked = SHARED_SHEET_BOARDS.map((board) => {
      const query = new URLSearchParams(board.href.split('?')[1]);
      return { state: query.get('state') ?? '', picker: query.get('picker') };
    });
    for (const state of STATES) expect(linked.map((one) => one.state)).toContain(state);
    for (const one of linked) {
      expect(stateOf(one.state)).toBe(one.state);
      if (one.picker != null) expect(pickerOf(one.picker)).toBe(one.picker);
    }
    for (const picker of PICKERS) {
      expect(linked).toContainEqual({ state: 'below', picker });
    }
  });

  it('opens at the current choice, and at the top with nothing selected when it is unset or absent', () => {
    expect(chosenAt(['a', 'b', 'c'], 'c')).toBe(2);
    expect(chosenAt(['a', 'b', 'c'], null)).toBeNull();
    expect(chosenAt(['a', 'b', 'c'], 'z')).toBeNull();
  });

  it('holds each below-the-fold choice in its list, well past the first screenful', () => {
    const screenful = 10;
    const lists = {
      type: Object.keys(TYPE_WORDS),
      zone: pickerRows(ZONE_LISTS.en, FAR_DOWN.zone, '', 'en').map((row) => row.id),
      currency: currencyRows('').map((one) => one.code),
      group: ['none', ...fullGroups().map((one) => one.id)],
    };
    for (const picker of PICKERS) {
      expect(chosenAt<string>(lists[picker], FAR_DOWN[picker]), picker).toBeGreaterThan(screenful);
    }
  });

  it('takes the product’s words for the search boxes', () => {
    expect(W.searchTypes).toBe(en.eventForm.searchType);
  });

  it('keeps the form value when the choice is absent, rather than taking the first row', () => {
    expect(openingOf('absent', null).values.currency).toBe(ABSENT_CURRENCY);
    expect(openingOf('none', null).values.currency).toBe('');
    expect(openingOf('below', 'zone').values.zone).toBe(FAR_DOWN.zone);
  });

  it('scrolls only as far as it takes to show the chosen row whole under the head', () => {
    const list = { rowHeight: 52, viewport: 500, content: 1500, gap: 8 };
    expect(scrollToChosen({ ...list, rowTop: 100 })).toBe(0);
    expect(scrollToChosen({ ...list, rowTop: 448 })).toBe(0);
    expect(scrollToChosen({ ...list, rowTop: 449 })).toBe(441);
    expect(scrollToChosen({ ...list, rowTop: 800 })).toBe(792);
    expect(scrollToChosen({ ...list, rowTop: 1448 })).toBe(1000);
  });

  it('shows the chosen row whole in the shorter list the keys leave', () => {
    const list = { rowTop: 608, rowHeight: 52, content: 762, gap: 8 };
    for (const viewport of [700, 400, 200, 96]) {
      const y = scrollToChosen({ ...list, viewport });
      expect(y, `${viewport}`).toBeLessThanOrEqual(list.rowTop);
      expect(y + viewport, `${viewport}`).toBeGreaterThanOrEqual(list.rowTop + list.rowHeight);
    }
  });

  it('grows the search box with its words, and keeps 48 at the default size', () => {
    expect(searchHeight(1)).toBe(48);
    expect(searchHeight(1.5)).toBeGreaterThanOrEqual(16 * 1.5 * 1.22);
    expect(searchHeight(LARGEST)).toBe(58);
  });

  it('draws nothing in the sheet larger than its title at the accessibility sizes, and caps nothing below them', () => {
    expect(sheetCap(1)).toBeNull();
    expect(sheetCap(1.5)).toBeNull();
    expect(sheetCap(1.786)).toBe(31);
    expect(sheetCap(LARGEST)).toBe(37);
  });

  it('gives the caret to the designated box, else the first enabled one, else nobody', () => {
    expect(
      sheetFocus([
        { key: 'first', enabled: true, designated: false },
        { key: 'chosen', enabled: true, designated: true },
      ]),
    ).toBe('chosen');
    expect(
      sheetFocus([
        { key: 'off', enabled: false, designated: true },
        { key: 'next', enabled: true, designated: false },
      ]),
    ).toBe('next');
    expect(sheetFocus([{ key: 'off', enabled: false, designated: false }])).toBeNull();
    expect(sheetFocus(boxesOf('zone'))).toBeNull();
    expect(sheetFocus(boxesOf('group'))).toBe('chooseOrType');
    expect(sheetFocus(boxesOf('currency'))).toBe('search');
    expect(sheetFocus(boxesOf('type'))).toBe('search');
  });

  it('starts the keyboard states with a form field holding a draft', () => {
    expect(openingOf('keysNoBox', null)).toMatchObject({ focused: 'name', open: null });
    expect(openingOf('keysType', null)).toMatchObject({ focused: 'name', open: null });
    expect(openingOf('keysType', null).values.type).toBe(FAR_DOWN.type);
    expect(openingOf('keysCurrency', null)).toMatchObject({ focused: 'name', open: null });
    expect(openingOf('keysCurrency', null).values.currency).toBe(FAR_DOWN.currency);
    expect(openingOf('keysDown', 'currency')).toMatchObject({ focused: null, open: 'currency' });
    expect(openingOf('keysDown', 'zone')).toMatchObject({ focused: null, open: 'type' });
    expect(openingOf('keysDown', null)).toMatchObject({ focused: null, open: 'type' });
    expect(openingOf('keysBox', null)).toMatchObject({ focused: 'guest', open: null });
    expect(DRAFT.name).not.toBe('');
  });

  it('docks only Group at the right, and only on an iPad held sideways', () => {
    expect(docksRight('group', 'landscape')).toBe(true);
    expect(docksRight('group', 'portrait')).toBe(false);
    expect(docksRight('group', 'phone')).toBe(false);
    for (const picker of ['type', 'zone', 'currency'] as const) {
      expect(docksRight(picker, 'landscape')).toBe(false);
    }
  });
});
