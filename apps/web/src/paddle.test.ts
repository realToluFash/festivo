import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config, load } from './config.ts';

const base = config();

describe('Paddle.js source', () => {
  afterEach(() => {
    document.head.querySelectorAll('script').forEach((script) => script.remove());
    vi.resetModules();
  });

  async function openWith(paddleScriptUrl: string | null): Promise<string> {
    const settings = await import('./config.ts');
    settings.__setConfig({ ...base, paddleScriptUrl });
    const { openHostedCheckout } = await import('./paddle.ts');
    void openHostedCheckout('txn_1', () => {}).catch(() => {});
    await vi.waitFor(() => expect(document.head.querySelector('script')).not.toBeNull());
    return document.head.querySelector('script')!.src;
  }

  it('loads Paddle.js from the configured script URL', async () => {
    expect(await openWith('http://127.0.0.1:9999/paddle.js')).toBe(
      'http://127.0.0.1:9999/paddle.js',
    );
  });

  it('loads it from Paddle’s CDN when none is configured', async () => {
    expect(await openWith(null)).toBe('https://cdn.paddle.com/paddle/v2/paddle.js');
  });

  it('reads paddleScriptUrl from config.json', async () => {
    __setConfig(null);
    await load(
      (async () =>
        new Response(
          JSON.stringify({
            apiBaseUrl: 'http://api.test',
            paddleScriptUrl: 'http://127.0.0.1:1/p.js',
          }),
        )) as typeof fetch,
    );

    expect(config().paddleScriptUrl).toBe('http://127.0.0.1:1/p.js');
  });
});
