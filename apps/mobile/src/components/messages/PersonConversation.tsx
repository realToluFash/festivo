import type {
  Conversation,
  GuestMessageDelivery,
  OrganisationEvent,
  PickableGuest,
} from '@soirely/api-client';
import {
  channelWord,
  dayLineWords,
  formatEventClock,
  conversationInitials,
  movedSenderLine,
  notSentOnKey,
  withDayLines,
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
import { Avatar, Pill } from '../SettingsParts.tsx';
import { Sheet, SheetScrollView } from '../Sheet.tsx';
import { FocusedScreen } from '../SummaryOverlays.tsx';
import { Row, TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { SheetHead } from '../budget/MarkPaid.tsx';
import { OnlySendCard } from './Composer.tsx';
import { PhoneBar } from './PhoneBar.tsx';
import { ReplyComposer } from './ReplyComposer.tsx';

export function PersonConversation({
  conversationKey,
  event,
  version,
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
  const name = sender
    ? (conversation.address ?? t('eventMessages.unknownSender'))
    : (conversation?.name ?? t('eventMessages.guestNoName'));
  const moved = conversation?.senders?.length === 1 ? conversation.senders[0] : undefined;
  const locale = currentLocale();
  const now = new Date();
  const clock = (at: string) => formatEventClock(at, timeZone, locale);
  const mark = async () => {
    if (conversation == null || saving) return;
    setSaving(true);
    try {
      await api.markConversationDone(eventId, conversationKey, conversation.done == null);
      onChanged();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const match = async (guest: PickableGuest) => {
    if (conversation == null || picking == null || saving) return;
    setSaving(true);
    try {
      if (conversation.kind === 'sender') {
        await api.chooseConversationGuest(eventId, picking.id, guest.id);
      } else if (conversation.guestId != null) {
        await api.changeConversationGuest(eventId, conversation.guestId, picking.id, guest.id);
      }
      setPicking(null);
      onMatched(`guest:${guest.id}`);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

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
        <PhoneBar
          title={conversation == null ? '' : name}
          onBack={onBack}
          backLabel={t('eventNav.messages')}
          headRef={headRef}
          headFirst
          testID="messages.conversation.back"
        />
      )}
      {conversation == null ? (
        <Text size={15} style={styles.secondary}>
          {t(failed ? 'eventMessages.loadFailed' : 'eventMessages.loading')}
        </Text>
      ) : (
        <>
          <View style={styles.header}>
            {!phone && (
              <Avatar
                initials={sender ? '?' : conversationInitials(conversation.name ?? null)}
                side={44}
                tone={0}
              />
            )}
            <View style={styles.grow}>
              {!phone && (
                <Text
                  ref={headRef}
                  size={18}
                  weight="bold"
                  accessibilityRole="header"
                  numberOfLines={1}
                >
                  {name}
                </Text>
              )}
              {(conversation.address != null || sender || moved != null) && (
                <Text size={13.5} style={styles.secondary}>
                  {sender
                    ? t('eventMessages.notMatched')
                    : moved != null
                      ? movedSenderLine(moved, t)
                      : conversation.address}
                </Text>
              )}
            </View>
            {manages && moved != null && (
              <TextAction
                ref={pickerOpener}
                label={t('eventMessages.changeGuest')}
                onPress={() => setPicking({ id: moved.senderId, address: moved.address ?? name })}
              />
            )}
            {manages && (
              <TextAction
                label={t(
                  conversation.done == null
                    ? 'eventMessages.markAsDone'
                    : 'eventMessages.markAsWaiting',
                )}
                off={saving}
                onPress={() => void mark()}
                testID="messages.conversation.done"
              />
            )}
          </View>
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
            {withDayLines(conversation.items, timeZone).map(({ item, dayLine }) => (
              <Fragment key={item.id}>
                {dayLine && (
                  <View style={styles.day}>
                    <View style={styles.rule} />
                    <Text size={12.5} weight="semibold" style={styles.secondary}>
                      {dayLineWords(item.at, now, locale, timeZone) ?? t('eventMessages.dayToday')}
                    </Text>
                    <View style={styles.rule} />
                  </View>
                )}
                {item.type === 'theirs' && item.kind !== 'message' ? (
                  <View style={styles.system}>
                    {item.kind === 'stopped' && <DeliveryMark mark="optout" />}
                    <Text size={13.5} style={styles.secondary}>
                      {t(
                        item.kind === 'stopped'
                          ? 'eventMessages.stoppedTexts'
                          : 'eventMessages.startedTexts',
                        { name },
                      ) + ` · ${clock(item.at)}`}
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
                    <View style={styles.meta}>
                      {item.type === 'answer' && (
                        <MessageGlyph name="page" size={14} ink={tokens.colorInkSecondary} />
                      )}
                      <Text size={13} style={styles.secondary}>
                        {(item.type === 'answer'
                          ? [t('eventMessages.onTheirPage'), item.sentBy, clock(item.at)]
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
                    </View>
                    {item.type === 'answer' &&
                      item.deliveries.map((delivery) => (
                        <NoticeStatus
                          key={delivery.channel}
                          delivery={delivery}
                          language={conversation.language}
                        />
                      ))}
                  </View>
                )}
              </Fragment>
            ))}
            {conversation.done != null && (
              <Text size={13.5} style={styles.secondary}>
                {t('eventMessages.doneBy', {
                  name: conversation.done.by,
                  time: clock(conversation.done.at),
                })}
              </Text>
            )}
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
      {picking != null && (
        <MatchGuest
          phone={phone}
          address={picking.address}
          guests={guests.filter((guest) => guest.id !== conversation?.guestId)}
          opener={pickerOpener}
          saving={saving}
          onClose={() => setPicking(null)}
          onPick={(guest) => void match(guest)}
        />
      )}
    </View>
  );
}

function NoticeStatus({
  delivery,
  language,
}: {
  delivery: GuestMessageDelivery;
  language?: string | undefined;
}) {
  const { t } = useTranslation();
  const channel = channelWord(delivery.channel, t);
  const wait = delivery.state === 'queued' && delivery.waitsForMorning === true;
  const off = delivery.state === 'not_sent';
  const state = off
    ? `${t('eventMessages.stateNotSent')}: ${t(delivery.reason === 'whatsapp_notice_unavailable' ? 'eventMessages.whatsAppNoticeUnavailableDelivery' : `eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`, { language: t(`languageNamesInSentence.${language ?? 'en'}`) })}`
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
        {[channel, state].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );
}

function MatchGuest({
  phone,
  address,
  guests,
  opener,
  saving,
  onClose,
  onPick,
}: {
  phone: boolean;
  address: string;
  guests: readonly PickableGuest[];
  opener: RefObject<ViewInstance | null>;
  saving: boolean;
  onClose: () => void;
  onPick: (guest: PickableGuest) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const fold = (words: string) =>
    words.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(currentLocale());
  const found = guests.filter((guest) => fold(guest.name).includes(fold(query.trim())));
  const selected = found.find((guest) => guest.id === picked);
  const title = t('eventMessages.whoIsThis');
  const label = t('eventMessages.thisIs', { name: selected?.name ?? '' });
  const confirm = () => {
    if (selected != null && !saving) onPick(selected);
  };
  const body = (
    <>
      <Text size={14} style={styles.secondary}>
        {address}
      </Text>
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
});
