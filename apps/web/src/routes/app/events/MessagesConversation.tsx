import {
  ApiError,
  type AnswerCheck,
  type Conversation,
  type ConversationItem,
  type GuestMessageChannel,
  type GuestMessageDelivery,
  type PickableGuest,
} from '@soirely/api-client';
import {
  answerNoticeRefusal,
  conversationContact,
  type ConversationSenderChoice,
  conversationSenders,
  conversationTriage,
  DELIVERY_STATE_KEY,
  dayLineWords,
  doneBeforeTap,
  formatEventClock,
  matchEmailHint,
  moveSenderHint,
  conversationNoticeNotSentKey,
  receiptRowOf,
  whatsAppTapLine,
  whatsAppTapReceipt,
  whatsAppStoppedLine,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { Fragment, type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../api.ts';
import { WaysPast } from './MessagesWaysPast.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Dialog } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { newestMarkedInView } from '../../../newestInView.ts';
import { offButton } from '../../../offButton.ts';
import { useServerNow } from '../../../serverNow.ts';
import { ConversationHeader } from './ConversationHeader.tsx';
import { DeliveryMark } from './DeliveryMark.tsx';
import { WhatsAppTapLine, WhatsAppTapMessage } from './WhatsAppTap.tsx';
import { MessagesActionFailure, MessagesFailureAlert } from './MessagesActionFailure.tsx';
import { useGuestWritingControls } from './useGuestWritingControls.tsx';
import { useConversationMark } from './useConversationMark.ts';
import { PaneBell } from './MessagesBellRow.tsx';
import { Bones } from './MessagesBones.tsx';
import { morningTime } from './MessagesChannels.tsx';
import { gate } from './messagesGate.ts';
import {
  actionFailureOf,
  answerChannelWord,
  channelWord,
  failureWords,
  initialsOf,
  movedSenderLine,
  withDayLines,
} from './messagesConversations.ts';

type Load =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; conversation: Conversation };

const INBOUND_GLYPH = { email: 'mail', sms: 'sms', whatsapp: 'whatsApp', page: 'page' } as const;

export interface ConversationDesk {
  eventId: string;
  organisationId: string;
  timeZone: string;
  manage: boolean;
  /** The id of the line saying why the event can't send, when it can't. */
  whyOff: string | undefined;
  keys: boolean;
  guests: readonly PickableGuest[] | null;
  focus: (key: string) => void;
  say: (words: string) => void;
}

/** A guest's or a sender's conversation (sc-3976): their words and the hosts' answers, each day under its line, and the answer box. */
export function ConversationPane({
  desk,
  conversationKey,
  waiting,
  ask,
  onChanged,
  onDone,
  onMatched,
}: {
  desk: ConversationDesk;
  conversationKey: string;
  waiting: boolean;
  ask: number;
  onChanged: () => void;
  onDone: (key: string) => void;
  onMatched: (guestKey: string) => void;
}) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [picking, setPicking] = useState(false);
  const [changing, setChanging] = useState(false);
  const { eventId } = desk;
  const mark = useConversationMark(eventId, (done) => {
    if (done) onDone(conversationKey);
    else {
      onChanged();
      desk.focus('heading');
    }
  });

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.conversation(eventId, conversationKey, { signal }),
      () => !current,
    ).then(
      (conversation) => current && setLoad({ kind: 'loaded', conversation }),
      () => current && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [eventId, conversationKey, ask]);

  const current = load.kind === 'loaded' ? load.conversation : null;
  const sender = current?.kind === 'sender';
  const name = sender
    ? (current.address ?? t('eventMessages.unknownSender'))
    : (current?.name ?? t('eventMessages.guestNoName'));
  const writing = useGuestWritingControls({
    eventId,
    conversationKey,
    name,
    timeZone: desk.timeZone,
    manage: current?.guestId != null && desk.manage,
    stop: current?.pageWritingStop ?? null,
    onSaved: (stop) =>
      setLoad((now) =>
        now.kind === 'loaded'
          ? { ...now, conversation: { ...now.conversation, pageWritingStop: stop } }
          : now,
      ),
    say: desk.say,
  });

  if (load.kind === 'loading') return <Bones bubbles={4} />;
  if (load.kind === 'failed')
    return (
      <div className="mg-empty" role="alert">
        <p>{t('eventMessages.loadFailed')}</p>
      </div>
    );

  const conversation = load.conversation;
  const contactLine = conversationContact(conversation.address);
  const initials = initialsOf(conversation.name ?? null);
  const triage = conversationTriage(conversation, waiting);

  const { choices: senders, latestId } = conversationSenders(
    conversation,
    desk.timeZone,
    currentLocale(),
    t,
  );
  const moved = senders.length === 1 ? senders[0] : undefined;
  const movedLine =
    senders.length > 1
      ? t('eventMessages.movableSenders', { count: senders.length })
      : moved == null
        ? null
        : movedSenderLine(moved, t);
  const change =
    desk.manage && latestId != null ? (
      <button
        type="button"
        className="desk-text"
        data-focus="change"
        onClick={() => setChanging(true)}
      >
        {t('eventMessages.changeGuest')}
      </button>
    ) : null;

  const action = !desk.manage ? null : triage === 'markWaiting' ? (
    <button
      type="button"
      className="desk-text"
      aria-keyshortcuts={desk.keys ? 'E' : undefined}
      onClick={() => void mark.mark(conversationKey, false)}
      {...offButton(mark.marking, { dim: false })}
    >
      {t('eventMessages.markAsWaiting')}
    </button>
  ) : triage === 'markDone' ? (
    <button
      type="button"
      className="desk-text"
      aria-keyshortcuts={desk.keys ? 'E' : undefined}
      onClick={() => void mark.mark(conversationKey, true)}
      {...offButton(mark.marking, { dim: false })}
    >
      <Glyph name="tick" size={17} weight={2.3} />
      {t('eventMessages.markAsDone')}
    </button>
  ) : null;

  const doneAt = doneBeforeTap(conversation);
  const doneLine =
    conversation.done == null ? null : (
      <li className="mg-system">
        <Glyph name="tick" size={15} weight={2.1} />
        <p>
          {t('eventMessages.doneBy', {
            name: conversation.done.by,
            time: formatEventClock(conversation.done.at, desk.timeZone, currentLocale()),
          })}
        </p>
      </li>
    );

  return (
    <div className="mg-in">
      <ConversationHeader
        lead={
          <span className="mg-avatar is-44" aria-hidden="true">
            {sender ? '?' : initials || <Glyph name="user" size={22} weight={2.1} />}
          </span>
        }
        title={name}
        line={sender ? t('eventMessages.notMatched') : (movedLine ?? contactLine ?? '')}
      >
        {change}
        {action}
        {writing.more}
        <PaneBell />
      </ConversationHeader>
      {writing.inset}
      {writing.dialog}
      {mark.failed != null && (
        <MessagesActionFailure
          action={{ kind: mark.failed.done ? 'done' : 'waiting' }}
          failure={mark.failed.failure}
        />
      )}
      <ol
        className="mg-stream"
        role="log"
        aria-live="off"
        ref={newestMarkedInView}
        aria-label={name}
      >
        {withDayLines(conversation.items, desk.timeZone).map(({ item, dayLine }, index) => (
          <Fragment key={item.id}>
            {doneAt === index && doneLine}
            <Item
              item={item}
              dayLine={dayLine}
              name={name}
              language={conversation.language}
              timeZone={desk.timeZone}
              stoppedAt={
                item.type === 'whatsappTap' ? whatsAppStoppedLine(conversation.items, item) : null
              }
            />
          </Fragment>
        ))}
        {sender && (
          <li className="mg-match">
            <p>
              {desk.manage
                ? t('eventMessages.couldntMatch', { address: name })
                : t('eventMessages.notMatchedYet', { address: name })}
            </p>
            {desk.manage && (
              <button
                type="button"
                className="button button-primary mg-choose"
                data-focus="choose"
                onClick={() => setPicking(true)}
              >
                {t('eventMessages.chooseGuest')}
              </button>
            )}
          </li>
        )}
        {doneAt < 0 && doneLine}
      </ol>
      {!desk.manage ? (
        <p className="mg-manage">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{t('eventMessages.onlySend')}</span>
        </p>
      ) : sender ? (
        <p className="mg-manage">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{t('eventMessages.matchToAnswer')}</span>
        </p>
      ) : (
        <AnswerBox
          key={conversationKey}
          desk={desk}
          guestId={conversation.guestId ?? ''}
          guestName={conversation.name ?? null}
          language={conversation.language}
          own={conversation.noticeChannels}
          onSent={onChanged}
        />
      )}
      {picking && conversation.senderId != null && (
        <WhoIsThis
          sender={name}
          email={conversation.address ?? null}
          guests={desk.guests ?? []}
          onCancel={() => {
            setPicking(false);
            desk.focus('choose');
          }}
          save={(guest) =>
            api.chooseConversationGuest(eventId, conversation.senderId ?? '', guest.id)
          }
          onSaved={(guest) => {
            setPicking(false);
            desk.say(t('eventMessages.matchedSaid', { name: guest.name }));
            onMatched(`guest:${guest.id}`);
          }}
        />
      )}
      {changing && latestId != null && (
        <WhoIsThis
          sender={moved?.address ?? name}
          guestName={name}
          senders={senders}
          latestId={latestId}
          guests={(desk.guests ?? []).filter((guest) => guest.id !== conversation.guestId)}
          onCancel={() => {
            setChanging(false);
            desk.focus('change');
          }}
          save={(guest, senderId) =>
            api.changeConversationGuest(eventId, conversation.guestId ?? '', senderId, guest.id)
          }
          onSaved={(guest) => {
            setChanging(false);
            desk.say(t('eventMessages.matchedSaid', { name: guest.name }));
            onMatched(`guest:${guest.id}`);
          }}
        />
      )}
    </div>
  );
}

function DayLine({ at, timeZone }: { at: string; timeZone: string }) {
  const { t } = useTranslation();
  const now = useServerNow();

  return (
    <li className="mg-day">
      <span>{dayLineWords(at, now, currentLocale(), timeZone) ?? t('eventMessages.dayToday')}</span>
    </li>
  );
}

function Item({
  item,
  dayLine,
  name,
  language,
  timeZone,
  stoppedAt,
}: {
  item: ConversationItem;
  stoppedAt: string | null;
  dayLine: boolean;
  name: string;
  language?: string | undefined;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const time = formatEventClock(item.at, timeZone, currentLocale());
  const line = dayLine ? <DayLine at={item.at} timeZone={timeZone} /> : null;

  if (item.type === 'whatsappTap') {
    const receipt = whatsAppTapReceipt(item.receipt, t);
    const receiptAt =
      item.receipt?.state === 'read' && item.receipt.at != null
        ? formatEventClock(item.receipt.at, timeZone, currentLocale())
        : null;

    return (
      <>
        {line}
        {stoppedAt != null && (
          <WhatsAppTapLine line={t('eventMessages.stoppedWhatsAppLine', { name })} />
        )}
        <WhatsAppTapLine id={item.id} line={`${whatsAppTapLine(item, name, t)} · ${time}`} />
        <WhatsAppTapMessage
          lines={receipt.sent ? item.text.split(/\n\n/u) : []}
          language={item.language ?? undefined}
          receipt={{
            mark: receipt.mark,
            word: receiptAt == null ? receipt.word : `${receipt.word} · ${receiptAt}`,
          }}
        />
      </>
    );
  }

  if (item.type === 'theirs' && item.kind !== 'message')
    return (
      <>
        {line}
        <li className="mg-system" data-newest={item.id}>
          <Glyph name={item.kind === 'started' ? 'sms' : 'slash'} size={15} weight={2.1} />
          <p>
            {t(
              item.kind === 'started'
                ? 'eventMessages.startedTexts'
                : item.channel === 'whatsapp'
                  ? 'eventMessages.stoppedWhatsAppLine'
                  : 'eventMessages.stoppedTexts',
              {
                name,
              },
            )}
          </p>
        </li>
      </>
    );

  if (item.type === 'theirs')
    return (
      <>
        {line}
        <li className="mg-said is-guest" data-newest={item.id}>
          <p className="mg-bubble is-guest">{item.text}</p>
          <p className="mg-meta">
            <span className="mg-bit">
              <Glyph name={INBOUND_GLYPH[item.channel]} size={14} weight={2} />
              {[channelWord(item.channel, t), time].filter(Boolean).join(' · ')}
            </span>
            {item.attachmentsDropped > 0 && (
              <span className="mg-bit">
                {t('eventMessages.attachmentsNotKept', { count: item.attachmentsDropped })}
              </span>
            )}
          </p>
        </li>
      </>
    );

  const pageLine =
    item.pageSeenAt === undefined
      ? null
      : item.pageSeenAt === null
        ? t('eventMessages.pageNotSeen')
        : t('eventMessages.pageSeenAt', {
            time: formatEventClock(item.pageSeenAt, timeZone, currentLocale()),
          });

  if (item.notice != null)
    return (
      <>
        {line}
        <li className="mg-said is-host" data-newest={item.id}>
          <div className="mg-conversation-stub">
            <Glyph name={item.notice === 'invitation' ? 'mail' : 'group'} size={16} />
            <div>
              <p>{item.notice === 'invitation' ? t('eventMessages.invite.title') : item.text}</p>
              <span className="mg-meta">{`${item.sentBy} · ${time}`}</span>
              {item.deliveries.map((delivery, index) => (
                <span className="mg-meta" key={`${delivery.channel}.${index}`}>
                  {deliveryWords(delivery, t, language, false)}
                </span>
              ))}
              {pageLine != null && <span className="mg-meta">{pageLine}</span>}
            </div>
          </div>
        </li>
      </>
    );

  return (
    <>
      {line}
      <li className="mg-said is-host" data-newest={item.id}>
        <div className="mg-bubble is-host is-sent">
          <p>{item.text}</p>
        </div>
        <p className="mg-meta is-end">
          <span className="mg-bit">{t('eventMessages.onGuestPage')}</span>
          <span aria-hidden="true">·</span>
          <span className="mg-bit">{`${item.sentBy} · ${time}`}</span>
          {item.deliveries.length === 0 && pageLine != null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="mg-bit">{pageLine}</span>
            </>
          )}
        </p>
        {item.deliveries.map((delivery) => (
          <p key={`${delivery.channel}${delivery.at ?? ''}`} className="mg-meta is-end">
            <span className="mg-bit">
              <DeliveryMark
                kind={
                  delivery.state === 'queued' &&
                  (delivery.waitsForMorning === true || delivery.held === 'credits')
                    ? 'held'
                    : receiptRowOf(delivery).mark
                }
              />
              {deliveryWords(delivery, t, language, true)}
            </span>
          </p>
        ))}
        {item.deliveries.length > 0 && pageLine != null && (
          <p className="mg-meta is-end">{pageLine}</p>
        )}
      </li>
    </>
  );
}

const TOLD_BY = { email: 'toldByEmail', sms: 'toldBySms', whatsapp: 'toldByWhatsApp' } as const;

/** Under an answer, how its notice went on each channel: told and its state, waiting, held, or not sent and why. */
function deliveryWords(
  delivery: GuestMessageDelivery,
  t: TFunction,
  language: string | undefined,
  isAnswer: boolean,
): string {
  const told = t(`eventMessages.${TOLD_BY[delivery.channel]}`);

  if (delivery.state === 'not_sent') {
    const reasonKey = conversationNoticeNotSentKey(delivery, isAnswer);
    const reason = t(`eventMessages.${reasonKey}`, {
      language: t(`languageNamesInSentence.${language ?? 'en'}`),
    });
    if (isAnswer)
      return [channelWord(delivery.channel, t), t('eventMessages.stateNotSent'), reason].join(
        ' · ',
      );

    return t('eventMessages.noticeNotSentWithReason', { reason });
  }
  if (delivery.held === 'credits') return t('eventMessages.heldForCredits');
  if (delivery.state === 'queued' && delivery.waitsForMorning === true)
    return t('eventMessages.waitingUntil', { time: morningTime() });
  if (delivery.state === 'queued') return `${told} · ${t('eventMessages.sending')}`;

  return `${told} · ${t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`)}`;
}

type Check = { kind: 'checking' } | { kind: 'failed' } | { kind: 'checked'; check: AnswerCheck };

const NOTICE_CHANNELS = ['email', 'sms', 'whatsapp'] as const;
const TOLD_COUNT = {
  email: 'toldByEmail',
  sms: 'toldByTexts',
  whatsapp: 'toldByWhatsApp',
} as const;

/** The answer box: the line that says how Soirely tells them, what the notice costs, why a channel can't carry it, and Send. */
function AnswerBox({
  desk,
  guestId,
  guestName,
  language,
  own,
  onSent,
}: {
  desk: ConversationDesk;
  guestId: string;
  guestName: string | null;
  language?: string | undefined;
  own: readonly GuestMessageChannel[];
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const name = guestName ?? t('eventMessages.guestNoName');
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<GuestMessageChannel[] | null>(null);
  const [check, setCheck] = useState<Check>({ kind: 'checking' });
  const [alternatives, setAlternatives] = useState<GuestMessageChannel[] | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [windowClosed, setWindowClosed] = useState(false);
  const [recheck, setRecheck] = useState(0);
  const key = useRef(crypto.randomUUID());
  const off = desk.whyOff != null;
  const { eventId } = desk;

  useEffect(() => {
    if (off) return;
    let current = true;

    api.answerCheck(eventId, guestId, chosen).then(
      (found) => {
        if (!current) return;
        setCheck({ kind: 'checked', check: found });
        if (
          found.textsHeld === 0 &&
          found.whatsAppHeld === 0 &&
          !found.cantBeTold.some((one) => one.guestId === guestId && one.reasons.length > 0)
        )
          return;

        const remaining = NOTICE_CHANNELS.filter((channel) => !found.channels.includes(channel));
        if (remaining.length === 0) {
          setAlternatives([]);
          return;
        }

        api.answerCheck(eventId, guestId, remaining).then(
          (other) => {
            if (current)
              setAlternatives(
                remaining.filter(
                  (channel) =>
                    other[TOLD_COUNT[channel]] > 0 &&
                    (channel !== 'sms' || other.textsWaiting + other.textsHeld === 0) &&
                    (channel !== 'whatsapp' || other.whatsAppWaiting + other.whatsAppHeld === 0),
                ),
              );
          },
          () => {},
        );
      },
      () => current && setCheck({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [eventId, guestId, chosen, off, recheck]);

  const blank = text.trim() === '';
  const checked = check.kind === 'checked' ? check.check : null;
  const channels = checked?.channels ?? chosen ?? [...own];
  const refused = checked?.cantBeTold.find((one) => one.guestId === guestId) ?? null;
  const by = channels[0] ?? null;
  const held = checked != null && (checked.textsHeld > 0 || checked.whatsAppHeld > 0);

  function answerLine(channel: GuestMessageChannel): string {
    const word = answerChannelWord(channel, t);

    return guestName == null
      ? t('eventMessages.answerLineNoName', { channel: word })
      : t('eventMessages.answerLine', { name: guestName, channel: word });
  }

  function send(event?: FormEvent): void {
    event?.preventDefault();
    if (blank || sending || off || (windowClosed && checked == null)) return;
    setFailed(null);
    setWindowClosed(false);
    if (!navigator.onLine) {
      setFailed(t('eventMessages.failOffline'));
      return;
    }
    setSending(true);
    desk.say(t('eventMessages.answerSendingSaid', { name }));
    api
      .answerGuest(
        eventId,
        guestId,
        {
          message: text.trim(),
          ...(chosen == null ? {} : { channels: chosen }),
          rates: checked?.rates ?? null,
          ...(checked?.whatsAppSessionOpen === true ? { whatsAppSessionOpen: true } : {}),
        },
        key.current,
      )
      .then(
        () => {
          key.current = crypto.randomUUID();
          setText('');
          setWindowClosed(false);
          if (chosen != null) {
            setCheck({ kind: 'checking' });
            setAlternatives(null);
            setChosen(null);
          }
          onSent();
        },
        (error: unknown) => {
          if (error instanceof ApiError && error.is('whatsapp_window_closed')) {
            setWindowClosed(true);
            setCheck({ kind: 'checking' });
            setAlternatives(null);
            setRecheck((was) => was + 1);
          } else {
            setFailed(failureWords(error, t, 'tellGuests.failUnconfirmed'));
            if (error instanceof ApiError && error.status === 409) onSent();
          }
        },
      )
      .finally(() => setSending(false));
  }

  function tellBy(channel: GuestMessageChannel): void {
    setWindowClosed(false);
    setCheck({ kind: 'checking' });
    setAlternatives(null);
    setChosen([channel]);
    desk.say(answerLine(channel));
    desk.focus('answer');
  }

  return (
    <form className="mg-answer" onSubmit={send}>
      {windowClosed && (
        <div role="alert" className="mg-answer-window">
          <p>
            <Glyph name="alert" size={15} /> {t('eventMessages.answerWindowClosed')}
          </p>
          {checked != null && (refused == null || refused.reasons.length === 0) && (
            <p>{t('eventMessages.answerWindowTemplate')}</p>
          )}
        </div>
      )}
      {by == null ? (
        <>
          <p className="mg-answer-line">
            <Glyph name="page" size={15} />
            {guestName == null
              ? t('eventMessages.answerOnGuestPageNoName')
              : t('eventMessages.answerOnGuestPage', { name: guestName })}
          </p>
          <p className="mg-refused-none">{t('eventMessages.noNoticeChannel')}</p>
        </>
      ) : refused != null && refused.reasons.length > 0 ? (
        <>
          <p className="mg-answer-line">
            <Glyph name="page" size={15} />
            {guestName == null
              ? t('eventMessages.cannotTellNoName', { channel: answerChannelWord(by, t) })
              : t('eventMessages.cannotTell', {
                  name: guestName,
                  channel: answerChannelWord(by, t),
                })}
          </p>
          {refused.reasons.map((reason) => (
            <p key={reason.channel} className="mg-refused-why">
              <DeliveryMark
                kind={
                  reason.reason === 'opted_out' || reason.reason === 'unsubscribed'
                    ? 'optout'
                    : 'notsent'
                }
              />
              {answerNoticeRefusal(
                reason,
                {
                  smsStopAt: checked?.smsStopAt,
                  language,
                  locale: currentLocale(),
                  timeZone: desk.timeZone,
                },
                t,
              )}
            </p>
          ))}
          {alternatives != null &&
            (alternatives.length > 0 ? (
              <div className="mg-answer-others mg-refused-others">
                <p>{t('eventMessages.tellNowBy')}</p>
                {alternatives.map((channel) => (
                  <button
                    key={channel}
                    type="button"
                    className="button mg-answer-other"
                    aria-label={t('eventMessages.tellNowAs', {
                      channel: answerChannelWord(channel, t),
                    })}
                    onClick={() => tellBy(channel)}
                  >
                    {channelWord(channel, t)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mg-refused-none">{t('eventMessages.noOtherChannel')}</p>
            ))}
        </>
      ) : (
        <p className="mg-answer-line">
          <Glyph name="page" size={15} />
          {answerLine(by)}
        </p>
      )}
      {!off && checked?.smsNotice != null && (
        <p className="mg-answer-cost">
          {[
            t('eventMessages.sms'),
            t('eventMessages.smsParts', { count: checked.smsNotice.parts }),
            t(checked.smsNotice.unicode ? 'eventMessages.smsUnicode' : 'eventMessages.smsGsm'),
          ].join(' · ')}
        </p>
      )}
      {!off && checked?.credits != null && checked.credits.used > 0 && (
        <p className="mg-answer-cost">
          {`${t(by === 'whatsapp' ? 'eventMessages.noticeWhatsAppUses' : 'eventMessages.noticeTextUses', { count: checked.credits.used })} ${t('eventMessages.creditsAfter', { count: checked.credits.after })}`}
        </p>
      )}
      {!off && checked != null && (checked.textsWaiting > 0 || checked.whatsAppWaiting > 0) && (
        <p className="mg-answer-quiet">
          <Glyph name="clock" size={15} weight={2.2} />
          {t(
            checked.whatsAppWaiting > 0
              ? 'eventMessages.whatsAppWaitsUntil'
              : 'eventMessages.textWaitsUntil',
            { time: morningTime() },
          )}
        </p>
      )}
      {!off && held && checked != null && (
        <>
          <p className="mg-answer-waits">
            <Glyph name="clock" size={15} weight={2.2} />
            {checked.whatsAppHeld > 0
              ? t('eventMessages.whatsAppHeld', { count: 1 })
              : t('eventMessages.smsHeld', { count: 1 })}
          </p>
          <WaysPast
            check={checked}
            channels={channels}
            event={{ id: eventId, organisationId: desk.organisationId }}
            sending={sending}
          />
          {alternatives != null && alternatives.length > 0 && (
            <div className="mg-answer-others">
              <p>{t('eventMessages.tellNowBy')}</p>
              {alternatives.map((channel) => (
                <button
                  key={channel}
                  type="button"
                  className="button mg-answer-other"
                  onClick={() => tellBy(channel)}
                >
                  {channelWord(channel, t)}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {failed != null && (
        <MessagesFailureAlert className="mg-answer-failed">{failed}</MessagesFailureAlert>
      )}
      <div className="mg-answer-row">
        <textarea
          className="mg-answer-field"
          rows={1}
          aria-label={t('eventMessages.yourAnswer')}
          placeholder={t('eventMessages.writeAnswer')}
          aria-keyshortcuts={desk.keys && !off ? 'R' : undefined}
          aria-describedby={desk.whyOff}
          data-focus="answer"
          disabled={off}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send();
          }}
        />
        <button
          type="submit"
          className={blank || off ? 'mg-send is-off' : 'mg-send'}
          aria-label={t('eventMessages.send')}
          aria-keyshortcuts={off ? undefined : 'Meta+Enter Control+Enter'}
          aria-describedby={desk.whyOff}
          {...offButton(blank || off || sending, { dim: false })}
        >
          <Glyph name="send" size={20} weight={2.4} />
        </button>
      </div>
    </form>
  );
}

/** Choose the guest: the event's guests, the sender under the title, and This is {guest}. */
function WhoIsThis({
  sender,
  email,
  guestName,
  senders = [],
  latestId,
  guests,
  onCancel,
  save,
  onSaved,
}: {
  sender: string;
  email?: string | null;
  guestName?: string;
  senders?: readonly ConversationSenderChoice[];
  latestId?: string;
  guests: readonly PickableGuest[];
  onCancel: () => void;
  save: (guest: PickableGuest, senderId: string) => Promise<void>;
  onSaved: (guest: PickableGuest) => void;
}) {
  const { t } = useTranslation();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<PickableGuest | null>(null);
  const name = useId();
  const senderName = useId();
  const hintId = useId();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<ReturnType<typeof actionFailureOf> | null>(null);
  const [senderId, setSenderId] = useState(latestId);
  const moving = senders.find((one) => one.senderId === senderId);
  const several = senders.length > 1;
  const hint =
    picked == null
      ? null
      : several && moving != null
        ? moveSenderHint(moving, picked.name, t)
        : email !== undefined
          ? matchEmailHint(email, picked.name, t)
          : null;
  const fold = (words: string) =>
    words.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(currentLocale());
  const found = guests.filter((one) => fold(one.name).includes(fold(query.trim())));

  async function confirm(): Promise<void> {
    if (picked == null || saving || (latestId != null && senderId == null)) return;
    setFailed(null);
    if (!navigator.onLine) {
      setFailed('offline');
      return;
    }

    setSaving(true);
    try {
      await save(picked, senderId ?? '');
    } catch (error) {
      setFailed(actionFailureOf(error));
      return;
    } finally {
      setSaving(false);
    }
    onSaved(picked);
  }

  return (
    <Dialog
      title={t('eventMessages.whoIsThis')}
      verb={picked == null ? null : t('eventMessages.thisIs', { name: picked.name })}
      dismiss={t('eventMessages.cancel')}
      first={search}
      on={picked != null && found.includes(picked)}
      locked={saving}
      onDismiss={() => {
        if (!saving) onCancel();
      }}
      onConfirm={() => void confirm()}
    >
      <div className="mg-pick">
        {several ? (
          <fieldset className="mg-radios">
            <legend className="mg-pick-legend">{t('eventMessages.whichSender')}</legend>
            {senders.map((one) => (
              <label key={one.senderId} className="mg-radio-row is-person">
                <input
                  type="radio"
                  name={senderName}
                  className="desk-radio"
                  checked={one.senderId === senderId}
                  onChange={() => setSenderId(one.senderId)}
                />
                <span className="mg-pick-name">{one.title}</span>
                <span className="mg-pick-line">{one.line}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="mg-pick-sender">{sender}</p>
        )}
        <label className="mg-search">
          <Glyph name="search" size={16} />
          <input
            ref={search}
            type="search"
            aria-label={t('eventMessages.searchGuests')}
            placeholder={t('eventMessages.searchGuests')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <fieldset className="mg-radios" aria-describedby={hint == null ? undefined : hintId}>
          <legend className="desk-unseen">{t('eventMessages.whoIsThis')}</legend>
          {found.map((one) => (
            <label key={one.id} className="mg-radio-row is-person">
              <input
                type="radio"
                name={name}
                className="desk-radio"
                checked={one.id === picked?.id}
                onChange={() => setPicked(one)}
              />
              <span className="mg-pick-name">{one.name}</span>
              {one.email != null && <span className="mg-pick-line">{one.email}</span>}
            </label>
          ))}
        </fieldset>
        {hint != null && (
          <p id={hintId} className="mg-tell-hint">
            {hint}
          </p>
        )}
        {failed != null && (
          <MessagesActionFailure
            action={
              latestId == null
                ? { kind: 'choose', address: sender }
                : { kind: 'change', name: guestName ?? sender }
            }
            failure={failed}
          />
        )}
      </div>
    </Dialog>
  );
}
