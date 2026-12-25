import { wallDay } from '@soirely/domain';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useReducer,
  useRef,
} from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { ShapeMark } from '../../components/StatusMark.tsx';
import { Ask, PageToast } from '../../components/Summary.tsx';
import { type TextHandle, Text } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Seating } from '../seating/SeatingModel.ts';
import { Notice } from '../seating/SeatingParts.tsx';
import { startOf } from '../seating/SeatingStart.ts';
import { W as SEATING } from '../seating/SeatingWords.ts';
import {
  SHARE_WORDS as W,
  type ShareAction,
  type ShareState,
  isPassed,
  noticeAfter,
  reduceShare,
  shareCounts,
  shareDay,
  shareStart,
  sharingOf,
} from './shareTables.ts';

const ANSWER_MS = 900;

/** The event's sharing, kept by the event's page so Overview and Seating read the same one. */
export function useSharing(
  state: ShareState | null,
  now: Date,
  timeZone: string,
  onNotice: (notice: 'offer' | 'leave' | 'drop', seated: number) => void,
) {
  const { layout } = useShell();
  const [s, go] = useReducer(reduceShare, null, () => {
    const start = sharingOf(state);

    return start.seated === 0
      ? start
      : { ...start, seated: shareCounts(startOf(null, layout)).seated };
  });
  const today = wallDay(now, timeZone);
  const waits = !s.held && (s.stage === 'sending' || s.stage === 'checking');
  const land = useEffectEvent(() => {
    const action: ShareAction = { type: s.stage === 'sending' ? 'answered' : 'checked', today };
    const notice = noticeAfter(s, reduceShare(s, action));
    go(action);
    if (notice != null) onNotice(notice, s.seated);
  });
  useEffect(() => {
    if (!waits) return undefined;
    const timer = setTimeout(() => land(), ANSWER_MS);

    return () => clearTimeout(timer);
  }, [waits, s.stage]);

  return { s, go, today, oneLeft: shareStart(state).oneLeft === true };
}

export interface SharingHere extends ReturnType<typeof useSharing> {
  /** Opened from Overview's row: a screen reader lands on the card. */
  arriving: boolean;
  onArrived: () => void;
  /** What each question and Tell guests go back to: Share or Stop, or the card's heading once a refusal takes them away. */
  setAction: (node: ViewInstance | null) => void;
  opener: { readonly current: ScreenReaderTarget | null };
  onAsk: () => void;
  tell: ReactNode;
  told: string | null;
  onToldClose: () => void;
}

export const SharingContext = createContext<SharingHere | null>(null);

type Place = 'phone' | 'side' | 'upright';

/** sc-209020: share and stop at the top of Seating. Nothing while the plan is loading, failed or not started. */
export function ShareCard({
  m,
  place,
  onHeight,
}: {
  m: Seating;
  place: Place;
  onHeight?: (height: number) => void;
}) {
  const share = useContext(SharingContext);
  if (share == null || m.load !== 'ready') return null;

  return <Card m={m} place={place} share={share} onHeight={onHeight} />;
}

function Card({
  m,
  place,
  share,
  onHeight,
}: {
  m: Seating;
  place: Place;
  share: SharingHere;
  onHeight: ((height: number) => void) | undefined;
}) {
  const { s, go, today, arriving, onArrived, setAction, onAsk } = share;
  const { unseated } = shareCounts(m);
  const heading = useRef<TextHandle>(null);
  const phone = place === 'phone';
  const beside = !atAccessibilitySizes(useWindowDimensions().fontScale) && !phone;
  const known = s.stage === 'known' || s.stage === 'sending';
  const on = s.sharedOn != null;
  const status = on ? W.shared : W.notShared;
  const acts = !m.readOnly && !s.refused;
  useReadOut(s.said == null ? null : SAID[s.said], { quietAtMount: true });

  const arrived = useEffectEvent(onArrived);
  useEffect(() => {
    if (!arriving) return undefined;
    const timer = setTimeout(() => {
      moveScreenReaderFocus(heading.current);
      arrived();
    }, SETTLED_MS);

    return () => clearTimeout(timer);
  }, [arriving]);

  const refreshed = useEffectEvent(() => go({ type: 'check' }));
  useEffect(() => {
    if (m.refreshing) refreshed();
  }, [m.refreshing]);

  const check = !known && (
    <Pill
      label={W.check}
      busyLabel={W.checking}
      busy={s.stage === 'checking'}
      kind={m.offline ? 'off' : 'primary'}
      full={phone}
      grows
      height={phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit}
      {...(!phone && { fitWidth: null })}
      onPress={() => go({ type: 'check' })}
      testID="seating.share.check"
    />
  );

  return (
    <View
      style={[styles.card, beside && styles.beside, styles[place]]}
      onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)}
      testID="seating.share"
    >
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
              if (!acts) setAction(node);
            }}
            size={phone ? 17 : 16}
            weight="bold"
            accessibilityRole="header"
            accessibilityLabel={known && !on ? `${W.title}, ${W.notShared}` : undefined}
            style={styles.grow}
            testID="seating.share.status"
          >
            {known ? status : W.title}
          </Text>
        </View>
        {!known && <Notice words={s.still ? W.still : W.unsure} tone="amber" />}
        {known && on && <Line words={W.since(shareDay(s.sharedOn ?? today))} />}
        {known && !on && (
          <>
            {s.said === 'stopped' && <Line words={W.stopped} />}
            {acts && (phone || s.by == null) && s.said !== 'stopped' && <Line words={W.line} />}
            {s.by != null &&
              (isPassed(s, today) ? (
                <Warned words={W.byPassed(shareDay(s.by))} />
              ) : (
                <Line words={W.by(shareDay(s.by))} />
              ))}
            {unseated > 0 && <Warned words={W.unseated(unseated)} />}
          </>
        )}
        {s.refused && !m.readOnly && <Line words={W.refused} />}
        {m.offline && acts && !phone && <Line words={SEATING.changesNeedConnection} />}
      </View>
      {acts && (
        <View style={phone ? styles.actions : styles.actionsBeside}>
          {phone && check}
          <Pill
            ref={setAction}
            label={on ? W.stop : W.share}
            kind={m.offline || !known ? 'off' : on ? 'secondary' : 'primary'}
            full={phone}
            grows
            height={phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit}
            {...(!phone && { fitWidth: null })}
            onPress={() => {
              onAsk();
              go({ type: 'ask', act: on ? 'stop' : 'share' });
            }}
            testID={on ? 'seating.share.stop' : 'seating.share.share'}
          />
          {!phone && check}
        </View>
      )}
    </View>
  );
}

const SAID = {
  shared: W.shared,
  stopped: W.stopped,
  notShared: W.notShared,
  refused: W.refused,
} as const;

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

/** The two questions, Tell guests after a confirmed share, and what it said once sent. */
export function ShareOverlays({ m }: { m: Seating }) {
  const share = useContext(SharingContext);
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  if (share == null) return null;
  const { s, go, opener, tell, told, onToldClose } = share;
  const { seated, unseated } = shareCounts(m);
  const stops = s.asking === 'stop';
  const sending = s.stage === 'sending';
  const busyWords = stops ? W.stopping : W.sharing;
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);

  return (
    <>
      <Ask
        open={s.asking != null && m.load === 'ready'}
        opener={opener}
        title={stops ? W.askStop : W.askShare}
        line={stops ? W.askStopLine : W.askShareLine(seated)}
        body={
          m.offline ? (
            <Notice words={SEATING.changesNeedConnection} tone="note" />
          ) : !stops && unseated > 0 ? (
            <Warned words={W.askUnseated(unseated)} />
          ) : undefined
        }
        keep={{
          label: stops ? W.keepSharing : W.notYet,
          off: sending,
          testID: 'seating.share.ask.keep',
        }}
        confirm={
          m.offline
            ? null
            : {
                label: stops ? W.stopGo : W.shareGo,
                busy: sending ? busyWords : undefined,
                busyWords,
                testID: 'seating.share.ask.confirm',
              }
        }
        failed={s.failed ? (stops ? W.stopFailed : W.shareFailed) : null}
        onKeep={() => go({ type: 'keep' })}
        onConfirm={() => go({ type: 'send', seated })}
        width={400}
        testID="seating.share.ask"
      />
      {tell}
      {told != null && (
        <PageToast
          words={told}
          onClose={onToldClose}
          bottom={
            layout === 'phone'
              ? foot + PHONE_TAB_BAR + tokens.spaceMd
              : Math.max(insets.bottom, tokens.spaceLg)
          }
        />
      )}
    </>
  );
}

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
  actions: { gap: tokens.spaceSm },
  actionsBeside: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
});
