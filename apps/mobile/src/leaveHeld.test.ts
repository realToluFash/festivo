import { ApiError } from '@soirely/api-client';
import { NotReached } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  failedReadKeepsPage,
  holdLeaving,
  keptEditing,
  leaveInFront,
  leaveThen,
  leaveWithoutAsking,
} from './leaveHeld.ts';

function answered500(): ApiError {
  const problem = { type: 'about:blank', title: 'Server error.', status: 500 };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status: 500 }));
}

describe('leaving a screen with unsaved work', () => {
  it('goes at once when nothing holds it', () => {
    const went: string[] = [];

    leaveThen(() => went.push('/events'));

    expect(went).toEqual(['/events']);
  });

  it('asks the holding screen, and goes only when it calls go', () => {
    const went: string[] = [];
    const asked: (() => void)[] = [];
    const release = holdLeaving((go) => asked.push(go));

    leaveThen(() => went.push('/'));
    expect(went).toEqual([]);

    asked[0]?.();
    expect(went).toEqual(['/']);
    release();
  });

  it('stays without offering a discard while the form is sending, and asks once it settles', () => {
    const went: string[] = [];
    const asked: (() => void)[] = [];
    const stayed: string[] = [];
    let sending = true;
    const release = holdLeaving(
      (go) => asked.push(go),
      undefined,
      undefined,
      () => sending,
    );

    leaveThen(
      () => went.push('/'),
      () => stayed.push('send'),
    );
    expect(asked).toEqual([]);
    expect(stayed).toEqual(['send']);

    sending = false;
    leaveThen(() => went.push('/'));
    expect(asked).toHaveLength(1);
    asked[0]?.();
    expect(went).toEqual(['/']);
    release();
  });

  it('tells the destination the screen was discarded only when it asked', () => {
    const discarding: boolean[] = [];

    leaveThen((discarded) => discarding.push(discarded));
    const release = holdLeaving((go) => go());
    leaveThen((discarded) => discarding.push(discarded));
    release();

    expect(discarding).toEqual([false, true]);
  });

  it('goes at once after the reader has left, though the screen is still mounted', () => {
    const went: string[] = [];
    const asked: (() => void)[] = [];
    holdLeaving((go) => asked.push(go));

    leaveThen(() => went.push('/'));
    asked[0]?.();
    leaveThen(() => went.push('/settings'));

    expect(asked).toHaveLength(1);
    expect(went).toEqual(['/', '/settings']);
  });

  it('goes at once again once the screen lets go', () => {
    const went: string[] = [];
    const release = holdLeaving(() => {});

    release();
    leaveThen(() => went.push('/settings'));

    expect(went).toEqual(['/settings']);
  });

  it('keeps a newer hold when an older one lets go', () => {
    const went: string[] = [];
    const releaseOlder = holdLeaving(() => {});
    const releaseNewer = holdLeaving(() => {});

    releaseOlder();
    leaveThen(() => went.push('/'));

    expect(went).toEqual([]);
    releaseNewer();
  });
});

describe('one ask at a time (sc-82245)', () => {
  it('does nothing for a second way out while the ask is open, and tells it so', () => {
    const went: string[] = [];
    const stayed: string[] = [];
    const asked: (() => void)[] = [];
    const release = holdLeaving((go) => asked.push(go));

    leaveThen(() => went.push('/events'));
    leaveThen(
      () => went.push('/settings'),
      () => stayed.push('/settings'),
    );

    expect(asked).toHaveLength(1);
    expect(stayed).toEqual(['/settings']);
    asked[0]?.();
    expect(went).toEqual(['/events']);
    release();
  });

  it('keeps editing: the way out stays put, and taking it again asks again', () => {
    const went: string[] = [];
    const stayed: string[] = [];
    const asked: (() => void)[] = [];
    const release = holdLeaving((go) => asked.push(go));

    leaveThen(
      () => went.push('/events'),
      () => stayed.push('/events'),
    );
    keptEditing();
    leaveThen(() => went.push('/events'));

    expect(went).toEqual([]);
    expect(stayed).toEqual(['/events']);
    expect(asked).toHaveLength(2);
    release();
  });

  it('lets the screen go before going, so leaving does not ask twice', () => {
    const order: string[] = [];
    const release = holdLeaving(
      (go) => go(),
      () => order.push('dropped'),
    );

    leaveThen(() => order.push('went'));

    expect(order).toEqual(['dropped', 'went']);
    release();
  });

  it('shuts the form before the way out, which may leave its screen mounted', () => {
    const order: string[] = [];
    const release = holdLeaving(
      (go) => go(),
      () => order.push('dropped'),
      () => order.push('closed'),
    );

    leaveThen(() => order.push('went to the screen already open'));

    expect(order).toEqual(['dropped', 'closed', 'went to the screen already open']);
    release();
  });

  it('leaves the form to go with its screen when the way out removes that screen', () => {
    const order: string[] = [];
    const release = holdLeaving(
      (go) => go(),
      () => order.push('dropped'),
      () => order.push('closed'),
    );

    leaveThen(() => order.push('removed'), undefined, true);

    expect(order).toEqual(['dropped', 'removed']);
    release();
  });

  it('does not ask when the session ended without the reader choosing it', () => {
    const went: string[] = [];
    const dropped: string[] = [];
    holdLeaving(
      () => went.push('asked'),
      () => dropped.push('dropped'),
    );

    leaveWithoutAsking();
    leaveThen(() => went.push('/welcome'));

    expect(dropped).toEqual(['dropped']);
    expect(went).toEqual(['/welcome']);
  });
});

describe('a form over a draft held under it (sc-202199)', () => {
  function heldTwice() {
    const order: string[] = [];
    const asked: (() => void)[] = [];
    const hold = (name: string) =>
      holdLeaving(
        (go) => {
          order.push(`${name} asked`);
          asked.push(go);
        },
        () => order.push(`${name} dropped`),
        () => order.push(`${name} closed`),
      );

    return { order, asked, releaseDraft: hold('draft'), releaseForm: hold('form') };
  }

  it('asks about the form in front, then the draft, before going', () => {
    const { order, asked } = heldTwice();

    leaveThen(() => order.push('went'), undefined, true);
    asked[0]?.();
    asked[1]?.();

    expect(order).toEqual([
      'form asked',
      'form dropped',
      'form closed',
      'draft asked',
      'draft dropped',
      'went',
    ]);
  });

  it('still holds the draft once the form in front lets go', () => {
    const { order, releaseDraft, releaseForm } = heldTwice();

    releaseForm();
    leaveThen(() => order.push('went'));

    expect(order).toEqual(['draft asked']);
    releaseDraft();
  });

  it('asks nothing about the draft on the form’s own Cancel, changed or not', () => {
    const { order, asked, releaseDraft } = heldTwice();

    leaveInFront(false, () => order.push('unchanged form closed'));
    leaveInFront(true, () => undefined);
    asked[0]?.();

    expect(order).toEqual(['unchanged form closed', 'form asked', 'form dropped', 'form closed']);
    leaveThen(() => order.push('went'));
    expect(order.at(-1)).toBe('draft asked');
    releaseDraft();
  });

  it('lets every hold go when the session ends', () => {
    const { order } = heldTwice();

    leaveWithoutAsking();
    leaveThen(() => order.push('went'));

    expect(order).toEqual(['draft dropped', 'form dropped', 'went']);
  });
});

describe('a re-read of a loaded page that fails (sc-7579)', () => {
  it('keeps the page while a form holds unsaved work, though Soirely answered', () => {
    const release = holdLeaving(() => undefined);

    expect(failedReadKeepsPage(answered500())).toBe(true);
    release();
  });

  it('shows the failure once no form holds work', () => {
    const release = holdLeaving(() => undefined);
    release();

    expect(failedReadKeepsPage(answered500())).toBe(false);
  });

  it('keeps the page when the read never reached Soirely', () => {
    expect(failedReadKeepsPage(new NotReached())).toBe(true);
  });
});
