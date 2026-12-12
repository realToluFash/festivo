import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { showsFailedRead } from './failedRead.ts';

describe('a failed read of an open message (sc-138230)', () => {
  it('keeps the message and its countdown when a read fails after one that loaded', () => {
    expect(showsFailedRead({ failed: true, ids: ['m1'], loaded: ['m1', undefined] })).toBe(false);
  });

  it('keeps the countdown of a message the host has just sent when its first read fails', () => {
    expect(showsFailedRead({ failed: true, ids: ['m1'], loaded: [undefined, 'm1'] })).toBe(false);
  });

  it('shows the failure with Try again when any other message’s first read fails', () => {
    expect(showsFailedRead({ failed: true, ids: ['m1'], loaded: ['m0', undefined] })).toBe(true);
  });

  it('replaces the failure once a read succeeds', () => {
    expect(showsFailedRead({ failed: false, ids: ['m1'], loaded: [undefined, undefined] })).toBe(
      false,
    );
  });
});

describe('a failed read of a conversation’s follow-ups (sc-138230)', () => {
  it('keeps the follow-ups already loaded when a later read of them fails', () => {
    expect(showsFailedRead({ failed: true, ids: ['f1', 'f2'], loaded: ['f1', undefined] })).toBe(
      false,
    );
  });

  it('keeps a follow-up the host has just sent when the first read of it fails', () => {
    expect(showsFailedRead({ failed: true, ids: ['f1'], loaded: ['f1'] })).toBe(false);
  });

  it('shows the failure under the thread when no follow-up has ever loaded', () => {
    expect(showsFailedRead({ failed: true, ids: ['f1', 'f2'], loaded: [undefined] })).toBe(true);
  });

  it('replaces the failure once a read succeeds', () => {
    expect(showsFailedRead({ failed: false, ids: ['f1'], loaded: [] })).toBe(false);
  });

  it('shows nothing with no follow-ups to read', () => {
    expect(showsFailedRead({ failed: true, ids: [], loaded: [] })).toBe(false);
  });
});

describe('the open message’s failure lines go through the rule (sc-138230)', () => {
  const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

  it('counts what loaded and what was just sent as loaded, for the message and its follow-ups', () => {
    expect(page).toMatch(
      /const messageFailed = showsFailedRead\(\{[\s\S]*?loaded: \[detail\?\.id, sent\?\.id\],/,
    );
    expect(page).toMatch(
      /const followsFailed = showsFailedRead\(\{[\s\S]*?loaded: \[\.\.\.followUps\.map\(\(one\) => one\.id\), sent\?\.id\],/,
    );
    expect(page).toMatch(/messageFailed \? \(\s*<Failed/);
    expect(page).toMatch(/followsFailed && \(\s*<Failed/);
  });
});
