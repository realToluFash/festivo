import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CHECK_REST, checkPageAt, checkScrollsWhole, heldAt, writingPageAt } from './heldAt.ts';

describe('The check opens at its heading when the stream is short (sc-184034)', () => {
  it('opens at the end when nothing is held', () => {
    expect(heldAt({ content: 900, height: 200, held: null })).toBe('end');
  });

  it('opens at the held top when the block is taller than the view', () => {
    expect(heldAt({ content: 900, height: 200, held: 400 })).toBe(400);
  });

  it('opens at the end when the held block fits', () => {
    expect(heldAt({ content: 900, height: 600, held: 400 })).toBe(300);
  });

  it('opens at the end before the view has a height', () => {
    expect(heldAt({ content: 900, height: 0, held: 400 })).toBe('end');
  });

  it('holds the check in the tablet pane as well as on the phone', () => {
    const screen = readFileSync(
      join('src', 'demo', 'messages', 'MessagesScreen.tsx'),
      'utf8',
    ).replace(/\s+/gu, ' ');
    const pane = screen.slice(screen.indexOf('function PaneConversation('));
    const phone = screen.slice(
      screen.indexOf('function PhoneConversation('),
      screen.indexOf('function PaneConversation('),
    );
    expect(phone).toContain('useHeldStream(stream, toEnd');
    expect(phone).toContain('<HoldTop.Provider value={checkOnPage ? heldPage.hold : held.hold}>');
    expect(pane).toContain('useHeldStream(stream, toEnd');
    expect(pane).toContain('<HoldTop.Provider value={held.hold}>{parts.stream}</HoldTop.Provider>');
  });
});

describe('On a tablet on its side at larger text the check scrolls with To and the message box (sc-216731)', () => {
  const at = { content: 1400, height: 500, streamAt: 200 };

  it('scrolls as one page from 1.35, while the check is open and only on its side', () => {
    expect(checkScrollsWhole(true, true, 1.35)).toBe(true);
    expect(checkScrollsWhole(true, true, 3.12)).toBe(true);
    expect(checkScrollsWhole(true, true, 1.3)).toBe(false);
    expect(checkScrollsWhole(true, false, 2)).toBe(false);
    expect(checkScrollsWhole(false, true, 2)).toBe(false);
  });

  it('opens at the check, below To', () => {
    expect(checkPageAt({ ...at, held: { top: 14, foot: 700 }, atFoot: false })).toBe(214);
  });

  it('brings the foot of the check, where the refusal is, clear of the pane’s edge', () => {
    const y = checkPageAt({ ...at, held: { top: 14, foot: 700 }, atFoot: true });
    expect(y).toBe(200 + 700 + CHECK_REST - 500);
  });

  it('stays at the top where the check’s foot is in view already, and never scrolls past the end', () => {
    expect(checkPageAt({ ...at, held: { top: 14, foot: 200 }, atFoot: true })).toBe(0);
    expect(checkPageAt({ ...at, content: 600, held: { top: 390, foot: 390 }, atFoot: false })).toBe(
      100,
    );
  });

  it('waits until it is measured', () => {
    expect(checkPageAt({ ...at, held: null, atFoot: false })).toBeNull();
    expect(checkPageAt({ ...at, height: 0, held: { top: 0, foot: 9 }, atFoot: true })).toBeNull();
  });

  it('keeps the box written in above the keys, or its Subject when the box is taller than the view', () => {
    const page = { content: 1400, height: 400 };
    expect(writingPageAt({ ...page, footAt: 1100, subject: false })).toBe(1000);
    expect(writingPageAt({ ...page, footAt: 1100, subject: true })).toBe(1000);
    expect(writingPageAt({ ...page, footAt: 800, subject: false })).toBe(1000);
    expect(writingPageAt({ ...page, footAt: 800, subject: true })).toBe(800);
    expect(writingPageAt({ ...page, height: 0, footAt: 800, subject: true })).toBeNull();
  });
});
