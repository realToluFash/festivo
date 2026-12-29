import { type OrganisationEvent, type TaggedEvent } from '@soirely/api-client';
import {
  type LimitRefusal,
  type ReadOnlyRefusal,
  changedWords,
  invitationOfferOf,
  invitationRefusalNames,
  smsDestinationGuests,
  smsDestinationLine,
  limitRefusalOf,
  makeLiveHostError,
  makeLiveWithHost,
  needsHost,
  rereadOf,
  readOnlyRefusalOf,
  roleHolds,
  sendInvitationOffer,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { type RefObject, useMemo, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { api } from '../api.ts';
import { currentLocale, dateLocale } from '../i18n/index.ts';
import {
  creditLines,
  remindersFigure,
  remindersTextsOffer,
  remindersWhatsAppOffer,
} from '../kit/checkCredits.ts';
import { smsReachWords } from '../kit/channelLines.ts';
import { type EditPart } from '../kit/eventNav.ts';
import { draftRowLayout } from '../layout/draftRow.ts';
import { useSignedIn } from '../signedIn.ts';
import {
  type LiveAsking,
  type LiveOffer,
  type LiveQuestion,
  changedSinceOpening,
  DRAFT_LINE,
  draftRowOf,
  liveAlertOf,
  refusalOf,
  toldOf,
} from '../kit/makeLive.ts';
import { untilAnswered } from '../kit/untilAnswered.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton } from './Buttons.tsx';
import { LimitRefusalSheet } from './LimitRefusal.tsx';
import { ReadOnlyRefusalSheet } from './ReadOnlyRefusal.tsx';
import { MakeLiveAlert } from './MakeLiveAlert.tsx';
import {
  MessagesStopNotice,
  StopRefusalLine,
  refusedByStop,
  useMessagesStop,
  useStopRefusal,
} from './MessagesStop.tsx';
import { ReadOut, onceSendingSaid, readOut } from './ReadOut.tsx';
import { ReachLine } from './messages/LetThemKnowBy.tsx';
import { RemindersTick } from './RemindersTick.tsx';
import { type ScreenReaderTarget } from './screenReaderFocus.ts';
import { Glyph } from './Glyph.tsx';
import { DeliveryMark } from './MessageMarks.tsx';
import { GlyphMark } from './StatusMark.tsx';
import { Text } from './Text.tsx';
import type { ToastAction } from './Toast.tsx';

/** `EventView-*` (tweak: Draft) and `Lifecycle-*` (sc-3584): the Draft's row, and Make live's confirmation. */
export function DraftRow({
  event,
  manages,
  now,
  onChange,
  onEdit,
}: {
  event: OrganisationEvent;
  manages: boolean;
  now: Date;
  onChange: (event: OrganisationEvent) => void;
  onEdit?: ((part: EditPart) => void) | undefined;
}) {
  const { t } = useTranslation();
  const opener = useRef<ViewInstance>(null);
  const makeLive = useMakeLive({ event, onChange, onEdit, opener });
  const row = draftRowOf(event, now, manages);
  const { fontScale } = useWindowDimensions();
  const box = useMemo(() => draftRowLayout(fontScale), [fontScale]);

  // A refusal reloads the event, which may then be no Draft: its alert stays to say so.
  if (row == null && !makeLive.open) return null;

  return (
    <View style={row == null ? null : [styles.row, box.row]} testID="events.draftRow">
      {row != null && (
        <View style={box.says}>
          <View style={box.mark}>
            <GlyphMark mark={tokens.marks.notStarted} />
          </View>
          <Text size={tokens.typeBody.size} style={box.line} testID="events.draftLine">
            {t(DRAFT_LINE[row.line])}
          </Text>
        </View>
      )}
      {row?.offersMakeLive === true && (
        <PrimaryButton
          ref={opener}
          label={t('eventLive.makeLive')}
          onPress={makeLive.start}
          grow={box.stacked}
          testID="events.makeLive"
        />
      )}
      {makeLive.sheet}
    </View>
  );
}

/** Make live's alert, from the Draft's row or the event's card; with no host it asks for one in Host 1 (sc-22143). */
export function useMakeLive({
  event,
  onChange,
  onEdit,
  onLive,
  onMessages,
  opener,
}: {
  event: OrganisationEvent;
  onChange: (event: OrganisationEvent) => void;
  onEdit?: ((part: EditPart) => void) | undefined;
  /** Says ✓ Live, or that the invitations are going, where the page shows its toasts; without it, it is only read out. */
  onLive?: ((words: string, action?: ToastAction | null) => void) | undefined;
  /** Opens the event's Messages on one conversation: the toast's Messages after Send them (sc-3971). */
  onMessages?: ((messageId: string) => void) | undefined;
  opener: RefObject<ScreenReaderTarget | null>;
}) {
  const { t } = useTranslation();
  const host = useRef<TextInputInstance>(null);
  const read = useRef<Promise<TaggedEvent> | null>(null);
  const [asking, setAsking] = useState<LiveAsking | null>(null);
  const [liveOnce] = useState(untilAnswered);
  const [limited, setLimited] = useState<LimitRefusal | null>(null);
  const [refusedReadOnly, setRefusedReadOnly] = useState<ReadOnlyRefusal | null>(null);
  const stop = useMessagesStop();
  const stopRefusal = useStopRefusal('notInvited');
  const [stopPress, setStopPress] = useState(0);
  const { organisation } = useSignedIn();
  const pending =
    (asking?.kind === 'confirm' && asking.pending) || (asking?.kind === 'offer' && asking.sending);

  function close(): void {
    if (pending) return;
    setAsking(null);
    setStopPress(0);
  }

  /** The version the save sends: read as the alert opens, since the page may have come from the list. */
  function opened(): Promise<TaggedEvent> {
    read.current ??= api.taggedEvent(event.id);

    return read.current;
  }

  function changed(latest: TaggedEvent): void {
    read.current = Promise.resolve(latest);
    onChange(latest.event);
  }

  function found(latest: TaggedEvent, current: LiveQuestion): void {
    changed(latest);
    const what = rereadOf(latest.event);
    const settled = { ...current, error: null, pending: false };

    if (what === 'noHost') setAsking({ ...settled, askHost: true, notice: 'stillNoHost' });
    else if (what === 'hosted')
      setAsking({ ...settled, askHost: false, typed: '', notice: 'nowHosted' });
    else {
      const [title, line] = changedWords(latest.event);
      setAsking({ kind: 'told', title: t(title), line: t(line), changeDates: false });
    }
  }

  async function go(current: LiveQuestion): Promise<void> {
    const error = current.askHost && needsHost(event) ? makeLiveHostError(current.typed, t) : null;

    if (error != null) {
      setAsking({ ...current, error, failed: false, notice: null });
      host.current?.focus();
      return;
    }

    // Make live again drops what the last answer said.
    setAsking({ ...current, error: null, pending: true, failed: false, notice: null });
    const settled = { ...current, error: null, pending: false, notice: null };
    let base: TaggedEvent;

    try {
      base = current.askHost ? await opened() : { event, tag: '' };
    } catch {
      read.current = null;
      setAsking({ ...settled, failed: true });
      return;
    }

    if (current.askHost && current.notice == null && changedSinceOpening(event, base.event)) {
      found(base, current);
      return;
    }

    const step = await makeLiveWithHost(api, base, current.typed);
    if (step.kind !== 'hostRefused') await onceSendingSaid(t('eventLive.making'));

    if (step.kind === 'live') {
      changed(step.tagged);
      const offer = roleHolds(step.tagged.event, 'messages.manage')
        ? await invitationOfferOf(api, event.id)
        : ({ kind: 'none' } as const);

      if (offer.kind === 'nobody') {
        setAsking({
          kind: 'stopped',
          why: 'nobody',
          count: offer.count,
          ...(offer.guests == null ? {} : { guests: offer.guests }),
        });
      } else if (offer.kind === 'offer') {
        setAsking({
          kind: 'offer',
          check: offer.check,
          count: offer.count,
          reached: offer.reached,
          key: randomUUID(),
          sending: false,
          failed: false,
          ticked: false,
          whatsAppTicked: false,
        });
      } else {
        setAsking(null);
        say(t('eventLive.madeLive'));
      }
      return;
    }

    if (step.kind === 'hostRefused') {
      setAsking({ ...settled, error: step.message });
      host.current?.focus();
      return;
    }

    if (step.kind === 'stale') {
      try {
        found(await api.taggedEvent(event.id), current);
      } catch {
        setAsking({ ...settled, failed: true });
      }
      return;
    }

    if (step.saved != null) changed(step.saved);

    const readOnly = readOnlyRefusalOf(step.error, 'makeLive', t, organisation?.name ?? '');

    if (readOnly != null) {
      setAsking(null);
      setRefusedReadOnly(readOnly);
      return;
    }

    const limit = limitRefusalOf(step.error, 'makeLive', t, dateLocale());

    if (limit != null) {
      setAsking(null);
      setLimited(limit);
      return;
    }

    const refusal = refusalOf(step.error);
    const told = toldOf(refusal, t);

    if (refusal.kind === 'concluded')
      await api.taggedEvent(event.id).then(changed, () => undefined);

    setAsking(
      told ?? {
        ...settled,
        ...(step.saved != null && { askHost: false, typed: '' }),
        failed: true,
      },
    );
  }

  function say(words: string, action?: ToastAction | null): void {
    if (onLive == null) readOut(words);
    else onLive(words, action);
  }

  async function send(offer: LiveOffer): Promise<void> {
    setAsking({ ...offer, sending: true, failed: false });
    let stopped = false;
    const sent = await sendInvitationOffer(
      {
        invitationOfferCheck: (eventId) => api.invitationOfferCheck(eventId),
        sendInvitationOffer: (...asked) =>
          api.sendInvitationOffer(...asked).catch((error: unknown) => {
            stopped = refusedByStop(error);
            throw error;
          }),
      },
      event.id,
      offer.key,
      offer.check.rates,
      offer.ticked && remindersTextsOffer(offer.check, offerLines(offer)) != null,
      offer.whatsAppTicked && remindersWhatsAppOffer(offer.check, offerLines(offer))?.on === false,
    );
    if (!stopped && sent.kind !== 'failed') await onceSendingSaid(t('eventLive.sending'));

    if (stopped) {
      setAsking({ ...offer, sending: false, failed: false });
      setStopPress((n) => n + 1);
    } else if (sent.kind === 'sent') {
      setAsking(null);
      say(
        t('eventLive.queued', { count: offer.reached }),
        onMessages == null
          ? null
          : { label: t('eventNav.messages'), onPress: () => onMessages(sent.id) },
      );
    } else if (sent.kind === 'failed') {
      setAsking({ ...offer, sending: false, failed: true });
    } else {
      setAsking({
        kind: 'stopped',
        why: sent.kind,
        count: sent.kind === 'nobody' ? sent.count : offer.count,
        ...(sent.kind === 'nobody' && sent.guests != null ? { guests: sent.guests } : {}),
      });
    }
  }

  const start = () => {
    const askHost = needsHost(event);
    read.current = null;
    if (askHost) void opened().catch(() => undefined);
    setAsking({
      kind: 'confirm',
      askHost,
      typed: '',
      error: null,
      notice: null,
      pending: false,
      failed: false,
    });
  };

  const confirm = () => {
    if (asking?.kind === 'confirm') {
      if (!asking.pending) void liveOnce(() => go(asking));
    } else if (asking?.kind === 'offer') {
      if (asking.sending) return;
      if (stop != null) setStopPress((n) => n + 1);
      else void send(asking);
    } else if (asking?.kind === 'told' && asking.changeDates && onEdit != null) {
      setAsking(null);
      onEdit('dates');
    }
  };

  const sheet = (
    <>
      <MakeLiveAlert
        alert={liveAlertOf(asking, event, t, onEdit != null)}
        typed={asking?.kind === 'confirm' ? asking.typed : ''}
        hostRef={host}
        errorAttempt={asking?.kind === 'confirm' ? asking : undefined}
        opener={opener}
        extra={
          asking?.kind === 'offer' ? (
            <>
              <MessagesStopNotice timeZone={event.timeZone} testID="events.makeLive.stop.notice" />
              <DestinationOffer offer={asking} />
              <OfferCost
                offer={asking}
                onTick={() =>
                  asking.kind === 'offer' &&
                  !asking.sending &&
                  setAsking({ ...asking, ticked: !asking.ticked })
                }
                onWhatsAppTick={() =>
                  asking.kind === 'offer' &&
                  !asking.sending &&
                  setAsking({ ...asking, whatsAppTicked: !asking.whatsAppTicked })
                }
              />
              <StopRefusalLine
                refusal={stopRefusal}
                press={stopPress}
                testID="events.makeLive.stop.refused"
              />
            </>
          ) : asking?.kind === 'stopped' && asking.guests != null ? (
            <DestinationNames
              names={invitationRefusalNames(asking.guests, t, currentLocale())}
              more={
                asking.guests.length > 2
                  ? t('eventMessages.inviteAndMore', { count: asking.guests.length - 2 })
                  : null
              }
            />
          ) : undefined
        }
        onTyped={(typed) => {
          if (asking?.kind === 'confirm') setAsking({ ...asking, typed, error: null });
        }}
        onKeep={close}
        onConfirm={confirm}
        testID="events.makeLive"
      />
      <LimitRefusalSheet
        refusal={limited}
        billing={organisation != null && roleHolds(organisation, 'billing.manage')}
        opener={opener}
        onBack={() => setLimited(null)}
        testID="events.makeLive.limit"
      />
      <ReadOnlyRefusalSheet
        refusal={refusedReadOnly}
        billing={organisation != null && roleHolds(organisation, 'billing.manage')}
        opener={opener}
        onBack={() => setRefusedReadOnly(null)}
        testID="events.makeLive.readOnly"
      />
    </>
  );

  return {
    open: asking != null || limited != null || refusedReadOnly != null,
    start,
    sheet,
  };
}

export function DestinationNames({
  line,
  names,
  more,
}: {
  line?: string;
  names: readonly string[];
  more: string | null;
}) {
  return (
    <ReadOut
      words={[line, ...names, more].filter(Boolean).join('. ')}
      style={styles.destinationNames}
      testID="event.makeLive.reach"
    >
      {line != null && <ReachLine channel="sms" words={line} />}
      {[...names, more]
        .filter((words) => words != null)
        .map((words, index) => (
          <Text
            key={index}
            size={13.5}
            weight="medium"
            wholeLines={1.4}
            style={styles.destinationName}
          >
            {words}
          </Text>
        ))}
    </ReadOut>
  );
}

function DestinationOffer({ offer }: { offer: LiveOffer }) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const guests = smsDestinationGuests(offer.check, false);
  if (guests.length === 0) return null;

  return (
    <DestinationNames
      line={smsReachWords(offer.check, t, locale)}
      names={guests.slice(0, 2).map((guest) => {
        const { key, ...values } = smsDestinationLine(guest.country, null, locale);
        return [guest.name, t(`eventMessages.${key}`, values)].join(' · ');
      })}
      more={
        guests.length > 2 ? t('eventMessages.inviteAndMore', { count: guests.length - 2 }) : null
      }
    />
  );
}

/** What the texts and WhatsApp messages cost, as Messaging B's check says it: the credits and Credits after sending, or sc-3963's wait lines in its place; nothing when every guest is sent it by email (sc-3971). */
function OfferCost({
  offer,
  onTick,
  onWhatsAppTick,
}: {
  offer: LiveOffer;
  onTick: () => void;
  onWhatsAppTick: () => void;
}) {
  const { t } = useTranslation();
  const lines = offerLines(offer);
  const reminders = remindersFigure(offer.check, lines);
  const texts = remindersTextsOffer(offer.check, lines);
  const whatsApp = remindersWhatsAppOffer(offer.check, lines);

  if (lines.length === 0) return null;

  return (
    <View style={styles.cost} testID="events.makeLive.cost">
      {lines.map((line) =>
        line.kind === 'uses' ? (
          <Text key={line.kind} size={13.5} weight="medium" style={styles.small}>
            {line.after == null
              ? t(`eventMessages.${line.key}`, { count: line.count })
              : `${t(`eventMessages.${line.key}`, { count: line.count })} ${t('eventMessages.creditsAfter', { count: line.after })}`}
          </Text>
        ) : line.kind === 'emailEitherWay' ? (
          <View key={line.kind} style={styles.waitRow}>
            <View style={styles.markTop}>
              <Glyph name="mail" size={15} ink={tokens.colorInkSecondary} weight={2} />
            </View>
            <Text size={13.5} weight="medium" style={[styles.shrink, styles.small]}>
              {t('eventMessages.emailEitherWay')}
            </Text>
          </View>
        ) : line.kind === 'waits' ? (
          <View key={line.key} style={styles.waitRow} testID={`events.makeLive.waits.${line.key}`}>
            <View style={styles.markTop}>
              <DeliveryMark mark="sending" side={15} />
            </View>
            <Text size={13.5} weight="semibold" style={[styles.shrink, styles.small]}>
              {t(`eventMessages.${line.key}`, { count: line.count })}
            </Text>
          </View>
        ) : null,
      )}
      {reminders != null && (
        <Text size={13.5} weight="medium" style={styles.small} testID="events.makeLive.reminders">
          {t('eventMessages.remindersLine', { count: reminders })}
        </Text>
      )}
      {texts != null && (
        <RemindersTick
          offer={texts}
          ticked={offer.ticked}
          disabled={offer.sending}
          onTick={onTick}
        />
      )}
      {whatsApp?.on === false && (
        <RemindersTick
          offer={whatsApp}
          ticked={offer.whatsAppTicked}
          disabled={offer.sending}
          onTick={onWhatsAppTick}
          channel="whatsapp"
        />
      )}
    </View>
  );
}

function offerLines(offer: LiveOffer) {
  return creditLines(offer.check, ['email', 'sms', 'whatsapp']).filter(
    (line) => line.kind !== 'emailEitherWay' || offer.check.toldByEmail > 0,
  );
}

const styles = StyleSheet.create({
  cost: { gap: tokens.spaceXs },
  destinationNames: { gap: 3 },
  destinationName: { color: tokens.colorInkSecondary },
  small: { lineHeight: 13.5 * 1.4, fontVariant: ['tabular-nums'] },
  waitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  markTop: { marginTop: 1 },
  shrink: { flex: 1, minWidth: 0 },
  row: {
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
});
