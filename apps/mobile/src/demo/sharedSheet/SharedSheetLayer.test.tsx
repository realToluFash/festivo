// @vitest-environment jsdom
import { type ComponentProps, useContext } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TitleCap } from '../../components/Text.tsx';
import { currencyRows } from '../events/EventsSample.ts';
import { Text, device, scrollTo } from '../laidOutForTests.tsx';
import { type Layout, pageForTests } from '../serviceForTests.tsx';
import { SharedSheet } from './SharedSheetLayer.tsx';
import { FAR_DOWN } from './sharedSheetRules.ts';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
const keys = vi.hoisted(() => ({ cover: 0 }));
vi.mock('react-native', async () => {
  const { useRef } = await import('react');
  const laid = await import('../laidOutForTests.tsx');

  return {
    ...laid,
    StyleSheet: { ...laid.StyleSheet, absoluteFill: { position: 'absolute', height: 852 } },
    // A device tells of the content's size only when it changes, not as it scrolls.
    ScrollView: function Scroll({
      onContentSizeChange: sized,
      ...props
    }: ComponentProps<typeof laid.ScrollView>) {
      const was = useRef(0);

      return (
        <laid.ScrollView
          {...props}
          onContentSizeChange={(wide, tall) => {
            if (was.current === tall) return;
            was.current = tall;
            sized?.(wide, tall);
          }}
        />
      );
    },
  };
});
vi.mock('react-native-svg', async () => (await parts()).svg);
vi.mock('react-native-safe-area-context', async () => (await parts()).safeArea);
vi.mock('../../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('../../components/settingsShell.ts', async () => (await parts()).settingsShell);
vi.mock('../../components/Screen.tsx', async () => (await parts()).screen);
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
}));
vi.mock('../../components/Summary.tsx', async () => ({
  TextAction: (await import('../laidOutForTests.tsx')).Pressable,
}));
vi.mock('../../components/SummaryRows.tsx', async () => {
  const { Pressable } = await import('../laidOutForTests.tsx');

  return {
    Row: ({ testID }: { testID: string }) => <Pressable style={{ height: 52 }} testID={testID} />,
  };
});
vi.mock('../../components/Title.tsx', async () => ({
  Title: (await import('../laidOutForTests.tsx')).Text,
}));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysCover: () => ({ cover: keys.cover, room: null, measure: () => undefined }),
}));

const { begin, draw, end, rest, there, topOf, wait, wordsOf } = pageForTests();
const CODES = currencyRows('')
  .map((one) => one.code)
  .slice(-40);
const LARGEST = 3.571;
const SHOWN = 1000;
const LIST = 'sheet.rows';
const CHOSEN = `sheet.${FAR_DOWN.currency}`;

function Box() {
  return <Text testID="sheet.cap">{useContext(TitleCap) ?? 'none'}</Text>;
}
const open = (query = '', shown: readonly string[] = CODES, layout: Layout = 'phone') =>
  draw(
    <SharedSheet
      picker="currency"
      title="Currency"
      cancel="Cancel"
      onClose={() => undefined}
      box={<Box />}
      query={query}
      takesCaret
      rows={shown.map((code) => ({
        key: code,
        title: code,
        on: code === FAR_DOWN.currency,
        mark: 'radio',
        onPress: () => undefined,
        testID: `sheet.${code}`,
      }))}
      chosen={shown.includes(FAR_DOWN.currency) ? shown.indexOf(FAR_DOWN.currency) : null}
      testID="sheet"
    />,
    layout,
  );
const styleOf = (id: string) =>
  JSON.parse(there(id).dataset.laid ?? '{}') as { height?: number; opacity?: number };
const boxOf = (id: string) => there(id).getBoundingClientRect();
const showsChosen = () => {
  const [list, row] = [boxOf(LIST), boxOf(CHOSEN)];

  return row.top >= list.top && row.bottom <= list.bottom;
};

beforeEach(() => {
  begin();
  keys.cover = 0;
  device.fontScale = 1;
});
afterEach(() => {
  end();
  device.fontScale = 1;
});

describe('the shared sheet over the keys (sc-190499)', () => {
  it('opens with the checked row whole', () => {
    open();
    wait(SHOWN);

    expect(showsChosen()).toBe(true);
    expect(styleOf(LIST).opacity).toBeUndefined();
  });

  it('places the checked row again once the keys have shortened the list', () => {
    open();
    wait(SHOWN);
    device.height = 420;
    rest();
    // Android keeps the scroll of the taller list as it shortens.
    scrollTo(there(LIST), 0);
    rest();
    expect(showsChosen()).toBe(false);
    wait(SHOWN);

    expect(showsChosen()).toBe(true);
  });

  it('goes back to the first match when a query is typed', () => {
    open();
    wait(SHOWN);
    expect(topOf(`sheet.${CODES[0]}`)).toBeLessThan(topOf(LIST));
    open('a');
    wait(SHOWN);

    expect(topOf(`sheet.${CODES[0]}`)).toBeGreaterThanOrEqual(topOf(LIST));
  });

  it('caps every word in it at its title’s size at the largest text, and none at the default', () => {
    open();
    expect(wordsOf('sheet.cap')).toBe('none');
    end();
    begin();
    device.fontScale = LARGEST;
    open();

    expect(wordsOf('sheet.cap')).toBe('37');
  });

  it('keeps its height at the largest text when a query leaves one match', () => {
    device.fontScale = LARGEST;
    keys.cover = 260;
    open();
    const was = styleOf('sheet.sheet').height;
    open('naira', ['NGN']);

    expect(was).toBeGreaterThan(0);
    expect(styleOf('sheet.sheet').height).toBe(was);
  });
});
