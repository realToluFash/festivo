import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setConfig } from './config.ts';
import { tryStart } from './startUp.ts';

afterEach(() => {
  vi.restoreAllMocks();
  __setConfig(null);
});

describe('one try at the start (sc-162066)', () => {
  it('fails with the cause in the console when config.json cannot be fetched', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await expect(tryStart(offline)).resolves.toBe(false);
    expect(said).toHaveBeenCalledWith('Soirely could not start.', expect.any(TypeError));
  });

  it('gives up on a configuration that does not answer in time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const silent = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as typeof fetch;

    await expect(tryStart(silent, 20)).resolves.toBe(false);
  });

  it('fails on a configuration that does not match', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const wrong = (async () => new Response(JSON.stringify({}), { status: 200 })) as typeof fetch;

    await expect(tryStart(wrong)).resolves.toBe(false);
  });
});
