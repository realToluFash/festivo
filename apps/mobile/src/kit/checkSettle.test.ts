import { describe, expect, it } from 'vitest';

import { draggedAfter, settleTo } from './checkSettle.ts';

describe('settleTo (sc-126757, sc-137714)', () => {
  it('keeps the end of the conversation in view while no check is held', () => {
    expect(settleTo({ heldAtTop: false, dragged: false, measured: true })).toBe('end');
    expect(settleTo({ heldAtTop: false, dragged: true, measured: true })).toBe('end');
  });

  it('opens a held check at its top once it is measured', () => {
    expect(settleTo({ heldAtTop: true, dragged: false, measured: true })).toBe('checkTop');
    expect(settleTo({ heldAtTop: true, dragged: false, measured: false })).toBe('end');
  });

  it('leaves a held check where it was dragged', () => {
    expect(settleTo({ heldAtTop: true, dragged: true, measured: true })).toBe('stays');
  });
});

describe('draggedAfter (sc-137714)', () => {
  it('counts a drag made while the check is held', () => {
    expect(draggedAfter({ kind: 'drag', heldAtTop: true })).toBe(true);
  });

  it('does not count a drag made while writing, so Send still opens the check at its top', () => {
    const dragged = draggedAfter({ kind: 'drag', heldAtTop: false });

    expect(settleTo({ heldAtTop: true, dragged, measured: true })).toBe('checkTop');
  });

  it('starts afresh as a hold starts or ends', () => {
    expect(draggedAfter({ kind: 'holdChanged' })).toBe(false);
  });
});
