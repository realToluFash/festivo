import { type RefObject, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Back } from '../SettingsParts.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { barTitlePlace } from './barTitlePlace.ts';

/** A page's one bar on a phone, ‹ Messages with its title beside it, centred while it fits and cut short, never wrapped (sc-32077). */
export function PhoneBar({
  title,
  onBack,
  backLabel,
  headRef,
  headFirst = false,
  testID,
}: {
  title: string;
  onBack: () => void;
  backLabel: string;
  headRef: RefObject<TextHandle | null>;
  /** A screen reader reads the title before the way back, as an opened conversation's focus order has it (sc-125896). */
  headFirst?: boolean;
  testID: string;
}) {
  const [sides, setSides] = useState({ nav: 0, left: 0, right: 0, title: 0 });
  const place = barTitlePlace(sides, false, tokens.spaceXl);
  const back = (
    <View
      onLayout={(event) => setSides((now) => ({ ...now, left: event.nativeEvent.layout.width }))}
    >
      <Back label={backLabel} onPress={onBack} testID={testID} />
    </View>
  );
  const head = (
    <View
      style={[
        styles.title,
        !place.centred && styles.titleStart,
        { left: place.left, right: place.right },
      ]}
      pointerEvents="none"
    >
      <Text ref={headRef} size={17} weight="bold" numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );

  return (
    <View
      style={styles.bar}
      onLayout={(event) => setSides((now) => ({ ...now, nav: event.nativeEvent.layout.width }))}
    >
      <Text
        size={17}
        weight="bold"
        numberOfLines={1}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.measure}
        onLayout={(event) => setSides((now) => ({ ...now, title: event.nativeEvent.layout.width }))}
      >
        {title}
      </Text>
      {headFirst && head}
      {back}
      {!headFirst && head}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  title: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleStart: { alignItems: 'flex-start' },
  measure: { position: 'absolute', top: 0, left: 0, opacity: 0 },
});
