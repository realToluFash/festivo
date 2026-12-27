import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { ReadOut, useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import type { SharePlace } from '../../components/seating/ShareTables.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { ShapeMark } from '../../components/StatusMark.tsx';
import { type TextHandle, Text } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { type ShareAct, type ShareStanding, shareByPassed } from '../../kit/tableSharing.ts';
import { dayWords } from '../../kit/todayMoment.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { type ShareWidths, checkWidth, unsureBeside } from './steadyShare.ts';

const SHARE_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
const PILL_SIDES = 22;
/** Half the turning mark and its gap, so a resting pill measures as wide as a busy one. */
const TURNING_HALF = (16 + tokens.spaceSm) / 2;

const SAID = {
  shared: 'seating.share.shared',
  stopped: 'seating.share.stopped',
  notShared: 'seating.share.notSharedText',
  refused: 'seating.share.readOnly',
} as const;

/** The product's `ShareTablesCard`, holding still while a lost answer is checked (sc-213753). */
export function SteadyShareCard({
  standing,
  sharedOn,
  by,
  today,
  unseated,
  readOnly,
  offline,
  place,
  locale,
  arriving,
  onArrived,
  setAction,
  onAsk,
  onCheck,
  onHeight,
}: {
  standing: ShareStanding;
  /** Days in the event's zone. */
  sharedOn: string | null;
  by: string | null;
  today: string;
  unseated: number;
  readOnly: boolean;
  offline: boolean;
  place: SharePlace;
  locale: string;
  /** Opened from Overview's row: a screen reader lands on the card. */
  arriving: boolean;
  onArrived: () => void;
  /** What the question and Tell guests go back to: Share or Stop, or the heading where there is neither. */
  setAction: (node: ScreenReaderTarget | null) => void;
  onAsk: (act: ShareAct) => void;
  onCheck: () => void;
  onHeight?: ((height: number) => void) | undefined;
}) {
  const { t } = useTranslation();
  const { stage, missed, refused, said } = standing;
  const heading = useRef<TextHandle>(null);
  const phone = place === 'phone';
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const known = stage === 'known' || stage === 'sending';
  const on = sharedOn != null;
  const day = (date: string) => dayWords(date, locale, SHARE_DAY);
  const size = {
    full: phone,
    grows: true,
    height: phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit,
    ...(!phone && { fitWidth: null }),
  };
  const title = t('seating.share.title');
  const checkWords = t('seating.share.check');
  const checkingWords = t('seating.share.checking');
  const actWords = on ? t('seating.share.stop') : t('seating.share.share');
  const [cardWidth, setCardWidth] = useState(0);
  const { widths, measure } = useShareWidths({
    title,
    check: checkWords,
    checking: checkingWords,
    act: actWords,
  });
  const room = cardWidth - (place === 'side' ? SIDE_INSETS : UPRIGHT_INSETS);
  const beside = !phone && (known ? !large : unsureBeside(widths, room));
  useReadOut(said == null ? null : t(SAID[said]), { quietAtMount: true });

  const arrived = useEffectEvent(onArrived);
  useEffect(() => {
    if (!arriving) return undefined;
    const timer = setTimeout(() => {
      moveScreenReaderFocus(heading.current);
      arrived();
    }, SETTLED_MS);

    return () => clearTimeout(timer);
  }, [arriving]);

  const checkSize = phone ? size : { ...size, full: true, sides: PILL_SIDES, fitWidth: undefined };
  const check = !known && (
    <CheckSlot
      width={phone ? null : checkWidth(widths, room)}
      rest={<Pill {...checkSize} label={checkWords} />}
      busy={
        <Pill
          {...checkSize}
          label={checkingWords}
          sides={(phone ? tokens.spaceXxl : PILL_SIDES) + TURNING_HALF}
        />
      }
    >
      <Pill
        {...checkSize}
        label={checkWords}
        busyLabel={checkingWords}
        busy={stage === 'checking'}
        onPress={onCheck}
        testID="seating.share.check"
      />
    </CheckSlot>
  );

  return (
    <View
      style={[styles.card, beside && styles.beside, styles[place]]}
      onLayout={({ nativeEvent: { layout } }) => {
        setCardWidth(layout.width);
        onHeight?.(layout.height);
      }}
      testID="seating.share"
    >
      {!phone && measure}
      <View style={[styles.says, beside && styles.saysBeside]}>
        <View style={styles.status}>
          {known && (
            <ShapeMark
              kind={on ? 'yes' : 'notyet'}
              side={16}
              ink={on ? tokens.colorAccent : tokens.colorInkSecondary}
            />
          )}
          <Text
            ref={(node) => {
              heading.current = node;
              if (readOnly) setAction(node);
            }}
            size={phone ? 17 : 16}
            weight="bold"
            accessibilityRole="header"
            accessibilityLabel={
              known && !on ? `${title}, ${t('seating.share.notSharedText')}` : undefined
            }
            style={styles.grow}
            testID="seating.share.status"
          >
            {!known ? title : on ? t('seating.share.shared') : t('seating.share.notSharedText')}
          </Text>
        </View>
        {!known && (
          <Unsure
            words={missed > 0 ? t('seating.share.still') : t('seating.share.unsure')}
            missed={missed}
          />
        )}
        {known && on && <Line words={t('seating.share.since', { day: day(sharedOn) })} />}
        {known && !on && (
          <>
            {said === 'stopped' && <Line words={t('seating.share.stopped')} />}
            {!readOnly && (phone || by == null) && said !== 'stopped' && (
              <Line words={t('seating.share.line')} />
            )}
            {by != null &&
              (shareByPassed({ by, sharedOn }, today) ? (
                <Warned words={t('seating.share.scheduleByPassed', { day: day(by) })} />
              ) : (
                <Line words={t('seating.share.scheduleBy', { day: day(by) })} />
              ))}
            {unseated > 0 && <Warned words={t('seating.share.unseated', { count: unseated })} />}
          </>
        )}
        {refused && readOnly && <Line words={t('seating.share.readOnly')} />}
        {offline && !readOnly && !phone && <Line words={t('seating.changesNeedConnection')} />}
      </View>
      {!readOnly && (
        <View style={phone ? styles.actions : styles.actionsBeside}>
          {phone && check}
          <Pill
            {...size}
            ref={setAction as (node: ViewInstance | null) => void}
            label={actWords}
            kind={offline || !known ? 'off' : on ? 'secondary' : 'primary'}
            onPress={() => onAsk(on ? 'stop' : 'share')}
            testID={on ? 'seating.share.stop' : 'seating.share.share'}
          />
          {!phone && check}
        </View>
      )}
    </View>
  );
}

/** What the row needs, measured unseen in the pills themselves, so it is known before the answer is lost. */
function useShareWidths(words: { title: string; check: string; checking: string; act: string }): {
  widths: ShareWidths;
  measure: ReactNode;
} {
  const { fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const keyOf = (part: keyof ShareWidths) => `${fontScale}|${part}|${words[part]}`;
  const keep = (key: string, width: number) =>
    setMeasured((now) => (now[key] === width ? now : { ...now, [key]: width }));
  const pill = { full: false, grows: true, height: tokens.sizeHit, fitWidth: null };

  return {
    widths: {
      title: measured[keyOf('title')],
      check: measured[keyOf('check')],
      checking: measured[keyOf('checking')],
      act: measured[keyOf('act')],
    },
    measure: (
      <>
        <MeasuredWords
          key={fontScale}
          words={[words.title]}
          size={16}
          weight="bold"
          onWidth={(_, width) => keep(keyOf('title'), width)}
        />
        <View style={styles.unbounded} {...UNSEEN}>
          {(['check', 'checking', 'act'] as const).map((part) => (
            <View
              key={keyOf(part)}
              onLayout={(event) => keep(keyOf(part), event.nativeEvent.layout.width)}
            >
              <Pill
                {...pill}
                label={words[part]}
                kind="off"
                sides={part === 'checking' ? PILL_SIDES + TURNING_HALF : PILL_SIDES}
              />
            </View>
          ))}
        </View>
      </>
    ),
  };
}

/** Check status' place: as wide as the wider of its two labels and as tall as the taller, so pressing it moves nothing. */
function CheckSlot({
  width,
  rest,
  busy,
  children,
}: {
  width: number | null;
  rest: ReactNode;
  busy: ReactNode;
  children: ReactNode;
}) {
  const [heights, setHeights] = useState({ rest: 0, busy: 0 });
  const minHeight = Math.max(heights.rest, heights.busy);

  return (
    <View style={[styles.slot, { minHeight }, width != null && { width }]}>
      {Object.entries({ rest, busy }).map(([form, pill]) => (
        <View
          key={form}
          style={styles.twin}
          onLayout={({ nativeEvent }) => {
            const { height } = nativeEvent.layout;
            setHeights((now) => ({ ...now, [form]: height }));
          }}
          {...UNSEEN}
        >
          {pill}
        </View>
      ))}
      {children}
    </View>
  );
}

function Line({ words }: { words: string }) {
  return (
    <Text size={14} weight="medium" style={styles.line}>
      {words}
    </Text>
  );
}

function Warned({ words }: { words: string }) {
  return (
    <View style={styles.warned}>
      <View style={styles.warnedMark}>
        <Glyph name="alert" size={15} ink={tokens.colorAttention} weight={2.2} />
      </View>
      <Text size={14} weight="semibold" style={[styles.grow, styles.warnedWords]}>
        {words}
      </Text>
    </View>
  );
}

/** Read out as it shows, and again each time a check fails. */
function Unsure({ words, missed }: { words: string; missed: number }) {
  return (
    <ReadOut words={words} answer={missed} style={styles.warned}>
      <View style={styles.warnedMark}>
        <Glyph name="alert" size={15} ink={tokens.colorAttention} weight={2.2} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.grow, styles.unsureWords]}>
        {words}
      </Text>
    </ReadOut>
  );
}

const UNSEEN = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const SIDE_INSETS = 2 * tokens.space3xl;
const UPRIGHT_INSETS = 2 * (tokens.spaceXl + 1);

const styles = StyleSheet.create({
  grow: { flexShrink: 1, minWidth: 0 },
  card: { gap: tokens.spaceLg },
  phone: {
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  beside: { flexDirection: 'row', alignItems: 'center' },
  side: {
    paddingHorizontal: tokens.space3xl,
    paddingVertical: tokens.spaceMd,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  upright: {
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  says: { gap: tokens.spaceXs },
  saysBeside: { flex: 1, minWidth: 0 },
  status: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  line: { color: tokens.colorInkSecondary, lineHeight: 14 * 1.4 },
  warned: { flexDirection: 'row', gap: tokens.spaceSm },
  warnedMark: { paddingTop: tokens.spaceHair },
  warnedWords: { lineHeight: 14 * 1.4 },
  unsureWords: { lineHeight: 13.5 * 1.4 },
  slot: { justifyContent: 'center', maxWidth: '100%' },
  twin: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  unbounded: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 10000,
    alignItems: 'flex-start',
    opacity: 0,
  },
  actions: { gap: tokens.spaceSm },
  actionsBeside: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
});
