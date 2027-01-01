import { type RefObject, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../queue/QueueParts.tsx';
import { PATHS, shared } from './HowItsGoingParts.tsx';
import { NO_END, NO_NEXT_COURSE, OFFLINE_LINE } from './ServiceFireModel.ts';
import { NO_FIRING } from './ServiceRoomFire.ts';
import type { View as RoomView } from './ServiceRoomModel.ts';
import { fireParts, viewsA11y, viewsFor } from './serviceUprightLayout.ts';

const COURSES_IN_ALL = 4;

const MAINS_FIRED_AT = '20:12';

const underWayLine = (course: string, number: number, of: number, since: string) =>
  `Service · ${course} · course ${number} of ${of} since ${since}`;

const VIEW_WORDS: Record<RoomView, string> = {
  going: 'How it’s going',
  plan: 'Plan',
  list: 'List',
};

export function ViewButtons({
  current,
  onPick,
  upright,
  testPrefix,
  manage = true,
  going = true,
}: {
  current: RoomView;
  onPick: (v: RoomView) => void;
  upright: boolean;
  testPrefix: string;
  manage?: boolean;
  going?: boolean;
}) {
  return (
    <View
      style={[styles.views, upright && styles.viewsWrap]}
      accessibilityRole={viewsA11y(upright, false).row}
    >
      {viewsFor(manage && going).map((v) => (
        <Pressable
          key={v}
          onPress={() => onPick(v)}
          accessibilityRole={viewsA11y(upright, current === v).role}
          accessibilityState={viewsA11y(upright, current === v).state}
          style={[styles.view, current === v && styles.viewOn]}
          testID={`${testPrefix}.view.${v}`}
        >
          <Text size={15} weight={current === v ? 'bold' : 'semibold'}>
            {VIEW_WORDS[v]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** sc-4009's service line once started, for everyone who reads Service: a lead with service.manage also gets Fire and Next course, offline both stay drawn and off, the line under them saying why. */
export function FireControls({
  course,
  number,
  manage,
  online,
  wide,
  testPrefix,
  line = { of: COURSES_IN_ALL, since: MAINS_FIRED_AT },
  onFire,
  fireRef,
  answer = '',
}: {
  course: string;
  number: number;
  manage: boolean;
  online: boolean;
  wide: boolean;
  testPrefix: string;
  line?: { of: number; since: string } | undefined;
  /** Opens the Fire sheet where the room's sample has one; elsewhere Fire says that firing is not part of this demo. */
  onFire?: (() => void) | undefined;
  fireRef?: RefObject<ViewInstance | null> | undefined;
  /** What the room's last fire answered, shown until a button here says something else. */
  answer?: string | undefined;
}) {
  const [said, setSaid] = useState<{ words: string; times: number } | null>(null);
  const press = (words: string) => setSaid((last) => ({ words, times: (last?.times ?? 0) + 1 }));
  const fire = () => {
    if (onFire == null) return press(NO_FIRING);
    setSaid(null);
    onFire();
  };
  const under = said?.words ?? answer;
  const parts = fireParts(course, manage, online);
  useReadOut(said?.words ?? null, { answer: said?.times });
  return (
    <View style={styles.fire} testID={`${testPrefix}.bar`}>
      <View style={styles.line}>
        <View style={styles.phase} />
        <Text size={16} weight="semibold" style={[shared.grow, styles.number]}>
          {underWayLine(course, number, line.of, line.since)}
        </Text>
      </View>
      {parts.buttons && (
        <View style={styles.controls}>
          <PrimaryButton
            ref={fireRef}
            label={parts.label}
            off={!online}
            grow={!wide}
            onPress={fire}
            testID={`${testPrefix}.fire`}
          />
          {number < line.of ? (
            <SecondaryButton
              label="Next course"
              off={!online}
              grow={!wide}
              onPress={() => press(NO_NEXT_COURSE)}
              testID={`${testPrefix}.next`}
            />
          ) : (
            <SecondaryButton
              label="End service…"
              off={!online}
              grow={!wide}
              onPress={() => press(NO_END)}
              testID={`${testPrefix}.end`}
            />
          )}
        </View>
      )}
      {parts.offline && (
        <View style={styles.line} testID={`${testPrefix}.offline`}>
          <Glyph paths={PATHS.offline} ink={tokens.colorInk} side={16} />
          <Text size={14} weight="semibold" style={shared.grow}>
            {OFFLINE_LINE}
          </Text>
        </View>
      )}
      {online && under !== '' && (
        <Text size={14} style={shared.secondary} testID={`${testPrefix}.fire.said`}>
          {under}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  views: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 4,
    padding: 4,
    borderRadius: 26,
    backgroundColor: tokens.colorTrack,
  },
  viewsWrap: { flexWrap: 'wrap' },
  view: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewOn: { backgroundColor: tokens.colorCard },
  fire: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 24 },
  phase: { width: 12, height: 12, borderRadius: 6, backgroundColor: tokens.colorAccent },
  number: { fontVariant: ['tabular-nums'] },
});
