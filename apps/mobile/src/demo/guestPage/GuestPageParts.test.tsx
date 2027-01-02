// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NoticeCard } from './GuestPageParts.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Text.tsx', () => ({ TitleCap: {} }));
vi.mock('../../components/Title.tsx', () => ({ CappedWholeWords: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);

afterEach(() => vi.unstubAllGlobals());

describe('a notice over a guest’s page (sc-190519)', () => {
  it('leaves a mark in its words out of what is read aloud', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <NoticeCard
          look="ruby"
          title="In ‘Actions’ (…), choose it."
          aloud="In ‘Actions’, choose it."
          testID="notice"
        />,
      ),
    );

    expect(host.textContent).toBe('In ‘Actions’ (…), choose it.');
    expect(host.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe(
      'In ‘Actions’, choose it.',
    );
    act(() => root.unmount());
  });
});
