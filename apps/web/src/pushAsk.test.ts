import { afterEach, describe, expect, it, vi } from 'vitest';

async function freshPage() {
  vi.resetModules();

  return import('./pushAsk.ts');
}

describe('the push ask in a browser that refuses storage (sc-113226)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is due on each opening until answered, then not until the page loads again', async () => {
    vi.stubGlobal('Notification', { permission: 'default' });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError');
    });

    const page = await freshPage();
    expect(page.pushAskDue()).toBe(true);
    expect(page.pushAskDue()).toBe(true);

    page.markPushAnswered();
    expect(page.pushAskDue()).toBe(false);

    const reloaded = await freshPage();
    expect(reloaded.pushAskDue()).toBe(true);
  });
});
