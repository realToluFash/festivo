import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { dateLocale } from '../../i18n/index.ts';
import {
  CHIPS,
  type RunCard,
  type RunLine,
  acceptName,
  cardDay,
  dayWords,
  discardName,
  discardedWords,
  isOpen,
  isRefused,
  latestCard,
  leftShownWords,
  lengthWords,
  nothingToAccept,
  openCount,
  refusedWords,
  shownLines,
  whenWords,
  whoWords,
} from '../../kit/runningOrderDraft.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { Toast } from '../Toast.tsx';
import {
  type EventAssistantShared,
  type ScheduleAssist,
  useEventAssistant,
} from './EventAssistant.tsx';

const SMALL = 14.5;
const SMALL_LINE = Math.ceil(SMALL * 1.4);
/** From here the card's Accept all and Discard sit in a row, short; below it they stack full width. */
const ROW_FROM = 600;

function Small({
  words,
  strong = false,
  muted = false,
}: {
  words: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <Text
      size={SMALL}
      weight={strong ? 'semibold' : 'medium'}
      style={[styles.small, muted ? styles.secondary : styles.ink]}
    >
      {words}
    </Text>
  );
}

function Move({ label, from, to }: { label: string; from: string; to: string }) {
  const { t } = useTranslation();

  return (
    <View
      style={styles.move}
      accessible
      accessibilityLabel={t('runningOrder.moveSaid', { label, from, to })}
    >
      <Text
        size={SMALL}
        weight="semibold"
        style={[styles.small, styles.secondary, styles.moveLabel]}
      >
        {label}
      </Text>
      <Text size={SMALL} weight="medium" style={[styles.small, styles.ink]}>
        {`${from} →`}
      </Text>
      <Text size={SMALL} weight="bold" style={[styles.small, styles.ink]}>
        {to}
      </Text>
    </View>
  );
}

function Alert({ words }: { words: string }) {
  return (
    <View style={[styles.status, styles.refused]}>
      <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
      <View style={styles.grow}>
        <Small words={words} strong />
      </View>
    </View>
  );
}

function Status({ line }: { line: RunLine }) {
  const { t } = useTranslation();
  const words = refusedWords(t, line);
  if (line.at === 'added' || line.at === 'saved')
    return (
      <>
        <View style={[styles.status, styles.done]}>
          <Glyph name="tick" size={16} ink={tokens.colorInk} weight={2.4} />
          <Small
            words={t(line.at === 'added' ? 'runningOrder.added' : 'runningOrder.saved')}
            strong
          />
        </View>
        {line.notBack && <Alert words={t('runningOrder.notBack', { title: line.title })} />}
      </>
    );

  if (line.notSaved) return <Alert words={t('runningOrder.notSaved')} />;

  return words == null ? null : <Alert words={words} />;
}

function LineView({
  line,
  card,
  day,
  schedule,
}: {
  line: RunLine;
  card: RunCard;
  day: string;
  schedule: ScheduleAssist;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const open = isOpen(line);
  const { run } = schedule;
  const when = (startsAt: string) => whenWords(t, startsAt, day, locale);

  return (
    <View
      style={[styles.line, open ? styles.lineOpen : styles.lineSettled]}
      testID={`runningOrder.line.${line.key}`}
    >
      <View style={[styles.tag, line.kind === 'new' ? styles.tagNew : styles.tagChange]}>
        <Text size={12.5} weight="bold" style={[styles.tagText, styles.ink]}>
          {t(line.kind === 'new' ? 'runningOrder.newItem' : 'runningOrder.change')}
        </Text>
      </View>
      <Text size={16} weight="bold" style={[styles.title, styles.ink]}>
        {line.title}
      </Text>
      {line.kind === 'new' ? (
        <Small words={`${when(line.startsAt)} · ${lengthWords(t, line.lengthMinutes)}`} />
      ) : (
        <View style={styles.moves}>
          {line.wasStartsAt !== line.startsAt && (
            <Move
              label={t('runningOrder.starts')}
              from={when(line.wasStartsAt)}
              to={when(line.startsAt)}
            />
          )}
          {line.wasLengthMinutes !== line.lengthMinutes && (
            <Move
              label={t('runningOrder.lasts')}
              from={lengthWords(t, line.wasLengthMinutes)}
              to={lengthWords(t, line.lengthMinutes)}
            />
          )}
        </View>
      )}
      <Small words={whoWords(t, line)} muted />
      <Status line={line} />
      {(open || isRefused(line)) && (
        <View style={styles.acts}>
          {open && (
            <TextAction
              ref={run.acceptRef(card.callId, line.key)}
              label={t('runningOrder.accept')}
              accessibilityLabel={acceptName(t, line, day, locale)}
              onPress={() => run.accept(card.callId, line.key)}
              testID={`runningOrder.accept.${line.key}`}
            />
          )}
          <TextAction
            label={t('runningOrder.discard')}
            plain
            accessibilityLabel={discardName(t, line, day, locale)}
            onPress={() => run.discard(card.callId, line.key)}
            testID={`runningOrder.discard.${line.key}`}
          />
        </View>
      )}
    </View>
  );
}

function LeftOut({ card }: { card: RunCard }) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <View style={styles.leftOut} testID="runningOrder.leftOut">
      <Text
        size={SMALL}
        weight="bold"
        accessibilityRole="header"
        style={[styles.small, styles.secondary]}
      >
        {t('runningOrder.leftOut')}
      </Text>
      {card.leftOut.map((one) => {
        const shown = leftShownWords(t, one, locale);

        return (
          <View key={one.key} style={styles.leftLine}>
            {shown != null && <Small words={shown} strong />}
            <View style={styles.status}>
              <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
              <View style={styles.reason}>
                <Text size={SMALL} weight="bold" style={[styles.small, styles.ink]}>
                  {t('runningOrder.leftOutLine')}
                </Text>
                <Text size={SMALL} weight="medium" style={[styles.small, styles.ink, styles.grow]}>
                  {one.reason}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function RunCardView({ card, schedule }: { card: RunCard; schedule: ScheduleAssist }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const lines = shownLines(card);
  const day = cardDay(card);
  const cleared = discardedWords(t, card);
  const none = nothingToAccept(card);
  const wide = width >= ROW_FROM;

  return (
    <View style={styles.card} testID="runningOrder.card">
      <View style={styles.cardTop}>
        <Text size={17} weight="bold" accessibilityRole="header" style={[styles.title, styles.ink]}>
          {none
            ? t('runningOrder.nothingToAccept')
            : t('runningOrder.changes', { count: lines.length })}
        </Text>
        <Small words={none ? t('runningOrder.notCharged') : dayWords(day, dateLocale())} muted />
      </View>
      {lines.map((line) => (
        <LineView key={line.key} line={line} card={card} day={day} schedule={schedule} />
      ))}
      {cleared == null && !none && lines.length === 0 && (
        <Small words={t('runningOrder.allDiscarded')} muted />
      )}
      {cleared != null && <Small words={cleared} muted />}
      {card.leftOut.length > 0 && <LeftOut card={card} />}
      {lines.some(isOpen) && (
        <View style={[styles.cardActs, wide ? styles.cardActsRow : styles.cardActsStack]}>
          <Pill
            label={t('runningOrder.acceptAll')}
            kind="primary"
            full={!wide}
            grows
            height={wide ? tokens.sizeHit : tokens.sizeHitPhonePrimary}
            onPress={() => schedule.run.acceptAll(card.callId)}
            testID="runningOrder.acceptAll"
          />
          <Pill
            label={t('runningOrder.discard')}
            kind="secondary"
            full={!wide}
            grows
            height={wide ? tokens.sizeHit : tokens.sizeHitPhonePrimary}
            onPress={() => schedule.run.discardAll(card.callId)}
            testID="runningOrder.discardAll"
          />
        </View>
      )}
    </View>
  );
}

export function RunChips({
  schedule,
  onAsk,
}: {
  schedule: ScheduleAssist;
  onAsk: (words: string) => void;
}) {
  const { t } = useTranslation();
  if (!schedule.chips) return null;
  const hint = schedule.cost;

  return (
    <View style={styles.chips} testID="runningOrder.chips">
      {CHIPS.map((chip) => (
        <TextAction
          key={chip}
          label={t(`runningOrder.${chip}`)}
          glyph="sparkle"
          wraps
          accessibilityLabel={
            hint == null ? t(`runningOrder.${chip}`) : `${t(`runningOrder.${chip}`)}. ${hint}`
          }
          onPress={() => onAsk(t(`runningOrder.${chip}`))}
          testID={`runningOrder.${chip}`}
        />
      ))}
      {hint != null && <Small words={hint} muted />}
    </View>
  );
}

/** Epic 33's counted toast with Undo for the lines the press saved, over the panel's foot. */
export function RunUndoToast({ schedule, bottom }: { schedule: ScheduleAssist; bottom: number }) {
  const { toast } = schedule.run;
  if (toast == null) return null;

  return (
    <View style={[styles.toast, { bottom }]}>
      <Toast
        key={`${toast.callId}:${toast.keys.join()}:${toast.words}`}
        words={toast.words}
        onUndo={schedule.run.undo}
        onClose={schedule.run.closeToast}
      />
    </View>
  );
}

function shownBar(assistant: EventAssistantShared | null): number {
  if (assistant?.schedule == null || assistant.open) return 0;

  return openCount(latestCard(assistant.talk.conversation.turns));
}

/** Tablet upright with the sheet closed and lines still open: one line, and Review opens the sheet on the card. */
export function AssistantBar() {
  const { t } = useTranslation();
  const assistant = useEventAssistant();
  const { kind } = useLayout();
  const insets = useSafeAreaInsets();
  const count = shownBar(assistant);
  if (assistant == null || kind !== 'tabletPortrait' || count === 0) return null;

  return (
    <View
      style={[styles.bar, { bottom: Math.max(insets.bottom, tokens.spaceLg) }]}
      testID="runningOrder.bar"
    >
      <Glyph name="sparkle" size={18} ink={tokens.colorAccentText} weight={2} />
      <Text size={15} weight="semibold" numberOfLines={1} style={[styles.ink, styles.grow]}>
        {t('runningOrder.bar', { count })}
      </Text>
      <Pill
        label={t('runningOrder.review')}
        kind="secondary"
        full={false}
        height={tokens.sizeHit}
        onPress={() => assistant.setOpen(true)}
        testID="runningOrder.review"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  small: { lineHeight: SMALL_LINE },
  title: { lineHeight: 17 * 1.3 },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardTop: { gap: tokens.spaceHair },
  line: {
    gap: tokens.spaceXxs,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 1.5,
  },
  lineOpen: {
    borderStyle: 'dashed',
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorCard,
  },
  lineSettled: { borderColor: tokens.colorBorder, backgroundColor: tokens.colorCard },
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
  },
  tagNew: { borderStyle: 'dashed', borderColor: tokens.colorAttentionBorder },
  tagChange: { borderColor: tokens.colorControlBorder, backgroundColor: tokens.colorInset },
  tagText: { lineHeight: 12.5 * 1.35 },
  moves: { gap: tokens.spaceHair },
  move: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXs },
  reason: { flex: 1, minWidth: 0, flexDirection: 'row', columnGap: tokens.spaceXs },
  moveLabel: { minWidth: 52 },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusInset,
  },
  done: { alignSelf: 'flex-start', backgroundColor: tokens.colorInset },
  refused: {
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionWash,
  },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  leftOut: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  leftLine: { gap: tokens.spaceHair },
  cardActs: { gap: tokens.spaceSm },
  cardActsRow: { flexDirection: 'row', flexWrap: 'wrap' },
  cardActsStack: { flexDirection: 'column' },
  chips: { gap: tokens.spaceXxs, alignItems: 'flex-start' },
  toast: { position: 'absolute', left: tokens.spaceXl, right: tokens.spaceXl },
  bar: {
    position: 'absolute',
    left: tokens.space5xl,
    right: tokens.space5xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
});
