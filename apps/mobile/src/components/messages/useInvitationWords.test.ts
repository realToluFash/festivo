// @vitest-environment jsdom
import type { GuestMessagePreview } from '@soirely/api-client';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInvitationWords } from './useInvitationWords.ts';

const fetchPreview = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock('../../api.ts', async () => {
  const { ApiClient } = await import('@soirely/api-client');

  return { api: new ApiClient({ baseUrl: () => 'https://api.test', fetch: fetchPreview }) };
});

const preview: GuestMessagePreview = {
  guest: { id: 'g-1', name: 'Ada', greetAs: null, language: 'en', languageFrom: 'chose' },
  notices: [
    {
      channel: 'email',
      subject: 'You are invited',
      text: 'Ada and Tunde\n\nDear Ada, come join us.',
    },
  ],
};

let root: Root;
let shown: ReturnType<typeof useInvitationWords>;

function Card({ offline, guestId }: { offline: boolean; guestId: string | null }) {
  const words = useInvitationWords('event-1', guestId, offline);
  useEffect(() => {
    shown = words;
  }, [words]);

  return null;
}

function open(offline = false, guestId: string | null = 'g-1') {
  act(() => root.render(createElement(Card, { offline, guestId })));
}

function pendingPreview() {
  const pending = Promise.withResolvers<Response>();
  fetchPreview.mockReturnValueOnce(pending.promise);

  return () => act(async () => pending.resolve(Response.json(preview)));
}

function signalFor(call: number): AbortSignal {
  return fetchPreview.mock.calls[call]?.[1]?.signal ?? expect.fail('Missing preview signal');
}

function advance(ms: number) {
  return act(() => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  fetchPreview.mockReset();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the invitation preview deadline', () => {
  it('aborts at 10 seconds and discards a late answer', async () => {
    const answer = pendingPreview();
    open();
    expect(fetchPreview).toHaveBeenCalledWith(
      'https://api.test/api/events/event-1/messages/preview/g-1?kind=invitation',
      expect.objectContaining({ method: 'GET' }),
    );
    await advance(9_999);
    expect(shown).toEqual({ kind: 'loading' });
    expect(signalFor(0).aborted).toBe(false);

    await advance(1);
    expect(signalFor(0).aborted).toBe(true);
    expect(shown).toEqual({ kind: 'plain' });
    await answer();
    expect(shown).toEqual({ kind: 'plain' });
    expect(fetchPreview).toHaveBeenCalledTimes(1);
  });

  it('aborts as soon as the banner shows and stays plain after reconnecting', async () => {
    const answer = pendingPreview();
    open();
    await advance(1_000);

    open(true);
    expect(shown).toEqual({ kind: 'plain' });
    expect(signalFor(0).aborted).toBe(true);

    open();
    await answer();
    expect(shown).toEqual({ kind: 'plain' });
    expect(fetchPreview).toHaveBeenCalledTimes(1);
  });

  it('keeps the words from an answer at 9 seconds without AbortSignal.any', async () => {
    vi.spyOn(AbortSignal, 'any').mockImplementation(() => {
      throw new TypeError('AbortSignal.any is unavailable on React Native');
    });
    const answer = pendingPreview();
    open();
    await advance(9_000);
    await answer();
    await advance(2_000);
    open(true);

    expect(signalFor(0).aborted).toBe(false);
    expect(shown).toMatchObject({ kind: 'filled', title: 'You are invited' });
  });

  it('starts a fresh request on reopen and discards the prior request', async () => {
    const first = pendingPreview();
    open();
    await advance(8_000);
    act(() => root.render(null));
    expect(signalFor(0).aborted).toBe(true);

    const second = pendingPreview();
    open();
    await advance(9_000);
    await first();
    expect(shown).toEqual({ kind: 'loading' });
    expect(signalFor(1).aborted).toBe(false);

    await second();
    expect(shown).toMatchObject({ kind: 'filled', title: 'You are invited' });
    expect(fetchPreview).toHaveBeenCalledTimes(2);
  });

  it('settles immediately on a refused preview', async () => {
    fetchPreview.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await act(async () => root.render(createElement(Card, { offline: false, guestId: 'g-1' })));
    expect(shown).toEqual({ kind: 'plain' });
  });

  it('shows the plain card without fetching for a guest-less invitation', () => {
    open(false, null);
    expect(shown).toEqual({ kind: 'plain' });
    expect(fetchPreview).not.toHaveBeenCalled();
  });

  it('stays plain when opened offline, even when the connection returns', () => {
    open(true);
    expect(shown).toEqual({ kind: 'plain' });
    open();
    expect(shown).toEqual({ kind: 'plain' });
    expect(fetchPreview).not.toHaveBeenCalled();
  });
});
