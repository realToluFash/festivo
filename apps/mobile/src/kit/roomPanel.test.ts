import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  NO_PANEL,
  type RoomPanel,
  closedPanel,
  focusAfterTurn,
  focusOnOpen,
  keysLeft,
  keysToClose,
  keysOn,
  openedPanel,
} from './roomPanel.ts';

const room = readFileSync(new URL('../components/ServiceWholeRoom.tsx', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../components/Sheet.tsx', import.meta.url), 'utf8');
const list = room.slice(room.indexOf('function List('), room.indexOf('function alertStop('));

const OPENERS = [
  { by: 'a table on Plan', key: 'Table 22', top: null, from: 'Table 22' },
  { by: 'a row in List', key: 'Table 22', top: null, from: 'Table 22' },
  { by: 'Go to table in Alerts', key: 'Table 22', top: 'request-1', from: 'go.alert-1' },
] as const;
const SHAPES = [
  { upright: true, turn: 'on its side' },
  { upright: false, turn: 'upright' },
] as const;

/** Close, the dimmed page, Back and Escape all call `closePanel`, as the source test below shows, so one close stands for the four. */
const close = (panel: RoomPanel, upright: boolean) => closedPanel(panel, upright);

describe('a table’s panel closed before a turn stays closed after it (sc-157591)', () => {
  for (const opener of OPENERS)
    for (const { upright, turn } of SHAPES)
      it(`opened from ${opener.by}, closed ${upright ? 'upright' : 'on its side'}, then turned ${turn}: no panel, focus where the close put it`, () => {
        const opened = openedPanel(opener.key, opener.top, opener.from);
        const closed = close(opened, upright);
        const back = upright ? opener.from : opener.key;

        expect(closed.open).toBeNull();
        expect(focusAfterTurn(closed)).toBe(back);
        expect(focusAfterTurn(closed)).not.toBe('panel');
      });

  it('keeps nothing chosen once closed, so a second close or a turn opens nothing', () => {
    const closed = close(openedPanel('Table 22', null, 'Table 22'), true);

    expect(close(closed, false)).toEqual(closed);
    expect(close(closed, true).open).toBeNull();
  });

  it('keeps the keys on a stop Tab reached after the close, rather than where the close put them', () => {
    const closed = close(openedPanel('Table 22', null, 'Table 22'), true);

    expect(focusAfterTurn(keysOn(closed, 'Table 3'))).toBe('Table 3');
    expect(keysOn(closed, 'Table 22')).toBe(closed);
  });

  it('lets go of the keys once they leave for a stop the room does not hear, such as the List tab', () => {
    const closed = close(openedPanel('Table 22', null, 'Table 22'), false);

    expect(focusAfterTurn(keysLeft(closed, 'Table 22'))).toBeNull();
    expect(keysLeft(closed, 'Table 3')).toBe(closed);
    expect(keysLeft(keysOn(keysLeft(closed, 'Table 22'), 'Table 3'), 'Table 22').keys).toBe(
      'Table 3',
    );
  });

  it('keeps the open panel’s opener when focus leaves it for the panel', () => {
    const opened = openedPanel('Table 22', null, 'go.alert-1');

    expect(keysLeft(opened, 'go.alert-1')).toBe(opened);
  });

  it('has nowhere to put the keys before anything was opened or focused', () => {
    expect(focusAfterTurn(NO_PANEL)).toBeNull();
  });
});

describe('a panel open at the turn still goes with it (sc-114849)', () => {
  for (const opener of OPENERS)
    it(`opened from ${opener.by}: the panel stays, focus in it`, () => {
      const opened = openedPanel(opener.key, opener.top, opener.from);

      expect(opened.open).toEqual({ key: opener.key, top: opener.top });
      expect(focusAfterTurn(opened)).toBe('panel');
    });

  it('leaves the open panel’s opener alone while the panel takes focus', () => {
    const opened = openedPanel('Table 22', null, 'go.alert-1');

    expect(keysOn(opened, 'Table 3')).toBe(opened);
  });

  it('opens a table again after a turn, as before', () => {
    const closed = close(openedPanel('Table 22', null, 'Table 22'), false);

    expect(openedPanel('Table 22', null, 'Table 22').open).toEqual({ key: 'Table 22', top: null });
    expect(closed.open).toBeNull();
  });
});

describe('the room holds the panel in one place (sc-157591)', () => {
  it('keeps the open table only in the panel state, opened and closed through it', () => {
    expect(room).toMatch(/const \[tablePanel, setPanel\] = useState<RoomPanel>\(NO_PANEL\);/u);
    expect(room).toMatch(/setPanel\(openedPanel\(key, top, from\)\);/u);
    expect(room).toMatch(
      /const closed = closedPanel\(tablePanel, column\);\s*setPanel\(closed\);/u,
    );
    expect(room).not.toMatch(/openedBy|setOpen\(/u);
  });

  it('closes the card through `closePanel` for Close, the dimmed page, Back and Escape', () => {
    expect(room).toMatch(/onClose=\{closePanel\}\s*scrimLabel=\{t\('service\.room\.close'\)\}/u);
    expect(room).toMatch(/onClose=\{closePanel\}\s*onTake=/u);
    expect(sheet).toMatch(/onRequestClose=\{back\}/u);
    expect(sheet).toMatch(/onPress=\{close\}/u);
    expect(sheet).toMatch(/<EscapeAsBack \/>/u);
  });

  it('puts the keys back on their stop once a turn has drawn the room anew', () => {
    expect(room).toMatch(/const to = focusAfterTurn\(kept\.current\);/u);
    expect(room).toMatch(
      /else if \(to != null\) moveKeysBack\(tiles\.current\.get\(to\) \?\? null\);/u,
    );
    expect(room).toMatch(/if \(openKey == null && !turned\) return;/u);
  });

  it('puts the keys on the Close of a panel that went with a turn, and TalkBack on its heading', () => {
    expect(room).toMatch(/if \(to === 'panel'\) focusPanel\(true\);/u);
  });

  it('gives the keys back to what opened a card closed after a turn, through the sheet', () => {
    expect(room).toMatch(/opener=\{cardBack\}\s*keysBack\s/u);
    expect(sheet).toMatch(/useFocusBack\(open, opener, keysBack\);/u);
    expect(sheet).toMatch(/const back = keysBack \? moveKeysBack : moveFocusBack;/u);
  });

  it('lets go of the keys after a blur unless a turn dropped them, which it puts back', () => {
    expect(room).toMatch(/if \(turned\) turnedAt\.current = Date\.now\(\);/u);
    expect(room).toMatch(
      /if \(turnedAt\.current <= at - SETTLED_MS\) setPanel\(\(now\) => keysLeft\(now, key\)\);/u,
    );
    expect(room).toMatch(
      /function tileFocused\(key: string\): void \{\s*clearTimeout\(keysGoing\.current \?\? undefined\);/u,
    );
  });

  it('hears focus on List’s rows as on Plan’s tables and Alerts’ buttons', () => {
    expect(list).toMatch(/onFocus=\{\(\) => onFocus\(table\.key\)\}/u);
    expect(room).not.toMatch(/onFocus=\{keysAt\}/u);
    expect(room.match(/onFocus=\{tileFocused\}/gu)).toHaveLength(3);
    expect(room).toMatch(/gate\(PLAN_END, planEndOpen\(drawnStops\(\), key\)\);\s*keysAt\(key\);/u);
  });
});

describe('Go to table on its side puts the keys on the docked panel’s Close (sc-164578)', () => {
  const effect = room.slice(
    room.indexOf('const to = focusTo.current;'),
    room.indexOf('kept.current = tablePanel;'),
  );

  it('moves the keys to Close only for Go to table on its side, and TalkBack to the heading for every opening', () => {
    expect(focusOnOpen(true, false)).toBe('panelKeys');
    expect(focusOnOpen(true, true)).toBe('panel');
    expect(focusOnOpen(false, false)).toBe('panel');
    expect(effect).toMatch(/const keys = to === 'panelKeys';/u);
    expect(effect).not.toMatch(/moveKeysBack\(tiles\.current\.get\(PANEL_CLOSE\)/u);
  });

  it('opens the panel from Alerts’ Go to table with the keys for Close, beside Plan or List alike', () => {
    expect(room).toMatch(
      /onGo=\{\(alert\) =>\s*openPanel\(\s*alert\.table,\s*alert\.kind === 'request' \? alert\.request : null,\s*focusOnOpen\(true, column\),/u,
    );
    expect(room).toMatch(/\{openTable == null && read\.manage && alertsCard\}/u);
    expect(room).not.toMatch(/onGo=\{[^}]*\bview\b/u);
  });

  it('leaves the keys on a table, or a row in List, that docks its panel on its side', () => {
    expect(room.match(/onOpen=\{\(key\) => openPanel\(key\)\}/gu)).toHaveLength(2);
    expect(room).toMatch(/focus: OpenedFocus = 'panel',/u);
  });

  it('waits for a docked panel to be drawn before TalkBack goes to its heading, as TalkBack drops a move to a view not yet in its tree, but moves the keys at once', () => {
    expect(effect).toMatch(
      /if \(column\) \{\s*focusPanel\(keys\);\s*return;\s*\}\s*keysToPanel\(keys\);[\s\S]*?panelFocus\.current = setTimeout\(\(\) => moveScreenReaderFocus\(heading\.current\), SETTLED_MS\);/u,
    );
  });

  it('leaves TalkBack on the heading: with a screen reader on, neither opening nor a turn moves the keys to Close', () => {
    expect(keysToClose(true)).toBe(false);
    expect(keysToClose(false)).toBe(true);
    expect(keysToClose(null)).toBe(true);
    expect(room).toMatch(
      /function keysToPanel\(keys: boolean\): void \{\s*if \(keys && keysToClose\(screenReaderNow\(\)\)\) moveKeys\(tiles\.current\.get\(PANEL_CLOSE\) \?\? null\);/u,
    );
    expect(room.match(/moveKeys\(tiles\.current\.get\(PANEL_CLOSE\)/gu)).toHaveLength(1);
  });

  it('closes a panel docked from Go to table to its table, as one docked from the table', () => {
    const opened = openedPanel('Table 22', 'request-1', 'go.alert-1');

    expect(closedPanel(opened, false).keys).toBe('Table 22');
    expect(focusAfterTurn(opened)).toBe('panel');
  });
});
