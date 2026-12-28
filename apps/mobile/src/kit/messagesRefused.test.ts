import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  forgetRefused,
  keepRefused,
  letIn,
  tellRefused,
  wasRefused,
  watchRefused,
} from './messagesRefused.ts';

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

  it('tells each page open on that account and event, and no other (sc-217042)', () => {
    const [open, reading, elsewhere, another] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const stops = [
      watchRefused('ada', 'wedding', open),
      watchRefused('ada', 'wedding', reading),
      watchRefused('ada', 'birthday', elsewhere),
      watchRefused('bola', 'wedding', another),
    ];
    tellRefused('ada', 'wedding');
    for (const stop of stops) stop();

    expect(open).toHaveBeenCalledOnce();
    expect(reading).toHaveBeenCalledOnce();
    expect(elsewhere).not.toHaveBeenCalled();
    expect(another).not.toHaveBeenCalled();
    expect(wasRefused('ada', 'wedding')).toBe(true);
  });

  it('remembers a refusal found once its page has gone, and tells that page nothing', () => {
    const left = vi.fn();
    watchRefused('ada', 'wedding', left)();
    tellRefused('ada', 'wedding');

    expect(left).not.toHaveBeenCalled();
    expect(wasRefused('ada', 'wedding')).toBe(true);
  });

  it('forgets every refusal at sign-out', () => {
    keepRefused('ada', 'wedding');
    forgetRefused();

    expect(wasRefused('ada', 'wedding')).toBe(false);
  });
});
