// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NO_NEEDS, NW } from './GuestNeeds.ts';
import { NeedsSection } from './GuestNeedsParts.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const device = vi.hoisted(() => ({ kind: 'phone' }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => device }));
vi.mock('../../components/AccountCard.tsx', () => ({ LineIcon: () => null }));
vi.mock('../../components/Field.tsx', async () => ({
  ...(await drawn()).FIELD,
  Field: (await drawn()).Drawn,
  FieldError: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Summary.tsx', () => ({ Row: () => null }));
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).Drawn }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('Needs on a page outside Settings', () => {
  it.each(['phone', 'tabletPortrait', 'tabletLandscape'])('opens on a %s', (kind) => {
    device.kind = kind;
    act(() =>
      root.render(
        <NeedsSection
          title="Needs"
          needs={NO_NEEDS}
          onChange={() => undefined}
          open
          onToggle={() => undefined}
          lines={{}}
          testID="needs"
        />,
      ),
    );

    expect(host.textContent).toContain(NW.allergies);
  });
});
