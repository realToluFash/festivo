import type { ReactNode, RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeysUp } from '../../components/keyboardWatch.ts';
import { tokens } from '../../theme/tokens.ts';
import { useArrival } from '../layerHooks.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import {
  type BodyHandle,
  LayerBody,
  Over,
  SHEET_TOP,
  useWholeWindow,
} from '../writeToGuests/WriteLayer.tsx';
import { SheetBar } from '../writeToGuests/WriteParts.tsx';

const TOAST_ROOM = 96;

/** A phone's sheet with its title and its way back. `height` is the board's; at larger text, or over the keys, it takes the room there is. */
export function Sheet({
  title,
  back,
  end,
  height = null,
  close = false,
  covered = false,
  bar = null,
  handle,
  onClose,
  children,
  testID,
}: {
  title: string;
  back: string;
  end?: ReactNode;
  height?: number | null;
  /** What follows the title is a line about it, so it stands close under it. */
  close?: boolean;
  covered?: boolean;
  /** Inside the sheet, or a screen reader that keeps to the sheet never reaches it. What floats leaves room to scroll the last row clear of it. */
  bar?: { shows: ReactNode; floats: boolean } | null;
  handle?: RefObject<BodyHandle | null>;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const insets = useSafeAreaInsets();
  const window = useWholeWindow();
  const keys = useKeysUp();
  const stacked = useStacked();
  const titleRef = useArrival(covered);
  const whole = height == null || keys || stacked;
  const drop = whole ? 0 : Math.max(0, window.height - insets.top - SHEET_TOP - height);

  return (
    <Over
      form="panel"
      tall={height != null}
      drop={drop}
      covered={covered}
      onClose={onClose}
      head={
        <SheetBar
          title={title}
          titleRef={titleRef}
          back={back}
          onBack={onClose}
          end={end}
          stacked={stacked}
          gutter={tokens.spaceXxl}
          testID={testID}
        />
      }
      testID={testID}
    >
      <LayerBody
        hugs={height == null}
        {...(handle != null && { handle })}
        foot={
          bar?.floats === false
            ? tokens.space5xl
            : Math.max(insets.bottom, tokens.space5xl) + (bar == null ? 0 : TOAST_ROOM)
        }
        testID={`${testID}.body`}
      >
        <View style={[styles.body, close && styles.close]}>{children}</View>
      </LayerBody>
      {bar?.shows}
    </Over>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12, paddingTop: 8, paddingHorizontal: tokens.spaceXxl },
  close: { paddingTop: 0 },
});
