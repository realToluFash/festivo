import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  NO_PANEL,
  STRAY_MS,
  type RoomPanel,
  closedPanel,
  focusAfterTurn,
  focusDockedAlertPanel,
  focusOnOpen,
  keysAfterPress,
  keysLeft,
  keysOn,
  movePanelKeys,
  movePanelKeysOnOpen,
  openedPanel,
  panelHadKeysAtTurn,
  pressSettles,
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

describe('keyboard focus in the panel before a turn (sc-157591)', () => {
  const turnedAt = 1000;
  const recentBlur = { at: turnedAt - STRAY_MS + 1 };

  it('keeps the keys when a panel stop is still focused', () => {
    expect(panelHadKeysAtTurn('Close', null, null, turnedAt)).toBe(true);
  });

  it('keeps the keys when the old window blurred the panel just before the turn', () => {
    expect(panelHadKeysAtTurn(null, null, recentBlur, turnedAt)).toBe(true);
  });

  it('leaves the keys outside the panel when the page has focus or the panel did not just blur', () => {
    expect(panelHadKeysAtTurn(null, 'Table 3', recentBlur, turnedAt)).toBe(false);
    expect(panelHadKeysAtTurn(null, null, { at: turnedAt - STRAY_MS }, turnedAt)).toBe(false);
    expect(panelHadKeysAtTurn(null, null, null, turnedAt)).toBe(false);
  });
});

describe('the room holds the panel in one place (sc-157591)', () => {
  it('keeps the open table only in the panel state, opened and closed through it', () => {
    expect(room).toMatch(/const \[tablePanel, setPanel\] = useState<RoomPanel>\(NO_PANEL\);/u);
    expect(room).toMatch(/const next = openedPanel\(key, top, from\);[\s\S]*?setPanel\(next\);/u);
    expect(room).toMatch(
      /const closed = closedPanel\(tablePanel, column\);\s*setPanel\(closed\);/u,
    );
    expect(room).not.toMatch(/openedBy|setOpen\(/u);
  });

  it('closes the card through `closePanel` for Close, the dimmed page, Back and Escape', () => {
    expect(room).toMatch(/onClose=\{closePanel\}\s*scrimLabel=\{t\('service\.room\.close'\)\}/u);
    expect(room).toMatch(/onClose=\{closePanel\}\s*onTake=/u);
    expect(sheet).toMatch(/onRequestClose=\{back\}/u);
    expect(sheet).toMatch(/onPress=\{scrimTap\}/u);
    expect(sheet).toMatch(/if \(scrimKeysFirst && [^\n]*putKeysAway\(\);\s*else close\(\);/u);
    expect(sheet).toMatch(/<EscapeAsBack \/>/u);
  });

  it('puts the keys back on their stop once a turn has drawn the room anew', () => {
    expect(room).toMatch(/const to = focusAfterTurn\(kept\.current\);/u);
    expect(room).toMatch(
      /else if \(to != null\) moveKeysBack\(tiles\.current\.get\(to\) \?\? null\);/u,
    );
    expect(room).toMatch(/if \(!turned\) return;/u);
  });

  it('puts the keys on the Close of a panel that went with a turn, and TalkBack on its heading', () => {
    expect(room).toMatch(
      /const panelHadKeys = panelHadKeysAtTurn\(\s*focusedPanelStop\.current,\s*focusedStop\.current,\s*panelLeft\.current,\s*turnedAt\.current,?\s*\);/u,
    );
    expect(room).toMatch(
      /const keys = movePanelKeys\(screenReaderNow\(\), panelHadKeys\);[\s\S]*?if \(to === 'panel'\) focusPanel\(keys, true\);/u,
    );
    expect(movePanelKeys(true, true)).toBe(true);
    expect(movePanelKeys(true, false)).toBe(false);
    expect(movePanelKeys(false, false)).toBe(true);
  });

  it('gives the keys back to what opened a card closed after a turn, through the sheet', () => {
    expect(room).toMatch(/opener=\{cardBack\}\s*keysBack\s/u);
    expect(sheet).toMatch(/useFocusBack\(open, opener, keysBack\);/u);
    expect(sheet).toMatch(/const back = keysBack \? moveKeysBack : moveFocusBack;/u);
  });

  it('lets go of the keys after a blur unless a turn dropped them, which it puts back', () => {
    expect(room).toMatch(/if \(turned\) \{\s*turnedAt\.current = Date\.now\(\);/u);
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

  it('moves the keys to Close when an opening covers the opener and calls for keyboard focus', () => {
    expect(focusOnOpen(true, false)).toBe('panel');
    expect(focusOnOpen(true, true)).toBe('panelKeys');
    expect(focusOnOpen(false, true)).toBe('panel');
    expect(effect).toMatch(/const keys = to === 'panelKeys';/u);
    expect(effect).toMatch(/setTimeout\(\(\) => focusPanel\(keys, true\), SETTLED_MS\)/u);
    expect(effect).toMatch(/else focusPanel\(keys\);/u);
  });

  it('opens the panel from Alerts’ Go to table with the keys for Close, beside Plan or List alike', () => {
    expect(room).toMatch(
      /\{view === 'plan' \? plan : list\}[\s\S]*?\{\(openTable == null \|\| keepAlerts\) && read\.manage && alertsCard\}/u,
    );
    expect(room).toContain('onGo={(alert) => void openFromAlert(alert)}');
    expect(room).not.toMatch(/onGo=\{[^}]*\bview\b/u);
    expect(room).toContain('openPanel(alert.table, top, from, true)');
  });

  it('arms the same Android handoff before docking from Plan or List and finishes it with the panel order', () => {
    const opener = room.slice(
      room.indexOf('async function openFromAlert('),
      room.indexOf('function closePanel('),
    );
    expect(opener).toMatch(
      /!column\s*&&\s*Platform\.OS === 'android'\s*&&\s*screenReaderNow\(\) !== true[\s\S]*?await native\.claimDockedPanelFocus\(opener\)[\s\S]*?setPanel\(openedPanel\(/u,
    );
    expect(room).toMatch(
      /useFocusChain\(\[stops, intoPlan\(pageTop, stops\), panelRun\], stopNode\);[\s\S]*?panelButtons == null[\s\S]*?panelRun\.slice\(1, panelRun\.indexOf\(PANEL_END\) \+ 1\)[\s\S]*?finishDockedPanelFocus\?\.\(pending\.opener, tags\)/u,
    );
    expect(room).toContain('dockedPanelOpener={!column}');
    expect(room).toMatch(
      /<GoButtonGroup[\s\S]*?dockedPanelOpener: true[\s\S]*?onPress=\{\(\) => onGo\(alert\)\}/u,
    );
  });

  it('leaves the keys on a table, or a row in List, that docks its panel on its side', () => {
    expect(room.match(/onOpen=\{\(key\) => openPanel\(key\)\}/gu)).toHaveLength(2);
    expect(room).toMatch(/byAlert = false,/u);
    expect(room).toContain(
      'focusTo.current = holdAlert ? null : focusOnOpen(keys, column || byAlert);',
    );
  });

  it('keeps a touch-only TalkBack opening on the heading upright and on its side', () => {
    const opener = 'go.alert-1';
    expect(focusOnOpen(movePanelKeysOnOpen(true, null, opener, []), true)).toBe('panel');
    expect(movePanelKeysOnOpen(true, null, opener, [opener])).toBe(false);
    expect(movePanelKeysOnOpen(true, 'Table 1', opener, [opener])).toBe(false);
    expect(focusOnOpen(movePanelKeysOnOpen(true, opener, opener, []), true)).toBe('panelKeys');
  });

  it('releases the pending Tab handoff when docking is abandoned', () => {
    expect(room).toMatch(
      /const cancelDockedFocus = useCallback\(\(\) => \{\s*const pending = dockedFocus\.current;\s*if \(pending == null\) return;\s*dockedFocus\.current = null;[\s\S]*?cancelDockedPanelFocus\?\.\(pending\.opener\)/u,
    );
    expect(room).toContain('useEffect(() => cancelDockedFocus, [cancelDockedFocus, shape, view])');
    expect(room).toMatch(
      /if \(!tables\.some\(\(table\) => table\.key === pending\.table\)\) \{\s*cancelDockedFocus\(\);/u,
    );
  });

  it('moves the keyboard first, then gives TalkBack the heading after the panel settles', () => {
    const handoff = room.slice(
      room.indexOf('const focusPanel = useEffectEvent('),
      room.indexOf('useEffect(() => () => clearTimeout(panelFocus.current)'),
    );
    expect(handoff).toMatch(
      /if \(keys\) moveTabletKeys\(tiles\.current\.get\(PANEL_CLOSE\) \?\? null\);[\s\S]*?takeScreenReaderFocus\(title\)[\s\S]*?else panelFocus\.current = setTimeout\(focusHeading, SETTLED_MS\);/u,
    );
    expect(handoff).toMatch(
      /if \(!focused && heading\.current === title\) moveScreenReaderFocus\(title\);/u,
    );
  });

  it('releases preferred focus once Close has it so the next Tab can leave', () => {
    expect(room).toMatch(
      /closeHeard=\{\{\s*onFocus: \(\) => \{[\s\S]*?tiles\.current\.get\(PANEL_CLOSE\)\?\.setNativeProps\(\{ hasTVPreferredFocus: false \}\);/u,
    );
  });

  it('closes a panel docked from Go to table to its table, as one docked from the table', () => {
    const opened = openedPanel('Table 22', 'request-1', 'go.alert-1');

    expect(closedPanel(opened, false).keys).toBe('Table 22');
    expect(focusAfterTurn(opened)).toBe('panel');
  });
});

describe('TalkBack going to a table from Plan or List on its side (sc-180876)', () => {
  afterEach(() => vi.useRealTimers());

  it('uses the same Alerts opener on both views and keeps it mounted until focus moves', () => {
    expect(room).toMatch(
      /\{view === 'plan' \? plan : list\}\s*<\/View>\s*\{\(openTable == null \|\| keepAlerts\) && read\.manage && alertsCard\}/u,
    );
    expect(room).toContain('onGo={(alert) => void openFromAlert(alert)}');
    expect(room).toContain('openPanel(alert.table, top, from, true)');
    expect(room).toMatch(
      /const holdAlert\s*=\s*byAlert && !column && Platform\.OS === 'android' && reader !== false;\s*const keys = movePanelKeysOnOpen\(\s*reader,\s*focusedStop\.current,\s*from,\s*holdAlert \? alertStops : \[\],?\s*\);\s*setAlertInHandoff\(holdAlert \? \{ open: next\.open, keys \} : null\);\s*setPanel\(next\);/u,
    );
    expect(room).toMatch(/style=\{\[styles\.docked, keepAlerts && styles\.docking\]\}/u);
    expect(room).toContain('onHeadingLayout={keepAlerts ? () => setLaidOutDock(open) : undefined}');
    expect(room).toContain('onLayout={onHeadingLayout}');
  });

  it('wires the laid-out dock to Close and the heading as its only focus targets', () => {
    const handoff = room.slice(
      room.indexOf('if (!keepAlerts || laidOutDock !== open) return;'),
      room.indexOf('const cancelDockedFocus'),
    );
    expect(handoff).toContain('return focusDockedAlertPanel({');
    expect(handoff.match(/moveTabletKeys\([^\n]+/gu)).toEqual([
      'moveTabletKeys(tiles.current.get(PANEL_CLOSE) ?? null)',
    ]);
    expect(handoff).toContain('const title = heading.current;');
    expect(handoff.match(/(?:take|move)ScreenReaderFocus\([^\n]+/gu)).toEqual([
      'takeScreenReaderFocus(title);',
      'moveScreenReaderFocus(title);',
    ]);
  });

  it.each([
    ['go.alert-1', 'go.alert-2', 'Table 14'],
    ['go.alert-2', 'go.alert-1', 'Table 9'],
  ])('moves keyboard focus from %s when TalkBack activates %s', async (focused, touched, table) => {
    vi.useFakeTimers();
    const selected = openedPanel(table, null, touched);
    const alertStops = ['go.alert-1', 'go.alert-2'];
    const moveKeys = movePanelKeysOnOpen(true, focused, touched, alertStops);
    const heading = `${selected.open?.key} heading`;
    const close = `${selected.open?.key} Close`;
    const stops: string[] = [];
    let keyboardFocus = focused;
    let readerFocus = touched;

    focusDockedAlertPanel({
      moveKeysToClose: moveKeys
        ? () => {
            keyboardFocus = close;
            stops.push(keyboardFocus);
          }
        : null,
      panelHasKeys: () => keyboardFocus === close,
      focusHeading: () => {
        readerFocus = heading;
        stops.push(readerFocus);
        return Promise.resolve();
      },
      releaseAlert: () => {
        if (alertStops.includes(keyboardFocus)) {
          keyboardFocus = 'background row';
          readerFocus = keyboardFocus;
        }
        stops.push('remove Alerts');
      },
    });

    await vi.runAllTimersAsync();
    expect(stops).toEqual([close, heading, 'remove Alerts']);
    expect(keyboardFocus).toBe(close);
    expect(readerFocus).toBe(heading);
  });

  it('retries a missed keyboard move and keeps the opener until both focus moves have run', async () => {
    vi.useFakeTimers();
    const stops: string[] = [];
    let keys = 'Go to table';
    let attempts = 0;
    focusDockedAlertPanel({
      moveKeysToClose: () => {
        stops.push('try Close');
        if (++attempts === 2) keys = 'Close';
      },
      panelHasKeys: () => keys === 'Close',
      focusHeading: () => {
        stops.push('heading');
        return Promise.resolve();
      },
      releaseAlert: () => stops.push('remove Go to table'),
    });

    expect(stops).toEqual(['try Close']);
    expect(keys).toBe('Go to table');
    await vi.runAllTimersAsync();
    expect(keys).toBe('Close');
    expect(stops).toEqual(['try Close', 'try Close', 'heading', 'remove Go to table']);
  });

  it('keeps Go to table mounted when every keyboard move misses', async () => {
    vi.useFakeTimers();
    const moveKeysToClose = vi.fn();
    const focusHeading = vi.fn(() => Promise.resolve());
    const releaseAlert = vi.fn();
    focusDockedAlertPanel({
      moveKeysToClose,
      panelHasKeys: () => false,
      focusHeading,
      releaseAlert,
    });

    await vi.runAllTimersAsync();
    expect(moveKeysToClose).toHaveBeenCalledTimes(8);
    expect(focusHeading).toHaveBeenCalledOnce();
    expect(releaseAlert).not.toHaveBeenCalled();
  });

  it('moves only the reader to the heading for touch before releasing Go to table', async () => {
    vi.useFakeTimers();
    const stops: string[] = [];
    const panelHasKeys = vi.fn();
    focusDockedAlertPanel({
      moveKeysToClose: null,
      panelHasKeys,
      focusHeading: () => {
        stops.push('heading');
        return Promise.resolve();
      },
      releaseAlert: () => stops.push('remove Go to table'),
    });

    expect(stops).toEqual([]);
    await vi.runAllTimersAsync();
    expect(panelHasKeys).not.toHaveBeenCalled();
    expect(stops).toEqual(['heading', 'remove Go to table']);
  });

  it('cancels release when the dock closes during the screen reader move', async () => {
    vi.useFakeTimers();
    const releaseAlert = vi.fn();
    const focusHeading = vi.fn(async (active: () => boolean) => {
      expect(active()).toBe(true);
      cancel();
      expect(active()).toBe(false);
    });
    const panelHasKeys = vi.fn();
    const cancel = focusDockedAlertPanel({
      moveKeysToClose: null,
      panelHasKeys,
      focusHeading,
      releaseAlert,
    });

    await vi.runAllTimersAsync();
    expect(panelHasKeys).not.toHaveBeenCalled();
    expect(focusHeading).toHaveBeenCalledOnce();
    expect(releaseAlert).not.toHaveBeenCalled();
  });
});

describe('a press in a table’s panel leaves the keys on the next request (sc-169348)', () => {
  const before = ['r1', 'r2', 'r3'];

  it('keeps the keys on a taken request, whose first button is now Done', () => {
    expect(keysAfterPress(before, 'r2', before)).toBe('r2');
  });

  it('puts them on the request below one that closed', () => {
    expect(keysAfterPress(before, 'r2', ['r1', 'r3'])).toBe('r3');
  });

  it('puts them on the request above the last one listed', () => {
    expect(keysAfterPress(before, 'r3', ['r1', 'r2'])).toBe('r2');
  });

  it('puts them on Close once the only request has closed', () => {
    expect(keysAfterPress(['r1'], 'r1', [])).toBeNull();
  });

  it('skips a request below that has no buttons left, such as one being declined', () => {
    expect(keysAfterPress(before, 'r1', ['r3'])).toBe('r3');
  });

  it('takes a request that arrived meanwhile before Close', () => {
    expect(keysAfterPress(['r1'], 'r1', ['r9'])).toBe('r9');
  });

  it('keeps the keys on the pressed button when offline', () => {
    expect(pressSettles('take', 'offline')).toBeNull();
    expect(pressSettles('done', 'offline')).toBeNull();
    expect(pressSettles('decline', 'offline')).toBeNull();
    expect(pressSettles('decline', 'blank')).toBeNull();
    expect(pressSettles('done', 'refused')).toBeNull();
  });

  it('waits for I’ll do it to go, taken by you or refused as somebody else’s', () => {
    expect(pressSettles('take', 'taken')).toBe('taken');
    expect(pressSettles('take', 'notTaken')).toBe('taken');
  });

  it('waits on a take or close that ran out of wait, as it may still land', () => {
    expect(pressSettles('take', 'failed')).toBe('taken');
    expect(pressSettles('done', 'failed')).toBe('leaves');
    expect(pressSettles('decline', 'failed')).toBe('leaves');
  });

  it('waits for a closed request, or one somebody else closed, to leave the list', () => {
    for (const press of ['done', 'decline'] as const) {
      expect(pressSettles(press, 'closed')).toBe('leaves');
      expect(pressSettles(press, 'notClosed')).toBe('leaves');
    }
  });

  it('moves the keys within the card when its buttons change but it stays', () => {
    expect(pressSettles('done', 'stage')).toBe('stays');
    expect(pressSettles('done', 'flag')).toBe('stays');
    expect(pressSettles('decline', 'refused')).toBe('stays');
  });

  it('puts the keys on the panel’s own Close', () => {
    expect(room).toMatch(
      /keysToClose=\{\(\) => moveTabletKeys\(tiles\.current\.get\(PANEL_CLOSE\) \?\? null\)\}/u,
    );
  });
});
