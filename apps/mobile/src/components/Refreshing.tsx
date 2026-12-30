import { type ComponentProps, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { Text, TitleCap } from './Text.tsx';
import { Title } from './Title.tsx';

const MARK = 16;
const TURN_MS = 800;

/** A reload out on a screen that already shows what it loaded: the turning mark and "Refreshing…", the mark still when less motion is asked for (sc-27046). Where it `wraps`, as on Guests' own line, its words break only between them and the mark stays centred on the first line (sc-71821). */
export function Refreshing({
  testID,
  words,
  wraps = false,
  active = true,
}: {
  testID: string;
  /** Its words in a language other than the app's, as the demo's Portuguese states. */
  words?: string | undefined;
  wraps?: boolean;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(0));
  const [firstLine, setFirstLine] = useState(0);

  useEffect(() => {
    turn.setValue(0);
    if (reduced || !active) return;
    const run = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: TURN_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    run.start();

    return () => run.stop();
  }, [active, reduced, turn]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  const mark = (
    <Animated.View
      style={{ transform: [{ rotate }] }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`${testID}.mark`}
    >
      <Svg width={MARK} height={MARK} viewBox="0 0 16 16" fill="none">
        <Circle
          cx={8}
          cy={8}
          r={6}
          stroke={tokens.colorInkSecondary}
          strokeOpacity={0.3}
          strokeWidth={2}
        />
        <Path
          d="M8 2a6 6 0 0 1 6 6"
          stroke={tokens.colorInkSecondary}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );

  return (
    <View style={wraps ? styles.wraps : styles.row} testID={testID}>
      {wraps ? (
        <View style={[styles.markLine, firstLine > 0 && { height: firstLine }]}>{mark}</View>
      ) : (
        mark
      )}
      <Text
        size={tokens.typeBody.size}
        muted
        accessibilityRole="text"
        onTextLayout={
          wraps
            ? (event) => setFirstLine(Math.ceil(event.nativeEvent.lines[0]?.height ?? 0))
            : undefined
        }
      >
        {words ?? t('eventsScreen.refreshing')}
      </Text>
    </View>
  );
}

/** Refreshing… whose room is kept while nothing reloads, unseen and unheard, so what is under it never moves (sc-215926). */
export function KeptRefreshing({
  testID,
  showing,
  words,
}: {
  testID: string;
  showing: boolean;
  words?: string | undefined;
}) {
  return (
    <View
      style={!showing && styles.idle}
      accessibilityElementsHidden={!showing}
      importantForAccessibility={showing ? 'auto' : 'no-hide-descendants'}
    >
      <Refreshing testID={testID} words={words} wraps active={showing} />
    </View>
  );
}

export interface TitleRefresh {
  visible: boolean;
  testID: string;
}

export function RefreshingTitle({
  cap,
  refresh,
  rowStyle,
  ...title
}: ComponentProps<typeof Title> & {
  cap: number | null;
  refresh: TitleRefresh;
  rowStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.titleRow, rowStyle]}>
      <View style={styles.title}>
        <Title {...title} />
      </View>
      <View
        style={[styles.status, !refresh.visible && styles.idle]}
        accessibilityElementsHidden={!refresh.visible}
        importantForAccessibility={refresh.visible ? 'auto' : 'no-hide-descendants'}
      >
        <TitleCap.Provider value={cap}>
          <Refreshing testID={refresh.testID} wraps active={refresh.visible} />
        </TitleCap.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, flexShrink: 0 },
  wraps: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm, flexShrink: 1 },
  markLine: { justifyContent: 'center' },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceMd,
    rowGap: tokens.spaceXxs,
  },
  title: { flexGrow: 1, maxWidth: '100%' },
  status: { maxWidth: '100%' },
  idle: { opacity: 0 },
});
