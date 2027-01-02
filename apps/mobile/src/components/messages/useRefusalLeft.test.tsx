// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, useLayoutEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  HOLD_STARTS,
  type Hold,
  type RefusedAt,
  type SettleTo,
  holdAfter,
  settleTo,
} from '../../kit/checkSettle.ts';
import { useRefusalLeft } from './useRefusalLeft.ts';

let root: Root;
let hold: Hold;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  hold = HOLD_STARTS;
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

/** Wired as New and both follow-ups are: the hold starts afresh as the keys come and go, and at each refused Send. */
function Page({
  keysUp,
  refusal,
  upright,
}: {
  keysUp: boolean;
  refusal: number | null;
  upright: boolean;
}) {
  const left = useRefusalLeft(refusal, keysUp);
  const at: RefusedAt | null = refusal != null && !left ? 'stop' : null;
  const now = useRef({ at, stays: false });
  const typed = useRef(false);
  useLayoutEffect(() => {
    now.current = { at, stays: upright && left };
  }, [at, left, upright]);
  useLayoutEffect(() => {
    const keysWentDown = typed.current && !keysUp;
    typed.current = keysUp;
    hold = holdAfter(
      hold,
      keysWentDown && now.current.stays
        ? { kind: 'stays' }
        : { kind: 'settleAfresh', refusedAt: keysUp ? null : now.current.at },
    );
  }, [keysUp]);
  const seen = useRef(refusal);
  useLayoutEffect(() => {
    if (seen.current === refusal) return;
    seen.current = refusal;
    if (now.current.at != null) hold = holdAfter(hold, { kind: 'refused', at: now.current.at });
  }, [refusal]);

  return null;
}

const settles = (): SettleTo =>
  settleTo({ heldAtTop: false, hold, measured: false, sideways: { footFirst: false } });

describe.each([
  ['upright', true, 'stays'],
  ['on its side', false, 'end'],
] as const)(
  "the page opens once at each of Soirely's refusals, %s (sc-199878)",
  (_, upright, after) => {
    const show = (keysUp: boolean, refusal: number | null) => {
      act(() => root.render(<Page keysUp={keysUp} refusal={refusal} upright={upright} />));
      return settles();
    };

    it('refused, keys down, keys up, keys down, refused again', () => {
      show(false, null);
      show(true, null);
      show(true, 1);
      expect(show(false, 1)).toBe('refusalTop');
      expect(show(true, 1)).toBe('end');
      expect(show(false, 1)).toBe(after);
      show(true, 1);
      expect(show(false, 1)).toBe(after);
      expect(show(false, 2)).toBe('refusalTop');
      show(true, 2);
      show(true, 3);
      expect(show(false, 3)).toBe('refusalTop');
    });

    it('refused with the keys already down', () => {
      show(false, null);
      expect(show(false, 1)).toBe('refusalTop');
    });
  },
);

describe('the app uses it', () => {
  const messages = readFileSync(
    join('src', 'components', 'messages', 'EventMessages.tsx'),
    'utf8',
  ).replace(/\s+/gu, ' ');
  const follow = messages.slice(
    messages.indexOf('function FollowUpScroll('),
    messages.indexOf('function FootStream('),
  );
  const page = messages.slice(messages.indexOf('function NewPage('));

  it.each([
    ['New', page],
    ['a follow-up', follow],
  ])('%s counts refusals and stays upright only once the keys have come back up', (_, source) => {
    expect(source).toContain('useRefusalLeft(stopRefused ? refusals : null, keysUp)');
    expect(source).toContain('staysNow.current = stopOnPage && refusalLeft;');
    expect(source).toContain('const keysWentDown = typedOnPage.current && sendOnPage;');
  });

  it('opens New at the refusal until it is left, then stays or goes to its end', () => {
    expect(page).toContain("stopRefused && !refusalLeft ? 'stop' : fieldRefusedAt;");
    expect(page).toContain(
      "keysWentDown && staysNow.current ? { kind: 'stays' } : { kind: 'settleAfresh', refusedAt: typingOnPage ? null : refusedNow.current }",
    );
  });

  it('opens a follow-up at the refusal until it is left, then stays or goes to its end', () => {
    expect(follow).toContain('const refusalFirst = sendOnPage && stopRefused && !refusalLeft;');
    expect(follow).toContain(
      "startHold(); if (keysWentDown && staysNow.current) hold.current = holdAfter(hold.current, { kind: 'stays' });",
    );
  });

  it('settles New for its words only when they change, and not for To or a channel', () => {
    expect(page).toContain('if (was === written) return;');
    expect(page).toContain("kind: sendOnPage && sameWords ? 'audienceChanged' : 'written',");
  });
});
