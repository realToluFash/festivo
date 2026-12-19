import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sheetKeepsScroll } from './sheetKeepsScroll.ts';

const sheet = readFileSync(join('src', 'components', 'Sheet.tsx'), 'utf8');
const start = sheet.indexOf('function SheetFrame(');
const frame = sheet.slice(start, sheet.indexOf('\n}\n', start));
const fill = frame.slice(
  frame.indexOf('style={styles.fill}'),
  frame.indexOf('<View', frame.indexOf('style={styles.fill}')),
);

describe('A drag inside a sheet with the keys up (sc-138190)', () => {
  it('keeps the scroll while a finger is down', () => {
    expect(sheetKeepsScroll(1)).toBe(true);
    expect(sheetKeepsScroll(2)).toBe(true);
  });

  it('lets a momentum scroll go, so the next tap still reaches the sheet', () => {
    expect(sheetKeepsScroll(0)).toBe(false);
  });

  it('claims the scroll at the edge of the modal, before the screen behind it is asked', () => {
    expect(fill).toMatch(
      /\{\.\.\.\{ onScrollShouldSetResponder: \(\) => sheetKeepsScroll\(fingers\.current\) \}\}/u,
    );
    for (const handler of ['onTouchStart', 'onTouchEnd', 'onTouchCancel']) {
      expect(fill).toMatch(
        new RegExp(
          `${handler}=\\{\\(event\\) => \\{\\s+fingers\\.current = event\\.nativeEvent\\.touches\\.length;`,
          'u',
        ),
      );
    }
  });

  it('keeps what it claimed until the lift, so a later scroll event cannot hand the finger to the screen', () => {
    expect(fill).toMatch(/onResponderTerminationRequest=\{\(\) => false\}/u);
  });

  it('leaves no release on the claiming view that could close the keys', () => {
    expect(fill).not.toMatch(/onResponderRelease|Keyboard\.dismiss|blur/u);
  });
});

const dragStart = sheet.indexOf('function sheetDrag(');
const drag = sheet.slice(dragStart, sheet.indexOf('\n}\n', dragStart));

describe('A drag that lands in the strip and rises, with the keys up (sc-138190)', () => {
  it('is claimed by the sheet, so the held scroll never reads its lift as a tap', () => {
    expect(drag).toMatch(
      /onMoveShouldSetPanResponderCapture: \(\{ nativeEvent \}\) =>\s+dragsDown\(nativeEvent\) \|\| rose \|\| rises\(nativeEvent\)/u,
    );
    expect(drag).toMatch(/if \(rises\(nativeEvent\)\) \{\s+rose = true;/u);
    expect(drag).toMatch(/rose = false;\s+const from = pageY - frame\.top;/u);
  });
});

describe('A downward drag from the strip with the keys up (sc-195433)', () => {
  it('blocks the native scroll from the first qualifying move', () => {
    expect(drag).toMatch(
      /onShouldBlockNativeResponder: \(\{ nativeEvent \}\) => dragsDown\(nativeEvent\)/u,
    );
    expect(drag).toMatch(/touch\.dragging \|\|\s+sheetDragStarts\(/u);
  });

  it('uses the release to classify the drag when no qualifying move reached the sheet', () => {
    expect(drag).toMatch(
      /onTouchEnd: \(\{ nativeEvent \}: GestureResponderEvent\) => \{\s+const ended = touch;\s+const dragged = dragsDown\(nativeEvent\);/u,
    );
  });

  it('dismisses the Android keyboard before closing the sheet', () => {
    expect(frame).toMatch(
      /const drag = useSheetDrag\(\{[^}]*onClose: \(\) => \{\s+if \(Platform\.OS === 'android' && keysUp\) putKeysAway\(\);\s+onClose\(\);\s+\}/u,
    );
  });
});
