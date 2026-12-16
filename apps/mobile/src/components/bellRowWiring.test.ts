import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { bellRowContext } from './bellRowContext.ts';
import { ROW_LINE_LINE, ROW_TITLE, ROW_TITLE_LINE, rowUnder } from './bellRowSizes.ts';

const parts = readFileSync(join('src', 'components', 'BellParts.tsx'), 'utf8');
const item = parts.slice(parts.indexOf('function BellItem'), parts.indexOf('const styles'));

describe('a bell row keeps main’s spacing and the title’s size over its lines (sc-102956)', () => {
  it('caps the lines at the title drawn at this weight, else at the title at the text size', () => {
    expect(rowUnder({ weight: 'bold', size: 30 }, 'bold', 2)).toBe(30);
    expect(rowUnder({ weight: 'medium', size: 30 }, 'bold', 2)).toBe(ROW_TITLE * 2);
    expect(rowUnder(null, 'medium', 1.5)).toBe(ROW_TITLE * 1.5);
  });

  it('draws the title at 1.35 and each line at 1.4, as main did', () => {
    expect([ROW_TITLE_LINE, ROW_LINE_LINE]).toEqual([1.35, 1.4]);
    expect(item).toMatch(/line=\{ROW_TITLE_LINE\}/u);
    expect(item.match(/line=\{ROW_LINE_LINE\}/gu)).toHaveLength(2);
  });

  it('caps its lines at that size and keys the title by its weight', () => {
    expect(item.match(/labelStart\(ROW_LINE, fontScale, under\)/gu)).toHaveLength(2);
    expect(item).toMatch(/key=\{weight\}/u);
  });
});

describe('the mobile bell’s creation-time line (sc-163882)', () => {
  const event = { eventName: 'Ada’s wedding', createdAt: '2026-12-15T09:00:00Z' };
  const when = () => 'at 9:00 am';
  const whereWhen = (name: string, time: string) => `${name} · ${time}`;

  it('omits the line when the credits warning supplies its own context', () => {
    expect(bellRowContext({ ...event, hideCreatedAt: true }, when, whereWhen)).toBeNull();
  });

  it('keeps the event and creation time on ordinary notifications', () => {
    expect(bellRowContext(event, when, whereWhen)).toBe('Ada’s wedding · at 9:00 am');
    expect(bellRowContext({ ...event, eventName: null }, when, whereWhen)).toBe('at 9:00 am');
  });

  it('uses that context for the feed row and only draws the line when present', () => {
    const feed = readFileSync(join('src', 'components', 'NotificationsFeed.tsx'), 'utf8');

    expect(feed).toMatch(/where: bellRowContext\(item, when,/u);
    expect(feed).toMatch(/rows=\{feed\.status === 'loaded' \? feed\.items\.map\(rowOf\)/u);
    expect(item).toMatch(/\{row\.where != null && \(\s*<WholeWords[^>]*>\s*\{row\.where\}/u);
  });
});
