import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { dateLocale } from '../../i18n/index.ts';
import { unsureBeside } from '../../kit/shareCardRoom.ts';
import { type ShareAct, type ShareStanding, shareByPassed } from '../../kit/tableSharing.ts';
import { dayWords } from '../../kit/todayMoment.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ReadOut, useReadOut } from '../ReadOut.tsx';
import { SETTLED_MS } from '../Screen.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { Ask } from '../Summary.tsx';
import { type TextHandle, Text } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';
import { OfflineNote } from './SeatingSheets.tsx';

/** A phone's card in the page, which a tablet on its side also takes under its pinned strip; the band across a tablet on its side; and the band over the room upright. */
export type SharePlace = 'phone' | 'side' | 'upright';

const SHARE_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
const ASK_WIDTH = 400;

/** What each place's padding and edge take from the card's width, as its style below draws them. */
const AROUND: Record<Exclude<SharePlace, 'phone'>, number> = {
  side: 2 * tokens.space3xl,
  upright: 2 * (tokens.spaceXl + 1),
};

const SAID = {
  shared: 'seating.share.shared',
  stopped: 'seating.share.stopped',
  notShared: 'seating.share.notSharedText',
  refused: 'seating.share.readOnly',
} as const;

/** Share tables with guests, at the top of Seating (sc-209020): the status, what sharing would do, and the one act that applies. */
export function ShareTablesCard({
  standing,
  sharedOn,
  by,
  today,
  unseated,
  readOnly,
  offline,
  place,
  locale = dateLocale(),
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
  locale?: string;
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
  const known = stage === 'known' || stage === 'sending';
  const [card, setCard] = useState(0);
  const [title, setTitle] = useState(0);
  const [act, setAct] = useState(0);
  const [check, setCheck] = useState(0);
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const beside =
    !phone &&
    ((known || readOnly
      ? null
      : unsureBeside({ room: Math.max(0, card - AROUND[place]), title, act, check })) ??
      !large);
  const titleSize = phone ? 17 : 16;
  const on = sharedOn != null;
  const day = (date: string) => dayWords(date, locale, SHARE_DAY);
  const size = {
    full: phone,
    grows: true,
    height: phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit,
    ...(!phone && { fitWidth: null }),
  };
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

  const actWords = on ? t('seating.share.stop') : t('seating.share.share');
  const checkLook = {
    ...size,
    label: t('seating.share.check'),
    busyLabel: t('seating.share.checking'),
    steady: true,
  };
  const checkStatus = !known && (
    <Pill
      {...checkLook}
      startWidth={!phone && check > 0 ? check : undefined}
      busy={stage === 'checking'}
      onPress={onCheck}
      testID="seating.share.check"
    />
  );

  return (
    <View
      style={[styles.card, beside && styles.beside, styles[place]]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setCard(width);
        onHeight?.(height);
      }}
      testID="seating.share"
    >
      {/* Measured while the state is still known, so the arrangement is settled before an answer is lost. */}
      {!phone && !readOnly && (
        <>
          <MeasuredWords
            words={[t('seating.share.title')]}
            size={titleSize}
            weight="bold"
            onWidth={(_, width) => setTitle(width)}
          />
          <View
            style={styles.measure}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Pill {...size} label={actWords} kind="off" onWidth={setAct} />
            <Pill {...checkLook} kind="off" onWidth={setCheck} />
          </View>
        </>
      )}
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
            size={titleSize}
            weight="bold"
            accessibilityRole="header"
            accessibilityLabel={
              known && !on
                ? `${t('seating.share.title')}, ${t('seating.share.notSharedText')}`
                : undefined
            }
            style={styles.grow}
            testID="seating.share.status"
          >
            {!known
              ? t('seating.share.title')
              : on
                ? t('seating.share.shared')
                : t('seating.share.notSharedText')}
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
          {phone && checkStatus}
          <Pill
            {...size}
            ref={setAction as (node: ViewInstance | null) => void}
            label={actWords}
            kind={offline || !known ? 'off' : on ? 'secondary' : 'primary'}
            onPress={() => onAsk(on ? 'stop' : 'share')}
            testID={on ? 'seating.share.stop' : 'seating.share.share'}
          />
          {!phone && checkStatus}
        </View>
      )}
    </View>
  );
}

/** Share tables with guests? and Stop sharing tables?, which stay open while the answer is out and when it says no. */
export function ShareTablesAsk({
  standing: { asking, stage, failed },
  seated,
  unseated,
  offline,
  opener,
  onKeep,
  onConfirm,
}: {
  standing: ShareStanding;
  seated: number;
  unseated: number;
  offline: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  onKeep: () => void;
  onConfirm: (sendingSaid: () => Promise<void>) => void;
}) {
  const { t } = useTranslation();
  const stops = asking === 'stop';
  const sending = stage === 'sending';
  const cut = offline && !sending;
  const busyWords = stops ? t('seating.share.stopping') : t('seating.share.sharing');

  return (
    <Ask
      open={asking != null}
      opener={opener}
      title={stops ? t('seating.share.askStop') : t('seating.share.askShare')}
      line={
        stops ? t('seating.share.askStopLine') : t('seating.share.askShareLine', { count: seated })
      }
      body={
        cut ? (
          <OfflineNote />
        ) : !stops && unseated > 0 ? (
          <Warned words={t('seating.share.askShareUnseated', { count: unseated })} />
        ) : undefined
      }
      keep={{
        label: stops ? t('seating.share.keepSharing') : t('seating.share.notYet'),
        off: sending,
        testID: 'seating.share.ask.keep',
      }}
      confirm={
        cut
          ? null
          : {
              label: stops ? t('seating.share.stopGo') : t('seating.share.shareGo'),
              busy: sending ? busyWords : undefined,
              busyWords,
              testID: 'seating.share.ask.confirm',
            }
      }
      failed={
        failed ? (stops ? t('seating.share.stopFailed') : t('seating.share.shareFailed')) : null
      }
      onKeep={onKeep}
      onConfirm={onConfirm}
      width={ASK_WIDTH}
      testID="seating.share.ask"
    />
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
  measure: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 10000,
    alignItems: 'flex-start',
    opacity: 0,
  },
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
  actions: { gap: tokens.spaceSm },
  actionsBeside: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
});
