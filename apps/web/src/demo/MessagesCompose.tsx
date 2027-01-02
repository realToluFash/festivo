import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router';

import { currentLocale } from '../i18n/index.ts';
import { newestInView } from '../newestInView.ts';
import { BellRow, MessagesBell } from './MessagesBell.tsx';
import { offButton } from '../offButton.ts';
import { useLater } from '../useLater.ts';
import {
  INVITE_LIST_FILL_MS,
  InviteGuestListFailure,
} from '../routes/app/events/InviteGuestListFailure.tsx';
import { Glyph } from '../components/Glyph.tsx';
import {
  type Check,
  type Draft,
  type Segment,
  type Token,
  CHANNELS,
  SCHEDULED,
  MW,
  blank,
  changed,
  channelWord,
  followCheckOf,
  countOf,
  dayWords,
  notSentWords,
  filled,
  isNew,
  keepInbox,
  offRefuses,
  outsIn,
  many,
  plainOf,
  reachedOfThread,
  refusalOf,
  resendOf,
  tokenWord,
  byName,
  insteadOf,
  smsSampleOf,
  whatsAppLine,
  FOLLOW_REFUSED_FOCUS,
  lastGoesAt,
} from './messages.ts';
import { useInbox } from './messagesContext.ts';
import {
  type Field,
  type Refusals,
  firstRefused,
  focusOf,
  isRefusalState,
  refusalsOf,
} from './messagesRefusals.ts';
import { LaterDialog } from './MessagesDialogs.tsx';
import { InsertMenu } from './MessagesInsert.tsx';
import { PreviewBar } from './MessagesPreviewBar.tsx';
import { useFooterWords } from './useFooterWords.ts';
import { useToRowTight } from './toRowRoom.ts';
import { useMealWords } from './useMealWords.ts';
import { useToRowWords } from './useToRowWords.ts';
import { WholeWords } from './WholeWords.tsx';
import { FollowLine, SendPills, WhatsAppReach } from './MessagesParts.tsx';
import { Preview } from './MessagesPreview.tsx';
import { PW } from './messagesPreviewWords.ts';
import { StreamItems } from './MessagesStream.tsx';
import { FollowHead, LockedTo } from './MessagesThread.tsx';
import { ToPopover } from './MessagesTo.tsx';
import { mealLost, nobodyIn, sameGuests } from './messagesTo.ts';
import { ChosenChips, LeftOutLine } from './MessagesChoose.tsx';
import { SmsClock, SmsReach, SmsReachNamed, SmsShuts, SmsWait } from './MessagesSms.tsx';
import { namedIn } from './cannotText.ts';
import { CountHeld, CountLost } from './MessagesCountHeld.tsx';
import { COUNTING_MS, countKeyOf, useCounted } from './messagesCount.ts';
import { useSeatWords } from './messagesSeats.ts';
import { smsReachLine } from './messagesSms.ts';
import { WaitBlock, WaysPast } from './MessagesWaits.tsx';
import { StoppedAbove, StoppedSlot } from './SendingStopped.tsx';
import { RESEND_AT, STOPPED_FOCUS, useSendingStopped } from './useSendingStopped.ts';
import { SW } from './seePicks.ts';
import { useShortWindowEdge } from './useShortWindowEdge.ts';
import { TO_LIST } from './writeToThem.ts';
import { waitsCheckOf, waitsOf } from './messagesWaits.ts';
import { SendCheckStatus } from '../routes/app/events/MessagesSendCheck.tsx';
import { SendChecksHeld } from './MessagesSendCheck.tsx';
import { type SendCheck, sendCheckSeedOf, useSendCheck } from './messagesSendCheck.ts';

import '../routes/app/events/scheduledEditFooter.css';

function commandEnter(event: KeyboardEvent, then: () => void): void {
  if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;

  event.preventDefault();
  then();
}

/** Writing to many: To and Let them know by at the head (a follow-up has its conversation's head instead, and its channels only in the check), the check or the preview in the stream, the composer at the foot. */
export function ComposePane({ opening, later: laterFirst }: { opening: boolean; later: boolean }) {
  const { inbox, act, focus, say, to: event } = useInbox();
  const draft = inbox.draft;
  const [toOpen, setToOpen] = useState(opening || draft?.openTo === true);
  const [toChoosing, setToChoosing] = useState(false);
  const [later, setLater] = useState(laterFirst);
  const seatWords = useSeatWords();
  const [refused, setRefused] = useState(() => event.refused(draft?.to, seatWords.lang));
  const [lostRefused, setLostRefused] = useState(event.state === 'mealLostSend');
  const [wrong, setWrong] = useState<Refusals>(() =>
    draft != null && isRefusalState(event.state) ? refusalsOfDraft(draft) : {},
  );
  const { viewed } = event;
  const stop = useSendingStopped('composer', 'compose');
  const chip = useRef<HTMLButtonElement>(null);
  const toRow = useRef<HTMLDivElement>(null);
  const byId = useId();
  const whoId = useId();
  const toWords = useToRowWords();
  const mealWords = useMealWords();
  const lost = mealLost(draft?.to, event.meals);
  const answered = useCounted(draft?.to, event, emptied);
  const seatsLost = event.seatsLost(draft?.to);
  const counted = seatsLost
    ? { ...answered, count: null, onChip: null, unknown: true, failed: false, namesLost: false }
    : answered;
  const pill = draft == null ? '' : toWords.pill(draft.to, event.book, event.world, counted.onChip);
  const tight = useToRowTight(toRow, `${pill} ${toWords.lang} ${draft?.step ?? ''}`);
  const listLater = useLater();
  const [listTries, setListTries] = useState(0);
  const [listChecking, setListChecking] = useState(false);
  const latest = useRef(draft);
  const words = useFooterWords();
  const checkLater = useLater();
  const [checking, setChecking] = useState(false);
  const recheck = useSendCheck(sendCheckSeedOf(event.state)?.plan ?? null);

  useEffect(() => viewed(), [viewed]);
  useEffect(() => {
    latest.current = draft;
  });

  /** A count that finds nobody closes an open check, unless its Send is confirmed: then the send's own answer decides. */
  function emptied(): void {
    const now = latest.current;

    if (now?.step !== 'check' || now.going === 'waiting') return;
    latest.current = { ...now, step: 'write', going: undefined };
    setChecking(false);
    setLater(false);
    setRefused(refusalOf(now.to, event.book.groups, 0));
    act({ kind: 'draft', draft: { step: 'write', going: undefined } });
    focus('refused');
  }

  if (draft == null) return null;

  const current = draft;
  const listFailed = draft.listFails != null;
  const sending = draft.going === 'waiting';
  const reaches = !lost && !counted.unknown && counted.count !== 0;
  const figures = draft.step !== 'check' || recheck.at === 'known';
  const smsLine =
    figures && reaches && draft.ticks.sms
      ? smsReachLine(smsSampleOf(draft.to, draft.closed))
      : null;

  function loadList(): void {
    if (listChecking) return;
    setListChecking(true);
    listLater(INVITE_LIST_FILL_MS, () => {
      setListChecking(false);
      const now = latest.current ?? current;
      const fails = now.listFails ?? 0;

      if (fails > 0) {
        act({ kind: 'draft', draft: { listFails: fails - 1 } });
        setListTries((tries) => tries + 1);
        return;
      }
      const onRetry = document.activeElement?.closest('.mgi-list-failed') != null;

      act({ kind: 'draft', draft: { listFails: undefined } });
      if (!onRetry) return;
      focus((countOf(now.to, event.book.groups, event.world) ?? 0) === 0 ? 'to-chip' : 'preview');
    });
  }
  const following = !isNew(draft.thread) || outsIn(inbox, draft.thread).length > 0;

  function send(): void {
    if (lastGoesAt(inbox, 'send')) {
      act({ kind: 'followRefused' });
      focus(FOLLOW_REFUSED_FOCUS);
      return;
    }
    const said = refusalsOfDraft(current);
    const first = firstRefused(said);
    const why = event.checkSeats(current.to)
      ? seatWords.refused
      : refusalOf(current.to, event.book.groups, counted.count);

    setWrong(said);
    setRefused(why);
    setLostRefused(lost);
    if (first != null || why != null || lost) {
      if (current.step === 'preview') act({ kind: 'draft', draft: { step: 'write' } });
      focus(first == null ? 'refused' : focusOf(first));
      return;
    }
    if (stop.press()) {
      if (current.step === 'preview') act({ kind: 'draft', draft: { step: 'write' } });
      focus(STOPPED_FOCUS);
      return;
    }
    act({ kind: 'draft', draft: { step: 'check' } });
    focus('check');
    if (current.step === 'check') return;

    recheck.open();
    setChecking(counted.unknown);
    if (counted.unknown) checkLater(COUNTING_MS, checkAnswered);
  }

  /** The count was not known at Send, so the check itself finds out whether To reaches anybody. */
  function checkAnswered(): void {
    const now = latest.current;

    setChecking(false);
    if (now?.step !== 'check') return;
    counted.learn(now.to);

    const why = refusalOf(
      now.to,
      event.book.groups,
      countOf(now.to, event.book.groups, event.world),
    );

    setRefused(why);
    if (why != null) act({ kind: 'draft', draft: { step: 'write' } });
    focus(why == null ? 'check' : 'refused');
  }

  /** Seating access went while the check was open: it closes, and Send says why. */
  function refuseSeats(to: Draft['to']): void {
    setChecking(false);
    setLater(false);
    setRefused(seatWords.refused);
    act({ kind: 'draft', draft: { to, step: 'write', seeAll: false, going: undefined } });
  }

  function go(): void {
    if (event.checkSeats(current.to)) {
      refuseSeats(current.to);
      focus('refused');
      return;
    }
    if (!stop.confirm()) {
      setToOpen(false);
      act({ kind: 'press' });
      return;
    }
    act({ kind: 'draft', draft: { step: 'write', going: undefined } });
    focus(STOPPED_FOCUS);
  }

  function fixed(field: Field, next: Partial<Draft>): void {
    if (refusalsOfDraft({ ...current, ...next })[field] != null) return;
    setWrong(({ [field]: _gone, ...left }) => left);
  }

  function tick(ticks: Draft['ticks']): void {
    if (current.step !== 'check') return act({ kind: 'draft', draft: { ticks } });

    act({ kind: 'draft', draft: { ticks, seeAll: false, going: undefined } });
    recheck.ask(ticks);
  }

  /** An open check was for the guests To had before, so it is asked again for others. A send on its way keeps its own. */
  function pickTo(to: Draft['to']): void {
    if (sending) return;
    if (event.checkSeats(to) && current.step === 'check') return refuseSeats(to);
    if (current.step !== 'check' || checking || sameGuests(current.to, to))
      return act({ kind: 'draft', draft: { to } });

    const cleared = { to, seeAll: false, going: undefined };

    if (nobodyIn(to)) return act({ kind: 'draft', draft: { ...cleared, step: 'write' } });

    act({ kind: 'draft', draft: cleared });
    recheck.ask(current.ticks, true);
  }

  function edit(): void {
    act({ kind: 'draft', draft: { step: 'write', seeAll: false, going: undefined } });
    focus('body');
  }

  const check = checking ? (
    <CheckLoading onEscape={edit} />
  ) : (
    <CheckCard
      draft={draft}
      recheck={recheck}
      uncounted={recheck.at !== 'known' && counted.unknown}
      onTicks={tick}
      onChange={edit}
      onLater={() => setLater(true)}
      onGo={go}
    />
  );

  return (
    <div className="mg-in is-compose">
      {draft.follows == null ? (
        <>
          <h2 className="desk-unseen">{MW.newMessage}</h2>
          {draft.step === 'preview' && <BellRow />}
        </>
      ) : (
        <FollowHead id={draft.thread} />
      )}
      {draft.step !== 'preview' && draft.followTo != null && (
        <header className="mg-to-head">
          <LockedTo words={draft.followTo} />
        </header>
      )}
      {draft.step !== 'preview' && draft.follows == null && (
        <header className="mg-to-head">
          {draft.from != null && <BackToPicks at={draft.from} />}
          <div
            ref={toRow}
            className={tight ? 'mg-to-row is-tight' : 'mg-to-row'}
            lang={toWords.lang}
          >
            <span className="mg-to-label">{toWords.to}</span>
            <div className="mg-to-at">
              <button
                ref={chip}
                type="button"
                className={wrong.who == null ? 'mg-to-chip' : 'mg-to-chip is-wrong'}
                aria-haspopup="dialog"
                aria-expanded={toOpen}
                data-focus="to-chip"
                aria-describedby={wrong.who == null ? undefined : whoId}
                {...offButton(sending)}
                onClick={() => {
                  setToChoosing(false);
                  setToOpen((open) => !open);
                }}
              >
                <span className="mg-to-words">{pill}</span>
                <Glyph name="chevdown" size={14} weight={2.6} />
              </button>
              {toOpen && (
                <ToPopover
                  to={draft.to}
                  chip={chip}
                  onPick={(to) => {
                    setRefused(null);
                    setLostRefused(false);
                    pickTo(to);
                    fixed('who', { to });
                  }}
                  onClose={(back) => {
                    setToOpen(false);
                    if (back) focus('to-chip');
                  }}
                  onNobody={() => {
                    setToOpen(false);
                    setWrong((was) => ({ ...was, who: MW.chooseOne }));
                    focus('to-chip');
                  }}
                  choosingFirst={toChoosing}
                  counted={counted}
                />
              )}
            </div>
            <MessagesBell assistant={toWords.assistant} />
          </div>
          <ChosenChips
            to={draft.to}
            off={sending}
            onPick={pickTo}
            onMore={() => {
              setToChoosing(true);
              setToOpen(true);
            }}
          />
          <LeftOutLine
            to={draft.to}
            leftOut={draft.leftOut}
            off={sending}
            onChange={() => {
              setToChoosing(true);
              setToOpen(true);
            }}
          />
          {wrong.who != null && (
            <p id={whoId} className="desk-error mg-field-error">
              <Glyph name="alert" size={15} weight={2.2} />
              {wrong.who}
            </p>
          )}
          <div className="mg-by-row" role="group" aria-labelledby={byId}>
            <span id={byId} className="mg-by-label">
              {MW.letThemKnowBy}
            </span>
            <div className="mg-ticks">
              {CHANNELS.map((channel) => (
                <TickChip
                  key={channel}
                  word={channelWord(channel)}
                  on={draft.ticks[channel]}
                  off={sending}
                  onToggle={() => tick({ ...draft.ticks, [channel]: !draft.ticks[channel] })}
                />
              ))}
            </div>
          </div>
          {draft.closed != null && draft.step === 'write' ? (
            <SmsReachNamed line={smsLine} names={namedIn(draft.to, draft.closed)} />
          ) : (
            <SmsReach line={smsLine} />
          )}
          {figures && reaches && draft.ticks.whatsApp && (
            <WhatsAppReach line={whatsAppLine(draft.to)} />
          )}
          {figures && !lost && <Instead line={insteadOf(draft.to, draft.ticks)} />}
        </header>
      )}
      {draft.step !== 'preview' && following ? (
        <ol
          className="mg-stream"
          role="log"
          aria-live="off"
          ref={newestInView}
          aria-label={MW.writeFollowUp}
        >
          <StreamItems thread={draft.thread} />
          {draft.step === 'check' && <li className="mg-said is-host">{check}</li>}
          {draft.step === 'write' && stop.refusals > 0 && (
            <li className="mg-said is-host">
              <StoppedSlot stop={stop} />
            </li>
          )}
          {draft.step === 'write' && inbox.cancelled && (
            <li className="mg-status" role="status">
              <Glyph name="info" size={15} weight={2.2} />
              <p>{MW.cancelled}</p>
            </li>
          )}
          {draft.step === 'write' && inbox.cancelled && inbox.failedBeside != null && (
            <li className="mg-status is-not-sent">
              <Glyph name="alert" size={15} weight={2.2} />
              <p>{notSentWords(inbox.failedBeside)}</p>
            </li>
          )}
        </ol>
      ) : (
        <div className={draft.step === 'preview' ? 'mg-compose-body is-top' : 'mg-compose-body'}>
          {draft.step === 'write' && (
            <CountHeld plan={event.plan} hold={counted} asking={countKeyOf(draft.to)} />
          )}
          {draft.step === 'preview' ? (
            <Preview draft={draft} />
          ) : draft.step === 'check' ? (
            check
          ) : stop.refusals > 0 ? (
            <StoppedSlot stop={stop} />
          ) : inbox.cancelled ? (
            <>
              <p className="mg-status" role="status">
                <Glyph name="info" size={15} weight={2.2} />
                {MW.cancelled}
              </p>
              {inbox.failedBeside != null && (
                <p className="mg-status is-not-sent">
                  <Glyph name="alert" size={15} weight={2.2} />
                  {notSentWords(inbox.failedBeside)}
                </p>
              )}
            </>
          ) : null}
        </div>
      )}
      {draft.step === 'preview' ? (
        <PreviewBar onEdit={edit} onSend={send} />
      ) : (
        <>
          <StoppedAbove stop={stop} />
          <Composer
            draft={draft}
            tools={draft.step === 'write'}
            refused={
              lost && lostRefused
                ? mealWords.refusal
                : (refused ?? (draft.foundNobody === draft.to ? MW.nobodyLine : null))
            }
            refusedLang={
              lost && lostRefused
                ? mealWords.lang
                : refused === seatWords.refused
                  ? seatWords.lang
                  : undefined
            }
            wrong={wrong}
            follows={draft.follows}
            listFailed={
              listFailed ? (
                <InviteGuestListFailure
                  message={PW.listFailed}
                  retryLabel={PW.tryAgain}
                  key={listTries}
                  again={listTries > 0}
                  checking={listChecking}
                  onRetry={loadList}
                />
              ) : counted.failed || counted.namesLost ? (
                <CountLost
                  names={counted.namesLost}
                  onRetry={() => {
                    counted.again();
                    focus('preview');
                  }}
                />
              ) : null
            }
            previewOff={
              listFailed || lost ? null : draft.nobodyLeft?.to === draft.to ? (
                filled(PW.nobodyLeft, { name: draft.nobodyLeft.name })
              ) : !counted.unknown && (counted.count ?? 0) === 0 ? (
                <span lang={words.lang}>{words.nobodyToPreview}</span>
              ) : null
            }
            previewWaits={lost || counted.unknown || counted.unnamed}
            onDraft={(next) => {
              if (next.subject != null) fixed('subject', next);
              if (next.body != null) fixed('body', next);
              act({ kind: 'draft', draft: next });
            }}
            onSend={send}
            onPreview={() => {
              act({ kind: 'draft', draft: { step: 'preview' } });
              focus('preview-edit');
            }}
          />
        </>
      )}
      {later && (
        <LaterDialog
          day={SCHEDULED.day}
          time={SCHEDULED.time}
          onCancel={() => {
            setLater(false);
            focus('later');
          }}
          onNow={() => {
            setLater(false);
            focus('go');
          }}
          onSchedule={(day, time) => {
            setLater(false);
            if (event.checkSeats(current.to)) {
              refuseSeats(current.to);
              focus('refused');
              return;
            }
            if (stop.confirm()) {
              act({ kind: 'draft', draft: { step: 'write' } });
              focus(STOPPED_FOCUS);
              return;
            }
            act({ kind: 'schedule', day, time });
            say(filled(MW.scheduledSaid, { date: dayWords(day), time }));
            focus('heading');
          }}
        />
      )}
    </div>
  );
}

/** sc-216604: back to the list Write to them was pressed on. A message with nothing written goes; anything written waits in Messages, as on leaving it any other way. */
function BackToPicks({ at }: { at: string }) {
  const { inbox } = useInbox();
  const navigate = useNavigate();
  const { draft } = inbox;
  const untouched = draft != null && draft.subject.trim() === '' && blank(draft.body);

  return (
    <button
      type="button"
      className="desk-back mg-back-picks"
      onClick={() => {
        if (untouched) keepInbox(changed(inbox, { kind: 'idle' }));
        void navigate(at, { state: TO_LIST });
      }}
    >
      <Glyph name="back" size={17} weight={2.4} />
      {SW.title}
    </button>
  );
}

/** In place of the check while Send finds out whether To reaches anybody (sc-203614). */
export function CheckLoading({ onEscape }: { onEscape: () => void }) {
  const words = useFooterWords();

  return (
    <div className="mg-check" role="status" aria-busy="true" lang={words.lang}>
      <OnEscape then={onEscape} />
      <p className="mg-check-sentence" tabIndex={-1} data-focus="check">
        {words.loadingNumbers}
      </p>
    </div>
  );
}

function refusalsOfDraft(draft: Draft): Refusals {
  return refusalsOf({ to: draft.to, subject: draft.subject, body: plainOf(draft.body) }, filled);
}

export function TickChip({
  word,
  on,
  onToggle,
  off = false,
}: {
  word: string;
  on: boolean;
  onToggle: () => void;
  off?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      className={on ? 'mg-tick is-on' : 'mg-tick'}
      {...offButton(off)}
      onClick={onToggle}
    >
      {on && <Glyph name="tick" size={15} weight={2.8} />}
      {word}
    </button>
  );
}

function caretToEnd(node: HTMLElement): void {
  const range = document.createRange();
  const selection = window.getSelection();

  range.selectNodeContents(node);
  range.collapse(false);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function nodeOf(part: Segment): Node {
  if (part.kind === 'text') return document.createTextNode(part.text);

  const word = tokenWord(part.token);
  const chip = document.createElement('span');

  chip.className = 'mg-token';
  chip.contentEditable = 'false';
  chip.dataset.token = part.token;
  chip.setAttribute('role', 'img');
  chip.setAttribute('aria-label', filled(MW.tokenName, { token: word }));
  chip.textContent = word;

  return chip;
}

function read(node: Node): Segment[] {
  const parts: Segment[] = [];

  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE)
      parts.push({ kind: 'text', text: child.textContent ?? '' });
    else if (child instanceof HTMLElement && child.dataset.token != null)
      parts.push({ kind: 'token', token: child.dataset.token as Token });
    else if (child instanceof HTMLBRElement) parts.push({ kind: 'text', text: '\n' });
    else if (child instanceof HTMLElement) {
      if (child.tagName === 'DIV' && parts.length > 0) parts.push({ kind: 'text', text: '\n' });
      parts.push(...read(child));
    }
  });

  return parts.reduce<Segment[]>((joined, part) => {
    const last = joined.at(-1);

    if (part.kind === 'text' && last?.kind === 'text')
      return [...joined.slice(0, -1), { kind: 'text', text: last.text + part.text }];

    return [...joined, part];
  }, []);
}

const sizeOf = (part: Segment) => (part.kind === 'text' ? part.text.length : 1);

/** How far the caret is from the end of the box, a chip counting as one; null when it is not in the box. */
function caretFromEnd(field: HTMLElement): number | null {
  const at = window.getSelection();

  if (at?.focusNode == null || document.activeElement !== field || !field.contains(at.focusNode))
    return null;

  const after = document.createRange();

  after.setStart(at.focusNode, at.focusOffset);
  after.setEnd(field, field.childNodes.length);

  return read(after.cloneContents()).reduce((sum, part) => sum + sizeOf(part), 0);
}

function caretBack(field: HTMLElement, fromEnd: number): void {
  const nodes = [...field.childNodes];
  let left = fromEnd;
  let at = nodes.length;

  for (; at > 0; at -= 1) {
    const node = nodes[at - 1]!;
    const text = node.nodeType === Node.TEXT_NODE;
    const size = text ? (node.textContent ?? '').length : 1;

    if (text && left <= size) {
      window.getSelection()?.collapse(node, size - left);
      return;
    }
    if (left === 0) break;
    left -= size;
  }
  window.getSelection()?.collapse(field, at);
}

function MessageField({
  body,
  seed,
  editable,
  wrongId,
  countId,
  onChange,
  onSubmit,
}: {
  body: readonly Segment[];
  seed: number;
  editable: boolean;
  wrongId: string | null;
  countId: string | null;
  onChange: (body: Segment[]) => void;
  onSubmit: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(body);
  const toEnd = useRef(false);

  useLayoutEffect(() => {
    first.current = body;
  }, [body]);

  useLayoutEffect(() => {
    const field = box.current;
    if (field == null) return;

    const fromEnd = caretFromEnd(field);
    const kept = plainOf(first.current).endsWith(plainOf(read(field)));

    field.replaceChildren(...first.current.map(nodeOf));
    toEnd.current = field.childNodes.length > 0;
    if (fromEnd == null || !kept) return;
    caretBack(field, fromEnd);
    toEnd.current = false;
  }, [seed]);

  return (
    <div
      ref={box}
      className="mg-field"
      contentEditable={editable ? 'true' : 'false'}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={MW.message}
      aria-readonly={!editable}
      aria-invalid={wrongId == null ? undefined : true}
      aria-describedby={wrongId ?? countId ?? undefined}
      data-placeholder={MW.writeToGuests}
      data-focus="body"
      tabIndex={0}
      onFocus={() => {
        const field = box.current;

        if (!toEnd.current || field == null) return;
        toEnd.current = false;
        queueMicrotask(() => caretToEnd(field));
      }}
      onInput={() => {
        const now = box.current == null ? [] : read(box.current);

        if (blank(now) && box.current != null && box.current.childNodes.length > 0)
          box.current.replaceChildren();
        onChange(now);
      }}
      onKeyDown={(event) => commandEnter(event, onSubmit)}
    />
  );
}

export function Composer({
  draft,
  tools,
  refused,
  refusedLang,
  wrong = {},
  onSend,
  onPreview,
  onDraft,
  editing,
  previewOff = null,
  previewWaits = false,
  listFailed = null,
  follows,
}: {
  draft: Pick<Draft, 'subject' | 'body' | 'seed' | 'opens' | 'restored'>;
  tools: boolean;
  refused: string | null;
  refusedLang?: string | undefined;
  wrong?: Refusals;
  onSend: () => void;
  onPreview: () => void;
  onDraft: (draft: Partial<Draft>) => void;
  editing?: { onChangeWhen: () => void };
  previewOff?: ReactNode;
  /** Off while whether To reaches anybody is not known (sc-203614). */
  previewWaits?: boolean;
  listFailed?: ReactNode;
  follows?: number | undefined;
}) {
  const words = useFooterWords();
  const optionalId = useId();
  const refusedId = useId();
  const offId = useId();
  const subjectId = useId();
  const bodyId = useId();
  const followId = useId();

  function insert(token: Token): void {
    const field = document.querySelector<HTMLElement>('.mg-field');
    const chip = nodeOf({ kind: 'token', token });
    const at = window.getSelection();
    const range = at != null && at.rangeCount > 0 ? at.getRangeAt(0) : null;

    if (field == null) return;
    if (range != null && field.contains(range.startContainer)) {
      range.deleteContents();
      range.insertNode(chip);
      range.setStartAfter(chip);
    } else field.append(chip);
    onDraft({ body: read(field) });
    field.focus();

    const after = document.createRange();

    after.setStartAfter(chip);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(after);
  }

  return (
    <form
      className={[
        'mg-composer',
        tools ? '' : 'is-held',
        wrong.subject == null && wrong.body == null ? '' : 'is-wrong',
      ]
        .filter(Boolean)
        .join(' ')}
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      {follows == null && (
        <div className="mg-subject-row">
          <input
            className="mg-subject"
            value={draft.subject}
            aria-label={MW.subject}
            aria-invalid={wrong.subject == null ? undefined : true}
            aria-describedby={wrong.subject == null ? optionalId : `${subjectId} ${optionalId}`}
            readOnly={!tools}
            data-focus="subject"
            onChange={(event) => onDraft({ subject: event.target.value })}
            onKeyDown={(event) => commandEnter(event, onSend)}
          />
          <span className={draft.subject === '' ? 'mg-subject-hint' : 'desk-unseen'} aria-hidden>
            {draft.subject === '' && MW.subject}
            <span id={optionalId} className="mg-optional">
              {MW.optional}
            </span>
          </span>
        </div>
      )}
      {wrong.subject != null && (
        <p id={subjectId} className="desk-error mg-field-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {wrong.subject}
        </p>
      )}
      <MessageField
        body={draft.body}
        seed={draft.seed}
        editable={tools}
        wrongId={wrong.body == null ? null : bodyId}
        countId={draft.restored === true && follows != null ? followId : null}
        onChange={(body) => onDraft({ body })}
        onSubmit={onSend}
      />
      {wrong.body != null && (
        <p id={bodyId} className="desk-error mg-field-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {wrong.body}
        </p>
      )}
      {refused != null && (
        <p
          id={refusedId}
          className="desk-error"
          role="alert"
          lang={refusedLang}
          tabIndex={-1}
          data-focus="refused"
        >
          <Glyph name="alert" size={15} weight={2.2} />
          {refused}
        </p>
      )}
      {tools && (
        <div className={editing == null ? 'mg-tools' : 'mg-tools is-editing'} lang={words.lang}>
          <InsertMenu
            first={draft.opens === 'insert'}
            onFirst={() => onDraft({ opens: undefined })}
            onPick={insert}
          />
          <button
            type="button"
            className="desk-text mg-preview-tool"
            data-focus="preview"
            aria-describedby={previewOff == null ? undefined : offId}
            {...offButton(previewOff != null || listFailed != null || previewWaits)}
            onClick={onPreview}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {words.preview}
          </button>
          {editing == null ? (
            <>
              <span className="mg-goes-page">
                <WholeWords text={words.goesOnTheirPage} />
              </span>
              <button
                type="submit"
                className="mg-send"
                aria-label={words.send}
                aria-keyshortcuts="Meta+Enter Control+Enter"
                aria-describedby={refused == null ? undefined : refusedId}
                data-focus="send"
              >
                <Glyph name="send" size={20} weight={2.4} />
              </button>
            </>
          ) : (
            <span className="mg-edit-ends">
              <button
                type="button"
                className="desk-text mg-change-when"
                data-focus="change-when"
                onClick={editing.onChangeWhen}
              >
                <Glyph name="clock" size={17} weight={2.2} />
                {words.changeWhen}
              </button>
              <button type="submit" className="button button-primary mg-save" data-focus="save">
                {words.save}
              </button>
            </span>
          )}
        </div>
      )}
      {tools && previewOff != null && (
        <p id={offId} className="mg-why">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{previewOff}</span>
        </p>
      )}
      {tools && listFailed}
      {follows != null && <FollowLine count={follows} id={followId} />}
    </form>
  );
}

/** The check, a card in the conversation (sc-3942): Escape and Change it give the words back. */
export function CheckCard({
  draft,
  recheck,
  uncounted = false,
  onTicks,
  onChange,
  onLater,
  onGo,
}: {
  draft: Draft;
  recheck: SendCheck;
  /** How many are in To is not known: no number is given in place of it. */
  uncounted?: boolean;
  onTicks: (ticks: Draft['ticks']) => void;
  onChange: () => void;
  onLater: () => void;
  /** The check's own Send, when the pane answers it before the send goes. */
  onGo?: () => void;
}) {
  const { inbox, act, focus, to } = useInbox();
  const counted = followCheckOf(draft, to.book.groups);
  const check = inbox.balance === 0 ? waitsCheckOf(counted, draft.to, draft.ticks) : counted;
  const waits = inbox.balance === 0 ? waitsOf(check, draft.ticks) : null;
  const sentenceId = useId();
  const recheckId = useId();
  const { lang } = useFooterWords();
  const known = recheck.at === 'known';
  const listing = draft.seeAll === true && check.cantTell > 0;
  const waiting = draft.going === 'waiting';
  const off = waiting || !known;
  const notSent =
    draft.going === 'offline' ? MW.failOffline : draft.going === 'refused' ? MW.failRefused : null;

  function seeAll(open: boolean): void {
    act({ kind: 'draft', draft: { seeAll: open } });
    focus(open ? 'see-all' : 'see-all-open');
  }

  function retry(hadFocus: boolean): void {
    recheck.ask(draft.ticks);
    if (hadFocus) focus('check');
  }

  return (
    <>
      <div
        className="mg-check"
        role="alertdialog"
        aria-label={MW.checkName}
        aria-describedby={sentenceId}
      >
        <OnEscape
          then={() => {
            if (waiting) return;
            if (listing) return seeAll(false);
            act({ kind: 'draft', draft: { step: 'write', going: undefined } });
            focus('send');
          }}
        />
        <SmsClock hour={draft.hour} />
        <SmsShuts closed={draft.closed} closes={draft.closes} />
        <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
          {uncounted ? MW.cannotUndoUncounted : many('cannotUndo', check.count)}
        </p>
        {listing ? (
          <SeeAll check={check} onBack={() => seeAll(false)} />
        ) : (
          <CheckBody
            draft={draft}
            check={check}
            waits={waits}
            waiting={waiting}
            known={known}
            status={<SendCheckStatus id={recheckId} check={recheck} lang={lang} onRetry={retry} />}
            onTicks={onTicks}
            onSeeAll={() => seeAll(true)}
            onGo={onGo}
          />
        )}
        <div className="mg-check-acts">
          <button
            type="button"
            className="button button-primary mg-go"
            data-focus="go"
            aria-describedby={known ? undefined : recheckId}
            {...offButton(off)}
            onClick={() => (onGo == null ? act({ kind: 'press' }) : onGo())}
          >
            {uncounted ? MW.send : many('sendTo', check.count)}
          </button>
          <button
            type="button"
            className="desk-text"
            data-focus="later"
            aria-describedby={known ? undefined : recheckId}
            {...offButton(off)}
            onClick={onLater}
          >
            {MW.later}
          </button>
          <button
            type="button"
            className="desk-text"
            {...offButton(waiting)}
            onClick={() => {
              onChange();
              focus('send');
            }}
          >
            {MW.changeIt}
          </button>
        </div>
        {notSent != null && (
          <p className="desk-error" role="alert" tabIndex={-1} data-focus="not-sent">
            <Glyph name="alert" size={15} weight={2.2} />
            {notSent}
          </p>
        )}
      </div>
      <SendChecksHeld check={recheck} />
    </>
  );
}

/** With SMS and WhatsApp both ticked: how many WhatsApp tells in place of a text, under the reach line. */
function Instead({ line }: { line: string | null }) {
  return line == null ? null : <p className="mg-instead">{line}</p>;
}

/** See all {k}: everyone no ticked channel can tell, by name, each with why; the actions stay under it. */
function SeeAll({ check, onBack }: { check: Check; onBack: () => void }) {
  const headId = useId();
  const people = byName(check.untold, currentLocale());

  return (
    <div className="mg-all">
      <button type="button" className="desk-text mg-all-back" onClick={onBack}>
        <Glyph name="back" size={17} weight={2.2} />
        {MW.backToCheck}
      </button>
      <p id={headId} className="mg-cant-head" tabIndex={-1} data-focus="see-all">
        {filled(MW.cantBeTold, { count: check.cantTell })}
      </p>
      <ul className="mg-all-list" aria-labelledby={headId}>
        {people.map((one) => (
          <li key={one.name} className="mg-all-row">
            <span className="mg-all-name">{one.name}</span>
            <span>{one.why.join(' · ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CheckBody({
  draft,
  check,
  waits,
  waiting,
  known,
  status,
  onTicks,
  onSeeAll,
  onGo,
}: {
  draft: Draft;
  check: Check;
  waits: ReturnType<typeof waitsOf> | null;
  waiting: boolean;
  /** False while the channels are checked again, or that check was lost: nothing it said before shows (sc-204301, sc-204340). */
  known: boolean;
  status: ReactNode;
  onTicks: (ticks: Draft['ticks']) => void;
  onSeeAll: () => void;
  onGo?: (() => void) | undefined;
}) {
  return (
    <>
      <p className="mg-check-line">
        {[MW.goesOnPage, known ? check.told : null].filter((line) => line != null).join(' ')}
      </p>
      <div className="mg-ticks" role="group" aria-label={MW.letThemKnowBy}>
        {CHANNELS.map((channel) => (
          <TickChip
            key={channel}
            word={channelWord(channel)}
            on={draft.ticks[channel]}
            off={waiting}
            onToggle={() => onTicks({ ...draft.ticks, [channel]: !draft.ticks[channel] })}
          />
        ))}
      </div>
      {status}
      {known && <SendPills pills={check.pills} />}
      {draft.closed == null ? (
        <SmsReach line={known ? check.sms : null} />
      ) : (
        <SmsReachNamed
          line={known ? check.sms : null}
          names={known ? (check.smsNames ?? []) : []}
        />
      )}
      {known && <CheckFigures check={check} onSeeAll={onSeeAll} />}
      {known && waits != null && <WaitBlock waits={waits} off={waiting} onGo={onGo} />}
    </>
  );
}

function CheckFigures({ check, onSeeAll }: { check: Check; onSeeAll: () => void }) {
  return (
    <>
      {check.whatsApp != null && <WhatsAppReach line={check.whatsApp} />}
      <Instead line={check.instead} />
      {check.smsOff != null && <p className="mg-cant-head">{check.smsOff}</p>}
      {check.cantTell > 0 && (
        <div className="mg-cant">
          <p className="mg-cant-head">{filled(MW.cantBeTold, { count: check.cantTell })}</p>
          {check.cant.map((one) => (
            <p key={one.name}>{[one.name, ...one.why].join(' · ')}</p>
          ))}
          {check.cantTell > check.cant.length && (
            <button
              type="button"
              className="desk-text"
              data-focus="see-all-open"
              onClick={onSeeAll}
            >
              {filled(MW.seeAll, { count: check.cantTell })}
            </button>
          )}
        </div>
      )}
      {check.credits != null && <p className="mg-credits">{check.credits}</p>}
      <SmsWait line={check.wait} />
    </>
  );
}

/** Resend to those not reached (sc-3966): the message is already on their page, so only the notice goes again. */
export function ResendCard() {
  const { inbox, act, focus, tell, to } = useInbox();
  const resend = inbox.resend;
  const sentenceId = useId();
  const lineId = useId();
  const card = useRef<HTMLDivElement>(null);
  const stop = useSendingStopped('reached', RESEND_AT);
  const [asked, setAsked] = useState(false);

  useShortWindowEdge(card, resend?.edge);

  if (resend == null) return null;

  const { thread, ticks } = resend;
  const of = resend.of ?? reachedOfThread(thread, inbox);
  const check = resendOf(inbox, thread, ticks, to.book.groups, of);
  const none = check.count === 0;
  const firstTell = of === 'pageOnly';
  const waits = !none && inbox.balance === 0 && check.texts + check.whatsApps > 0;

  function back(): void {
    act({ kind: 'reached', of, thread, at: resend?.at });
    focus('resend');
  }

  return (
    <div
      ref={card}
      className="mg-check"
      role="alertdialog"
      aria-label={MW.checkName}
      aria-describedby={sentenceId}
    >
      <OnEscape then={back} />
      <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
        {none ? many('noneTellable', check.waiting) : many('cannotUndo', check.count)}
      </p>
      <p id={lineId} className="mg-check-line">
        {none ? MW.addFirst : firstTell ? MW.alreadyOnPageFirst : MW.alreadyOnPage}
      </p>
      <div className="mg-ticks" role="group" aria-labelledby={lineId}>
        {CHANNELS.map((channel) => (
          <TickChip
            key={channel}
            word={channelWord(channel)}
            on={ticks[channel]}
            onToggle={() =>
              act({
                kind: 'resend',
                resend: { ...ticks, [channel]: !ticks[channel] },
              })
            }
          />
        ))}
      </div>
      {check.inProgress > 0 && (
        <p className="mg-check-ink">{many('leftOutInProgress', check.inProgress)}</p>
      )}
      {check.held > 0 && <p className="mg-check-ink">{many('leftOutHeld', check.held)}</p>}
      {!none && check.unconfirmed > 0 && (
        <p className="mg-check-ink">{many('notConfirmedIncluded', check.unconfirmed)}</p>
      )}
      {check.still > 0 && (
        <div className="mg-cant">
          <p className="mg-cant-head">{filled(MW.stillCant, { count: check.still })}</p>
          {check.cant.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {check.still > check.cant.length && (
            <button
              type="button"
              className="desk-text"
              onClick={() =>
                tell(`${filled(MW.seeAll, { count: check.still })} has its own design.`)
              }
            >
              {filled(MW.seeAll, { count: check.still })}
            </button>
          )}
        </div>
      )}
      {waits && (
        <div className="mg-waits">
          {check.texts > 0 && <p className="mg-check-ink">{many('smsWaits', check.texts)}</p>}
          {check.whatsApps > 0 && (
            <p className="mg-check-ink">{many('whatsAppWaits', check.whatsApps)}</p>
          )}
          <WaysPast asked={asked} onAsked={() => setAsked(true)} />
        </div>
      )}
      {!none && inbox.balance > 0 && check.credits > 0 && (
        <p className="mg-credits">
          {many(check.whatsAppCredits > 0 ? 'textsAndWhatsAppUse' : 'textsUse', check.credits)}{' '}
          {filled(MW.creditsAfter, { count: inbox.balance - check.credits })}
        </p>
      )}
      <div className="mg-check-acts">
        {none ? (
          <button type="button" className="desk-text" onClick={back}>
            {MW.backToWho}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button button-primary mg-go"
              onClick={() => {
                if (stop.confirm()) {
                  act({ kind: 'reached', of, thread, at: resend?.at });
                  focus(STOPPED_FOCUS);
                  return;
                }
                const refused = offRefuses(inbox, thread);
                act({ kind: 'resent', thread, ticks });
                act({ kind: 'resend', resend: null });
                if (!refused) tell(many('queued', check.count));
                focus('heading');
              }}
            >
              {many('sendTo', check.count)}
            </button>
            <button type="button" className="desk-text" onClick={back}>
              {MW.changeIt}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function OnEscape({ then }: { then: () => void }) {
  const escape = useEffectEvent(then);

  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('.mg-to-pop, .bell-pop, .desk-ask') != null) return;

      event.preventDefault();
      escape();
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, []);

  return null;
}
