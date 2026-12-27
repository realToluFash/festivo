import {
  ApiError,
  type GuestMessageChannel,
  type AutomaticSendDetails,
  type GuestMessageDetails,
  type OrganisationEvent,
} from '@soirely/api-client';
import {
  type AddressFix,
  type Show,
  type WhoGroup,
  againChannelsOf,
  fixedGuestOf,
  notSentKey,
  smsDestinationLine,
  smsDestinationOutcomeId,
  smsDestinationOutcomes,
  smsDestinationRefusal,
  suppressedOf,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { beforeDeliveryWhen, reachWhen } from '../../kit/guestMessages.ts';
import { refusesAtOnce } from '../../kit/messagesStop.ts';
import { useServerNow } from '../../kit/serverNow.ts';
import {
  type RowAction,
  type TrySmsWords,
  type WhoPerson,
  isFix,
  notReached,
  trySmsWords,
  whoView,
} from '../../kit/whoReached.ts';
import {
  MessagesStopNotice,
  StopRefusalLine,
  refusedByStop,
  useMessagesStop,
  useStopRefusal,
} from '../MessagesStop.tsx';
import { useReadOut } from '../ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { type Anchor, anchorUnder } from '../Summary.tsx';
import type { TextHandle } from '../Text.tsx';
import { whenWords } from './Thread.tsx';
import {
  ContactEdit,
  FilterPicker,
  IDLE_ROW,
  type RowActions,
  type RowState,
  WhoReached,
} from './WhoReached.tsx';

const SETTLED_MS = 350;

interface Fixing {
  guestId: string;
  name: string;
  fix: AddressFix;
  was: { address: string; bounced: boolean } | null;
  saving: boolean;
  wrong: boolean;
  failed: boolean;
}

interface Trying {
  guestId: string;
  words: TrySmsWords;
  rates: string | null | undefined;
}

/** Who it reached of one message, wired: a fix saves the guest and offers Send to {name} again, Try SMS instead checks its cost before Send by SMS, and Mark as told in person and Undo save at once (sc-3966). */
export function WhoReachedPane({
  event,
  message,
  phone,
  manages,
  addresses,
  billing,
  closed,
  head,
  headRef,
  bottom,
  gutter,
  onChanged,
  onResend,
}: {
  event: OrganisationEvent;
  message: Pick<
    GuestMessageDetails,
    | 'id'
    | 'channels'
    | 'deliveries'
    | 'told'
    | 'pageSeen'
    | 'updated'
    | 'textable'
    | 'untold'
    | 'noRecipientsLeft'
  > &
    Partial<Pick<GuestMessageDetails, 'sending'>> &
    Pick<AutomaticSendDetails, 'noEmailGuests' | 'recoveryGuests'>;
  phone: boolean;
  manages: boolean;
  addresses: boolean;
  billing: boolean;
  /** Why the event can't send, said beside each send and its button off. */
  closed: string | null;
  head: ReactNode;
  /** The list's heading, where focus goes after an action; the pane's own unless given. */
  headRef?: RefObject<TextHandle | null> | undefined;
  bottom: number;
  gutter: number;
  /** Read the message again, its rows as they now are. */
  onChanged: () => void;
  /** Resend to the {n} not reached: its check opens in the conversation, as the demo has it. */
  onResend: (channels: GuestMessageChannel[]) => void;
}) {
  const { t } = useTranslation();
  const now = useServerNow(
    message.id === 'before-you-come' ? Date.parse(event.startsAt) : undefined,
  );
  const stop = useMessagesStop();
  const refusal = useStopRefusal(null);
  const [picked, setPicked] = useState<Show | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [filterAt, setFilterAt] = useState<Anchor | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [destinationAnnouncement, setDestinationAnnouncement] = useState<string | null>(null);
  const announcedDestinations = useRef(new Set<string>());
  useReadOut(destinationAnnouncement);
  useEffect(() => {
    const outcomes = smsDestinationOutcomes(message.deliveries);
    const changed = outcomes.filter(
      (delivery) => !announcedDestinations.current.has(smsDestinationOutcomeId(delivery)),
    );
    announcedDestinations.current = new Set(outcomes.map(smsDestinationOutcomeId));
    if (changed.length > 0) {
      setDestinationAnnouncement(
        changed
          .map((delivery) => {
            const { key, ...values } = smsDestinationLine(
              delivery.country,
              delivery.code,
              currentLocale(),
            );
            return [
              delivery.name,
              t('eventMessages.sms'),
              t(
                delivery.state === 'bounced'
                  ? 'eventMessages.receipt.failed'
                  : 'eventMessages.stateNotSent',
              ),
              t(`eventMessages.${key}`, values),
            ]
              .filter(Boolean)
              .join(' · ');
          })
          .join('. '),
      );
    }
  }, [message.deliveries, t]);
  const [busy, setBusy] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [trying, setTrying] = useState<Trying | null>(null);
  const [offered, setOffered] = useState<{
    guestId: string;
    fix: AddressFix;
    address: string;
  } | null>(null);
  const [refix, setRefix] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Readonly<Record<string, string>>>({});
  const [fixing, setFixing] = useState<Fixing | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  const [resendRefused, setResendRefused] = useState(0);
  const ownHead = useRef<TextHandle>(null);
  const listHead = headRef ?? ownHead;
  const refs = useRef<Record<string, ScreenReaderTarget | null>>({});
  const filterRef = useRef<ViewInstance>(null);
  const opener = useRef<ScreenReaderTarget | null>(null);
  const before = message.id === 'before-you-come';
  const sends = !before || now.getTime() < Date.parse(event.startsAt);
  const canSendAgain = (guestId: string) =>
    sends && manages && message.recoveryGuests?.includes(guestId) !== false;
  const view = whoView(t, message, {
    picked,
    before,
    sends,
    now: now.getTime(),
    can: { manages, addresses },
    when: (at, group) =>
      before && group === 'reached'
        ? beforeDeliveryWhen(at, now, event.timeZone, currentLocale())
        : before
          ? whenWords(at, event.timeZone)
          : reachWhen(at, now, event.timeZone, currentLocale()),
    locale: currentLocale(),
    refix,
  });

  if (view.show !== picked) setPicked(view.show);

  const refFor = (key: string) => (node: ScreenReaderTarget | null) => {
    refs.current[key] = node;
  };
  const focus = (key: string) =>
    setTimeout(() => moveScreenReaderFocus(refs.current[key] ?? null), SETTLED_MS);
  const focusHead = () => setTimeout(() => moveScreenReaderFocus(listHead.current), SETTLED_MS);
  const alert = (guestId: string, words: string | null) =>
    setAlerts((was) => {
      const { [guestId]: _gone, ...rest } = was;
      return words == null ? rest : { ...rest, [guestId]: words };
    });
  const refused = (guestId: string) => alert(guestId, refusal.words);
  const recoveryRefused = (error: unknown, guestId: string, words: string) => {
    const destination = smsDestinationRefusal(error, currentLocale());
    if (destination != null) {
      const { key, ...values } = destination;
      setTrying(null);
      alert(guestId, t(`eventMessages.${key}`, values));
      onChanged();
      focus(`sms-destination.${guestId}`);
    } else if (refusedByStop(error)) refused(guestId);
    else if (before && error instanceof ApiError && error.status === 409) {
      setOffered(null);
      setTrying(null);
      onChanged();
      focus(`person.${guestId}`);
    } else alert(guestId, words);
  };
  /** The host's own action went: the status line says so, the rows are read again, and focus goes to the list's heading. */
  const done = (words: string) => {
    setStatus(words);
    onChanged();
    focusHead();
  };

  const rows = (guestId: string, group: WhoGroup): RowState => ({
    ...IDLE_ROW,
    offered: canSendAgain(guestId) && notReached(group) && offered?.guestId === guestId,
    checking: checking === guestId,
    trying: sends && notReached(group) && trying?.guestId === guestId ? trying.words : null,
    busy: busy != null,
    alert: fixOpen && fixing?.guestId === guestId ? null : (alerts[guestId] ?? null),
  });

  const trySms = (person: WhoPerson) => {
    alert(person.guestId, null);
    if (refusesAtOnce(stop?.stoppedAt)) return refused(person.guestId);
    setChecking(person.guestId);
    api
      .trySmsCheck(event.id, message.id, person.guestId)
      .then(
        (check) => {
          setTrying({
            guestId: person.guestId,
            words: trySmsWords(t, check, currentLocale()),
            rates: check.rates,
          });
          focus(`${person.guestId}.trySmsOpen`);
        },
        (error: unknown) =>
          recoveryRefused(error, person.guestId, t('eventMessages.who.costFailed')),
      )
      .finally(() => setChecking(null));
  };

  const mark = (person: WhoPerson, told: boolean) => {
    if (busy != null) return;
    alert(person.guestId, null);
    setBusy(person.guestId);
    (told
      ? api.markGuestMessageTold(event.id, message.id, person.guestId)
      : api.undoGuestMessageTold(event.id, message.id, person.guestId)
    )
      .then(
        () =>
          done(
            t(told ? 'eventMessages.who.markedSaid' : 'eventMessages.who.unmarkedSaid', {
              name: person.name,
            }),
          ),
        () =>
          alert(
            person.guestId,
            t(told ? 'eventMessages.who.markNotSaved' : 'eventMessages.who.undoNotSaved', {
              name: person.name,
            }),
          ),
      )
      .finally(() => setBusy(null));
  };

  const onAction = (person: WhoPerson, action: RowAction) => {
    if (isFix(action)) {
      opener.current = refs.current[`${person.guestId}.${action}`] ?? null;
      setOffered(null);
      if (refix !== person.guestId) alert(person.guestId, null);
      setFixing({
        guestId: person.guestId,
        name: person.name,
        fix: action,
        was: person.email,
        saving: false,
        wrong: false,
        failed: false,
      });
      setFixOpen(true);
    } else if (action === 'trySms') trySms(person);
    else mark(person, action === 'markTold');
  };

  const sendAgain = (person: WhoPerson) => {
    if (busy != null || offered?.guestId !== person.guestId) return;
    alert(person.guestId, null);
    if (refusesAtOnce(stop?.stoppedAt)) return refused(person.guestId);
    const channels = againChannelsOf(offered.fix, person.deliveries);
    setBusy(person.guestId);
    api
      .resendCheck(event.id, message.id, channels, person.guestId)
      .then<unknown>((check) => {
        const reason = suppressedOf(check, person.guestId);

        if (check.people === 0 && reason != null && channels.includes('email')) {
          setOffered(null);
          setRefix(person.guestId);
          alert(
            person.guestId,
            t('eventMessages.who.textSuppressed', {
              address: offered.address,
              reason: t(`eventMessages.${notSentKey(reason)}`),
            }),
          );
          focus(`${person.guestId}.fixEmail`);
          return 'suppressed';
        }
        if (check.people === 0) throw new Error('nobody to send to');

        return api.resend(event.id, message.id, channels, person.guestId, check.rates);
      })
      .then(
        (sent) => {
          if (sent === 'suppressed') return;
          setOffered(null);
          done(t('eventMessages.who.sentToSaid', { name: person.name }));
        },
        (error: unknown) =>
          recoveryRefused(
            error,
            person.guestId,
            t('eventMessages.who.textNotSent', { name: person.name }),
          ),
      )
      .finally(() => setBusy(null));
  };

  const sendBySms = (person: WhoPerson) => {
    if (busy != null || trying?.guestId !== person.guestId) return;
    alert(person.guestId, null);
    if (refusesAtOnce(stop?.stoppedAt)) return refused(person.guestId);
    setBusy(person.guestId);
    api
      .trySms(event.id, message.id, person.guestId, trying.rates)
      .then(
        () => {
          setTrying(null);
          done(t('eventMessages.who.sentToSaid', { name: person.name }));
        },
        (error: unknown) =>
          recoveryRefused(
            error,
            person.guestId,
            t('eventMessages.who.textNotSent', { name: person.name }),
          ),
      )
      .finally(() => setBusy(null));
  };

  const actions: RowActions = {
    onAction,
    onSendAgain: sendAgain,
    onNotNow: (person) => {
      setOffered(null);
      focus(`person.${person.guestId}`);
    },
    onSendBySms: sendBySms,
    onCancelSms: (person) => {
      setTrying(null);
      focus(`${person.guestId}.trySms`);
    },
  };

  /** Save: the guest as they are now, with only the address typed changed, sent back against the tag it was read at. */
  const saveFix = (typed: string) => {
    if (fixing == null || !fixOpen || fixing.saving) return;
    const { guestId, fix } = fixing;
    setFixing({ ...fixing, saving: true, wrong: false, failed: false });
    api
      .guest(event.id, guestId)
      .then(({ guest, tag }) => {
        const edit = fixedGuestOf(guest, fix, typed);

        if (edit == null) {
          setFixing((was) => (was == null ? was : { ...was, saving: false, wrong: true }));
          return;
        }
        return api.updateGuest(event.id, guestId, edit, tag).then(() => {
          setFixOpen(false);
          setRefix((was) => (was === guestId ? null : was));
          alert(guestId, null);
          onChanged();
          if (canSendAgain(guestId)) {
            setOffered({ guestId, fix, address: typed.trim() });
            setTimeout(() => focus(`${guestId}.again`), SETTLED_MS);
          } else focus(`person.${guestId}`);
        });
      })
      .catch(() =>
        setFixing((was) => (was == null ? was : { ...was, saving: false, failed: true })),
      );
  };

  const resend = () => {
    if (refusesAtOnce(stop?.stoppedAt)) {
      setResendRefused((press) => press + 1);
      return;
    }
    onResend(message.channels);
  };

  const openFilter = () => {
    opener.current = filterRef.current;
    if (phone) setFiltering(true);
    else
      anchorUnder(filterRef, (at) => {
        setFilterAt(at);
        setFiltering(true);
      });
  };

  return (
    <>
      <WhoReached
        view={view}
        noRecipientsLeft={message.noRecipientsLeft === true}
        sending={message.sending === true}
        head={head}
        headRef={listHead}
        filterRef={filterRef}
        status={status}
        rows={rows}
        timeOf={(at) => reachWhen(at, now, event.timeZone, currentLocale())}
        timeZone={event.timeZone}
        refFor={refFor}
        actions={actions}
        onFilter={openFilter}
        onShowNotReached={() => {
          setPicked('notReached');
          focusHead();
        }}
        onResend={resend}
        closed={closed}
        credits={{ event, billing }}
        foot={
          <>
            <MessagesStopNotice timeZone={event.timeZone} testID="messages.reached.stop" />
            <StopRefusalLine
              refusal={refusal}
              press={resendRefused}
              testID="messages.reached.stopRefused"
            />
          </>
        }
        bottom={bottom}
        gutter={gutter}
      />
      <FilterPicker
        open={filtering && !message.noRecipientsLeft}
        items={view.items}
        on={view.show}
        phone={phone}
        at={filtering ? filterAt : null}
        opener={opener}
        onChoose={(show) => {
          setPicked(show);
          setFiltering(false);
          focusHead();
        }}
        onClose={() => setFiltering(false)}
      />
      {fixing != null && !message.noRecipientsLeft && (
        <ContactEdit
          key={`${fixing.guestId}:${fixing.fix}:${String(fixOpen)}`}
          open={fixOpen}
          fix={fixing.fix}
          name={fixing.name}
          was={fixing.was}
          saving={fixing.saving}
          wrong={fixing.wrong}
          errorAttempt={fixing}
          failed={fixing.failed}
          opener={opener}
          onCancel={() => setFixOpen(false)}
          onSave={saveFix}
        />
      )}
    </>
  );
}
