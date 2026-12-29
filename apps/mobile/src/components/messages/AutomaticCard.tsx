import type {
  AutomaticMessageRow,
  AutomaticMessages,
  BeforeYouComeRow,
  CreditsWarning,
} from '@soirely/api-client';
import type { EventPhase } from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  PixelRatio,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import {
  type AutomaticLoad,
  type PaidRowWidths,
  type RowKey,
  beforeOf,
  beforeView,
  confirmWords,
  draftLine,
  estimateBeside,
  pressOf,
  remindersOf,
  rowView,
  saidWords,
  switchRefusal,
  type TextsView,
  type WhatsAppView,
} from '../../kit/automaticMessages.ts';
import { PHASE_WORD } from '../../kit/makeLive.ts';
import { meshFor } from '../../kit/today.ts';
import { tokens } from '../../theme/tokens.ts';
import { DestructiveButton, QuietButton } from '../Buttons.tsx';
import { EventThumb } from '../EventThumb.tsx';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { OnOffSwitch } from '../OnOffSwitch.tsx';
import { readOut } from '../ReadOut.tsx';
import { SETTLED_MS } from '../Screen.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Sheet } from '../Sheet.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';
import { RefusedLine } from './Composer.tsx';
import { CreditsRowMark, sendsOn } from './CreditsBanners.tsx';

const KEY = 'eventMessages.automatic';

/** Automatic messages' lead, 40 in the Messages list and 44 beside an opened page's title: the group tile's cover with a clock where the group mark sits. */
export function AutomaticTile({ eventId, side = 40 }: { eventId: string; side?: 40 | 44 }) {
  return (
    <View style={{ width: side, height: side }}>
      <EventThumb
        event={{ id: eventId, mesh: meshFor(eventId), photo: null }}
        side={side}
        radius={12}
      />
      <View
        style={styles.tileMark}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <MessageGlyph name="clock" size={side / 2} ink={tokens.colorInkOnDark} weight={2.4} />
      </View>
    </View>
  );
}

/** The Automatic messages card and its turn-off confirm: its own screen under the event's name, or Messages' pane in landscape, where `wide` docks the confirm. */
export function AutomaticCard({
  eventId,
  eventName,
  phase,
  load,
  manages,
  pushed,
  wide,
  headRef,
  onCard,
  onReplyBy,
  failed,
}: {
  eventId: string;
  eventName: string;
  phase: EventPhase;
  load: AutomaticLoad;
  manages: boolean;
  pushed: boolean;
  wide: boolean;
  headRef: RefObject<TextHandle | null>;
  onCard: (card: AutomaticMessages) => void;
  /** Absent, the unavailable line is not a link: Reply by cannot be changed from here. */
  onReplyBy?: ((opener: RefObject<ViewInstance | null>) => void) | undefined;
  failed: ReactNode;
}) {
  const { t } = useTranslation();
  const switchRef = useRef<ViewInstance>(null);
  const beforeRef = useRef<ViewInstance>(null);
  const [confirming, setConfirming] = useState<RowKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [whatsAppWorking, setWhatsAppWorking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const card = load.kind === 'loaded' ? load.card : null;
  const row = card == null ? null : remindersOf(card);
  const before = card == null ? null : beforeOf(card);

  const send = (
    on: boolean,
    key: RowKey | 'remindersTexts' | 'remindersWhatsApp' | 'beforeYouComeTexts' = 'reminders',
  ) => {
    setBusy(true);
    setWhatsAppWorking(key === 'remindersWhatsApp');
    setRefused(null);
    const call =
      key === 'reminders'
        ? api.switchAnswerReminders(eventId, on)
        : key === 'remindersTexts'
          ? api.switchAnswerReminderTexts(eventId, on)
          : key === 'remindersWhatsApp'
            ? api.switchAnswerReminderWhatsApp(eventId, on)
            : key === 'beforeYouCome'
              ? api.switchBeforeYouCome(eventId, on)
              : api.switchBeforeYouComeTexts(eventId, on);
    const name = t(
      `${KEY}.${{ reminders: 'reminders', remindersTexts: 'remindersTexts', remindersWhatsApp: 'remindersWhatsApp', beforeYouCome: 'before', beforeYouComeTexts: 'beforeTexts' }[key]}`,
    );
    call.then(
      (next) => {
        setBusy(false);
        setWhatsAppWorking(false);
        onCard(next);
        readOut(saidWords(t, on, name));
      },
      (error: unknown) => {
        setBusy(false);
        setWhatsAppWorking(false);
        setRefused(switchRefusal(error));
      },
    );
  };

  const press = (pressed: AutomaticMessageRow | BeforeYouComeRow) => {
    const what = pressOf(pressed, manages);

    if (what.kind === 'confirm') setConfirming(pressed.key);
    else if (what.kind === 'switch') send(what.on, pressed.key);
  };

  return (
    <>
      {pushed && (
        <View style={styles.header}>
          <Text ref={headRef} size={30} weight="bold" accessibilityRole="header">
            {t(`${KEY}.heading`)}
          </Text>
          <View style={styles.eventLine}>
            <Text size={15} weight="medium" style={styles.secondary}>
              {eventName}
            </Text>
            <Phase phase={phase} />
          </View>
        </View>
      )}
      {load.kind === 'failed' ? (
        failed
      ) : card == null ? (
        <Loading titled={!pushed} headRef={headRef} />
      ) : (
        <View style={styles.card} testID="auto.card">
          {!pushed && (
            <Text ref={headRef} size={20} weight="bold" accessibilityRole="header">
              {t(`${KEY}.heading`)}
            </Text>
          )}
          {!manages && (
            <View style={styles.why} testID="auto.why">
              <View
                style={styles.whyMark}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Glyph name="info" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
              </View>
              <Text size={14} weight="medium" style={[styles.grow, styles.secondary]}>
                {t(`${KEY}.noSwitch`)}
              </Text>
            </View>
          )}
          <DraftInset words={draftLine(t, card)} />
          {row != null && (
            <Row
              row={row}
              warning={warned(card, 'reminders')}
              manages={manages}
              busy={busy}
              switchRef={switchRef}
              onPress={() => press(row)}
              onTexts={() => {
                if (manages && row.available) send(!row.texts, 'remindersTexts');
              }}
              published={card.published}
              whatsAppWorking={whatsAppWorking}
              onWhatsApp={(view) => {
                if (manages && (view.on || view.canTurnOn)) send(!view.on, 'remindersWhatsApp');
              }}
              onReplyBy={onReplyBy}
            />
          )}
          {before != null && (
            <BeforeRow
              row={before}
              warning={warned(card, 'beforeYouCome')}
              manages={manages}
              busy={busy}
              switchRef={beforeRef}
              onPress={() => press(before)}
              onTexts={() => {
                if (manages && before.available) send(!before.texts, 'beforeYouComeTexts');
              }}
            />
          )}
          {refused != null && <RefusedLine words={refused} />}
          <Text size={14} style={styles.secondary}>
            {t(`${KEY}.footerByInvitation`)}
          </Text>
        </View>
      )}
      <TurnOff
        open={confirming != null && (confirming === 'reminders' ? row : before) != null}
        rowKey={confirming ?? 'reminders'}
        waiting={(confirming === 'beforeYouCome' ? before?.waiting : row?.waiting) ?? 0}
        wide={wide}
        opener={confirming === 'beforeYouCome' ? beforeRef : switchRef}
        onKeep={() => setConfirming(null)}
        onOff={() => {
          const key = confirming ?? 'reminders';
          setConfirming(null);
          send(false, key);
        }}
      />
    </>
  );
}

function Phase({ phase }: { phase: EventPhase }) {
  const { t } = useTranslation();
  const draft = phase === 'draft';

  return (
    <View style={[styles.phase, draft && styles.phaseDraft]}>
      <View
        style={[styles.phaseMark, draft && styles.ring]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Text size={13} weight="semibold" style={draft ? undefined : styles.accentText}>
        {t(PHASE_WORD[phase])}
      </Text>
    </View>
  );
}

function DraftInset({ words }: { words: string | null }) {
  if (words == null) return null;

  return (
    <View style={styles.inset} testID="auto.draft">
      <View
        style={styles.ring}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Text size={14} weight="semibold" style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

function Loading({ titled, headRef }: { titled: boolean; headRef: RefObject<TextHandle | null> }) {
  const { t } = useTranslation();

  return (
    <View style={styles.card} accessibilityState={{ busy: true }} testID="auto.loading">
      {titled && (
        <Text ref={headRef} size={20} weight="bold" accessibilityRole="header">
          {t(`${KEY}.heading`)}
        </Text>
      )}
      <Text size={14} style={styles.secondary}>
        {t(`${KEY}.loading`)}
      </Text>
      {BONE_ROWS.map((key) => (
        <View
          key={key}
          style={styles.row}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={[styles.bone, styles.boneTitle]} />
          <View style={[styles.bone, styles.boneLine]} />
          <View style={[styles.bone, styles.boneInset]} />
        </View>
      ))}
    </View>
  );
}

function warned(
  card: AutomaticMessages,
  message: CreditsWarning['message'],
): CreditsWarning | null {
  return (card.creditsWarnings ?? []).find((one) => one.message === message) ?? null;
}

const BONE_ROWS = ['reminders', 'beforeYouCome'] as const;

function Row({
  row,
  warning,
  manages,
  busy,
  switchRef,
  onPress,
  onTexts,
  published,
  whatsAppWorking,
  onWhatsApp,
  onReplyBy,
}: {
  row: AutomaticMessageRow;
  warning: CreditsWarning | null;
  manages: boolean;
  busy: boolean;
  switchRef: RefObject<ViewInstance | null>;
  onPress: () => void;
  onTexts: () => void;
  published: boolean;
  whatsAppWorking: boolean;
  onWhatsApp: (view: WhatsAppView) => void;
  onReplyBy: ((opener: RefObject<ViewInstance | null>) => void) | undefined;
}) {
  const { t } = useTranslation();
  const view = rowView(t, row, dateLocale(), manages, published, whatsAppWorking);
  const whatsApp = view.whatsApp;
  const linkRef = useRef<ViewInstance>(null);
  const marked = view.texts?.on === true && warning != null ? warning : null;
  const mark =
    marked == null ? null : t('eventMessages.creditsWarning.rowMark', { date: sendsOn(marked, t) });

  return (
    <View style={styles.row} testID="auto.row.reminders">
      <View style={styles.rowTop}>
        <Text size={17} weight="semibold" style={styles.grow} accessibilityRole="header">
          {view.name}
        </Text>
        <OnOffSwitch
          ref={switchRef}
          on={view.shownOn}
          words={{ on: t(`${KEY}.on`), off: t(`${KEY}.off`) }}
          label={view.name}
          hint={view.hint}
          disabled={view.disabled}
          busy={busy}
          onChange={onPress}
          testID="auto.switch.reminders"
        />
      </View>
      <Text size={14} style={styles.secondary}>
        {view.when}
      </Text>
      <Text size={14} style={styles.secondary}>
        {view.limit}
      </Text>
      <Text size={14} style={styles.secondary}>
        {view.time}
      </Text>
      {view.texts != null && (
        <TextsInset
          texts={view.texts}
          mark={mark}
          disabled={view.disabled}
          busy={busy}
          onTexts={onTexts}
          id="remindersSms"
        />
      )}
      {whatsApp != null && (
        <TextsInset
          texts={whatsApp}
          note={whatsApp.note}
          mark={null}
          disabled={!manages || (!whatsApp.on && !whatsApp.canTurnOn)}
          busy={busy}
          onTexts={() => onWhatsApp(whatsApp)}
          id="remindersWhatsApp"
        />
      )}
      {marked != null && <CreditsRowMark warning={marked} />}
      {view.savedAsks.map((line, at) => (
        <View key={line} style={styles.inset} testID={`auto.savedAsk.${at}`}>
          <MessageGlyph name="clock" size={16} ink={tokens.colorInk} weight={2.4} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {line}
          </Text>
        </View>
      ))}
      {view.next != null && (
        <View style={styles.inset} testID="auto.next.reminders">
          <MessageGlyph name="clock" size={16} ink={tokens.colorInk} weight={2.4} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {view.next}
          </Text>
        </View>
      )}
      {view.unavailable != null && (
        <View style={styles.inset} testID="auto.unavailable">
          <View
            style={styles.ring}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          {onReplyBy == null ? (
            <Text size={14} weight="semibold" style={styles.grow}>
              {view.unavailable}
            </Text>
          ) : (
            <Pressable
              ref={linkRef}
              onPress={() => onReplyBy(linkRef)}
              accessibilityRole="link"
              hitSlop={tokens.spaceSm}
              style={styles.grow}
              testID="auto.replyBy"
            >
              <Text size={14} weight="semibold" style={styles.accentText}>
                {view.unavailable}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

/** Before you come (sc-4329): its second switch shows only while the row is on, and asks nothing either way. */
function BeforeRow({
  row,
  warning,
  manages,
  busy,
  switchRef,
  onPress,
  onTexts,
}: {
  row: BeforeYouComeRow;
  warning: CreditsWarning | null;
  manages: boolean;
  busy: boolean;
  switchRef: RefObject<ViewInstance | null>;
  onPress: () => void;
  onTexts: () => void;
}) {
  const { t } = useTranslation();
  const view = beforeView(t, row, dateLocale(), manages);
  const words = { on: t(`${KEY}.on`), off: t(`${KEY}.off`) };
  const marked = view.texts?.on === true && warning != null ? warning : null;
  const mark =
    marked == null ? null : t('eventMessages.creditsWarning.rowMark', { date: sendsOn(marked, t) });

  return (
    <View style={styles.row} testID="auto.row.beforeYouCome">
      <View style={styles.rowTop}>
        <Text size={17} weight="semibold" style={styles.grow} accessibilityRole="header">
          {view.name}
        </Text>
        <OnOffSwitch
          ref={switchRef}
          on={view.shownOn}
          words={words}
          label={view.name}
          hint={view.hint}
          disabled={view.disabled}
          busy={busy}
          onChange={onPress}
          testID="auto.switch.beforeYouCome"
        />
      </View>
      <Text size={14} style={styles.secondary}>
        {view.when}
      </Text>
      <Text size={14} style={styles.secondary}>
        {view.time}
      </Text>
      {view.texts != null && (
        <TextsInset
          texts={view.texts}
          mark={mark}
          disabled={view.disabled}
          busy={busy}
          onTexts={onTexts}
          id="paid"
        />
      )}
      {marked != null && <CreditsRowMark warning={marked} />}
      {view.gone != null && (
        <View style={styles.inset} testID="auto.gone.beforeYouCome">
          <Glyph name="tick" size={16} ink={tokens.colorInk} weight={2.6} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {view.gone}
          </Text>
        </View>
      )}
      {view.next != null && (
        <View style={styles.inset} testID="auto.next.beforeYouCome">
          <MessageGlyph name="clock" size={16} ink={tokens.colorInk} weight={2.4} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {view.next}
          </Text>
        </View>
      )}
    </View>
  );
}

/** A row's paid switch, its estimate beside it while the name reads on one line next to both (sc-183125, sc-163997, sc-181859); a note in the estimate's place, below, while it cannot be had. */
function TextsInset({
  texts,
  note = null,
  mark,
  disabled,
  busy,
  onTexts,
  id,
}: {
  texts: TextsView;
  note?: string | null;
  mark: string | null;
  disabled: boolean;
  busy: boolean;
  onTexts: () => void;
  id: 'paid' | 'remindersSms' | 'remindersWhatsApp';
}) {
  const { t } = useTranslation();
  const hint = [texts.hint, mark].filter((one) => one != null).join(' ');
  const [widths, setWidths] = useState<PaidRowWidths>({
    room: undefined,
    label: undefined,
    toggle: undefined,
    estimate: undefined,
  });
  const measured = (key: keyof PaidRowWidths) => (event: LayoutChangeEvent) => {
    const width =
      key === 'room'
        ? event.nativeEvent.layout.width - 2 * (tokens.spaceMd + INSET_BORDER)
        : event.nativeEvent.layout.width;
    setWidths((now) => (now[key] === width ? now : { ...now, [key]: width }));
  };
  const beside =
    texts.credits != null &&
    estimateBeside(widths, { label: tokens.spaceSm, estimate: tokens.spaceMd }, PixelRatio.get());

  return (
    <View
      style={[styles.inset, styles.paid, !beside && styles.paidBelow]}
      onLayout={measured('room')}
      testID={`auto.${id}`}
    >
      <MeasuredWords
        words={[texts.name]}
        size={15}
        weight="semibold"
        onWidth={(_, width) =>
          setWidths((now) => (now.label === width ? now : { ...now, label: width }))
        }
      />
      <View style={styles.paidTop}>
        <Text size={15} weight="semibold" style={styles.paidName}>
          {texts.name}
        </Text>
        <View onLayout={measured('toggle')}>
          <OnOffSwitch
            on={texts.on}
            words={{ on: t(`${KEY}.on`), off: t(`${KEY}.off`) }}
            label={texts.name}
            {...(hint === '' ? {} : { hint })}
            disabled={disabled}
            busy={busy}
            onChange={onTexts}
            testID={`auto.switch.${id}`}
          />
        </View>
      </View>
      {texts.credits != null && (
        <View
          style={[styles.coinLine, !beside && styles.coinBelow]}
          onLayout={measured('estimate')}
          testID={`auto.${id}.credits`}
        >
          <Glyph name="coin" size={16} ink={tokens.colorInk} weight={2.2} />
          <Text size={14} weight="semibold" style={styles.figures}>
            {texts.credits}
          </Text>
        </View>
      )}
      {note != null && (
        <Text size={14} style={styles.secondary} testID={`auto.${id}.note`}>
          {note}
        </Text>
      )}
    </View>
  );
}

function TurnOff({
  open,
  rowKey,
  waiting,
  wide,
  opener,
  onKeep,
  onOff,
}: {
  open: boolean;
  rowKey: RowKey;
  waiting: number;
  wide: boolean;
  opener: RefObject<ViewInstance | null>;
  onKeep: () => void;
  onOff: () => void;
}) {
  const { t } = useTranslation();
  const keepRef = useRef<ViewInstance>(null);
  const words = confirmWords(t, rowKey, waiting);

  useEffect(() => {
    if (!open) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(keepRef.current), SETTLED_MS);

    return () => clearTimeout(later);
  }, [open]);

  return (
    <Sheet open={open} onClose={onKeep} opener={opener} docked={wide} testID="auto.confirm">
      {open && (
        <View style={styles.sheet}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {words.title}
          </Text>
          <Text size={15} style={styles.secondary}>
            {words.body}
          </Text>
          <View style={styles.sheetActions}>
            <DestructiveButton
              label={t(`${KEY}.turnOff`)}
              onPress={onOff}
              testID="auto.confirm.off"
            />
            <QuietButton
              ref={keepRef}
              label={t(`${KEY}.keepOn`)}
              onPress={onKeep}
              testID="auto.confirm.keep"
            />
          </View>
        </View>
      )}
    </Sheet>
  );
}

const INSET_BORDER = 1;

const styles = StyleSheet.create({
  tileMark: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimSheet,
  },
  header: { gap: tokens.spaceXs },
  eventLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
  },
  row: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceLg,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceMd },
  inset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: 44,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    borderWidth: INSET_BORDER,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  ring: {
    width: 12,
    height: 12,
    borderWidth: 2,
    borderColor: tokens.colorInkSecondary,
    borderRadius: tokens.radiusPill,
    backgroundColor: 'transparent',
  },
  phase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccentTint,
  },
  phaseDraft: { backgroundColor: tokens.colorNeutralFill },
  phaseMark: {
    width: 8,
    height: 8,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccent,
  },
  bone: { borderRadius: tokens.radiusSmall, backgroundColor: tokens.colorNeutralFill },
  boneTitle: { width: '40%', height: 20 },
  boneLine: { width: '80%', height: 14 },
  boneInset: { width: '100%', height: 44 },
  sheet: { gap: tokens.spaceMd, padding: tokens.spaceXl },
  paid: { rowGap: tokens.spaceXs, columnGap: tokens.spaceMd },
  paidBelow: { flexDirection: 'column', alignItems: 'stretch' },
  paidTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    flexGrow: 1,
    flexShrink: 1,
  },
  paidName: { flexGrow: 1, flexShrink: 1 },
  coinLine: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  coinBelow: { alignSelf: 'flex-start' },
  sheetActions: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  whyMark: { paddingTop: 1 },
  grow: { flex: 1 },
  secondary: { color: tokens.colorInkSecondary },
  accentText: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
});
