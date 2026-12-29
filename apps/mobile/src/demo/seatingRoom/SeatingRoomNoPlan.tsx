import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { INK2, WideAction, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { story } from './seatingRoomWords.ts';

const [SUN, ROSE, SKY, LILAC] = ['#E3A72F', '#D96C8A', '#3B7DD8', '#8B6CD6'] as const;
const CHAIRS = [tokens.colorAccent, ROSE, SUN, SKY, LILAC, ROSE, SUN, null];
const PIECES = [
  [44, 28, 'arc', 11, -18, SUN],
  [214, 22, 'bar', 24, 24, LILAC],
  [236, 70, 'arc', 8, 200, ROSE],
  [222, 118, 'bar', 22, -40, SUN],
  [36, 104, 'bar', 20, 62, ROSE],
  [20, 62, 'arc', 7, -70, SKY],
  [66, 128, 'arc', 8, 150, LILAC],
] as const;
const [AT_X, AT_Y] = [130, 72] as const;
const WIDE = 166;

/** The boards' round table from above: seven chairs taken, one waiting. */
export function TablePicture({ wide = WIDE }: { wide?: number }) {
  return (
    <Svg
      width={wide}
      height={Math.round((wide * 140) / 260)}
      viewBox="0 0 260 140"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={AT_X} cy={AT_Y} r={60} fill={tokens.colorAccentTint} />
      {PIECES.map(([x, y, kind, size, turn, fill]) =>
        kind === 'arc' ? (
          <Path
            key={`${x}.${y}`}
            d={`M${-size} ${size / 2}A${size} ${size} 0 0 1 ${size} ${size / 2}Z`}
            fill={fill}
            transform={`translate(${x} ${y}) rotate(${turn})`}
          />
        ) : (
          <Rect
            key={`${x}.${y}`}
            x={-size / 2}
            y={-4}
            width={size}
            height={8}
            rx={4}
            fill={fill}
            transform={`translate(${x} ${y}) rotate(${turn})`}
          />
        ),
      )}
      {CHAIRS.map((fill, index) => (
        <Rect
          key={index}
          x={AT_X - 8}
          y={AT_Y - 51.5}
          width={16}
          height={11}
          rx={5}
          fill={fill ?? tokens.colorCard}
          stroke={fill == null ? LILAC : 'none'}
          strokeWidth={1.6}
          {...(fill == null && { strokeDasharray: '3 3' })}
          transform={`rotate(${index * 45} ${AT_X} ${AT_Y})`}
        />
      ))}
      <Circle cx={AT_X} cy={AT_Y + 4} r={30} fill="rgba(90,61,240,0.16)" />
      <Circle cx={AT_X} cy={AT_Y} r={30} fill={tokens.colorCard} />
      <G>
        {CHAIRS.map((_, index) => (
          <Circle
            key={index}
            cx={AT_X}
            cy={AT_Y - 21}
            r={3.4}
            fill={BOARD.colorNextBorder}
            transform={`rotate(${index * 45} ${AT_X} ${AT_Y})`}
          />
        ))}
      </G>
      <Circle cx={AT_X} cy={AT_Y} r={6.5} fill={SUN} />
      <Circle cx={AT_X} cy={AT_Y} r={2.6} fill={ROSE} />
    </Svg>
  );
}

function Ghost({ under, faded }: { under: number; faded: boolean }) {
  return (
    <View style={[styles.ghost, faded && styles.ghostFaded]}>
      <View style={styles.ghostDisc} />
      <View style={styles.ghostWords}>
        <View style={[styles.ghostBar, { width: 96 }]} />
        <View style={[styles.ghostBar, styles.ghostThin, { width: under }]} />
      </View>
    </View>
  );
}

/** No plan yet. Somebody who may only look reads why where the button was. */
export function NoPlanCard({
  starts,
  onStart,
  onFirst,
}: {
  starts: boolean;
  onStart: () => void;
  onFirst: (event: LayoutChangeEvent) => void;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(14);

  return (
    <View testID="demo.seatingRoom.noPlan">
      <View style={styles.card}>
        <TablePicture />
        <Words
          size={20}
          line={1.25}
          weight="bold"
          tracking={-0.01}
          accessible
          accessibilityRole="header"
          style={[shared.centred, styles.title]}
        >
          {t('seating.noPlan')}
        </Words>
        {starts ? (
          <>
            <Words
              size={15}
              line={1.45}
              ink={INK2}
              accessible
              style={[shared.centred, styles.line]}
            >
              {t('seating.noPlanLine')}
            </Words>
            <View style={styles.action} onLayout={onFirst}>
              <WideAction
                label={t('seating.startPlan')}
                onPress={onStart}
                testID="demo.seatingRoom.startPlan"
              />
            </View>
          </>
        ) : (
          <View style={styles.locked} onLayout={onFirst}>
            <AtFirstLine on words={13} line={1.4} mark={mark}>
              <KitMark name="lock" size={mark} ink={INK2} />
            </AtFirstLine>
            <Words size={13} line={1.4} ink={INK2} accessible style={shared.shrink}>
              {story(t, 'startingNeeds')}
            </Words>
          </View>
        )}
      </View>
      {starts && (
        <>
          <Words size={14} line={1.4} ink={INK2} accessible style={styles.caption}>
            {story(t, 'tablesShowHere')}
          </Words>
          <View
            style={styles.ghosts}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Ghost under={150} faded={false} />
            <Ghost under={110} faded />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  title: { marginTop: 12, maxWidth: 320 },
  line: { marginTop: 6, maxWidth: 300 },
  action: { alignSelf: 'stretch', marginTop: 18 },
  locked: {
    maxWidth: 300,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 14,
  },
  caption: { marginTop: 20, paddingHorizontal: 4 },
  ghosts: { gap: 8, marginTop: 10 },
  ghost: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOARD.colorLine,
    borderRadius: 16,
  },
  ghostFaded: { opacity: 0.6 },
  ghostDisc: { width: 32, height: 32, borderRadius: 16, backgroundColor: LOOK.hair },
  ghostWords: { flex: 1, minWidth: 0, gap: 7 },
  ghostBar: { maxWidth: '100%', height: 10, borderRadius: 5, backgroundColor: LOOK.hair },
  ghostThin: { height: 8 },
});
