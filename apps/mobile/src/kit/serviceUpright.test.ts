import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { classifyLayout } from '../layout/classify.ts';
import {
  alertsWidth,
  columnFloor,
  columnOrder,
  offlineLines,
  roomShape,
  viewsA11y,
} from './serviceUpright.ts';

const room = readFileSync(new URL('../components/ServiceWholeRoom.tsx', import.meta.url), 'utf8');
const tab = readFileSync(new URL('../components/ServiceTab.tsx', import.meta.url), 'utf8');
const panel = room.slice(room.indexOf('function Panel('), room.indexOf('const RING_FILL'));

const shapeAt = (width: number, height: number) => roomShape(classifyLayout({ width, height }));

describe('Service on a tablet upright (sc-114849)', () => {
  it('gives a window 743 wide upright the phone’s Service, and 744 the one column', () => {
    expect(shapeAt(743, 1133)).toBe('phone');
    expect(shapeAt(600, 960)).toBe('phone');
    expect(shapeAt(744, 1133)).toBe('column');
    expect(shapeAt(834, 1194)).toBe('column');
    expect(shapeAt(800, 1280)).toBe('column');
    expect(shapeAt(1133, 744)).toBe('side');
    expect(shapeAt(1280, 800)).toBe('side');
  });

  it('lays each view out in one column: views, then the section cards, the plan or list, then Alerts', () => {
    const shown = { offline: false, hasPlan: true, manage: true };

    expect(columnOrder('going', shown)).toEqual(['views', 'going']);
    expect(columnOrder('plan', shown)).toEqual(['views', 'sections', 'plan', 'alerts']);
    expect(columnOrder('list', shown)).toEqual(['views', 'sections', 'list', 'alerts']);
  });

  it('spans Alerts across the column upright, under the plan and under the list, and keeps it 320 on its side (sc-149977)', () => {
    const shown = { offline: false, hasPlan: true, manage: true };
    const widthAt = (width: number, height: number) => {
      const shape = shapeAt(width, height);
      if (shape === 'phone') throw new Error('a phone has no whole room');

      return alertsWidth(shape);
    };

    expect(columnOrder('plan', shown).at(-1)).toBe('alerts');
    expect(columnOrder('list', shown).at(-1)).toBe('alerts');
    expect(widthAt(744, 1133)).toBeUndefined();
    expect(widthAt(834, 1194)).toBeUndefined();
    expect(widthAt(1133, 744)).toBe(320);
    expect(widthAt(1194, 834)).toBe(320);
    expect(room).toMatch(/width=\{alertsWidth\(shape\)\}/u);
    expect(room).toMatch(/<View style=\{\[styles\.card, \{ width \}\]\} testID="room\.alerts">/u);
  });

  it('marks a phone’s section row only while its Queue sheet is open (sc-223966)', () => {
    expect(tab).toMatch(/queue=\{\{\s*selected: queueSheet,/u);
    expect(tab).toMatch(/open: queueSheet != null,/u);
  });

  it('puts the offline line under the header, above the views', () => {
    expect(columnOrder('plan', { offline: true, hasPlan: true, manage: true })).toEqual([
      'offline',
      'views',
      'sections',
      'plan',
      'alerts',
    ]);
  });

  it('shows no section card with no floor plan, and no Alerts without service.manage', () => {
    expect(columnOrder('list', { offline: false, hasPlan: false, manage: false })).toEqual([
      'views',
      'list',
    ]);
  });

  it('makes the views pressed buttons upright only, and keeps the tab row on its side and on a phone', () => {
    expect(viewsA11y('column', true)).toEqual({
      row: undefined,
      role: 'togglebutton',
      state: { checked: true },
    });
    expect(viewsA11y('side', true)).toEqual({
      row: 'tablist',
      role: 'tab',
      state: { selected: true },
    });
    expect(viewsA11y('phone', false).role).toBe('tab');
  });

  it('shows a request refused offline in the card, under its head, and says it once, from the card', () => {
    expect(offlineLines('column', true, true)).toEqual({ page: 'quiet', card: true });
  });

  it('leaves the line under the header once the card closes', () => {
    expect(offlineLines('column', true, false)).toEqual({ page: 'said', card: false });
    expect(offlineLines('column', false, false)).toEqual({ page: null, card: false });
  });

  it('keeps the line under the header only on its side', () => {
    expect(offlineLines('side', true, true)).toEqual({ page: 'said', card: false });
  });

  it('keeps the card’s line in its head, above the part that scrolls', () => {
    const card = panel.slice(panel.indexOf('if (inCard)'));

    expect(card).toMatch(/<View style=\{styles\.cardHead\}>\s*\{head\}\s*\{cardLine\}\s*<\/View>/u);
    expect(card.indexOf('{cardLine}')).toBeLessThan(card.indexOf('<SheetScrollView'));
    expect(card).toMatch(/<SheetScrollView[^>]*>\s*\{body\}/u);
  });

  it('opens a table’s panel in the app’s sheet upright, closed by Close, the scrim or Back', () => {
    expect(room).toMatch(
      /\{column && \(\s*<Sheet\s+open=\{openTable != null\}\s+onClose=\{closePanel\}\s+scrimLabel=\{t\('service\.room\.close'\)\}\s+opener=\{cardBack\}/u,
    );
    expect(room).toMatch(/const docked = !column && openTable != null;/u);
    expect(room).toMatch(/const dockedPanel = !docked \? null/u);
    expect(panel).toMatch(/onPress=\{onClose\}\s*\{\.\.\.closeHeard\}\s*testID="room\.close"/u);
  });

  it('hands focus back to what opened the card: the tile, the List row or Go to table', () => {
    expect(room).toMatch(/cardBack\.current = tiles\.current\.get\(closed\.keys \?\? ''\)/u);
    expect(room).toMatch(/const next = openedPanel\(key, top, from\);[\s\S]*?setPanel\(next\);/u);
    expect(room).toMatch(/onOpen=\{\(key\) => openPanel\(key\)\}/u);
    expect(room).toMatch(/ref=\{tileRef\(`go\.\$\{alert\.id\}`\)\}/u);
    expect(room).toContain('onGo={(alert) => void openFromAlert(alert)}');
    const fromAlert = room.slice(
      room.indexOf('async function openFromAlert('),
      room.indexOf('function closePanel('),
    );
    expect(fromAlert).toContain('const from = `go.${alert.id}`;');
    expect(fromAlert).toMatch(/openPanel\(\s*alert\.table,[^;]*\bfrom,\s*true,?\s*\);/u);
  });

  it('keeps the view, the sort and the open table over a turn, and focus in the panel', () => {
    expect(tab).toMatch(/\{shape !== 'phone' \? \(\s*<ServiceWholeRoom[^>]*shape=\{shape\}/u);
    expect(tab).not.toMatch(/<ServiceWholeRoom[^>]*\skey=/u);
    expect(room).toMatch(/if \(!turned\) return;/u);
    expect(room).toMatch(
      /if \(to === 'panel'\) focusPanel\(keys, true\);[\s\S]*?\}, SETTLED_MS\);[\s\S]*?\}, \[shape, openKey\]\);/u,
    );
  });

  it('puts the strip after the header’s controls upright, and keeps it in the header elsewhere', () => {
    expect(tab).toMatch(
      /\{shape !== 'column' && <Strip[^>]*\/>\}\s*<Bar[\s\S]*?\/>\s*\{shape === 'column' && <Strip/u,
    );
  });
});

describe("the List's columns on a tablet upright (sc-114849)", () => {
  it('are never narrower than their widest word, so pt "Convidados" is never cut', () => {
    expect(columnFloor(['Convidados'], { Convidados: 71.4 })).toBe(73);
    expect(columnFloor(['Em', 'serviço'], { Em: 16, serviço: 48 })).toBe(49);
  });

  it('wait for nothing before a word is measured', () => {
    expect(columnFloor(['Convidados'], {})).toBe(1);
  });

  it('holds every column of the List, its heads and its rows, to its floor', () => {
    const start = room.indexOf('function List(');
    const list = room.slice(start, room.indexOf('\nfunction ', start));
    expect(list).toContain('<MeasuredWords');
    expect(list.match(/minWidth: floor\(/gu)?.length).toBe(8);
  });
});
