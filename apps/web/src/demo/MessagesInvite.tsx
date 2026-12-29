import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { WhatsAppInvitationPreview } from '../routes/app/events/WhatsAppInvitationPreview.tsx';
import { currentLocale } from '../i18n/index.ts';
import { offButton } from '../offButton.ts';
import { Glyph } from '../components/Glyph.tsx';
import { useLater } from '../useLater.ts';
import {
  type Category,
  type Draft,
  type Ticks,
  type Untellable,
  EVENT_NAME,
  HOSTS,
  INVITE,
  MW,
  ORGANISATION,
  PAGE_WHEN,
  byName,
  channelWord,
  filled,
  inviteCheck,
  inviteShut,
  many,
  countOf,
  refusalOf,
} from './messages.ts';
import { BellRow, MessagesBell } from './MessagesBell.tsx';
import { RemindersTickBox } from './RemindersTick.tsx';
import { ChosenChips } from './MessagesChoose.tsx';
import { useInbox } from './messagesContext.ts';
import {
  type InviteCheck,
  type InviteDraft,
  type InviteRefusal,
  IW,
  REPLY_BY,
  firstOf,
  goesBySms,
  goesByWhatsApp,
  greetingOf,
  inviteChannelsOf,
  inviteReachOf,
  inviteSmsReachOf,
  inviteSmsOf,
  inviteWorldOf,
  noteRefusal,
  noteTooLong,
  previewPeople,
  weddingAbout,
  whatsAppInvitationOf,
} from './messagesInvite.ts';
import type { OneGuest } from './messagesTo.ts';
import { chipWords, nobodyIn, sameGuests } from './messagesTo.ts';
import { CheckLoading, OnEscape, TickChip } from './MessagesCompose.tsx';
import { COUNTING_MS, countKeyOf, useCounted } from './messagesCount.ts';
import { CountHeld, CountLost } from './MessagesCountHeld.tsx';
import { SendPills, WhatsAppReach, WhereGlyph } from './MessagesParts.tsx';
import { PreviewBar } from './MessagesPreviewBar.tsx';
import { PreviewHeld } from './MessagesPreviewHeld.tsx';
import { useHeldPreview } from './messagesPreviewHeld.ts';
import { useFooterWords } from './useFooterWords.ts';
import { useToRowTight } from './toRowRoom.ts';
import { WholeWords } from './WholeWords.tsx';
import { SmsClock, SmsReach, SmsReachNamed, SmsShuts, SmsWait } from './MessagesSms.tsx';
import { withRoutes } from './cannotText.ts';
import { counterOf, firstTextLine } from './messagesSms.ts';
import './messagesSms.css';
import { FILL_MS, PreviewAs, PreviewBones } from './MessagesPreview.tsx';
import {
  INVITE_LIST_FILL_MS,
  InviteGuestListBones,
  InviteGuestListFailure,
} from '../routes/app/events/InviteGuestListFailure.tsx';
import { PW } from './messagesPreviewWords.ts';
import { ToPopover } from './MessagesTo.tsx';
import { SendCheckStatus } from '../routes/app/events/MessagesSendCheck.tsx';
import { useCheckFocusKeptInView } from '../routes/app/events/messagesPreviewFocus.ts';
import { SendChecksHeld } from './MessagesSendCheck.tsx';
import { type SendCheck, sendCheckSeedOf, useSendCheck } from './messagesSendCheck.ts';
import { WaitBlock } from './MessagesWaits.tsx';
import { StoppedAbove, StoppedSlot } from './SendingStopped.tsx';
import { STOPPED_FOCUS, useSendingStopped } from './useSendingStopped.ts';
import { demoWords } from './demoWords.ts';
import './messagesInvite.css';

const iw = demoWords(IW);

/** sc-3950's reach line and sc-3954's instead line, whenever WhatsApp is ticked (sc-45251). */
function ReachLines({ whatsApp, instead }: { whatsApp: string | null; instead: string | null }) {
  return (
    <>
      {whatsApp != null && <WhatsAppReach line={whatsApp} />}
      {instead != null && <p className="mg-instead">{instead}</p>}
    </>
  );
}
const ANSWERS = [MW.replyYes, MW.replyNo, MW.replyNotSure];

function invitationLines(guest: OneGuest): { subject: string; lines: string[] } {
  return {
    subject: filled(MW.inviteSubject, { event: EVENT_NAME, hosts: HOSTS }),
    lines: [
      filled(MW.dear, { greeting: greetingOf(guest) }),
      filled(MW.invitedOn, { event: EVENT_NAME, date: INVITE.date }),
      filled(MW.willYou, { replyBy: REPLY_BY }),
    ],
  };
}

/** An invitation on the composer (sc-3971): To and Let them know by at the head, Soirely's invitation as the first guest sees it, the check, and the note for their page at the foot. */
export function InviteCompose() {
  const { inbox, act, focus, to: event } = useInbox();
  const draft = inbox.draft;
  const [toOpen, setToOpen] = useState(draft?.openTo === true);
  const [toChoosing, setToChoosing] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const stop = useSendingStopped('invitations', 'invite');
  const chip = useRef<HTMLButtonElement>(null);
  const toRow = useRef<HTMLDivElement>(null);
  const byId = useId();
  const { viewed } = event;
  const world = inviteWorldOf(event.state);
  const counted = useCounted(draft?.to, { ...event, world }, emptied);
  const pill = draft == null ? '' : chipWords(draft.to, event.book, world, counted.onChip);
  const tight = useToRowTight(toRow, `${pill} ${draft?.step ?? ''}`);
  const later = useLater();
  const words = useFooterWords();
  const latest = useRef(draft);
  const [checking, setChecking] = useState(false);
  const [listTries, setListTries] = useState(0);
  const [listChecking, setListChecking] = useState(false);
  const recheck = useSendCheck(sendCheckSeedOf(event.state)?.plan ?? null);
  const bones = useRef<ReturnType<typeof setTimeout>>(undefined);
  const waitingForList = draft?.step === 'preview' && draft.invite?.listFails != null;

  const listFailed = draft?.invite?.listFails != null;
  const first =
    draft == null || listFailed || counted.count === 0
      ? null
      : firstOf(draft.to, event.book.groups);
  const preview = useHeldPreview(event.state, first?.id ?? null);

  useEffect(() => viewed(), [viewed]);
  useEffect(() => {
    latest.current = draft;
  });

  useEffect(() => {
    if (!waitingForList) return;
    bones.current = setTimeout(() => {
      act({ kind: 'draft', draft: { step: 'write' } });
      focus('preview');
    }, INVITE_LIST_FILL_MS);

    return () => clearTimeout(bones.current);
  }, [waitingForList]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A count that finds nobody closes an open check, as a message's does. */
  function emptied(): void {
    const now = latest.current;

    if (now?.step !== 'check') return;
    latest.current = { ...now, step: 'write' };
    setChecking(false);
    setRefused(refusalOf(now.to, event.book.groups, 0));
    act({ kind: 'draft', draft: { step: 'write' } });
    focus('refused');
  }

  if (draft?.invite == null) return null;

  const current = draft;
  const invite = draft.invite;
  const groups = event.book.groups;
  const reaches = !counted.unknown && counted.count !== 0;
  const smsReach = inviteSmsReachOf(draft.to, draft.ticks, draft.closed, groups);

  function update(next: Partial<InviteDraft>): void {
    act({ kind: 'draft', draft: { invite: { ...invite, ...next } } });
  }

  function send(): void {
    const why = refusalOf(current.to, groups, counted.count);

    if (why != null) {
      setRefused(why);
      focus('refused');
      return;
    }
    setRefused(null);
    if (noteTooLong(invite.note)) {
      update({ wrong: true, pressed: true });
      focus('body');
      return;
    }
    if (stop.press()) {
      if (current.step === 'preview') act({ kind: 'draft', draft: { step: 'write' } });
      focus(STOPPED_FOCUS);
      return;
    }
    act({
      kind: 'draft',
      draft: { step: 'check', invite: { ...invite, wrong: false, pressed: true } },
    });
    focus('check');
    if (current.step === 'check') return;

    recheck.open();
    setChecking(counted.unknown);
    if (counted.unknown) later(COUNTING_MS, checkAnswered);
  }

  /** The count was not known at Send, so the check itself finds out whether To reaches anybody. */
  function checkAnswered(): void {
    const now = latest.current;

    setChecking(false);
    if (now?.step !== 'check') return;
    counted.learn(now.to);

    const why = refusalOf(now.to, groups, countOf(now.to, groups, world));

    setRefused(why);
    if (why != null) act({ kind: 'draft', draft: { step: 'write' } });
    focus(why == null ? 'check' : 'refused');
  }

  function loadList(): void {
    if (listChecking) return;
    setListChecking(true);
    later(INVITE_LIST_FILL_MS, () => {
      setListChecking(false);
      const fails = invite.listFails ?? 0;

      if (fails > 0) {
        update({ listFails: fails - 1 });
        setListTries((tries) => tries + 1);
        return;
      }
      clearTimeout(bones.current);
      const { listFails: _failed, ...loaded } = invite;

      act({ kind: 'draft', draft: { invite: loaded } });
      focus('preview');
    });
  }

  function tick(ticks: Ticks): void {
    if (current.step !== 'check') return act({ kind: 'draft', draft: { ticks } });

    const { seeAll: _open, ...shut } = invite;

    act({ kind: 'draft', draft: { ticks, invite: shut } });
    recheck.ask(ticks);
  }

  /** An open check was for the guests To had before, so it is asked again for others. */
  function pickTo(to: Draft['to']): void {
    if (current.step !== 'check' || checking || sameGuests(current.to, to))
      return act({ kind: 'draft', draft: { to } });

    const { seeAll: _open, ...shut } = invite;
    const cleared = { ...shut, again: false };

    if (nobodyIn(to)) return act({ kind: 'draft', draft: { to, step: 'write', invite: cleared } });

    act({ kind: 'draft', draft: { to, invite: cleared } });
    recheck.ask(current.ticks, true);
  }

  function edit(): void {
    act({ kind: 'draft', draft: { step: 'write' } });
    focus('body');
  }

  function go(): void {
    if (!stop.confirm()) {
      act({ kind: 'go' });
      focus(inviteShut(current, inbox.balance, groups) ? 'check' : 'cancel');
      return;
    }
    const { seeAll: _open, ...shut } = invite;

    act({ kind: 'draft', draft: { step: 'write', invite: shut } });
    focus(STOPPED_FOCUS);
  }

  return (
    <div className="mg-in is-compose">
      <h2 className="desk-unseen">{MW.invitation}</h2>
      {draft.step === 'preview' && <BellRow />}
      {draft.step !== 'preview' && (
        <header className="mg-to-head">
          <div ref={toRow} className={tight ? 'mg-to-row is-tight' : 'mg-to-row'}>
            <span className="mg-to-label">{MW.to}</span>
            <div className="mg-to-at">
              <button
                ref={chip}
                type="button"
                className="mg-to-chip"
                aria-haspopup="dialog"
                aria-expanded={toOpen}
                data-focus="to-chip"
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
                  invite
                  onPick={(to) => {
                    pickTo(to);
                    setRefused(null);
                  }}
                  onClose={(back) => {
                    setToOpen(false);
                    if (back) focus('to-chip');
                  }}
                  choosingFirst={toChoosing}
                  counted={counted}
                />
              )}
            </div>
            <MessagesBell />
          </div>
          <ChosenChips
            to={draft.to}
            onPick={pickTo}
            onMore={() => {
              setToChoosing(true);
              setToOpen(true);
            }}
          />
          <div className="mg-by-row" role="group" aria-labelledby={byId}>
            <span id={byId} className="mg-by-label">
              {MW.letThemKnowBy}
            </span>
            <InviteTicks draft={draft} onTicks={tick} />
          </div>
          {draft.step === 'write' && reaches && (
            <ReachLines {...inviteReachOf(draft.to, invite.wa, draft.ticks, groups)} />
          )}
          {draft.step === 'write' && reaches && draft.closed != null && (
            <SmsReachNamed line={smsReach?.line ?? null} names={smsReach?.names ?? []} />
          )}
          {draft.step === 'check' && (
            <SmsReach line={recheck.at === 'known' && reaches ? (smsReach?.line ?? null) : null} />
          )}
        </header>
      )}
      {draft.step === 'preview' ? (
        <>
          <div className="mg-compose-body is-top">
            {listFailed ? (
              <InviteGuestListBones />
            ) : (
              <InvitePreview draft={draft} invite={invite} />
            )}
          </div>
          <PreviewBar onEdit={edit} onSend={send} />
        </>
      ) : (
        <>
          <div className="mg-compose-body">
            {draft.step === 'write' && (
              <CountHeld plan={event.plan} hold={counted} asking={countKeyOf(draft.to)} />
            )}
            {first != null && !counted.unknown && <Inset guest={first} waits={preview.waits} />}
            {draft.step === 'check' &&
              (checking ? (
                <CheckLoading onEscape={edit} />
              ) : (
                <InviteCard
                  draft={draft}
                  invite={invite}
                  recheck={recheck}
                  onTicks={tick}
                  onGo={go}
                />
              ))}
            {draft.step === 'write' && <StoppedSlot stop={stop} />}
            {draft.step === 'write' && inbox.cancelled && (
              <p className="mg-status" role="status">
                <Glyph name="info" size={15} weight={2.2} />
                {IW.cancelled}
              </p>
            )}
          </div>
          <StoppedAbove stop={stop} />
          <NoteBox
            invite={invite}
            held={draft.step === 'check'}
            refused={refused}
            previewOff={
              listFailed || counted.unknown || first != null ? null : (
                <span lang={words.lang}>{words.nobodyToPreview}</span>
              )
            }
            previewWaits={!listFailed && counted.unknown}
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
              ) : counted.failed ? (
                <CountLost
                  onRetry={() => {
                    counted.again();
                    focus('preview');
                  }}
                />
              ) : null
            }
            onNote={update}
            onSend={send}
            onPreview={() => {
              act({ kind: 'draft', draft: { step: 'preview' } });
              focus('preview-edit');
            }}
          />
          {first != null && !counted.unknown && draft.step === 'check' && (
            <PreviewHeld name={first.name} preview={preview} onKeyboard={() => focus('check')} />
          )}
        </>
      )}
    </div>
  );
}

/** Email and SMS, and WhatsApp once Soirely's template is approved (sc-45251). */
function InviteTicks({ draft, onTicks }: { draft: Draft; onTicks: (ticks: Ticks) => void }) {
  return (
    <div className="mg-ticks">
      {inviteChannelsOf(draft.invite?.wa).map((channel) => (
        <TickChip
          key={channel}
          word={channelWord(channel)}
          on={draft.ticks[channel]}
          onToggle={() => onTicks({ ...draft.ticks, [channel]: !draft.ticks[channel] })}
        />
      ))}
    </div>
  );
}

function Inset({ guest, waits }: { guest: OneGuest; waits: boolean }) {
  const headId = useId();
  const words = invitationLines(guest);

  useCheckFocusKeptInView(guest.id, waits);

  return (
    <section className="mgi-inset" aria-labelledby={headId} aria-busy={waits}>
      <h3 id={headId} className="mgi-inset-head">
        <span className="mgi-inset-name">{MW.invitation}</span>
        {` · ${filled(MW.previewAs, { name: guest.name })}`}
      </h3>
      <div className="mgi-inset-box">
        {waits ? (
          <p className="mg-bone-text" aria-hidden="true" />
        ) : (
          <>
            <p className="mgi-subject">{words.subject}</p>
            {words.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="mgi-answers">{ANSWERS.join(' · ')}</p>
          </>
        )}
      </div>
      <p className="mg-tell-hint">{MW.eachLanguage}</p>
    </section>
  );
}

function NoteBox({
  invite,
  held,
  refused,
  previewOff,
  previewWaits,
  listFailed,
  onNote,
  onSend,
  onPreview,
}: {
  invite: InviteDraft;
  held: boolean;
  refused: string | null;
  previewOff: ReactNode;
  previewWaits: boolean;
  listFailed: ReactNode;
  onNote: (next: Partial<InviteDraft>) => void;
  onSend: () => void;
  onPreview: () => void;
}) {
  const words = useFooterWords();
  const noteId = useId();
  const hintId = useId();
  const wrongId = useId();
  const refusedId = useId();
  const offId = useId();
  const wrong = invite.wrong ? noteRefusal(invite.note) : null;

  return (
    <form
      className={[
        'mg-composer mgi-note-box',
        held ? 'is-held' : '',
        wrong == null ? '' : 'is-wrong',
      ].join(' ')}
      onSubmit={(press) => {
        press.preventDefault();
        onSend();
      }}
    >
      <label htmlFor={noteId} className="mg-tell-label" lang={words.lang}>
        {words.noteForGuests}
        <span className="mg-optional">{words.optional}</span>
      </label>
      <textarea
        id={noteId}
        className="mgi-note"
        rows={1}
        value={invite.note}
        readOnly={held}
        aria-invalid={wrong == null ? undefined : true}
        aria-describedby={wrong == null ? hintId : `${wrongId} ${hintId}`}
        aria-keyshortcuts="Meta+Enter Control+Enter"
        data-focus="body"
        onChange={(typed) => {
          const note = typed.target.value;

          onNote({ note, wrong: invite.wrong && noteTooLong(note) });
        }}
        onBlur={() => {
          if (invite.pressed && !held) onNote({ wrong: noteTooLong(invite.note) });
        }}
        onKeyDown={(key) => {
          if (key.key !== 'Enter' || !(key.metaKey || key.ctrlKey)) return;
          key.preventDefault();
          onSend();
        }}
      />
      {wrong != null && (
        <p id={wrongId} className="mg-tell-hint is-wrong" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {wrong}
        </p>
      )}
      {refused != null && (
        <p id={refusedId} className="desk-error" role="alert" tabIndex={-1} data-focus="refused">
          <Glyph name="alert" size={15} weight={2.2} />
          {refused}
        </p>
      )}
      {held ? (
        <p id={hintId} className="mg-tell-hint">
          {invite.wa == null ? words.noteHint : MW.noteHint}
        </p>
      ) : (
        <div className="mg-tools" lang={words.lang}>
          <button
            type="button"
            className="desk-text mg-preview-tool"
            data-focus="preview"
            aria-describedby={previewOff == null ? undefined : offId}
            {...offButton(previewOff != null || previewWaits)}
            onClick={onPreview}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {words.preview}
          </button>
          <span id={hintId} className="mg-goes-page">
            <WholeWords text={invite.wa == null ? words.noteHint : MW.noteHint} />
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
        </div>
      )}
      {!held && previewOff != null && (
        <p id={offId} className="mg-why">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{previewOff}</span>
        </p>
      )}
      {!held && listFailed}
    </form>
  );
}

function CantLines({
  head,
  count,
  names,
  onSeeAll,
}: {
  head: string | null;
  count: number;
  names: InviteRefusal['cantNames'];
  onSeeAll: () => void;
}) {
  return (
    <div className="mg-cant">
      {head != null && <p className="mg-cant-head">{head}</p>}
      {names.map((one) => (
        <p key={one.name}>{[one.name, ...one.why].join(' · ')}</p>
      ))}
      {count > names.length && (
        <button type="button" className="desk-text" data-focus="see-all-cant" onClick={onSeeAll}>
          {filled(MW.seeAll, { count })}
        </button>
      )}
    </div>
  );
}

/** See all, open in the card as sc-3954's: everyone in it A to Z, each with their line; the actions stay under it. */
function InviteSeeAll({
  head,
  people,
  onBack,
}: {
  head: string;
  people: readonly Untellable[];
  onBack: () => void;
}) {
  const headId = useId();

  return (
    <div className="mg-all">
      <button type="button" className="desk-text mg-all-back" onClick={onBack}>
        <Glyph name="back" size={17} weight={2.2} />
        {MW.backToCheck}
      </button>
      <p id={headId} className="mg-cant-head" tabIndex={-1} data-focus="see-all">
        {head}
      </p>
      <ul className="mg-all-list" aria-labelledby={headId}>
        {byName(people, currentLocale()).map((one) => (
          <li key={one.name} className="mg-all-row">
            <span className="mg-all-name">{one.name}</span>
            <span>{one.why.join(' · ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Every channel ticked: who the invitation is for, whichever channels are chosen. */
const EVERY_CHANNEL: Ticks = { email: true, sms: true, whatsApp: true };

/** The invitation's check, or why it cannot go (sc-3971): a card in the stream, Escape and Change it give the note back. */
function InviteCard({
  draft,
  invite,
  recheck,
  onTicks,
  onGo,
}: {
  draft: Draft;
  invite: InviteDraft;
  recheck: SendCheck;
  onTicks: (ticks: Ticks) => void;
  onGo: () => void;
}) {
  const { inbox, act, focus, to } = useInbox();
  const known = recheck.at === 'known';
  const result = inviteCheck(
    known ? draft : { ...draft, ticks: EVERY_CHANNEL },
    inbox.balance,
    to.book.groups,
  );
  const refused = known && result.kind === 'refused' ? result : null;
  const check = result.kind === 'check' ? result : null;
  const people = known ? result.count - result.cant : result.count;
  const sentenceId = useId();
  const recheckId = useId();
  const { lang } = useFooterWords();
  const [ticked, setTicked] = useState(false);
  const [whatsAppTicked, setWhatsAppTicked] = useState(false);
  const listing =
    invite.seeAll === 'already' && check != null && check.already > 0
      ? { head: iw.many('alreadyHave', check.already), people: check.alreadyAll }
      : invite.seeAll === 'cant' && result.cant > 0
        ? { head: iw.many('cantBeReached', result.cant), people: result.cantAll }
        : null;
  const { seeAll: _open, ...shut } = invite;

  /** The refusal takes Send away, and with it the focus of whoever was waiting on it. */
  const keepFocus = useEffectEvent(() => {
    if (document.activeElement === document.body) focus('check');
  });

  useEffect(() => {
    if (refused != null) keepFocus();
  }, [refused != null]); // eslint-disable-line react-hooks/exhaustive-deps

  function back(): void {
    act({ kind: 'draft', draft: { step: 'write', shut: undefined, invite: shut } });
    focus('send');
  }

  function seeAll(open: 'already' | 'cant' | null): void {
    act({ kind: 'draft', draft: { invite: open == null ? shut : { ...invite, seeAll: open } } });
    focus(open == null ? `see-all-${invite.seeAll ?? 'already'}` : 'see-all');
  }

  function again(value: boolean): void {
    act({ kind: 'draft', draft: { invite: { ...invite, again: value } } });
    if (!known) recheck.ask(draft.ticks);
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
        <OnEscape then={listing == null ? back : () => seeAll(null)} />
        <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
          {refused != null
            ? refused.title
            : recheck.others
              ? MW.cannotUndoUncounted
              : many('cannotUndo', people)}
        </p>
        <SmsClock hour={draft.hour} />
        {refused == null && <SmsShuts closed={draft.closed} closes={draft.closes} />}
        {listing == null ? (
          <>
            {refused != null ? (
              <p
                className="mg-check-line"
                role={draft.shut === true || recheck.id > 0 ? 'alert' : undefined}
              >
                {refused.reason}
              </p>
            ) : (
              check != null &&
              !recheck.others &&
              check.already > 0 && (
                <AlreadyInvited
                  check={check}
                  again={invite.again}
                  onAgain={again}
                  onSeeAll={() => seeAll('already')}
                />
              )
            )}
            <InviteTicks draft={draft} onTicks={onTicks} />
          </>
        ) : (
          <InviteSeeAll head={listing.head} people={listing.people} onBack={() => seeAll(null)} />
        )}
        <SendCheckStatus id={recheckId} check={recheck} lang={lang} onRetry={retry} />
        {listing == null && (
          <>
            {refused != null && refused.cantNames.length > 0 && (
              <CantLines
                head={null}
                count={refused.cant}
                names={refused.cantNames}
                onSeeAll={() => seeAll('cant')}
              />
            )}
            <InviteFigures
              check={known ? check : null}
              named={draft.closed != null && refused == null}
              onSeeAll={() => seeAll('cant')}
              onGo={onGo}
              reminders={{ ticked, onTick: setTicked }}
              whatsAppReminders={{ ticked: whatsAppTicked, onTick: setWhatsAppTicked }}
            />
          </>
        )}
        <div className="mg-check-acts">
          {refused == null && (
            <button
              type="button"
              className="button button-primary mg-go"
              data-focus="go"
              aria-describedby={known ? undefined : recheckId}
              {...offButton(!known)}
              onClick={onGo}
            >
              {recheck.others ? MW.send : many('sendTo', people)}
            </button>
          )}
          <button type="button" className="desk-text" onClick={back}>
            {MW.changeIt}
          </button>
        </div>
      </div>
      <SendChecksHeld check={recheck} />
    </>
  );
}

function AlreadyInvited({
  check,
  again,
  onAgain,
  onSeeAll,
}: {
  check: InviteCheck;
  again: boolean;
  onAgain: (again: boolean) => void;
  onSeeAll: () => void;
}) {
  const alreadyId = useId();
  const choice = useId();

  return (
    <div className="mgi-already">
      <p id={alreadyId} className="mg-cant-head">
        {iw.many('alreadyHave', check.already)}
      </p>
      {check.named.map((one) => (
        <p key={one.name} className="mgi-named">
          {[one.name, ...one.why].join(' · ')}
        </p>
      ))}
      {check.already > check.named.length && (
        <button type="button" className="desk-text" data-focus="see-all-already" onClick={onSeeAll}>
          {filled(MW.seeAll, { count: check.already })}
        </button>
      )}
      {check.choose && (
        <div className="mgi-choice" role="radiogroup" aria-labelledby={alreadyId}>
          {[false, true].map((value) => (
            <label key={String(value)} className="mg-radio-row">
              <input
                type="radio"
                name={choice}
                className="desk-radio"
                checked={again === value}
                onChange={() => onAgain(value)}
              />
              <span>{value ? IW.sendAgain : IW.leaveOut}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the current check says of its channels; null while there is none, with SMS's status kept in place. */
function InviteFigures({
  check,
  named,
  onSeeAll,
  onGo,
  reminders,
  whatsAppReminders,
}: {
  check: InviteCheck | null;
  named: boolean;
  onSeeAll: () => void;
  onGo: () => void;
  reminders: { ticked: boolean; onTick: (on: boolean) => void };
  whatsAppReminders: { ticked: boolean; onTick: (on: boolean) => void };
}) {
  return (
    <>
      {check != null && <SendPills pills={check.pills} />}
      {check != null && check.cant > 0 && (
        <CantLines
          head={iw.many('cantBeReached', check.cant)}
          count={check.cant}
          names={check.cantNames}
          onSeeAll={onSeeAll}
        />
      )}
      {named && <SmsReachNamed line={check?.sms?.line ?? null} names={check?.sms?.names ?? []} />}
      {check != null && (
        <>
          <ReachLines whatsApp={check.whatsApp} instead={check.instead} />
          {check.credits != null && <p className="mg-credits">{check.credits}</p>}
          <SmsWait line={check.wait} />
          {check.waits != null && <WaitBlock waits={check.waits} onGo={onGo} />}
          {check.reminders != null && <p className="mg-credits">{check.reminders}</p>}
          {check.tick != null && <RemindersTickBox tick={check.tick} {...reminders} />}
          {check.whatsAppReminders != null && (
            <p className="mg-credits">{check.whatsAppReminders}</p>
          )}
          {check.whatsAppTick != null && (
            <RemindersTickBox tick={check.whatsAppTick} {...whatsAppReminders} />
          )}
        </>
      )}
    </>
  );
}

const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language' });

function optionWords(guest: OneGuest, wa: Category | undefined): string {
  const lang = wa == null ? 'en' : whatsAppInvitationOf(guest, false).lang;

  return filled(PW.option, { name: guest.name, language: LANGUAGE_NAMES.of(lang) ?? lang });
}

/** The invitation as one guest of the audience gets it: their page with the note, if any, and Soirely's own email and text. */
function InvitePreview({ draft, invite }: { draft: Draft; invite: InviteDraft }) {
  const { act, mesh, to } = useInbox();
  const later = useLater();
  const people = previewPeople(draft.to, to.book.groups, invite.wa).map((one) =>
    withRoutes(one, draft.closed),
  );
  const [who, setWho] = useState(invite.previewAs ?? people[0]?.id ?? '');
  const [filling, setFilling] = useState(false);
  const person = people.find((one) => one.id === who) ?? people[0];

  if (person == null) return null;

  const note = invite.note.trim();
  const words = invitationLines(person);
  const email = draft.ticks.email && person.email;
  const sms = goesBySms(person, draft.ticks, invite.wa);
  const firstText = person.invited == null;
  const text = inviteSmsOf(person, weddingAbout(), firstText);
  const shownWa = goesByWhatsApp(person, draft.ticks, invite.wa);
  const wa = whatsAppInvitationOf(person, invite.noReplyBy === true, invite.answers);

  function pick(id: string): void {
    setWho(id);
    setFilling(true);
    act({ kind: 'draft', draft: { invite: { ...invite, previewAs: id } } });
    later(FILL_MS, () => setFilling(false));
  }

  return (
    <div className="mg-preview">
      <div className="mg-preview-top">
        <h3 className="mg-preview-heading">{filled(MW.previewAs, { name: person.name })}</h3>
        <PreviewAs
          who={person.id}
          options={people.map((one) => ({ id: one.id, words: optionWords(one, invite.wa) }))}
          first={false}
          onPick={pick}
        />
      </div>
      <p className="desk-unseen" role="status">
        {filling ? filled(PW.filling, { name: person.name }) : ''}
      </p>
      {filling ? (
        <PreviewBones name={person.name} />
      ) : (
        <>
          <div className={note === '' ? 'mg-preview-cols mgi-cols-one' : 'mg-preview-cols'}>
            {note !== '' && (
              <section
                className="mg-page"
                aria-label={filled(IW.onTheirPage, { name: person.name })}
              >
                <div className={`mg-page-cover today-cover is-${mesh}`}>
                  <span className="desk-piece p1" aria-hidden="true" />
                  <span className="desk-piece p2" aria-hidden="true" />
                  <span className="desk-piece p4" aria-hidden="true" />
                  <p className="mg-page-name">{EVENT_NAME}</p>
                  <p className="mg-page-when">{PAGE_WHEN}</p>
                </div>
                <div className="mgi-page-messages">
                  <h4 className="mgi-page-head">{IW.messages}</h4>
                  <p className="mgi-page-meta">{filled(IW.noteFrom, { hosts: HOSTS })}</p>
                  <p className="mgi-page-bubble">{note}</p>
                </div>
              </section>
            )}
            {(email || sms || shownWa) && (
              <section className="mg-sends" aria-label={MW.whatSoirelySends}>
                <h3>{MW.whatSoirelySends}</h3>
                {email && (
                  <div className="mg-email">
                    <p className="mg-notice-head">
                      <WhereGlyph where="email" />
                      {filled(MW.emailFrom, { organisation: HOSTS })}
                    </p>
                    <div className="mg-notice-words">
                      <p className="mg-email-subject">{words.subject}</p>
                      {words.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                      <div className="mgi-email-answers">
                        {ANSWERS.map((answer) => (
                          <span key={answer} className="mg-email-button">
                            {answer}
                          </span>
                        ))}
                      </div>
                      <p>{IW.eachAnswer}</p>
                      <p>{IW.notForward}</p>
                      <p className="mgi-email-why">
                        {filled(IW.whySent, { organisation: ORGANISATION, event: EVENT_NAME })}
                      </p>
                      <span className="mg-email-stop">
                        {filled(MW.stopEmails, { organisation: ORGANISATION })}
                      </span>
                    </div>
                  </div>
                )}
                {sms && (
                  <div className="mg-notice">
                    <p className="mg-notice-head">
                      <WhereGlyph where="sms" />
                      {counterOf(text)}
                    </p>
                    <p className="mg-notice-bubble mgi-sms">{text.text}</p>
                    {firstText && <p className="mg-sms-first">{firstTextLine(ORGANISATION)}</p>}
                  </div>
                )}
                {shownWa && (
                  <WhatsAppInvitationPreview
                    label={MW.whatsAppTemplate}
                    lines={wa.lines}
                    lang={wa.lang === 'en' ? undefined : wa.lang}
                    button={wa.button}
                    answers={wa.answers}
                  />
                )}
              </section>
            )}
          </div>
          <ul className="mg-preview-lines">
            <li>
              {person.greetAs == null
                ? filled(MW.greetedAs, { name: person.name })
                : filled(PW.greetedAs, { greetAs: person.greetAs })}
            </li>
            <li>{filled(PW.organisationLanguage, { language: 'English' })}</li>
            {note !== '' && <li>{MW.onlyOurs}</li>}
          </ul>
        </>
      )}
    </div>
  );
}
