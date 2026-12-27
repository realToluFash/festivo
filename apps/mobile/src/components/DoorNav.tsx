import { type RefObject, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { navSide, titleBeside } from '../layout/doorNav.ts';
import { NAV_LEAST } from '../layout/focusedHeader.ts';
import { tokens } from '../theme/tokens.ts';
import { Back } from './SettingsParts.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { MeasuredWords } from './Title.tsx';

/** The phone's top on Check-in: the title centred between the back pill and its mirror while it fits there, and on its own row under the pill once it does not (sc-31780). */
export function DoorNav({
  title,
  titleRef,
  label,
  onBack,
  backTestID,
  testID,
}: {
  title: string;
  titleRef?: RefObject<TextHandle | null>;
  label: string;
  onBack: () => void;
  backTestID?: string;
  testID: string;
}) {
  const [width, setWidth] = useState(0);
  const [back, setBack] = useState(0);
  const [drawn, setDrawn] = useState(0);
  const side = navSide(back);
  const beside = titleBeside({ width, back, title: drawn });

  return (
    <View style={styles.bar} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <MeasuredWords
        words={[title]}
        size={17}
        weight="bold"
        onWidth={(_, measured) => setDrawn(measured)}
      />
      <View style={styles.row}>
        <View style={styles.back} onLayout={(event) => setBack(event.nativeEvent.layout.width)}>
          <Back
            label={label}
            onPress={onBack}
            {...(backTestID != null && { testID: backTestID })}
          />
        </View>
      </View>
      {/* One element in both places: a title mounted again on moving would lose the screen reader's focus. */}
      <View
        style={beside ? [styles.beside, back > 0 && { left: side, right: side }] : styles.under}
        pointerEvents="none"
        testID={`${testID}.${beside ? 'beside' : 'under'}`}
      >
        <Text ref={titleRef} size={17} weight="bold" accessibilityRole="header">
          {title}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  row: {
    // The bar's border is its 52nd point.
    minHeight: NAV_LEAST - 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceSm,
  },
  // Without the shrink a long name at a large text size runs off the screen, and Back never learns the room it steps down to.
  back: { flexShrink: 1, minWidth: 0 },
  under: { paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceSm },
  beside: {
    position: 'absolute',
    left: 120,
    right: 120,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
