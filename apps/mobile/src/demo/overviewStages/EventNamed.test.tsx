// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REACT_NATIVE } from '../addingGuests/drawnForTests.tsx';
import { EventNamed } from './EventNamed.tsx';
import { TOLD } from './overviewStagesSample.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('./StageMarks.tsx', async () => (await drawn()).MARKS);

const { Pressable, View } = REACT_NATIVE;
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** Whatever is lowest in the tree is on top, and a press goes past what takes none to what is under it. */
function pressWhere(...testIDs: string[]): void {
  const under = testIDs
    .map((testID) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`))
    .findLast((view) => view?.closest('[data-pointers="none"]') === null);
  act(() => under?.click());
}

describe('the event’s line where it comes over a button', () => {
  it('leaves the press to the button, and is still there to be read', () => {
    const cancel = vi.fn();
    act(() =>
      root.render(
        <View>
          <Pressable onPress={cancel} testID="cancel" />
          <EventNamed event={TOLD.planning.event} language="en" testID="event" />
        </View>,
      ),
    );
    pressWhere('cancel', 'event');

    expect(cancel).toHaveBeenCalledOnce();
    const line = host.querySelector('[data-testid="event"]');
    expect(line?.textContent).toMatch(/^Adaeze & Tunde’s wedding/u);
    expect(line?.closest('[data-unheard="true"]')).toBeNull();
  });
});
