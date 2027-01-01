import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { PILL_TEXT, pillBack, pillWidth } from '../layout/focusedHeader.ts';
import { statusFits, statusMeasured } from '../layout/titleFit.ts';
import { tokens } from '../theme/tokens.ts';

export function EventBackSlot({
  assistantVisible,
  beside,
  children,
}: {
  assistantVisible: boolean;
  beside: BesideBackNode;
  children?: ReactNode;
}) {
  return (
    <View style={assistantVisible && children != null ? styles.withAssistant : styles.fill}>
      {children != null && <BesideBack beside={beside}>{children}</BesideBack>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  withAssistant: { flexGrow: 1, flexShrink: 1, minWidth: pillWidth(pillBack(1), 0, PILL_TEXT) },
});

/** A status beside Back that gives way to the pill: drawn there only where the pill stays whole beside it, and told where it went, so its screen draws it elsewhere when it does not fit (sc-71821). */
export interface GivesWay {
  status: ReactNode;
  /** Null until Back's row has measured it, so the screen draws it nowhere else in the frames before (sc-57731). */
  onPlaced: (beside: boolean | null) => void;
}

export type BesideBackNode = ReactNode | GivesWay;

export function givesWay(beside: BesideBackNode): beside is GivesWay {
  return typeof beside === 'object' && beside != null && 'onPlaced' in beside;
}

/** Whether Back shares its row with something it makes room for; a status that gives way never shrinks its word (sc-68778, sc-71821). */
export function shownBeside(beside: BesideBackNode): boolean {
  return beside != null && !givesWay(beside);
}

export function BesideBack({ beside, children }: { beside: BesideBackNode; children: ReactNode }) {
  if (beside === undefined) return <>{children}</>;
  if (givesWay(beside)) return <GivingWay beside={beside}>{children}</GivingWay>;

  return (
    <View style={besideRow.row}>
      {children}
      {beside}
    </View>
  );
}

/** Back laid out as if the status were not there, the status measured hidden, and drawn beside the pill only in the room left; the bell is outside this row. It stays mounted while the status comes and goes, keeping the status's last width, so where it goes is known again the frame it returns (sc-71821). The drawn status is out of the row's flow: in it, a pill that grew after the status was placed was squeezed, and Back measured the squeezed width as room enough for both (sc-74113). */
function GivingWay({ beside, children }: { beside: GivesWay; children: ReactNode }) {
  const [slot, setSlot] = useState(0);
  const [back, setBack] = useState(0);
  const [status, setStatus] = useState(0);
  const row = { room: slot, lead: back, ends: [], status, gap: tokens.spaceMd };
  const fits = statusFits(row);
  const measured = statusMeasured(row);
  const { onPlaced } = beside;

  useEffect(() => {
    if (measured) onPlaced(fits);
  }, [measured, fits, onPlaced]);
  useEffect(() => () => onPlaced(null), [onPlaced]);

  const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
    set(Math.ceil(event.nativeEvent.layout.width));

  return (
    <View style={besideRow.row} onLayout={widthOf(setSlot)}>
      <View style={besideRow.back} onLayout={widthOf(setBack)}>
        {children}
      </View>
      <View
        style={besideRow.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {beside.status != null && <View onLayout={widthOf(setStatus)}>{beside.status}</View>}
      </View>
      {fits && <View style={besideRow.end}>{beside.status}</View>}
    </View>
  );
}

/** A heading or Back at the start, something small at the far end: Back beside Refreshing…, a title beside Refreshing… (sc-27046). */
export const besideRow = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceMd,
  },
  back: { flexShrink: 1, minWidth: 0 },
  measure: { position: 'absolute', opacity: 0 },
  end: { position: 'absolute', top: 0, right: 0, bottom: 0, justifyContent: 'center' },
});
