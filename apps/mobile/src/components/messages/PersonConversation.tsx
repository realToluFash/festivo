import type {
  Conversation,
  GuestMessageDelivery,
  OrganisationEvent,
  PickableGuest,
  WhatsAppTapItem,
} from '@soirely/api-client';
import {
  channelWord,
  conversationContact,
  type ConversationSenderChoice,
  conversationSenders,
  conversationTriage,
  dayLineWords,
  doneBeforeTap,
  formatEventClock,
  conversationInitials,
  movedSenderLine,
  matchEmailHint,
  moveSenderHint,
  conversationNoticeNotSentKey,
  withDayLines,
  whatsAppTapLine,
  whatsAppTapReceipt,
  whatsAppStoppedLine,
} from '@soirely/domain';
import { Fragment, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import { SearchField } from '../EventsSearch.tsx';
import { Glyph } from '../Glyph.tsx';
import { DeliveryMark, MessageGlyph } from '../MessageMarks.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { SETTLED_MS } from '../Screen.tsx';
import { Avatar, Pill } from '../SettingsParts.tsx';
import { Sheet, SheetScrollView } from '../Sheet.tsx';
import { FocusedScreen } from '../SummaryOverlays.tsx';
import { Row, TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { SheetHead } from '../budget/MarkPaid.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { OnlySendCard } from './Composer.tsx';
import { PhoneBar } from './PhoneBar.tsx';
import { ReplyComposer } from './ReplyComposer.tsx';
import { SystemLine } from './Unsent.tsx';
import { WhatsAppTapLine, WhatsAppTapMessage } from './WhatsAppTap.tsx';
import { useGuestWritingControls } from './useGuestWritingControls.tsx';

export function PersonConversation({
  conversationKey,
  event,
  version,
  waiting,
  phone,
  manages,
  billing,
  closed,
  guests,
  headRef,
  onBack,
  onChanged,
  onMatched,
}: {
  conversationKey: string;
  event: OrganisationEvent;
  version: number;
  waiting: boolean;
  phone: boolean;
  manages: boolean;
  billing: boolean;
  closed: string | null;
  guests: readonly PickableGuest[];
  headRef: RefObject<TextHandle | null>;
  onBack: () => void;
  onChanged: () => void;
  onMatched: (key: string) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState<{ id: string; address: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const pickerOpener = useRef<ViewInstance>(null);
  const stream = useRef<ScrollViewInstance>(null);
  const firstLayout = useRef(true);
  const { id: eventId, timeZone } = event;

  useEffect(() => {
    const request = new AbortController();
    api.conversation(eventId, conversationKey, { signal: request.signal }).then(
      (found) => {
        if (!request.signal.aborted) {
          setConversation(found);
          setFailed(false);
        }
      },
      () => {
        if (!request.signal.aborted) setFailed(true);
      },
    );
    return () => request.abort();
  }, [eventId, conversationKey, version]);

  const sender = conversation?.kind === 'sender';
  const guestPhone = phone && conversation?.kind === 'guest';

  useEffect(() => {
    if (!guestPhone) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
    return () => clearTimeout(later);
  }, [guestPhone, headRef]);

  const name = sender
    ? (conversation.address ?? t('eventMessages.unknownSender'))
    : (conversation?.name ?? t('eventMessages.guestNoName'));
  const locale = currentLocale();
  const { choices: senders, latestId } =
    conversation == null
      ? { choices: [], latestId: undefined }
      : conversationSenders(conversation, timeZone, locale, t);
  const moved = senders.length === 1 ? senders[0] : undefined;
  const movedLine =
    senders.length > 1
      ? t('eventMessages.movableSenders', { count: senders.length })
      : moved == null
        ? null
        : movedSenderLine(moved, t);
  const now = new Date();
  const clock = (at: string) => formatEventClock(at, timeZone, locale);
  const triage = conversation == null ? null : conversationTriage(conversation, waiting);
  const mark = async () => {
    if (conversation == null || triage == null || saving) return;
    setSaving(true);
    try {
      await api.markConversationDone(eventId, conversationKey, triage === 'markDone');
      onChanged();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const match = async (guest: PickableGuest, senderId: string) => {
    if (conversation == null || picking == null || saving) return;
    setSaving(true);
    try {
      if (conversation.kind === 'sender') {
        await api.chooseConversationGuest(eventId, senderId, guest.id);
      } else if (conversation.guestId != null) {
        await api.changeConversationGuest(eventId, conversation.guestId, senderId, guest.id);
      }
      setPicking(null);
      onMatched(`guest:${guest.id}`);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const writing = useGuestWritingControls({
    eventId,
    conversationKey,
    name,
    timeZone,
    manage: manages && conversation?.guestId != null,
    stop: conversation?.pageWritingStop ?? null,
    onSaved: (stop) =>
      setConversation((now) => (now == null ? now : { ...now, pageWritingStop: stop })),
  });
  const actions = conversation != null && manages && (
    <>
      {latestId != null && (
        <TextAction
          ref={pickerOpener}
          label={t('eventMessages.changeGuest')}
          onPress={() => setPicking({ id: latestId, address: moved?.address ?? name })}
        />
      )}
      {triage != null && (
        <TextAction
          label={t(
            triage === 'markDone' ? 'eventMessages.markAsDone' : 'eventMessages.markAsWaiting',
          )}
          {...(triage === 'markDone' ? { glyph: 'tick' } : {})}
          off={saving}
          onPress={() => void mark()}
          testID="messages.conversation.done"
        />
      )}
    </>
  );
  const contactLine = conversationContact(conversation?.address);
  const headLine = sender ? t('eventMessages.notMatched') : (movedLine ?? contactLine);
  const phoneActions = (latestId != null || triage != null) && actions;
  const compactMore = headLine == null && !phoneActions;

  const doneAt = conversation == null ? -1 : doneBeforeTap(conversation);
  const doneLine =
    conversation?.done == null ? null : (
      <SystemLine
        glyph="tick"
        text={t('eventMessages.doneBy', {
          name: conversation.done.by,
          time: clock(conversation.done.at),
        })}
      />
    );

  return (
    <View
      style={[
        styles.fill,
        phone && {
          paddingHorizontal: tokens.spaceXxl,
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, tokens.spaceLg),
        },
      ]}
    >
      {phone && (
        <View style={styles.phoneHead}>
          <PhoneBar
            title={conversation == null ? '' : name}
            onBack={onBack}
            backLabel={t('eventNav.messages')}
            headRef={headRef}
            headFirst
            startTitle={guestPhone}
            wrapTitle={guestPhone}
            action={compactMore ? writing.more : undefined}
            detailActions={
              !compactMore && (
                <>
                  {phoneActions}
                  {writing.more}
                </>
              )
            }
            detail={
              headLine != null ? (
                <Text size={14} weight="semibold" wholeLines={1.4} style={styles.secondary}>
                  {headLine}
                </Text>
              ) : null
            }
            testID="messages.conversation.back"
          />
        </View>
      )}
      {conversation == null ? (
        <Text size={15} style={styles.secondary}>
          {t(failed ? 'eventMessages.loadFailed' : 'eventMessages.loading')}
        </Text>
      ) : (
        <>
          {!phone && (
            <View style={styles.header}>
              <Avatar
                initials={sender ? '?' : conversationInitials(conversation.name ?? null)}
                side={44}
                tone={0}
              />
              <View style={styles.grow}>
                <Text
                  ref={headRef}
                  size={18}
                  weight="bold"
                  accessibilityRole="header"
                  numberOfLines={sender ? 1 : undefined}
                  wholeLines={sender ? false : 1.25}
                >
                  {name}
                </Text>
                {headLine != null && (
                  <Text size={13.5} style={styles.secondary}>
                    {headLine}
                  </Text>
                )}
              </View>
              {actions}
              {writing.more}
            </View>
          )}
          {writing.inset}
          <ScrollView
            ref={stream}
            onContentSizeChange={() => {
              if (!firstLayout.current) return;
              firstLayout.current = false;
              stream.current?.scrollToEnd({ animated: false });
            }}
            style={styles.fill}
            contentContainerStyle={styles.stream}
            keyboardShouldPersistTaps="handled"
          >
            {withDayLines(conversation.items, timeZone).map(({ item, dayLine }, index) => (
              <Fragment key={item.id}>
                {doneAt === index && doneLine}
                {dayLine && (
                  <View style={styles.day}>
                    <View style={styles.rule} />
                    <Text size={12.5} weight="semibold" style={styles.secondary}>
                      {dayLineWords(item.at, now, locale, timeZone) ?? t('eventMessages.dayToday')}
                    </Text>
                    <View style={styles.rule} />
                  </View>
                )}
                {item.type === 'whatsappTap' ? (
                  <Tap
                    item={item}
                    name={name}
                    timeZone={timeZone}
                    locale={locale}
                    stoppedAt={whatsAppStoppedLine(conversation.items, item)}
                  />
                ) : item.type === 'theirs' && item.kind !== 'message' ? (
                  <View style={styles.system}>
                    {item.kind === 'started' ? (
                      <MessageGlyph name="sms" size={15} ink={tokens.colorInkSecondary} />
                    ) : (
                      <DeliveryMark mark="optout" />
                    )}
                    <Text size={13.5} style={styles.secondary}>
                      {t(
                        item.kind === 'started'
                          ? 'eventMessages.startedTexts'
                          : item.channel === 'whatsapp'
                            ? 'eventMessages.stoppedWhatsAppLine'
                            : 'eventMessages.stoppedTextsLine',
                        { name },
                      )}
                    </Text>
                  </View>
                ) : item.type === 'answer' && item.notice != null ? (
                  <View style={styles.right}>
                    <View style={styles.stub}>
                      {item.notice === 'invitation' ? (
                        <Glyph name="mail" size={16} ink={tokens.colorInkSecondary} />
                      ) : (
                        <MessageGlyph name="group" size={16} ink={tokens.colorInkSecondary} />
                      )}
                      <View style={styles.grow}>
                        <Text size={14} weight="semibold">
                          {item.notice === 'invitation'
                            ? t('eventMessages.invite.title')
                            : item.text}
                        </Text>
                        <Text
                          size={13}
                          style={styles.secondary}
                        >{`${item.sentBy} · ${clock(item.at)}`}</Text>
                        {item.deliveries.map((delivery, index) => (
                          <NoticeStatus
                            key={`${delivery.channel}.${index}`}
                            delivery={delivery}
                            language={conversation.language}
                          />
                        ))}
                        <PageSeenLine at={item.pageSeenAt} clock={clock} />
                      </View>
                    </View>
                  </View>
                ) : (
                  <View style={item.type === 'theirs' ? styles.left : styles.right}>
                    <View style={item.type === 'theirs' ? styles.guest : styles.host}>
                      <Text
                        size={15.5}
                        weight="medium"
                        wholeLines={1.45}
                        style={item.type === 'answer' ? styles.onAccent : undefined}
                      >
                        {item.text}
                      </Text>
                    </View>
                    <View style={[styles.meta, item.type === 'answer' && styles.answerMeta]}>
                      {item.type === 'answer' && (
                        <MessageGlyph name="page" size={14} ink={tokens.colorInkSecondary} />
                      )}
                      <Text
                        size={13}
                        wholeLines={1.45}
                        style={[styles.secondary, item.type === 'answer' && styles.answerMetaWords]}
                      >
                        {(item.type === 'answer'
                          ? [t('eventMessages.onGuestPage'), item.sentBy, clock(item.at)]
                          : [
                              channelWord(item.channel, t),
                              clock(item.at),
                              item.attachmentsDropped > 0
                                ? t('eventMessages.attachmentsNotKept', {
                                    count: item.attachmentsDropped,
                                  })
                                : null,
                            ]
                        )
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      {item.type === 'answer' &&
                        item.deliveries.length === 0 &&
                        item.pageSeenAt !== undefined && (
                          <View style={styles.metaBit}>
                            <Text size={13} style={styles.secondary} accessible={false}>
                              ·
                            </Text>
                            <PageSeenLine at={item.pageSeenAt} clock={clock} />
                          </View>
                        )}
                    </View>
                    {item.type === 'answer' &&
                      item.deliveries.map((delivery) => (
                        <NoticeStatus
                          key={delivery.channel}
                          delivery={delivery}
                          language={conversation.language}
                          isAnswer
                        />
                      ))}
                    {item.type === 'answer' && item.deliveries.length > 0 && (
                      <PageSeenLine at={item.pageSeenAt} clock={clock} />
                    )}
                  </View>
                )}
              </Fragment>
            ))}
            {doneAt < 0 && doneLine}
            {sender && (
              <>
                <Text size={14.5} style={styles.secondary}>
                  {conversation.address == null
                    ? t('eventMessages.couldNotMatch')
                    : t('eventMessages.couldntMatch', { address: conversation.address })}
                </Text>
                {manages && conversation.senderId != null && (
                  <Pill
                    ref={pickerOpener}
                    label={t('eventMessages.chooseGuest')}
                    onPress={() => {
                      if (conversation.senderId != null)
                        setPicking({ id: conversation.senderId, address: name });
                    }}
                    testID="messages.chooseGuest"
                  />
                )}
              </>
            )}
            {failed && <TextAction label={t('eventMessages.tryAgain')} onPress={onChanged} />}
          </ScrollView>
          {!manages ? (
            <OnlySendCard />
          ) : sender ? (
            <Text size={14} style={styles.secondary}>
              {t('eventMessages.matchToAnswer')}
            </Text>
          ) : (
            conversation.guestId != null && (
              <ReplyComposer
                eventId={eventId}
                timeZone={timeZone}
                organisationId={event.organisationId}
                guestId={conversation.guestId}
                name={conversation.name ?? null}
                language={conversation.language}
                own={conversation.noticeChannels}
                closed={closed}
                billing={billing}
                onChanged={onChanged}
              />
            )
          )}
        </>
      )}
      {writing.overlays}
      {picking != null && (
        <MatchGuest
          phone={phone}
          address={picking.address}
          email={sender ? (conversation.address ?? null) : undefined}
          initialSender={picking.id}
          senders={sender ? [] : senders}
          guests={guests.filter((guest) => guest.id !== conversation?.guestId)}
          opener={pickerOpener}
          saving={saving}
          onClose={() => setPicking(null)}
          onPick={(guest, senderId) => void match(guest, senderId)}
        />
      )}
    </View>
  );
}

function Tap({
  item,
  name,
  timeZone,
  locale,
  stoppedAt,
}: {
  item: WhatsAppTapItem;
  stoppedAt: string | null;
  name: string;
  timeZone: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const receipt = whatsAppTapReceipt(item.receipt, t);
  const at = formatEventClock(item.at, timeZone, locale);
  const read =
    item.receipt?.state === 'read' && item.receipt.at != null
      ? formatEventClock(item.receipt.at, timeZone, locale)
      : null;

  return (
    <>
      {stoppedAt != null && (
        <WhatsAppTapLine line={t('eventMessages.stoppedWhatsAppLine', { name })} />
      )}
      <WhatsAppTapLine line={`${whatsAppTapLine(item, name, t)} · ${at}`} />
      <WhatsAppTapMessage
        lines={receipt.sent ? item.text.split(/\n\n/u) : []}
        language={item.language ?? undefined}
        receipt={{
          mark: receipt.mark,
          word: read == null ? receipt.word : `${receipt.word} · ${read}`,
        }}
      />
    </>
  );
}

function PageSeenLine({
  at,
  clock,
}: {
  at: string | null | undefined;
  clock: (at: string) => string;
}) {
  const { t } = useTranslation();
  if (at === undefined) return null;

  return (
    <Text size={13} style={styles.secondary}>
      {at === null
        ? t('eventMessages.pageNotSeen')
        : t('eventMessages.pageSeenAt', { time: clock(at) })}
    </Text>
  );
}

function NoticeStatus({
  delivery,
  language,
  isAnswer = false,
}: {
  delivery: GuestMessageDelivery;
  language?: string | undefined;
  isAnswer?: boolean;
}) {
  const { t } = useTranslation();
  const channel = channelWord(delivery.channel, t);
  const wait = delivery.state === 'queued' && delivery.waitsForMorning === true;
  const off = delivery.state === 'not_sent';
  const state = off
    ? t(`eventMessages.${conversationNoticeNotSentKey(delivery, isAnswer)}`, {
        language: t(`languageNamesInSentence.${language ?? 'en'}`),
      })
    : delivery.held === 'credits'
      ? t('eventMessages.held.waitingForCredits')
      : wait
        ? t('eventMessages.waitingUntil', { time: '09:00' })
        : t(
            {
              not_sent: 'eventMessages.stateNotSent',
              queued: 'eventMessages.sending',
              sent: 'eventMessages.stateSent',
              delivered: 'eventMessages.stateDelivered',
              read: 'eventMessages.stateRead',
              bounced: 'eventMessages.stateBounced',
              reported_as_spam: 'eventMessages.stateReportedAsSpam',
            }[delivery.state],
          );
  return (
    <View style={styles.meta}>
      <DeliveryMark
        mark={
          off
            ? 'notsent'
            : delivery.state === 'queued'
              ? 'sending'
              : delivery.state === 'bounced'
                ? 'bounced'
                : 'delivered'
        }
      />
      <Text size={13} style={styles.secondary}>
        {[channel, off ? t('eventMessages.stateNotSent') : null, state].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );
}

function MatchGuest({
  phone,
  address,
  email,
  initialSender,
  senders,
  guests,
  opener,
  saving,
  onClose,
  onPick,
}: {
  phone: boolean;
  address: string;
  email: string | null | undefined;
  initialSender: string;
  senders: readonly ConversationSenderChoice[];
  guests: readonly PickableGuest[];
  opener: RefObject<ViewInstance | null>;
  saving: boolean;
  onClose: () => void;
  onPick: (guest: PickableGuest, senderId: string) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [senderId, setSenderId] = useState(initialSender);
  const moving = senders.find((one) => one.senderId === senderId);
  const several = senders.length > 1;
  const [picked, setPicked] = useState<string | null>(null);
  const fold = (words: string) =>
    words.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(currentLocale());
  const found = guests.filter((guest) => fold(guest.name).includes(fold(query.trim())));
  const selected = found.find((guest) => guest.id === picked);
  const hint =
    selected == null
      ? null
      : several && moving != null
        ? moveSenderHint(moving, selected.name, t)
        : email !== undefined
          ? matchEmailHint(email, selected.name, t)
          : null;
  const title = t('eventMessages.whoIsThis');
  const label = t('eventMessages.thisIs', { name: selected?.name ?? '' });
  const confirm = () => {
    if (selected != null && !saving) onPick(selected, senderId);
  };
  const body = (
    <>
      {several ? (
        <View accessibilityRole="radiogroup">
          <Text size={13.5} weight="semibold" style={styles.secondary}>
            {t('eventMessages.whichSender')}
          </Text>
          {senders.map((one) => (
            <Row
              key={one.senderId}
              title={one.title}
              line={one.line}
              lead={<RadioMark on={one.senderId === senderId} />}
              accent={one.senderId === senderId}
              pad={tokens.spaceSm}
              onPress={() => setSenderId(one.senderId)}
              accessibilityRole="radio"
              accessibilityState={{ checked: one.senderId === senderId }}
              accessibilityLabel={`${one.title}, ${one.line}`}
            />
          ))}
        </View>
      ) : (
        <Text size={14} style={styles.secondary}>
          {address}
        </Text>
      )}
      <SearchField
        typed={query}
        off={false}
        width={null}
        label={t('eventMessages.searchGuests')}
        onTyped={setQuery}
        onSearch={() => undefined}
        onClear={() => setQuery('')}
        testID="messages.match.search"
      />
      <View accessibilityRole="radiogroup">
        {found.map((guest) => (
          <Row
            key={guest.id}
            title={guest.name}
            line={guest.email ?? undefined}
            lead={<RadioMark on={picked === guest.id} />}
            accent={picked === guest.id}
            pad={tokens.spaceSm}
            onPress={() => setPicked(guest.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: picked === guest.id }}
          />
        ))}
      </View>
      {hint != null && (
        <Text size={13.5} weight="medium" style={styles.secondary}>
          {hint}
        </Text>
      )}
    </>
  );
  if (!phone)
    return (
      <FocusedScreen
        open
        title={title}
        verb={selected == null ? null : { label, on: !saving, onPress: confirm }}
        waits={saving}
        onCancel={onClose}
        opener={opener}
        testID="messages.match"
      >
        {body}
      </FocusedScreen>
    );
  return (
    <Sheet
      open
      held={saving}
      onClose={onClose}
      scrimLabel={t('eventMessages.cancel')}
      opener={opener}
      testID="messages.match"
    >
      <SheetScrollView contentContainerStyle={styles.picker} keyboardShouldPersistTaps="handled">
        <SheetHead title={title} off={saving} onClose={onClose} />
        {body}
        {selected != null && <Pill label={label} busy={saving} onPress={confirm} />}
      </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  grow: { flex: 1, minWidth: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
  },
  phoneHead: { marginHorizontal: -tokens.spaceXxl },
  stream: { flexGrow: 1, justifyContent: 'flex-end', gap: 14, paddingVertical: tokens.spaceMd },
  picker: { gap: tokens.spaceMd, padding: tokens.spaceXl },
  secondary: { color: tokens.colorInkSecondary },
  onAccent: { color: tokens.colorInkOnDark },
  day: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  rule: { flex: 1, height: 1, backgroundColor: tokens.colorBorder },
  system: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  left: { alignItems: 'flex-start', gap: tokens.spaceXs },
  right: { alignItems: 'flex-end', gap: tokens.spaceXs },
  guest: {
    width: 'auto',
    maxWidth: '82%',
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderBottomLeftRadius: tokens.spaceXs,
    backgroundColor: tokens.colorInsetBorder,
  },
  host: {
    width: 'auto',
    maxWidth: '86%',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderBottomRightRadius: tokens.spaceXs,
    backgroundColor: tokens.colorAccent,
  },
  stub: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    maxWidth: '86%',
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5, rowGap: 2 },
  answerMeta: { justifyContent: 'flex-end' },
  answerMetaWords: { flexShrink: 1, textAlign: 'right' },
  metaBit: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
