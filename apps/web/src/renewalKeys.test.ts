import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { renewalKeys } from './renewalKeys.ts';

describe('the key of a renewal still unanswered', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  test('outlives the page that asked, until it is answered', async () => {
    const key = renewalKeys.current();

    vi.resetModules();
    const { renewalKeys: nextPage } = await import('./renewalKeys.ts');

    expect(nextPage.current()).toBe(key);
    nextPage.answered(key);
    expect(nextPage.current()).not.toBe(key);
  });

  test('is not forgotten by a late answer to an earlier renewal', () => {
    const earlier = renewalKeys.current();
    renewalKeys.answered(earlier);
    const next = renewalKeys.current();

    renewalKeys.answered(earlier);

    expect(renewalKeys.current()).toBe(next);
  });

  test('lasts as long as the page where storage is refused', () => {
    const refused = () => {
      throw new DOMException('refused', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refused);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refused);

    const key = renewalKeys.current();

    expect(renewalKeys.current()).toBe(key);
    renewalKeys.answered(key);
    expect(renewalKeys.current()).not.toBe(key);
  });
});
