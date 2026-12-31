import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) =>
  readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\s+/gu, ' ');
const page = read('./EventMessages.tsx');
const between = (from: string, to: string) => {
  const start = page.indexOf(from);
  const end = page.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);

  return page.slice(start, end);
};

describe('Waiting for credits opened from a sent message (sc-203693)', () => {
  it('closes itself once empty only when it was opened from the list', () => {
    expect(page).toContain(
      "if (open?.kind === 'held' && open.from == null && held.length === 0 && list.kind === 'loaded') setOpen(null);",
    );
  });

  it('keeps reading the message it was opened from, and leaves that message lit in the list', () => {
    expect(page).toContain("open.kind === 'held' ? (open.from?.of ?? null)");
    expect(page).toContain(
      "const heldLit = kind === 'tabletLandscape' && open?.kind === 'held' && open.from == null;",
    );
  });

  it('goes back to the same message', () => {
    expect(page).toContain('queueFrom != null ? () => backToQueued(queueFrom)');
    expect(between('const backToQueued =', 'const queueFrom =')).toContain(
      "setOpen({ kind: 'message', id: of });",
    );
  });

  it('gives focus to the shortcut pressed while it is there, else to the heading', () => {
    const focus = between('const focusOnArrival =', 'moveScreenReaderFocus(heading ??');
    const way = focus.indexOf('if (way != null) { moveScreenReaderFocus(way); return; }');
    expect(way).toBeGreaterThan(-1);
    expect(way).toBeLessThan(focus.indexOf('const heading = headRef.current;'));
  });

  it('offers the way on every sent message, and none where the list has no row for the queue', () => {
    expect(
      page.match(
        /queueRef=\{heldWayRefOf\((one|shown)\.id\)\} onQueue=\{held\.length === 0 \? null : \(\) => openQueueFrom\(\1\.id\)\}/gu,
      ),
    ).toHaveLength(2);
  });

  it('is heard as Back, never Back to Back, from the frame', () => {
    expect(page).toContain('plain: queueFrom != null');
    expect(read('../EventScreen.tsx')).toContain(
      'orBack: { place: null, plain: messagesBack.label }',
    );
  });
});
