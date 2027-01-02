import { emailProblem } from '@soirely/domain';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from 'react';

import { offButton } from '../offButton.ts';
import { ADD_WORDS } from './account.ts';
import { Glyph } from '../components/Glyph.tsx';
import {
  type AddressFix,
  type Change,
  type ConvoId,
  type Fix,
  type MessagesState,
  type Phone,
  type ReachedOf,
  type Show,
  type ShowItem,
  type Unreached,
  MW,
  NEW_ADDRESS,
  PARKING,
  changed,
  closedOf,
  emailBounced,
  filled,
  fixWord,
  many,
  marksAt,
  outAt,
  outTitle,
  outsIn,
  parkingLeft,
  phoneProblem,
  resendTicksOf,
  showAfter,
  showItems,
  shownOf,
  tellHref,
  trySmsOf,
  whoOf,
} from './messages.ts';
import { useInbox } from './messagesContext.ts';
import { cannotTextSeedOf, isCannotTextState, unavailable } from './cannotText.ts';
import { recoveryOf } from './cannotTextReached.ts';
import { DeliveryMark } from './DeliveryMark.tsx';
import { WaysPast } from './MessagesWaits.tsx';
import { StoppedAbove, StoppedRefusal, StoppedSlot } from './SendingStopped.tsx';
import { RESEND_AT, STOPPED_FOCUS, useSendingStopped } from './useSendingStopped.ts';
import { Legend, ReachBar, WhyNot } from './MessagesParts.tsx';
import { MessagesBell } from './MessagesBell.tsx';
import { Field } from '../components/SettingsParts.tsx';
import { keepAsked, keptAsked } from './whatsAppSend.ts';

const SMS_REFUSED = 'sms-refused';

interface Fixing {
  id: string;
  fix: AddressFix;
  typed: string;
}

const TRYING: Partial<Record<MessagesState, string>> = {
  trySms: 'olumide',
  trySmsQuiet: 'rafael',
  trySmsShort: 'yuki',
};

function tryingFirst(state: MessagesState | null, of: ReachedOf): string | null {
  if (state == null) return null;
  if (of === 'cannotText' && isCannotTextState(state))
    return cannotTextSeedOf(state).trying ?? null;

  return of === 'reasons' ? (TRYING[state] ?? null) : null;
}

/** sc-115363: the question open on a row from the start; any other state keeps what this tab asked. */
const ASKED: Partial<Record<MessagesState, readonly string[]>> = {
  tellWhatsApp: [],
  closedReached: [],
  tellQuestion: ['olumide'],
  tellNotSaved: ['olumide'],
};

function showFirst(state: MessagesState | null, of: ReachedOf): Show {
  switch (state) {
    case 'trySms':
    case 'trySmsSent':
    case 'closedReached':
      return 'bounced';
    case 'trySmsQuiet':
      return 'failed';
    case 'trySmsShort':
      return 'skipped';
    default:
      break;
  }
  if (state === 'filtered') return 'bounced';
  if (state === 'told') return 'told';
  if (state === 'added') return 'none';
  if (state === 'addedPhone') return 'optedOut';

  return of === 'new' ||
    of === 'before' ||
    of === 'cannotText' ||
    of === 'pageOnly' ||
    of === 'sched' ||
    of === 'receipts' ||
    of === 'reasons' ||
    of.startsWith('whatsAppInvite')
    ? 'everyone'
    : 'notReached';
}

/** Who it reached, per person and grouped as sc-3966 counts them: a line per channel for Soirely's notice, its fix beside a failure, and their page; `sent` puts a sent record's own head and summary in place of its back and reach (sc-159881). */
export function ReachedView({
  of,
  thread,
  state,
  sent,
}: {
  of: ReachedOf;
  thread: ConvoId;
  state: MessagesState | null;
  sent?: { head: ReactNode; summary: ReactNode } | undefined;
}) {
  const { inbox, act, focus, tell, whyOff, to } = useInbox();
  const [fixing, setFixing] = useState<Fixing | null>(
    state === 'fix' && of === 'parking'
      ? { id: 'tomas', fix: 'fixEmail', typed: NEW_ADDRESS }
      : null,
  );
  const [trying, setTrying] = useState<string | null>(tryingFirst(state, of));
  const [smsRefused, setSmsRefused] = useState<{ id: string; country: string } | null>(null);
  const [show, setShow] = useState<Show>(showFirst(state, of));
  const [menu, setMenu] = useState(state === 'filterMenu' && of === 'parking');
  const [status, setStatus] = useState<string | null>(
    state === 'sentAgain'
      ? filled(MW.sentToSaid, { name: 'Tomás Ferreira' })
      : state === 'trySmsSent'
        ? filled(MW.sentToSaid, { name: 'Olumide Bello' })
        : state === 'tellNotSaved'
          ? filled(MW.markNotSaved, { name: 'Olumide Bello' })
          : null,
  );
  const gone =
    (of === 'invite' && inbox.inviteGone === true) ||
    (of === 'parking' && parkingLeft(inbox) === 0);
  const at = marksAt(inbox, thread, of);
  const kept = `reached:${at}`;
  const [asked, setAsked] = useState<ReadonlySet<string>>(
    () => new Set((state == null ? undefined : ASKED[state]) ?? keptAsked(kept)),
  );
  const headId = useId();
  const who = whoOf(inbox, of, thread, to.book.groups);
  const { reach } = who;
  const going = reach.parts.some((part) => part.kind === 'inProgress' && part.count > 0);
  const handing = (of === 'new' || of === 'cannotText') && outAt(inbox, at)?.stage !== 'sent';
  const shown = shownOf(who, show);
  const first = outsIn(inbox, thread)[0] ?? inbox.scheds.find((one) => one.id === thread);
  const back =
    of === 'parking' || of === 'reasons' || of === 'receipts'
      ? PARKING.subject
      : of === 'invite' || of.startsWith('whatsAppInvite')
        ? MW.invitation
        : first == null
          ? MW.newMessage
          : outTitle(first);
  const resend = who.waitingCount ?? who.waiting.length;
  const closed = closedOf(state);
  const resendStop = useSendingStopped('reached', RESEND_AT);

  useEffect(() => keepAsked(kept, asked), [kept, asked]);

  function ask(id: string, open: boolean): void {
    setAsked((was) => {
      const next = new Set(was);

      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** The host's own action: the Filter stays unless the group shown is left with nobody, the status says what was done, and focus goes to the list's heading. */
  function hostDid(change: Change, said: string): void {
    act(change);
    setShow(showAfter(whoOf(changed(inbox, change), of, thread, to.book.groups), show));
    setStatus(said);
    focus('not-reached');
  }

  /** Send by SMS once their country has closed (sc-201616): nothing goes, and the row says why in the preview's place. */
  function sendSms(person: Unreached): void {
    const shut = recoveryOf(inbox, at, person.id)?.shut;
    const change = { kind: 'textSms', id: person.id, thread } as const;

    if (shut == null) {
      hostDid(change, filled(MW.sentToSaid, { name: person.name }));
      return;
    }
    act(change);
    setStatus(null);
    setSmsRefused({ id: person.id, country: shut });
    focus(SMS_REFUSED);
  }

  function onFix(person: Unreached, fix: Fix): void {
    setSmsRefused(null);
    if (fix === 'trySms' && person.phone != null) {
      setTrying(person.id);
      focus('sms-send');
    } else if (fix === 'copyLink' || fix === 'trySms') tell(`${fixWord(fix)} has its own design.`);
    else if (fix === 'tellWhatsApp') {
      setTrying(null);
      ask(person.id, true);
      focus(`told:${person.id}`);
    } else if (fix === 'toldInPerson')
      hostDid(
        { kind: 'toldInPerson', id: person.id, thread },
        filled(MW.markedSaid, { name: person.name }),
      );
    else
      setFixing({
        id: person.id,
        fix,
        typed: fix === 'fixEmail' ? (person.address ?? '') : '',
      });
  }

  function onShow(next: Show): void {
    setShow(next);
    focus('not-reached');
  }

  const said = (
    <div className="mg-reached-said" role="status">
      {status != null && (
        <p className="mg-status">
          <Glyph name="info" size={15} weight={2.2} />
          {status}
        </p>
      )}
    </div>
  );
  const list = (
    <>
      <div className="mg-reached-head">
        <h3 id={headId} tabIndex={-1} data-focus="not-reached">
          {shown.heading}
        </h3>
        <ShowMenu
          items={showItems(who)}
          show={show}
          open={menu}
          onOpen={() => setMenu(true)}
          onClose={() => setMenu(false)}
          onShow={setShow}
        />
      </div>
      {shown.empty != null && (
        <div className="mg-told-none">
          <p>{shown.empty}</p>
          {show !== 'notReached' && (
            <button type="button" className="desk-text" onClick={() => onShow('notReached')}>
              {MW.showNotReached}
            </button>
          )}
        </div>
      )}
      {shown.groups
        .filter((group) => group.count > 0)
        .map((group) => (
          <section
            key={group.key}
            className="mg-group-of"
            aria-label={`${group.name} · ${group.count}`}
          >
            <h4 className="mg-group-head">
              {group.name}
              <span className="mg-section-count"> · {group.count}</span>
            </h4>
            <ul className="mg-people">
              {group.people.map((person) => (
                <Person
                  key={person.id}
                  person={person}
                  fixing={fixing?.id === person.id ? fixing : null}
                  trying={trying === person.id}
                  asked={asked.has(person.id) && group.key !== 'told'}
                  marked={group.key === 'told'}
                  smsRefused={smsRefused?.id === person.id ? unavailable(smsRefused.country) : null}
                  onFix={(fix) => onFix(person, fix)}
                  onSave={(address) => {
                    if (fixing == null) return;
                    setFixing(null);
                    act({ kind: 'fixed', id: person.id, thread, fix: fixing.fix, address });
                    focus('again');
                  }}
                  onCancel={() => {
                    setFixing(null);
                    focus(`fix:${person.id}`);
                  }}
                  onNotNow={() => {
                    act({ kind: 'notNow', id: person.id, thread });
                    focus(`person:${person.id}`);
                  }}
                  onAgain={() =>
                    hostDid(
                      { kind: 'sendAgain', id: person.id, thread },
                      filled(MW.sentToSaid, { name: person.name }),
                    )
                  }
                  onUndo={() =>
                    hostDid(
                      { kind: 'undoTold', id: person.id, thread },
                      filled(MW.unmarkedSaid, { name: person.name }),
                    )
                  }
                  onTold={(told) => {
                    ask(person.id, false);
                    if (told)
                      hostDid(
                        { kind: 'toldInPerson', id: person.id, thread },
                        filled(MW.markedSaid, { name: person.name }),
                      );
                    else focus(`wa:${person.id}`);
                  }}
                  onSms={(send) => {
                    setTrying(null);
                    if (send) sendSms(person);
                    else focus(`fix:${person.id}`);
                  }}
                />
              ))}
            </ul>
            {group.more > 0 && (
              <p className="mg-more">
                {many(group.key === 'pageOnly' ? 'andMoreHere' : 'andMore', group.more)}
              </p>
            )}
          </section>
        ))}
    </>
  );
  const resendAt = resend > 0 && to.manage && (
    <>
      {closed != null && <WhyNot words={closed} />}
      <StoppedAbove stop={resendStop} />
      <StoppedSlot stop={resendStop} />
      <button
        type="button"
        className="button button-primary mg-resend"
        data-focus="resend"
        aria-describedby={whyOff}
        {...offButton(whyOff != null)}
        onClick={() => {
          if (resendStop.press()) {
            focus(STOPPED_FOCUS);
            return;
          }
          act({ kind: 'open', id: thread });
          act({ kind: 'resend', resend: resendTicksOf(inbox, thread, of), of, at });
          focus('check');
        }}
      >
        {many('resend', resend)}
      </button>
    </>
  );

  if (sent != null)
    return (
      <div className="mg-in is-reached">
        {sent.head}
        <div className="mg-reached-body">
          {said}
          {sent.summary}
          {list}
        </div>
        {resendAt}
      </div>
    );

  return (
    <div className="mg-in is-reached">
      <div className="mg-reached-top">
        <button
          type="button"
          className="desk-back"
          onClick={() => {
            act({ kind: 'open', id: thread });
            focus('heading');
          }}
        >
          <Glyph name="back" size={17} weight={2.4} />
          {back}
        </button>
        <span className="today-grow" />
        <MessagesBell top />
      </div>
      <div className="mg-reached-body">
        {said}
        <h2 className="mg-reached-sum" tabIndex={-1} data-focus="heading">
          {gone
            ? MW.noRecipientsLeft
            : filled(handing || (of === 'pageOnly' && going) ? MW.reachedSoFar : MW.reached, {
                count: reach.reached,
                total: reach.of,
              })}
        </h2>
        {!gone && (
          <>
            {who.line !== '' && <p className="mg-reached-line">{who.line}</p>}
            <ReachBar reach={reach} size="big" />
            <Legend reach={reach} />
            {list}
          </>
        )}
      </div>
      {!gone && resendAt}
    </div>
  );
}

/** The Filter, as the desk's menus drop: a tick on the one shown, Escape back to the button. */
function ShowMenu({
  items,
  show,
  open,
  onOpen,
  onClose,
  onShow,
}: {
  items: readonly ShowItem[];
  show: Show;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onShow: (show: Show) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const closeOutside = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;

    const all = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitemradio]') ?? [])];
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;

      if (!menu.current?.contains(target) && !button.current?.contains(target)) closeOutside();
    };

    (all.find((item) => item.getAttribute('aria-checked') === 'true') ?? all[0])?.focus();
    document.addEventListener('pointerdown', outside);

    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function close(back: boolean): void {
    onClose();
    if (back) button.current?.focus();
  }

  function keys(event: KeyboardEvent<HTMLUListElement>): void {
    const all = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitemradio]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);

    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') close(false);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = at + (event.key === 'ArrowDown' ? 1 : -1);
      all[(next + all.length) % all.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      (event.key === 'Home' ? all[0] : all.at(-1))?.focus();
    }
  }

  return (
    <div className="desk-menu-at">
      <button
        ref={button}
        id={id}
        type="button"
        className="desk-filter"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? onClose() : onOpen())}
      >
        {MW.filter}
        <Glyph name={open ? 'chevup' : 'chevdown'} size={16} weight={2.4} />
      </button>
      {open && (
        <ul
          ref={menu}
          id={`${id}-menu`}
          className="desk-menu mg-show-menu"
          role="menu"
          aria-labelledby={id}
          onKeyDown={keys}
        >
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={item.key === show}
                aria-label={`${item.word} · ${item.count}`}
                tabIndex={-1}
                className="desk-menu-item"
                onClick={() => {
                  onShow(item.key);
                  close(true);
                }}
              >
                <span className="desk-menu-tick">
                  {item.key === show && <Glyph name="tick" size={16} weight={2.6} />}
                </span>
                <span className="today-grow">{item.word}</span>
                <span className="desk-menu-count">{item.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Person({
  person,
  fixing,
  trying,
  asked,
  marked,
  smsRefused,
  onFix,
  onSave,
  onCancel,
  onNotNow,
  onAgain,
  onUndo,
  onTold,
  onSms,
}: {
  person: Unreached;
  fixing: Fixing | null;
  trying: boolean;
  asked: boolean;
  marked: boolean;
  smsRefused: string | null;
  onFix: (fix: Fix) => void;
  onSave: (address: string) => void;
  onCancel: () => void;
  onNotNow: () => void;
  onAgain: () => void;
  onUndo: () => void;
  onTold: (told: boolean) => void;
  onSms: (send: boolean) => void;
}) {
  const { whyOff, to, focus } = useInbox();
  const lines = fixing?.fix === 'fixEmail' ? person.lines.slice(0, 1) : person.lines;
  const stop = useSendingStopped('reached', `person:${person.id}`);

  /** sc-156159: Send again and Send by SMS go to the server, which refuses each while stopped. */
  function unlessStopped(then: () => void): () => void {
    return () => {
      if (stop.confirm()) focus(STOPPED_FOCUS);
      else then();
    };
  }

  return (
    <li className="mg-person">
      <span className="mg-avatar is-40" aria-hidden="true">
        {person.initials}
      </span>
      <div className="mg-person-words">
        <p className="mg-person-name" tabIndex={-1} data-focus={`person:${person.id}`}>
          {person.name}
        </p>
        <ul className="mg-person-lines">
          {lines.map((line) => (
            <li key={line.word}>
              <DeliveryMark kind={line.mark} />
              <span>
                <strong>{line.word}</strong>
                {line.why != null && ` · ${line.why}`}
                {line.under != null && <span className="am-sent-under">{line.under}</span>}
              </span>
            </li>
          ))}
        </ul>
        {person.updated != null && fixing == null && (
          <p className="mg-person-updated">
            <DeliveryMark kind="notsent" />
            <span className="mg-person-updated-words">
              <strong>{MW.updatedNotSent}</strong>
              {person.updated.map((words) => (
                <span key={words}>{words}</span>
              ))}
            </span>
          </p>
        )}
        {fixing != null ? (
          <FixForm person={person} fixing={fixing} onSave={onSave} onCancel={onCancel} />
        ) : !to.manage ? null : trying && person.phone != null ? (
          <TrySmsCard
            phone={person.phone}
            onSend={unlessStopped(() => onSms(true))}
            onCancel={() => onSms(false)}
          />
        ) : asked ? (
          <TellQuestion person={person} onAnswer={onTold} />
        ) : person.offer === true ? (
          <>
            <button
              type="button"
              className="button button-primary mg-again"
              data-focus="again"
              aria-describedby={whyOff}
              onClick={unlessStopped(onAgain)}
              {...offButton(whyOff != null)}
            >
              <Glyph name="send" size={17} weight={2.4} />
              {filled(MW.sendAgain, { name: person.name })}
            </button>
            <div className="mg-acts">
              <button type="button" className="desk-text" onClick={onNotNow}>
                {MW.notNow}
              </button>
            </div>
          </>
        ) : marked ? (
          <div className="mg-acts">
            <button type="button" className="desk-text" onClick={onUndo}>
              {MW.undo}
            </button>
          </div>
        ) : (
          <div className="mg-acts">
            {person.fixes.map((fix) =>
              fix === 'tellWhatsApp' && whyOff != null ? (
                <span
                  key={fix}
                  role="link"
                  tabIndex={0}
                  className="desk-text"
                  aria-label={filled(MW.tellOnWhatsAppTo, { name: person.name })}
                  aria-describedby={whyOff}
                  aria-disabled
                  data-off
                  data-focus={`wa:${person.id}`}
                >
                  {fixWord(fix)}
                </span>
              ) : fix === 'tellWhatsApp' ? (
                <a
                  key={fix}
                  href={tellHref(person)}
                  className="desk-text"
                  aria-label={filled(MW.tellOnWhatsAppTo, { name: person.name })}
                  data-focus={`wa:${person.id}`}
                  onClick={(press) => {
                    press.preventDefault();
                    onFix(fix);
                  }}
                >
                  {fixWord(fix)}
                </a>
              ) : (
                <button
                  key={fix}
                  type="button"
                  className="desk-text"
                  data-focus={`fix:${person.id}`}
                  onClick={() => onFix(fix)}
                  {...(fix === 'trySms' && whyOff != null
                    ? { 'aria-describedby': whyOff, ...offButton(true) }
                    : {})}
                >
                  {fixWord(fix)}
                </button>
              ),
            )}
          </div>
        )}
        {smsRefused != null && <StoppedRefusal words={smsRefused} focusKey={SMS_REFUSED} />}
        <StoppedSlot stop={stop} />
      </div>
    </li>
  );
}

/** sc-115363: asked on the row in place of its actions once WhatsApp has been opened; only Mark as told records anything. */
function TellQuestion({
  person,
  onAnswer,
}: {
  person: Unreached;
  onAnswer: (told: boolean) => void;
}) {
  const id = useId();

  return (
    <div
      className="mg-told-ask"
      role="group"
      aria-labelledby={`${id}-question`}
      aria-describedby={`${id}-line`}
      tabIndex={-1}
      data-focus={`told:${person.id}`}
    >
      <p id={`${id}-question`} className="mg-told-ask-question">
        {filled(MW.toldOnWhatsApp, { name: person.name })}
      </p>
      <div className="mg-acts">
        <button type="button" className="desk-text" onClick={() => onAnswer(false)}>
          {MW.notSentAnswer}
        </button>
        <button
          type="button"
          className="button button-primary mg-again is-inline"
          onClick={() => onAnswer(true)}
        >
          {MW.markAsTold}
        </button>
      </div>
      <p id={`${id}-line`} className="desk-help">
        {MW.ifWhatsAppDidnt}
      </p>
    </div>
  );
}

/** Try SMS instead, pressed: nothing goes until Send by SMS; the text's count, its credits and either wait come first. */
function TrySmsCard({
  phone,
  onSend,
  onCancel,
}: {
  phone: Phone;
  onSend: () => void;
  onCancel: () => void;
}) {
  const { inbox, whyOff } = useInbox();
  const cost = trySmsOf(phone, inbox.balance);

  return (
    <div className="mg-try-sms">
      <p className="mg-person-updated">
        <DeliveryMark kind="none" />
        <span className="mg-person-updated-words">
          <strong>{cost.count}</strong>
          <span>{cost.after == null ? cost.uses : `${cost.uses} ${cost.after}`}</span>
        </span>
      </p>
      {cost.quiet != null && (
        <p className="mg-try-sms-wait">
          <Glyph name="clock" size={15} weight={2.2} />
          {cost.quiet}
        </p>
      )}
      {cost.waits != null && (
        <div className="mg-answer-wait">
          <p className="mg-answer-waits">
            <Glyph name="clock" size={15} weight={2.2} />
            {cost.waits}
          </p>
          <WaysPast />
        </div>
      )}
      <div className="mg-acts">
        <button
          type="button"
          className="button button-primary mg-again is-inline"
          data-focus="sms-send"
          aria-describedby={whyOff}
          onClick={onSend}
          {...offButton(whyOff != null)}
        >
          <Glyph name="send" size={17} weight={2.4} />
          {MW.sendBySms}
        </button>
        <button type="button" className="desk-text" onClick={onCancel}>
          {MW.cancel}
        </button>
      </div>
    </div>
  );
}

function FixForm({
  person,
  fixing,
  onSave,
  onCancel,
}: {
  person: Unreached;
  fixing: Fixing;
  onSave: (address: string) => void;
  onCancel: () => void;
}) {
  const [address, setAddress] = useState(fixing.typed);
  const [wrong, setWrong] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const phone = fixing.fix === 'addPhone';

  useEffect(() => {
    window.setTimeout(() => field.current?.focus(), 0);
  }, []);

  function save(event: FormEvent): void {
    event.preventDefault();

    const problem = phone
      ? phoneProblem(address)
      : emailProblem(address) == null
        ? null
        : ADD_WORDS.shape;

    if (problem != null) {
      setWrong(problem);
      return;
    }
    onSave(address.trim());
  }

  function typed(value: string): void {
    setAddress(value);
    setWrong(null);
  }

  return (
    <form className="mg-fix" onSubmit={save} noValidate>
      {phone ? (
        <PhoneField value={address} inputRef={field} onChange={typed} error={wrong} />
      ) : (
        <Field
          label={MW.emailAddress}
          value={address}
          inputRef={field}
          onChange={typed}
          inputMode="email"
          autoComplete="off"
          {...(fixing.fix === 'fixEmail'
            ? {
                help: filled(emailBounced(person) ? MW.wasBounced : MW.wasAddress, {
                  address: person.address ?? '',
                }),
              }
            : {})}
          error={wrong}
        />
      )}
      <div className="mg-acts">
        <button type="submit" className="button button-primary mg-save">
          {MW.save}
        </button>
        <button type="button" className="desk-text" onClick={onCancel}>
          {MW.cancel}
        </button>
      </div>
    </form>
  );
}

function PhoneField({
  value,
  inputRef,
  error,
  onChange,
}: {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const id = useId();

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {MW.mobileNumber}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          ref={inputRef}
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={value}
          spellCheck={false}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}
