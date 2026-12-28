import type { SeatingPlan } from '@soirely/api-client';
import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import type { RoomView } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { JEWELS } from '../overviewStages/overviewStagesTokens.ts';
import { AtFirstLine, Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import type { Step } from './seatingPad.ts';
import { usePadGrown } from './SeatingPadWords.tsx';
import { TablePicture } from './SeatingRoomNoPlan.tsx';
import { INK2, WideAction, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { lastSeen, story } from './seatingRoomWords.ts';

/** Its middle at a share of the room's own height, and in the middle of what is open beside it. */
function Midway({ at, right = 0, children }: { at: number; right?: number; children: ReactNode }) {
  return (
    <View style={[styles.midway, { top: `${100 * at}%`, right }]} pointerEvents="box-none">
      {children}
    </View>
  );
}

const PICTURE = 195;

function Card({ wide, children, testID }: { wide: number; children: ReactNode; testID: string }) {
  return (
    <View style={[styles.card, { width: wide }]} testID={testID}>
      <TablePicture wide={PICTURE} />
      {children}
    </View>
  );
}

/** No plan yet: somebody who may only look reads why where the buttons were. */
export function NoPlanHere({
  starts,
  upright,
  act,
  onElse,
}: {
  starts: boolean;
  upright: boolean;
  act: (step: Step) => void;
  onElse: (what: string) => void;
}) {
  const { t } = useSpeech();
  const grown = usePadGrown();
  const layout = t('seating.layouts.startFrom');

  const card = (
    <Card wide={440} testID="demo.seatingPad.noPlan">
      <Words
        size={20}
        line={1.25}
        weight="bold"
        tracking={-0.01}
        accessible
        accessibilityRole="header"
        style={[shared.centred, styles.title, grown && styles.titleGrown]}
      >
        {t('seating.noPlan')}
      </Words>
      <Words
        size={15}
        line={1.45}
        ink={INK2}
        accessible
        style={[shared.centred, styles.line, grown && styles.lineGrown]}
      >
        {starts ? t('seating.noPlanLine') : story(t, 'startingNeeds')}
      </Words>
      {starts && (
        <View style={styles.actions}>
          <WideAction
            label={t('seating.startPlan')}
            onPress={() => act({ act: 'startPlan' })}
            testID="demo.seatingPad.startPlan"
          />
          <WideAction
            kind="tint"
            label={layout}
            onPress={() => onElse(layout)}
            testID="demo.seatingPad.startFrom"
          />
        </View>
      )}
    </Card>
  );
  if (!grown) return <Midway at={upright ? 0.42 : 0.46}>{card}</Midway>;

  return (
    <ScrollView style={StyleSheet.absoluteFill} contentContainerStyle={styles.scrolls}>
      {card}
    </ScrollView>
  );
}

/** Behind the form that starts the plan. */
export function RoomToCome({ right }: { right: number }) {
  const { t } = useSpeech();

  return (
    <Midway at={0.38} right={right}>
      <Words size={15} line={1.45} ink={INK2} accessible style={[shared.centred, styles.toCome]}>
        {t('seating.appearsHere')}
      </Words>
    </Midway>
  );
}

/** A room with nothing to sit at. It takes no press, so the room under it still moves and zooms. */
export function EmptyRoom({
  adds,
  right,
  bottom,
}: {
  adds: boolean;
  right: number;
  bottom: number;
}) {
  const { t } = useSpeech();
  const grown = usePadGrown();

  return (
    <View style={[StyleSheet.absoluteFill, { bottom }]} pointerEvents="none">
      <Midway at={0.54} right={right}>
        <Card wide={400} testID="demo.seatingPad.empty">
          <Words
            size={15}
            line={1.45}
            ink={INK2}
            accessible
            style={[shared.centred, styles.line, styles.emptyLine, grown && styles.lineGrown]}
          >
            {story(t, adds ? 'barAbove' : 'noTables')}
          </Words>
        </Card>
      </Midway>
    </View>
  );
}

/** A notice in one row, with its one way out at the end of it, or under it where the words need the row. */
function JewelRow({
  jewel,
  mark,
  title,
  words,
  action,
  alerts = false,
  style,
  testID,
}: {
  jewel: 'ruby' | 'topaz' | 'slate';
  mark: 'x' | 'lock' | 'wifiOff';
  title?: string;
  words: string;
  action?: { label: string; onPress: () => void; testID: string };
  alerts?: boolean;
  style: StyleProp<ViewStyle>;
  testID: string;
}) {
  const grown = usePadGrown();
  const size = useMarkSize(20);
  const tile = useMarkSize(36);
  const out = action != null && (
    <Pressable
      onPress={action.onPress}
      style={({ pressed }) => [
        styles.noticeAction,
        grown && styles.noticeActionUnder,
        pressed && shared.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      testID={action.testID}
    >
      <Words size={14} line={1.2} weight="semibold" ink={JEWELS[jewel][0]}>
        {action.label}
      </Words>
    </Pressable>
  );

  return (
    <View
      style={[styles.notice, grown && styles.noticeGrown, jewelled(jewel, 24, 0.22), style]}
      accessibilityRole={alerts ? 'alert' : undefined}
      testID={testID}
    >
      <AtFirstLine on={grown} words={15} line={title == null ? 1.4 : 1.35} mark={tile}>
        <View style={[styles.noticeMark, { width: tile, height: tile }]}>
          {mark === 'wifiOff' ? (
            <Mark name={mark} size={size} ink={tokens.colorInkOnDark} weight={2.4} />
          ) : (
            <KitMark name={mark} size={size} ink={tokens.colorInkOnDark} weight={2.4} />
          )}
        </View>
      </AtFirstLine>
      <View style={shared.grow}>
        <View accessible accessibilityLabel={title == null ? words : `${title}. ${words}`}>
          {title != null && (
            <Words size={15} line={1.35} weight="bold" ink={tokens.colorInkOnDark} figures>
              {title}
            </Words>
          )}
          <Words
            size={15}
            line={1.4}
            weight={title == null ? 'semibold' : 'medium'}
            ink={tokens.colorInkOnDark}
          >
            {words}
          </Words>
        </View>
        {grown && out}
      </View>
      {!grown && out}
    </View>
  );
}

export function NotLoaded({ act }: { act: (step: Step) => void }) {
  const { t } = useSpeech();
  const words = t('seating.failed');
  useReadOut(words, { interrupts: true });

  return (
    <Midway at={0.4}>
      <JewelRow
        jewel="ruby"
        mark="x"
        words={words}
        action={{
          label: t('seating.tryAgain'),
          onPress: () => act({ act: 'read' }),
          testID: 'demo.seatingPad.readAgain',
        }}
        alerts
        style={styles.failed}
        testID="demo.seatingPad.notLoaded"
      />
    </Midway>
  );
}

function Bone({ style }: { style: StyleProp<ViewStyle> }) {
  return <View style={[styles.bone, style]} />;
}

/** The outline of the bars and of a room, where they will stand. */
export function RoomLoading({
  plan,
  view: { s, ox, oy },
  upright,
}: {
  plan: SeatingPlan;
  view: RoomView;
  upright: boolean;
}) {
  const { t } = useSpeech();
  const words = t('seating.loading');
  const round = TABLE_CM * s;
  useReadOut(words);

  return (
    <View
      style={StyleSheet.absoluteFill}
      accessible
      accessibilityLabel={words}
      accessibilityState={{ busy: true }}
      testID="demo.seatingPad.loading"
    >
      <View
        style={[
          styles.outline,
          { left: ox, top: oy, width: plan.widthCm * s, height: plan.lengthCm * s },
        ]}
      />
      {plan.features
        .filter(({ kind }) => kind === 'stage')
        .map(({ id, xCm, yCm, widthCm, lengthCm }) => (
          <Bone
            key={id}
            style={{
              left: ox + (xCm - widthCm / 2) * s,
              top: oy + (yCm - lengthCm / 2) * s,
              width: widthCm * s,
              height: lengthCm * s,
              borderRadius: 8,
            }}
          />
        ))}
      {plan.tables
        .filter(({ shape }) => shape === 'round')
        .map(({ id, xCm, yCm }) => (
          <Bone
            key={id}
            style={{
              left: ox + xCm * s - round / 2,
              top: oy + yCm * s - round / 2,
              width: round,
              height: round,
              borderRadius: round / 2,
            }}
          />
        ))}
      <Bone style={[styles.barBone, upright && { width: 640 }]} />
      <Bone style={[styles.countBone, upright && { top: 84 }]} />
      <Bone style={styles.zoomBone} />
    </View>
  );
}

/** What holds for the whole plan, over the zoom at the foot of the room. */
export function PlanNotice({
  kind,
  bottom,
  upright,
}: {
  kind: 'viewOnly' | 'offline';
  bottom: number;
  upright: boolean;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const style = [styles.placed, { bottom, width: upright ? 560 : 480 }];
  const since = lastSeen(speech);
  const need = t('seating.changesNeedConnection');
  useReadOut(kind === 'offline' ? `${since}. ${need}` : null);
  if (kind === 'viewOnly')
    return (
      <JewelRow
        jewel="slate"
        mark="lock"
        words={t('seating.readOnly')}
        style={style}
        testID="demo.seatingPad.viewOnly"
      />
    );

  return (
    <JewelRow
      jewel="topaz"
      mark="wifiOff"
      title={since}
      words={need}
      style={style}
      testID="demo.seatingPad.offline"
    />
  );
}

const TABLE_CM = 180;
const BONE = '#EEEEF4';

const styles = StyleSheet.create({
  midway: {
    position: 'absolute',
    left: 0,
    alignItems: 'center',
    transform: [{ translateY: '-50%' }],
  },
  card: {
    maxWidth: '100%',
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  scrolls: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  title: { marginTop: 16, maxWidth: 340 },
  titleGrown: { maxWidth: '100%' },
  line: { marginTop: 6, maxWidth: 220 },
  emptyLine: { marginTop: 20 },
  lineGrown: { maxWidth: 360 },
  actions: { width: 360, maxWidth: '100%', gap: 10, marginTop: 20 },
  toCome: { width: 380, maxWidth: '100%' },
  failed: { width: 420, maxWidth: '100%' },
  bone: { position: 'absolute', backgroundColor: BONE },
  outline: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: LOOK.hair,
    borderRadius: 6,
    backgroundColor: tokens.colorCard,
  },
  barBone: { left: 16, top: 12, width: 612, height: 56, borderRadius: 28 },
  countBone: { right: 16, top: 20, width: 176, height: 48, borderRadius: 24 },
  zoomBone: { left: 16, bottom: 20, width: 238, height: 48, borderRadius: 24 },
  placed: { position: 'absolute', left: 16 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  noticeGrown: { alignItems: 'flex-start' },
  noticeActionUnder: { alignSelf: 'flex-start', maxWidth: '100%', marginTop: 10 },
  noticeMark: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  noticeAction: {
    minHeight: 44,
    maxWidth: '50%',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
});
