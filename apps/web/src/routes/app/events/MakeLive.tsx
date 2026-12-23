import {
  ApiError,
  type GuestMessageCheck,
  type OrganisationEvent,
  type TaggedEvent,
} from '@soirely/api-client';
import {
  type EventPhase,
  type InvitationRefusedGuest,
  invitationRefusalNames,
  onlyEmailHelps,
  smsDestinationGuests,
  smsDestinationLine,
  smsReachCounts,
  listFormat,
  PHASE_LOOK,
  changedWords,
  makeLiveHostError,
  makeLiveRow,
  invitationOfferOf,
  limitRefusalOf,
  makeLiveWithHost,
  needsHost,
  type LimitRefusal,
  rereadOf,
  sendInvitationOffer,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { StoppedNotice, StoppedRefusal } from '../../../components/MessagesStopped.tsx';
import { Toast } from '../../../components/Toast.tsx';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import {
  refusalWords as stoppedRefusalWords,
  stoppedWhen,
  useMessagesStop,
} from '../../../messagesStopped.ts';
import { canOn } from '../../../session.ts';
import { HostOneField } from '../../../components/HostOneField.tsx';
import { useReadOnlyRefusal } from '../../../components/useReadOnlyRefusal.tsx';
import { LimitRefusalDialog } from '../../../components/LimitRefusal.tsx';
import { Ask, AskAlert } from '../../../components/SettingsParts.tsx';
import { focusWhenFree } from '../../../layers.ts';
import { StatusChip } from '../../../components/StatusChip.tsx';
import { PHASE_WORD } from './eventWords.ts';
import {
  messagesOpenOn,
  offerCostOf,
  remindersFigure,
  remindersTextsOffer,
  remindersWhatsAppOffer,
} from './makeLiveOffer.ts';
import { RemindersTick } from './RemindersTick.tsx';
import { inPlace } from './openInPlace.ts';
import './makeLiveOffer.css';

/** A word and a shape of its own, never colour alone (WCAG 2.2 §1.4.1). */
export function StatusPill({ phase }: { phase: EventPhase }) {
  const { t } = useTranslation();

  return <StatusChip look={PHASE_LOOK[phase]}>{t(PHASE_WORD[phase])}</StatusChip>;
}

/** `askHost` while the draft had no host when it opened; `notice` is what a reread after a 412 found (sc-22143). */
interface Confirming {
  kind: 'confirm';
  askHost: boolean;
  typed: string;
  error: string | null;
  notice: 'stillNoHost' | 'nowHosted' | null;
  pending: boolean;
  failed: boolean;
}

/** A refusal that ends the question: Close, and Change dates when the end has passed. */
interface Told {
  kind: 'told';
  title: string;
  line: string;
  changeDates: boolean;
}

/** Once the event is live, the same dialog turned into the offer to send the invitations (sc-3971); `key` is the send's, kept for a retry. */
interface Offering {
  kind: 'offer';
  check: GuestMessageCheck;
  count: number;
  reached: number;
  key: string;
  sending: boolean;
  failed: boolean;
  /** Send them presses Soirely refused for the stop (sc-156159), so each reads out again. */
  stopRefusals: number;
  /** Also send Reminders to answer by SMS (sc-163997). */
  ticked: boolean;
  /** Also send Reminders to answer by WhatsApp (sc-181859). */
  whatsAppTicked: boolean;
}

/** The offer's place taken by why nothing can be sent: nobody a channel reaches, a role that no longer sends, or an event the member no longer sees. */
interface Stopped {
  kind: 'stopped';
  why: 'nobody' | 'forbidden' | 'notAvailable';
  count: number;
  guests?: InvitationRefusedGuest[];
}

type Asking = Confirming | Told | Offering | Stopped;

const REFUSAL_ID = 'ml-stopped';

/** After Send them: the toast, and the conversation its Messages opens. */
interface Queued {
  reached: number;
  messageId: string;
}

/** Make live's question and its refusals, asked from whichever button `opener` holds (sc-3584, sc-22143), then the offer to send the invitations (sc-3971). */
export function useMakeLive({
  event,
  tag,
  heading,
  opener,
  onChange,
  onMadeLive,
}: {
  event: OrganisationEvent;
  tag: string;
  heading: RefObject<HTMLHeadingElement | null>;
  opener: RefObject<HTMLButtonElement | null>;
  onChange: (event: OrganisationEvent, tag: string) => void;
  onMadeLive: () => void;
}): { start: () => void; dialogs: ReactNode } {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<TaggedEvent>({ event, tag });
  const navigate = useNavigate();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [queued, setQueued] = useState<Queued | null>(null);
  const [limited, setLimited] = useState<LimitRefusal | null>(null);
  const readOnly = useReadOnlyRefusal('makeLive', () => close());
  const halt = useMessagesStop();

  function close(): void {
    setAsking(null);
    window.setTimeout(() => (opener.current ?? heading.current)?.focus(), 0);
  }

  function changed(latest: TaggedEvent): void {
    setOpened(latest);
    onChange(latest.event, latest.tag);
  }

  function refused(title: string, line: string, changeDates = false): void {
    setAsking({ kind: 'told', title, line, changeDates });
  }

  async function reread(): Promise<TaggedEvent | null> {
    try {
      const latest = await api.taggedEvent(event.id);
      changed(latest);

      return latest;
    } catch {
      return null;
    }
  }

  async function go(current: Confirming): Promise<void> {
    const error =
      current.askHost && needsHost(opened.event) ? makeLiveHostError(current.typed, t) : null;

    if (error != null) {
      setAsking({ ...current, error, failed: false });
      return;
    }

    setAsking({ ...current, error: null, pending: true, failed: false });
    const step = await makeLiveWithHost(api, opened, current.typed);
    const settled = { ...current, error: null, pending: false };

    if (step.kind === 'live') {
      changed(step.tagged);
      const offer = canOn(step.tagged.event, 'messages.manage')
        ? await invitationOfferOf(api, event.id)
        : ({ kind: 'none' } as const);

      if (offer.kind === 'none') {
        setAsking(null);
        onMadeLive();
        focusWhenFree(() => heading.current);
      } else if (offer.kind === 'nobody') {
        setAsking({
          kind: 'stopped',
          why: 'nobody',
          count: offer.count,
          ...(offer.guests == null ? {} : { guests: offer.guests }),
        });
      } else {
        setAsking({
          kind: 'offer',
          check: offer.check,
          count: offer.count,
          reached: offer.reached,
          key: crypto.randomUUID(),
          sending: false,
          failed: false,
          stopRefusals: 0,
          ticked: false,
          whatsAppTicked: false,
        });
      }
      return;
    }

    if (step.kind === 'hostRefused') {
      setAsking({ ...settled, error: step.message });
      return;
    }

    if (step.kind === 'stale') {
      const latest = await reread();
      const found = latest == null ? null : rereadOf(latest.event);

      if (latest == null) {
        setAsking({ ...settled, failed: true });
      } else if (found === 'noHost') {
        setAsking({ ...settled, askHost: true, notice: 'stillNoHost' });
      } else if (found === 'hosted') {
        setAsking({ ...settled, askHost: false, typed: '', notice: 'nowHosted' });
      } else {
        const [title, line] = changedWords(latest.event);
        refused(t(title), t(line));
      }
      return;
    }

    if (step.saved != null) changed(step.saved);

    const problem = step.error instanceof ApiError ? step.error : null;
    const limit = limitRefusalOf(step.error, 'makeLive', t, dateLocale());

    if (readOnly.refuse(step.error)) {
      setAsking(null);
    } else if (limit != null) {
      setAsking(null);
      setLimited(limit);
    } else if (problem?.is('event_concluded') === true) {
      await reread();
      refused(t('eventLive.notMadeLive'), t('eventLive.endPassed'), true);
    } else {
      setAsking({
        ...settled,
        ...(step.saved != null && { askHost: false, typed: '' }),
        failed: true,
      });
    }
  }

  async function send(offer: Offering): Promise<void> {
    if (offer.sending) return;
    const refusedForStop = { ...offer, failed: false, stopRefusals: offer.stopRefusals + 1 };
    const refuse = () => {
      setAsking(refusedForStop);
      focusWhenFree(() => document.getElementById(REFUSAL_ID));
    };
    if (halt.stop != null) {
      refuse();
      return;
    }
    setAsking({ ...offer, sending: true, failed: false });
    let stopped = false;
    const sent = await sendInvitationOffer(
      {
        invitationOfferCheck: (eventId) => api.invitationOfferCheck(eventId),
        sendInvitationOffer: (...args) =>
          api.sendInvitationOffer(...args).catch((error: unknown) => {
            stopped = halt.learn(error);
            throw error;
          }),
      },
      event.id,
      offer.key,
      offer.check.rates,
      offer.ticked &&
        remindersTextsOffer(offer.check, offerCostOf(offer.check).kind !== 'none') != null,
      offer.whatsAppTicked &&
        remindersWhatsAppOffer(offer.check, offerCostOf(offer.check).kind !== 'none')?.on === false,
    );

    if (stopped) {
      refuse();
    } else if (sent.kind === 'sent') {
      setAsking(null);
      setQueued({ reached: offer.reached, messageId: sent.id });
      focusWhenFree(() => heading.current);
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

  function start(): void {
    setQueued(null);
    setOpened({ event, tag });
    setAsking({
      kind: 'confirm',
      askHost: needsHost(event),
      typed: '',
      error: null,
      notice: null,
      pending: false,
      failed: false,
    });
  }

  const dialogs = (
    <>
      {(asking?.kind === 'confirm' || asking?.kind === 'told') && (
        <MakeLiveAsking
          asking={asking}
          event={opened.event}
          onType={(typed) =>
            asking.kind === 'confirm' && setAsking({ ...asking, typed, error: null })
          }
          onGo={() => asking.kind === 'confirm' && void go(asking)}
          onClose={close}
          onChangeDates={() => setAsking(null)}
        />
      )}
      {(asking?.kind === 'offer' || asking?.kind === 'stopped') && (
        <InvitationOffer
          asking={asking}
          name={opened.event.name}
          timeZone={opened.event.timeZone}
          onSend={() => asking.kind === 'offer' && void send(asking)}
          onTick={(ticked) =>
            asking.kind === 'offer' && !asking.sending && setAsking({ ...asking, ticked })
          }
          onWhatsAppTick={(whatsAppTicked) =>
            asking.kind === 'offer' && !asking.sending && setAsking({ ...asking, whatsAppTicked })
          }
          onClose={() => {
            if (asking.kind === 'offer' && asking.sending) return;
            close();
          }}
        />
      )}
      {queued != null && (
        <Toast
          words={t('eventLive.queued', { count: queued.reached })}
          action={{
            label: t('eventNav.messages'),
            onPress: () => {
              const { to, state } = messagesOpenOn(event.id, queued.messageId);
              void navigate(to, { state });
            },
          }}
          onClose={() => setQueued(null)}
        />
      )}
      {limited != null && (
        <LimitRefusalDialog
          refusal={limited}
          onBack={() => {
            setLimited(null);
            close();
          }}
        />
      )}
      {readOnly.dialog}
    </>
  );

  return { start, dialogs };
}

/** A Draft's line for the areas it blocks (Guests so far), with Make live beside it, as `/event-states.json` says. */
export function DraftRow({
  event,
  tag,
  now,
  manages,
  heading,
  onChange,
  onMadeLive,
}: {
  event: OrganisationEvent;
  tag: string;
  now: Date;
  manages: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  onChange: (event: OrganisationEvent, tag: string) => void;
  onMadeLive: () => void;
}) {
  const { t } = useTranslation();
  const row = makeLiveRow(event, now, manages);
  const opener = useRef<HTMLButtonElement>(null);
  const makeLive = useMakeLive({ event, tag, heading, opener, onChange, onMadeLive });

  return (
    <>
      {row != null && (
        <div className="event-draft-row">
          <span className="mark mark-off" aria-hidden="true" />
          <p className="event-draft-line">{t(`eventLive.${row.line}`)}</p>
          {manages &&
            (row.makeLive ? (
              <button
                ref={opener}
                type="button"
                className="button button-primary"
                onClick={() => makeLive.start()}
              >
                {t('eventLive.makeLive')}
              </button>
            ) : (
              <Link className="button button-primary" {...inPlace(event.id, 'dates')}>
                {t('eventLive.changeDates')}
              </Link>
            ))}
        </div>
      )}
      {makeLive.dialogs}
    </>
  );
}

export function MakeLiveReachLines({
  line,
  names,
  more,
}: {
  line?: string;
  names: readonly string[];
  more: string | null;
}) {
  return (
    <div className="ml-reach" role="status">
      {line != null && (
        <p className="ml-reach-line">
          <Glyph name="sms" size={15} weight={2} />
          {line}
        </p>
      )}
      {names.map((words, index) => (
        <p key={index}>{words}</p>
      ))}
      {more != null && <p>{more}</p>}
    </div>
  );
}

function MakeLiveSmsReach({ check }: { check: GuestMessageCheck }) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const guests = smsDestinationGuests(check, false);
  if (guests.length === 0) return null;
  const { noMobile, stopped, closed } = smsReachCounts(check);
  const parts = [
    ...(noMobile > 0 ? [t('eventMessages.noMobile', { count: noMobile })] : []),
    ...(stopped > 0 ? [t('eventMessages.stoppedTexts', { count: stopped })] : []),
    t('eventMessages.smsClosedCountries', { count: closed }),
  ];
  const head = t('eventMessages.smsReaches', {
    count: check.toldByTexts + check.insteadOfTexts,
    total: check.people,
  });

  return (
    <MakeLiveReachLines
      line={[head, listFormat(locale, { type: 'conjunction' }).format(parts)].join(' · ')}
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

/** The offer in Make live's own dialog, turned (sc-3971): its title takes focus; under it the event is live, then what the texts cost, then a send that did not arrive. Its refusal is a dialog of its own, keyed apart, so its title takes the focus from the pressed Send them (sc-131411). */
function InvitationOffer({
  asking,
  name,
  timeZone,
  onSend,
  onTick,
  onWhatsAppTick,
  onClose,
}: {
  asking: Offering | Stopped;
  name: string;
  timeZone: string;
  onSend: () => void;
  onTick: (ticked: boolean) => void;
  onWhatsAppTick: (ticked: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { count } = asking;
  const { stop } = useMessagesStop();

  if (asking.kind === 'stopped') {
    const guests = asking.guests ?? [];
    const names = invitationRefusalNames(guests, t, currentLocale());
    return (
      <Ask
        key="stopped"
        title={t('eventLive.cannotTitle', { count })}
        line={t('eventLive.isLive', { name })}
        told={false}
        red={false}
        titleFirst
        keep={t('eventLive.close')}
        onKeep={onClose}
        onGo={onClose}
      >
        <AskAlert>
          {asking.why === 'forbidden'
            ? t('eventLive.forbidden')
            : asking.why === 'notAvailable'
              ? t('eventMessages.failDeleted')
              : t(onlyEmailHelps(guests) ? 'eventMessages.inviteEmailOnly' : 'eventLive.nobody', {
                  count,
                })}
        </AskAlert>
        {names.length > 0 && (
          <MakeLiveReachLines
            names={names}
            more={
              guests.length > 2
                ? t('eventMessages.inviteAndMore', { count: guests.length - 2 })
                : null
            }
          />
        )}
      </Ask>
    );
  }

  const cost = offerCostOf(asking.check);
  const reminders = remindersFigure(asking.check, cost.kind !== 'none');
  const offer = remindersTextsOffer(asking.check, cost.kind !== 'none');
  const whatsAppOffer = remindersWhatsAppOffer(asking.check, cost.kind !== 'none');

  return (
    <Ask
      key="offer"
      title={t('eventLive.offerTitle', { count })}
      line={t('eventLive.isLive', { name })}
      red={false}
      titleFirst
      failed={asking.failed ? t('eventLive.notSent') : undefined}
      keep={t('eventLive.notYet')}
      go={t('eventLive.sendThem', { count })}
      busy={asking.sending ? t('eventLive.sending') : undefined}
      onKeep={onClose}
      onGo={onSend}
    >
      {stop != null && (
        <StoppedNotice
          organisation={stop.organisation}
          when={stoppedWhen(stop.stoppedAt, timeZone, t)}
        />
      )}
      <MakeLiveSmsReach check={asking.check} />
      {cost.kind !== 'none' && (
        <div className="ml-cost" data-testid="make-live-cost">
          {cost.kind === 'covered' && (
            <p className="ml-credits">
              {`${t(`eventMessages.${cost.uses}`, { count: cost.used })} ${t('eventMessages.creditsAfter', { count: cost.after })}`}
            </p>
          )}
          {cost.kind === 'waits' && cost.used > 0 && (
            <p className="ml-credits">{t(`eventMessages.${cost.uses}`, { count: cost.used })}</p>
          )}
          {cost.kind === 'waits' && cost.either && (
            <p className="ml-either">
              <Glyph name="mail" size={15} weight={2} />
              {t('eventMessages.emailEitherWay')}
            </p>
          )}
          {cost.kind === 'waits' && cost.whatsAppHeld > 0 && (
            <p className="ml-waits">
              <Glyph name="clock" size={15} weight={2.2} />
              {t('eventMessages.whatsAppHeld', { count: cost.whatsAppHeld })}
            </p>
          )}
          {cost.kind === 'waits' && cost.held > 0 && (
            <p className="ml-waits">
              <Glyph name="clock" size={15} weight={2.2} />
              {t('eventMessages.smsHeld', { count: cost.held })}
            </p>
          )}
          {reminders != null && (
            <p className="ml-credits" data-testid="make-live-reminders">
              {t('eventMessages.remindersLine', { count: reminders })}
            </p>
          )}
          {offer != null && (
            <RemindersTick
              offer={offer}
              ticked={asking.ticked}
              onTick={onTick}
              disabled={asking.sending}
            />
          )}
          {whatsAppOffer?.on === false && (
            <RemindersTick
              offer={whatsAppOffer}
              ticked={asking.whatsAppTicked}
              onTick={onWhatsAppTick}
              disabled={asking.sending}
              channel="whatsapp"
            />
          )}
        </div>
      )}
      {asking.stopRefusals > 0 && stop != null && (
        <StoppedRefusal
          key={asking.stopRefusals}
          id={REFUSAL_ID}
          words={stoppedRefusalWords('invitations', stop.organisation, t)}
        />
      )}
    </Ask>
  );
}

/** Make live's question and what it turns into, in the demo's dialog (sc-3584, sc-22143, sc-48603). */
function MakeLiveAsking({
  asking,
  event,
  onType,
  onGo,
  onClose,
  onChangeDates,
}: {
  asking: Confirming | Told;
  event: OrganisationEvent;
  onType: (typed: string) => void;
  onGo: () => void;
  onClose: () => void;
  onChangeDates: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const hostsNow = useRef<HTMLDivElement>(null);
  const confirm = asking.kind === 'confirm' ? asking : null;
  const error = confirm?.error ?? null;
  const notice = confirm?.notice ?? null;

  useEffect(() => {
    if (error != null) field.current?.focus();
  }, [confirm, error]);

  useEffect(() => {
    if (notice === 'nowHosted') hostsNow.current?.focus();
    if (notice === 'stillNoHost') field.current?.focus();
  }, [notice]);

  if (confirm == null) {
    const told = asking as Told;

    return (
      <Ask
        title={told.title}
        line={told.line}
        told
        red={false}
        flat
        keep={t('eventLive.close')}
        go={told.changeDates ? t('eventLive.changeDates') : undefined}
        onKeep={onClose}
        onGo={() => {
          onChangeDates();
          const { to, state } = inPlace(event.id, 'dates');
          void navigate(to, { state });
        }}
      />
    );
  }

  const { askHost, typed, pending, failed } = confirm;
  const go = (): void => {
    if (!pending) onGo();
  };

  return (
    <Ask
      title={t('eventLive.confirmTitle', { name: event.name })}
      line={`${t('eventLive.confirmGuests')} ${t('eventLive.confirmFinal')}`}
      red={false}
      flat
      first={askHost ? field : undefined}
      keepFirst
      describedBy={askHost ? `${id}-help` : undefined}
      failed={failed ? t('eventLive.failed') : undefined}
      keep={t('eventLive.notYet')}
      go={t('eventLive.makeLive')}
      busy={pending ? t('eventLive.making') : undefined}
      onKeep={onClose}
      onGo={go}
    >
      {notice === 'nowHosted' && (
        <div ref={hostsNow} className="event-live-hosts-now" role="group" tabIndex={-1}>
          <AskAlert>{t('eventLive.notSavedChanged')}</AskAlert>
          <p id="make-live-hosts-now">{t('eventLive.hostsNow')}</p>
          <ul aria-labelledby="make-live-hosts-now">
            {event.hosts.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      )}
      {notice === 'stillNoHost' && <AskAlert>{t('eventEdit.changedElsewhere')}</AskAlert>}
      {askHost && (
        <HostOneField
          id={id}
          host={{
            label: t('eventHosts.label', { position: 1 }),
            value: typed,
            wrong: error,
            help: t('eventLive.hostExplainer'),
            onType,
          }}
          field={field}
          readOnly={pending}
          onGo={go}
        />
      )}
    </Ask>
  );
}
