import { beforeEach, describe, expect, it } from 'vitest';

import { forgetRefused, keepRefused, letIn, wasRefused } from './messagesRefused.ts';

describe('the events whose Messages were refused (sc-212500)', () => {
  beforeEach(forgetRefused);

  it('keeps a refusal to its own account and event', () => {
    keepRefused('ada', 'wedding');

    expect(wasRefused('ada', 'wedding')).toBe(true);
    expect(wasRefused('ada', 'birthday')).toBe(false);
    expect(wasRefused('bola', 'wedding')).toBe(false);
  });

  it('lets one event back in and leaves the others refused', () => {
    keepRefused('ada', 'wedding');
    keepRefused('ada', 'birthday');
    letIn('ada', 'wedding');

    expect(wasRefused('ada', 'wedding')).toBe(false);
    expect(wasRefused('ada', 'birthday')).toBe(true);
  });

  it('forgets every refusal at sign-out', () => {
    keepRefused('ada', 'wedding');
    forgetRefused();

    expect(wasRefused('ada', 'wedding')).toBe(false);
  });
});
