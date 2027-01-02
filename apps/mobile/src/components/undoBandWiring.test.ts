import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { undoDocks } from '../layout/undoBand.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const next = read('./NextScreen.tsx');
const floor = read('./FloorScreen.tsx');
const tabs = read('./ServiceTabs.tsx');
const band = read('./UndoBand.tsx');
const title = read('./Title.tsx');

const AX_SIXTH = 1.235;
const AX_SEVENTH = 1.353;

describe('the Undo band at the accessibility sizes (sc-126439)', () => {
  it('docks from the seventh step and not at the sixth', () => {
    expect(undoDocks(AX_SEVENTH)).toBe(true);
    expect(undoDocks(AX_SIXTH)).toBe(false);
  });

  it('on Next, takes the head line away and draws the band under the list, its foot kept', () => {
    expect(next).toMatch(/const docked = undoDocks\(fontScale\);/u);
    expect(next).toMatch(/\{!docked && \(\s*<UndoLine/u);
    expect(next).toMatch(/const band = docked && undo != null && \(\s*<UndoBand/u);
    expect(next).toMatch(/onHeight=\{foot\.onBand\}/u);
    const lists = next.match(
      /testID="next\.list"[^>]*>[\s\S]*?\{docked && foot\.space\}\s*<\/ScrollView>\s*\{band\}/gu,
    );
    expect(lists).toHaveLength(2);
  });

  it('on Floor, takes the head line away and draws the band under the list or the table pane, its foot kept', () => {
    expect(floor).toMatch(/const undoDocked = undoDocks\(fontScale\);/u);
    expect(floor).toMatch(/const undoLine = !undoDocked && \(/u);
    expect(floor).toMatch(/const footSpace = undoDocked && foot\.space;/u);
    expect(floor).toMatch(/const band = undoDocked && undo != null && \(\s*<UndoBand/u);
    expect(floor).toMatch(/\{!inPane && footSpace\}\s*<\/ScrollView>/u);
    expect(floor).toMatch(/\{!inPane && band\}/u);
    expect(floor).toMatch(/foot=\{footSpace\}\s*band=\{inPane && band\}/u);
    const pane = /function TablePane\([\s\S]*?\n\}\n/u.exec(floor)?.[0] ?? '';
    expect(pane).toMatch(/\{foot\}\s*<\/ScrollView>\s*\{band\}/u);
  });

  it('fits its words with the kit, hidden until fitted', () => {
    expect(band).toMatch(/<ScaledWords size=\{LINE_SIZE\} scale=\{scale\} room=\{width\}/u);
    expect(title).toMatch(/<WholeWords size=\{size\} start=\{size \* scale\} breakAfterHyphens/u);
    expect(band).not.toMatch(/onLayout=\{\(e\) => onWidth/u);
  });
});

describe('the service tabs at the accessibility sizes (sc-126439)', () => {
  it('measure their labels with the kit and draw none until fitted, each on one line', () => {
    expect(band).toMatch(/useMeasuredAt\(TAB_SIZE \* scale, labels, undefined, 'bold'\)/u);
    expect(tabs).toMatch(/\{fit\.measure\}/u);
    expect(tabs).toMatch(/numberOfLines=\{1\}/u);
    expect(tabs).toMatch(/fit\.size == null && styles\.pending/u);
  });

  it('take their side padding from the fit (sc-36034)', () => {
    expect(tabs).toMatch(/\{ paddingHorizontal: fit\.pad \}/u);
    expect(tabs).not.toMatch(/TAB_PAD/u);
  });
});

describe('Undo on Next after a tray is given away (sc-34107)', () => {
  it('opts out of reserving the inline Undo slot only for an immediate phone tray refusal', () => {
    expect(next).toMatch(/reserveSpace=\{!phone \|\| trayRefusal == null\}/u);
  });

  it('clears only that tray’s Undo when a refusal is heard, including a queued refusal', () => {
    expect(next).toMatch(
      /onTrayRefused: \(owner, immediate\) => \{[\s\S]*?setUndo\(\(was\) => \(was\?\.trayId === trayId \? null : was\)\);\s*if \(!immediate\) return;/u,
    );
  });

  it('checks for a refusal since the tap started before offering Undo for a success', () => {
    expect(next).toMatch(
      /const refusalsBefore = trayId == null \? undefined : trayRefusalCounts\.current\.get\(trayId\);\s*void floor\s*\.tap\(/u,
    );
    expect(next).toMatch(
      /onTrayRefused: \(owner, immediate\) => \{[\s\S]*?trayRefusalCounts\.current\.set\(trayId, \(trayRefusalCounts\.current\.get\(trayId\) \?\? 0\) \+ 1\);/u,
    );
    expect(next).toMatch(
      /\.then\(\(tap\) => \{\s*if \(\s*tap == null \|\|\s*\(trayId != null && trayRefusalCounts\.current\.get\(trayId\) !== refusalsBefore\)\s*\)\s*return;\s*announce\(line\);\s*setUndo\(/u,
    );
  });

  it('clears Undo when the Floor read assigns that tray to another waiter', () => {
    expect(next).toMatch(
      /course\.trays\.some\(\(tray\) => tray\.id === trayId && tray\.waiter\?\.id !== read\.you\)/u,
    );
    expect(next).toMatch(
      /\(offeredUndo\?\.trayId != null && trayHasAnotherWaiter\(read, offeredUndo\.trayId\)\)\s*\? null\s*:\s*undoLasts\(offeredUndo, keptOn\);\s*if \(undo !== offeredUndo\) setUndo\(undo\);/u,
    );
  });
});
