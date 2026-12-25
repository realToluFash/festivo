import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const screenSource = read('CalendarScreen.tsx');
const screen = screenSource.slice(
  screenSource.indexOf('export function CalendarScreen'),
  screenSource.indexOf('function CalendarOf'),
);
const calendarOf = screenSource.slice(screenSource.indexOf('function CalendarOf'));
const board = read('CalendarBoard.tsx');

describe('Show is kept through switching organisation, in the app (sc-32803)', () => {
  it('is held by the screen, above the Calendar that the switch remounts', () => {
    expect(screen).toMatch(/useState<CalendarShow>\('all'\)/u);
    expect(screen).toMatch(/key=\{`\$\{account\.id\}\/\$\{organisation\.id\}`\}/u);
    expect(screen).toMatch(/show=\{show\}/u);
    expect(screen).toMatch(/onShow=\{setShow\}/u);
  });

  it('is handed to the board as its first choice, and each new choice is handed back', () => {
    expect(calendarOf).toMatch(/firstShow=\{show\}/u);
    expect(calendarOf).toMatch(/onShow=\{onShow\}/u);
    expect(calendarOf).not.toMatch(/firstShow="all"/u);
    expect(board).toMatch(/useState<S>\(firstShow\)/u);
    expect(board).toMatch(/setShow\(next\);\s*onShow\?\.\(next\);/u);
  });
});
