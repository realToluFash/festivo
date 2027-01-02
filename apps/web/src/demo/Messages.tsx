import {
  type Dispatch,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { KeptHere } from './KeptOffline.tsx';
import { ListBones } from './MessagesBones.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { type SampleEvent, CLOCKS, keepChange } from './events.ts';
import { Glyph } from '../components/Glyph.tsx';
import { ONE_PANE, useMatches } from '../phoneWidth.ts';
import { focusLost, focusWhenFree, LayersContext } from '../layers.ts';
import {
  type AnswerChange,
  type Change,
  type ConvoId,
  type GuestId,
  type Inbox,
  type MessagesState,
  type Row,
  type Tag as RowTag,
  GUESTS,
  MESSAGES_AT,
  MW,
  NOW,
  changed,
  closedOf,
  freshId,
  inDraft,
  isNew,
  flyingOf,
  flyingSince,
  outReach,
  outsIn,
  backTo,
  asideOf,
  type Draft,
  asidesOf,
  cancelledFocus,
  dayWords,
  draftOf,
  latestWaitingNew,
  filled,
  guestOf,
  answeredOf,
  isGuest,
  keepAutomatic,
  endAnswer,
  keepInbox,
  landAnswers,
  startAnswer,
  keptAutomatic,
  keptInbox,
  many,
  rowsInOrder,
  rowOf,
  sectionsOf,
  seedOf,
  setSingleKeys,
  singleKeys,
  waitingLine,
  litOf,
  cancelsAway,
  type Out,
  FOLLOW_REFUSED_FOCUS,
  RESTORED_AFTER_MS,
  lastGoesAt,
  inConversation,
  sendWaits,
  unconfirmedAt,
} from './messages.ts';
import { SETTLES_MS, UNCONFIRMED_WORDS, WAIT_SECONDS } from './messagesUnconfirmed.ts';
import { ConversationPane, type SortKey } from './MessagesThread.tsx';
import { answerSaid } from './messagesAnswer.ts';
import { demoWords } from './demoWords.ts';
import { IW } from './messagesInvite.ts';
import { isNoticeState, readerOf } from './messagesNotice.ts';
import {
  ANSWER_SENDS_MS,
  isUseAnswerState,
  opensPicker,
  draftOfUseAnswer,
} from './messagesUseAnswer.ts';
import { waitsTicksOf } from './messagesWaits.ts';
import { InboxContext, type InboxApi } from './messagesContext.ts';
import { type Group, type ToApi, countOf, useTo } from './messagesTo.ts';
import { LeadMark, WhyNot } from './MessagesParts.tsx';
import { MessagesBell } from './MessagesBell.tsx';
import { NotLoaded } from './MessagesNotLoaded.tsx';
import { AssistantAside, AssistantProvider, useAssistantShared } from './AssistantPanel.tsx';
import { DraftAside } from './DraftMessage.tsx';
import { panelStateOf, startOf } from './assistantPanel.ts';
import { draftStartOf, draftStateOf, usedChipOf } from './draftMessage.ts';
import { cancelKey, focusTarget, keyOnceGone, saidKey } from './messagesFocus.ts';
import { UntoldBanner } from './MessagesTell.tsx';
import { MESSAGES_WORD } from './messagesWords.ts';
import { resetLooked } from './changedSince.ts';
import { isBellState } from './bellFeed.ts';
import { offButton } from '../offButton.ts';
import { Tag } from '../components/SettingsParts.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { AutomaticPane } from './AutomaticMessages.tsx';
import { CreditsBanners } from './CreditsWarning.tsx';
import { CreditsWarningContext, useCreditsWarningState } from './creditsWarningState.ts';
import { cardOf, isCreditsWarningState } from './creditsWarning.ts';
import { HeldPane, HeldRow } from './MessagesHeld.tsx';
import { Switched } from './OrgSwitcher.tsx';
import { heldOf, heldOpenOf, isHeldState } from './messagesHeld.ts';
import {
  AW,
  type AutoState,
  type AutoStateName,
  NO_SWITCH,
  entryLine,
  seed as autoSeed,
} from './automaticMessages.ts';
import { sendCheckSeedOf } from './messagesSendCheck.ts';
import { TO_COMPOSER, cameFor } from './writeToThem.ts';
import './messages.css';
import './automaticMessages.css';

const iw = demoWords(IW);
const ARRIVES_MS = 1200;
const WASH_MS = 2000;
const SENDING_MS = 3000;
/** sc-134137: the demo's stand-in for Soirely's answer to Send to {count} people, and to a Cancel. */
export const ANSWER_MS = 2000;
const TOLD_MS = 900;
/** How long the demo leaves a Send again or a resend In progress before it is delivered. */
export const LANDS_MS = 4000;

/** Where each ?state= puts the focus when it opens. */
function firstFocus(state: MessagesState | null): string | null {
  if (sendCheckSeedOf(state) != null) return 'check';

  switch (state) {
    case 'channelReply':
    case 'noticeCost':
    case 'noticeWaits':
    case 'matched':
      return 'answer';
    case 'notMatched':
      return 'choose';
    case 'scheduledEdit':
    case 'scheduledPausedEdit':
    case 'followUp':
      return state === 'followUp' ? 'follow' : 'body';
    case 'editConflict':
    case 'editSent':
    case 'editCancelled':
    case 'editTooLate':
      return 'refused-save';
    case 'sendNow':
    case 'checkAll':
    case 'checkNotReplied':
    case 'checkChannels':
    case 'channelsCheck':
    case 'channelsCant':
    case 'channelsNone':
      return 'check';
    case 'channelsSeeAll':
    case 'channelsMany':
      return 'see-all';
    case 'channelsWrite':
      return 'body';
    case 'cancelAsk':
      return 'keep';
    case 'fixed':
      return 'again';
    case 'invitedReached':
    case 'sentReached':
    case 'sentPageOnly':
    case 'sentPageOnlyResent':
    case 'sentAgain':
      return 'heading';
    case 'write':
    case 'cancelled':
    case 'typedBraces':
    case 'newCancelledInFollowUp':
    case 'newCancelledInNew':
    case 'newCancelledOpened':
    case 'newCancelledAside':
    case 'cancelBesideSendOffline':
    case 'cancelBesideSendRefused':
    case 'cancelBesideScheduleOffline':
    case 'cancelBesideScheduleRefused':
    case 'cancelBesideNone':
    case 'cancelBesideCleared':
      return 'body';
    case 'previewNobody':
    case 'countNobody':
    case 'inviteCountNobody':
      return 'preview';
    case 'countPending':
    case 'countPendingNobody':
    case 'countSwitched':
    case 'countFailed':
    case 'countFailedNobody':
    case 'countFailedAgain':
    case 'countTimedOut':
    case 'countTimedOutAgain':
    case 'countNamesLost':
    case 'countNamesLostAgain':
    case 'countNamesLostNobody':
      return 'body';
    case 'check':
      return 'check';
    case 'countdown':
    case 'notCancelledOffline':
    case 'notCancelledRetry':
    case 'notCancelledNew':
    case 'notCancelledSendNow':
    case 'unconfirmedCancelled':
    case 'unconfirmedReread':
    case 'unconfirmedWent':
    case 'unconfirmedEarly':
      return 'cancel';
    case 'failed':
      return 'try';
    case 'resend':
      return 'check';
    case 'to':
      return 'to-pick';
    case 'whoNoneSend':
    case 'mealLostSend':
    case 'seatLostSend':
      return 'refused';
    case 'followRestored':
      return FOLLOW_REFUSED_FOCUS;
    case 'chooseNone':
    case 'allRefused':
    case 'chosen':
    case 'chosenMany':
      return 'to-chip';
    case 'chooseOpen':
    case 'chooseSearch':
    case 'chooseNoMatch':
    case 'chooseSeveral':
    case 'chooseFlags':
    case 'chooseNoAddresses':
    case 'chooseLoading':
    case 'chooseLong':
      return 'choose-first';
    case 'longSubject':
      return 'subject';
    case 'blankMessage':
    case 'longMessage':
      return 'body';
    case 'sendWithout':
      return 'cancel';
    case 'stopAction':
      return 'stop-item';
    case 'letAgainFailed':
      return 'let-again';
    case 'inviteWrite':
    case 'inviteWriteOne':
    case 'inviteNote':
    case 'inviteNoteLong':
    case 'inviteCountPending':
    case 'inviteCountPendingNobody':
    case 'inviteCountFailed':
    case 'inviteCountFailedNobody':
    case 'inviteCountFailedAgain':
    case 'inviteCountTimedOut':
    case 'inviteCountTimedOutAgain':
    case 'invitePreviewHeld':
      return 'body';
    case 'inviteCountSwitch':
    case 'inviteCountSwitchNobody':
    case 'inviteCountSwitchFailed':
      return 'to-chip';
    case 'editCountPending':
    case 'editCountPendingNobody':
    case 'editCountNobody':
    case 'editCountFailed':
    case 'editCountFailedNobody':
    case 'editCountFailedAgain':
    case 'editCountTimedOut':
    case 'editCountTimedOutAgain':
      return 'edit';
    case 'inviteTo':
      return 'to-pick';
    case 'inviteListFailed':
    case 'inviteListFailedAgain':
      return 'preview';
    case 'composeListFailed':
    case 'composeListFailedAgain':
    case 'composeListFailedNobody':
      return 'body';
    case 'invitePreview':
    case 'invitePreviewNote':
    case 'invitePreviewSms':
      return 'preview-edit';
    case 'inviteCheck':
    case 'inviteCheckSome':
    case 'inviteCheckAgain':
    case 'inviteCheckAll':
    case 'inviteRefused':
      return 'check';
    case 'inviteCheckSeeAll':
      return 'see-all';
    case 'inviteCountdown':
      return 'cancel';
    default:
      if (isNoticeState(state)) return state === 'readOnly' ? null : 'answer';
      if (isUseAnswerState(state))
        return opensPicker(state) || draftOfUseAnswer(state) === '' ? null : 'answer';

      return waitsTicksOf(state) == null ? null : 'check';
  }
}

/** Messages at a desk in B · Conversations: the event's sidebar, the list and the open conversation. */
export function MessagesPage({
  event: given,
  state: opened,
  now,
  auto = null,
  linked = false,
  seeded = false,
}: {
  event: SampleEvent;
  state: MessagesState | null;
  now: Date;
  /** /messages/automatic: the Automatic messages card open in the pane, at this state (sc-3974, #107681). */
  auto?: AutoStateName | null;
  /** Opened from its link in another organisation, the account moved (sc-133431). */
  linked?: boolean;
  /** Opened by a state's link, which starts from the sample; otherwise Messages opens as it was left. */
  seeded?: boolean;
}) {
  useTranslation();
  const [params] = useSearchParams();
  const [automatic, setAutomatic] = useState<AutoState>(() =>
    seeded
      ? autoSeed(cardOf(opened) ?? auto ?? (isDraftState(opened) ? 'draft' : 'live'))
      : keptAutomatic(given.status === 'draft'),
  );
  const isLive = automatic.plan.published;
  const event = withLife(given, isLive);
  const drawn = isLive && isDraftState(opened) ? null : opened;
  const state = isLive ? drawn : (opened ?? 'closedDraft');

  useEffect(() => keepAutomatic(automatic), [automatic]);

  function onAutomatic(next: AutoState): void {
    setAutomatic(next);
    if (next.plan.published !== isLive) keepChange(withLife(given, next.plan.published));
  }

  const drafting = draftStateOf(params.get('assistant'));
  /** sc-162660: any other `?assistant=` is the panel's own state, as on Guests; with none it is closed, so every top has Assistant before its bell as the product's does (#186389). */
  const panel = drafting == null ? (params.get('assistant') ?? 'closed') : null;
  const [draftStart] = useState(() =>
    drafting == null ? null : draftStartOf(drafting, usedChipOf(params.get('chip'))),
  );
  const [inbox, act] = useReducer(changed, null, () => {
    const start = drawn != null ? seedOf(drawn) : keptInbox();
    if (isBellState(state)) resetLooked();
    const asked = params.get('c') as ConvoId | null;
    const opened =
      asked != null && start.present.includes(asked)
        ? changed(start, { kind: 'open', id: asked })
        : start;
    const typed = draftStart?.composer;

    if (draftStart == null) return opened;

    return typed == null
      ? changed(opened, { kind: 'idle' })
      : changed(opened, { kind: 'compose', draft: typed });
  });

  const to = useTo(state, inbox.draft != null);

  useEffect(() => keepInbox(inbox), [inbox]);

  const shell = (
    <EventsShell
      renderAside={
        draftStart == null
          ? panel == null
            ? undefined
            : (tell, covered) => (
                <AssistantAside
                  start={startOf(panelStateOf(panel))}
                  eventId={event.id}
                  eventName={event.name}
                  areaName={MESSAGES_WORD}
                  tell={tell}
                  inert={covered}
                />
              )
          : (tell, covered) => (
              <DraftAside
                start={draftStart}
                area="messages"
                eventId={event.id}
                eventName={event.name}
                tell={tell}
                inert={covered}
                world={to.world}
                composer={{
                  draft: inbox.pane.kind === 'compose' ? inbox.draft : null,
                  open: (draft) => act({ kind: 'compose', draft }),
                  set: (draft) => act({ kind: 'draft', draft }),
                }}
              />
            )
      }
      told={state === 'untoldDismissed' ? MW.dismissed : null}
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area="messages"
          now={state === 'closedEnded' ? CLOCKS.longFinished : now}
          tell={tell}
          inert={covered}
          waiting={waitingLine(inbox)}
          reader={readerOf(state)}
        />
      )}
    >
      {(tell) => (
        <Messages
          inbox={inbox}
          act={act}
          tell={tell}
          state={state}
          linkState={drawn}
          to={to}
          mesh={event.mesh}
          eventName={event.name}
          automatic={automatic}
          onAutomatic={onAutomatic}
          auto={auto}
          linked={linked}
        />
      )}
    </EventsShell>
  );

  if (draftStart != null)
    return <AssistantProvider start={startOf(panelStateOf('empty'))}>{shell}</AssistantProvider>;

  return panel == null ? (
    shell
  ) : (
    <AssistantProvider start={startOf(panelStateOf(panel))}>{shell}</AssistantProvider>
  );
}

function inField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

function Messages({
  inbox,
  act,
  tell,
  state,
  linkState,
  to,
  mesh,
  eventName,
  automatic,
  onAutomatic,
  auto,
  linked,
}: {
  inbox: Inbox;
  act: Dispatch<Change>;
  tell: Tell;
  state: MessagesState | null;
  /** The state the address asked for: null for a draft kept from before, whose links must not start it again. */
  linkState: MessagesState | null;
  to: ToApi;
  mesh: SampleEvent['mesh'];
  eventName: string;
  automatic: AutoState;
  onAutomatic: (next: AutoState) => void;
  auto: AutoStateName | null;
  /** Now working in ‹name›. at the head of Messages until the person moves on: across both panes, or under the title when one pane shows (sc-133431). */
  linked: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const sortKey = useRef<Parameters<SortKey>[0]>(null);
  const written = cameFor(useLocation().state, TO_COMPOSER);
  const pending = useRef<string | null>(firstFocus(state) ?? (written ? 'subject' : null));
  const closed = closedOf(state);
  const whyId = useId();
  const [said, setSaid] = useState<{ words: string; lang?: string | undefined }>({ words: '' });
  const [keys, setKeys] = useState(singleKeys);
  const [keysSaid, setKeysSaid] = useState('');
  const [bellRead, setBellRead] = useState(false);
  const bellFirst = useRef(
    isBellState(state) || state === 'creditsWarningBell' || state === 'creditsWarningBellMuted',
  );
  const takeFirst = useCallback(() => {
    const first = bellFirst.current;

    bellFirst.current = false;
    return first;
  }, []);
  const { stack } = useContext(LayersContext);
  const titleId = useId();
  const groups = to.book.groups;
  const sections = useMemo(() => sectionsOf(inbox, groups), [inbox, groups]);
  const [autoOpen, setAutoOpen] = useState(auto != null);
  const navigate = useNavigate();
  const [autoAt, setAutoAt] = useState(auto);
  if (autoAt !== auto) {
    setAutoAt(auto);
    setAutoOpen(auto != null);
  }
  const [notLoaded, setNotLoaded] = useState(state === 'notLoaded');
  const credits = useCreditsWarningState(state);
  const held = heldOf(state);
  const [heldOn, setHeldOn] = useState(() => auto == null && heldOpenOf(state));
  const lit = autoOpen || heldOn ? null : litOf(inbox);
  /** sc-3994: with the assistant's panel open beside it, Messages takes its one-pane arrangement, as from 641 to 1023 px. */
  const besideAssistant = useAssistantShared()?.open === true;
  const onePane = useMatches(ONE_PANE) || besideAssistant;
  const open = autoOpen || heldOn || inbox.pane.kind !== 'idle';
  const [movedOn, setMovedOn] = useState(false);
  if (linked && open && !movedOn) setMovedOn(true);
  const linkSaid = linked && !movedOn;
  const opened = useRef('title');
  const listAt = useRef(0);

  const saying = useRef<number[]>([]);
  const say = useCallback((words: string, lang?: string) => {
    saying.current.push(
      window.setTimeout(() => setSaid({ words: '', lang }), 0),
      window.setTimeout(() => setSaid({ words, lang }), 60),
    );
  }, []);
  useEffect(() => {
    const pending = saying.current;

    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const [going, setGoing] = useState<InboxApi['going']>({});
  const landings = useRef(new Set<number>());

  function sendAnswer(answer: AnswerChange, said: string): void {
    const timer = window.setTimeout(() => {
      landings.current.delete(timer);
      endAnswer(answer.id);
      setGoing((now) => ({ ...now, [answer.id]: undefined }));
      act(answer);
      say(said);
    }, ANSWER_SENDS_MS);

    landings.current.add(timer);
    startAnswer(answer);
    setGoing((now) => ({ ...now, [answer.id]: answer }));
  }

  useEffect(() => {
    const leaving = landings.current;

    return () => {
      leaving.forEach((timer) => window.clearTimeout(timer));
      leaving.clear();
      landAnswers();
    };
  }, []);

  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const focus = useCallback((key: string) => {
    pending.current = key;
    rerender();
  }, []);

  useEffect(() => {
    const key = pending.current;

    if (key == null) return;
    pending.current = null;
    focusWhenFree(() => (root.current == null ? null : focusTarget(root.current, key)));
  });

  useLayoutEffect(() => {
    if (onePane && !open && list.current != null) list.current.scrollTop = listAt.current;
  }, [onePane, open]);

  useLayoutEffect(() => {
    if (state !== 'seatNobodyDue') return;
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'center' });
  }, [state]);

  const counting = inbox.outs.find((out) => out.stage === 'countdown' && out.holding == null);
  const heldKey = inbox.outs
    .flatMap((out) => (out.stage === 'countdown' && out.holding != null ? [out.holding] : []))
    .join(' ');
  const sending = inbox.outs.some((out) => out.stage === 'sending' && out.midSend !== true);

  /** The Cancel button goes with the countdown: focus on it moves to its own message's bubble, and any other stays (sc-147622). An invitation with no note has no bubble. */
  const leaveCancel = (out: Out) => {
    const at = inbox.outs.indexOf(out);

    if (document.activeElement?.getAttribute('data-cancels') !== cancelKey(at)) return;

    const bubble = root.current == null ? null : focusTarget(root.current, saidKey(at));

    focus(bubble == null ? 'follow' : saidKey(at));
  };

  const onTick = useEffectEvent(() => {
    inbox.outs
      .filter((out) => out.stage === 'countdown' && out.holding == null && out.left <= 1)
      .forEach(leaveCancel);
    act({ kind: 'tick' });
  });

  useEffect(() => {
    if (counting == null) return;

    const timer = window.setInterval(() => onTick(), 1000);

    return () => window.clearInterval(timer);
  }, [counting]);

  const answers = useRef(new Map<number, number>());
  const deferred = useRef(new Set<number>());

  const onCancelled = useEffectEvent((holding: number) => {
    if (inbox.draft?.going === 'waiting') {
      deferred.current.add(holding);
      return;
    }
    answers.current.delete(holding);
    const at = inbox.outs.findIndex((out) => out.stage === 'countdown' && out.holding === holding);

    if (at < 0) return;

    const next = cancelledFocus(inbox, at);
    const away = cancelsAway(inbox, at);

    act({ kind: 'cancel', at });
    if (away) say(MW.cancelledSaid);
    else focus(next);
  });

  /** ux #172989: these states open as the Cancel is answered, so it is said once, and focus stays in the box. */
  const answeredAway = state === 'newCancelledInFollowUp' || state === 'newCancelledInNew';

  useEffect(() => {
    if (answeredAway) say(MW.cancelledSaid);
  }, [answeredAway, say]);

  const onWaitedOut = useEffectEvent((holding: number) => {
    const out = inbox.outs.find((one) => one.holding === holding);

    answers.current.delete(holding);
    if (out != null && out.left <= WAIT_SECONDS) leaveCancel(out);
    act({ kind: 'waitedOut', holding });
  });

  const neverAnswered = useEffectEvent((holding: number) =>
    inbox.outs.some((one) => one.holding === holding && one.settles != null),
  );

  useEffect(() => {
    const waiting = answers.current;

    for (const holding of heldKey === '' ? [] : heldKey.split(' ').map(Number))
      if (!waiting.has(holding))
        waiting.set(
          holding,
          neverAnswered(holding)
            ? window.setTimeout(() => onWaitedOut(holding), WAIT_SECONDS * 1000)
            : window.setTimeout(() => onCancelled(holding), ANSWER_MS),
        );
  }, [heldKey]);

  const unconfirmed = inbox.outs[unconfirmedAt(inbox)];
  const settles = unconfirmed?.settles;
  const unconfirmedHere = unconfirmed != null && inConversation(inbox, unconfirmed.thread);
  const wordsBack = useRef<{ keep: string | null } | null>(null);
  const settleDue = useRef(false);

  const sayUnconfirmed = useEffectEvent(() => {
    if (unconfirmed?.unconfirmedSaid === true) return;
    act({ kind: 'unconfirmedSaid' });
    say(UNCONFIRMED_WORDS[settles?.language ?? 'en']);
  });

  useEffect(() => {
    if (unconfirmedHere) sayUnconfirmed();
  }, [unconfirmedHere]);

  const onSettled = useEffectEvent(() => {
    settleDue.current = sendWaits(inbox);
    if (settleDue.current) return;

    const cancelled = settles?.by === 'cancelled';
    const keep = keyOnceGone(document.activeElement, unconfirmedAt(inbox));

    say(cancelled && !unconfirmedHere ? MW.cancelledSaid : '');
    act({ kind: 'settled' });
    wordsBack.current = cancelled && unconfirmedHere ? { keep } : null;
  });

  useEffect(() => {
    const back = wordsBack.current;

    if (back == null || unconfirmed != null) return;
    wordsBack.current = null;
    if (back.keep != null || focusLost()) focus(back.keep ?? 'body');
  }, [unconfirmed, focus]);

  const settling = settles != null && settles.by !== 'never';

  useEffect(() => {
    if (!settling) return;

    const timer = window.setTimeout(() => onSettled(), SETTLES_MS);

    return () => window.clearTimeout(timer);
  }, [settling]);

  useEffect(() => {
    const waiting = answers.current;

    return () => {
      waiting.forEach((timer) => window.clearTimeout(timer));
      waiting.clear();
    };
  }, []);

  const [drawn] = useState(() => (state == null ? [] : flyingOf(inbox)));
  const flying = JSON.stringify(flyingSince(inbox, drawn));

  useEffect(() => {
    const again = JSON.parse(flying) as ReturnType<typeof flyingOf>;

    if (again.length === 0) return;

    const timer = window.setTimeout(
      () => again.forEach((one) => act({ kind: 'landed', ...one })),
      LANDS_MS,
    );

    return () => window.clearTimeout(timer);
  }, [flying, act]);

  const waiting = inbox.draft?.going === 'waiting';
  const back = inbox.followRefused != null && inbox.parkingBack === true;

  const onBack = useEffectEvent(() => {
    const held = document.activeElement?.getAttribute('data-focus');

    act({ kind: 'followRestored' });
    if (held === FOLLOW_REFUSED_FOCUS) focus('body');
    else if (held === 'row:parking') focus('row:parking');
  });

  useEffect(() => {
    if (!back) return;
    const timer = window.setTimeout(onBack, RESTORED_AFTER_MS);

    return () => window.clearTimeout(timer);
  }, [back]);

  const reachesNobody = (draft: Draft) =>
    draft.invite == null && draft.follows == null && countOf(draft.to, groups, to.world) === 0;

  const answered = useEffectEvent(() => {
    const here = inDraft(inbox);
    const draft = inbox.draft;

    if (draft != null && reachesNobody(draft)) {
      act({
        kind: 'draft',
        draft: { step: 'write', going: undefined, foundNobody: draft.to },
      });
      if (here) focus('refused');
      return;
    }

    const refused = lastGoesAt(inbox, 'check');

    act({ kind: 'go' });
    if (refused) focus(FOLLOW_REFUSED_FOCUS);
    else if (here) focus('cancel');
  });

  useEffect(() => {
    if (waiting) return;

    for (const holding of deferred.current) {
      deferred.current.delete(holding);
      answers.current.set(
        holding,
        window.setTimeout(() => onCancelled(holding), 0),
      );
    }
    if (!settleDue.current) return;

    const timer = window.setTimeout(() => onSettled(), 0);

    return () => window.clearTimeout(timer);
  }, [waiting]);

  useEffect(() => {
    if (!waiting) return;

    const timer = window.setTimeout(answered, ANSWER_MS);

    return () => window.clearTimeout(timer);
  }, [waiting]);

  const asidesWaiting = asidesOf(inbox)
    .filter((aside) => aside.going === 'waiting')
    .map((aside) => aside.thread)
    .join(' ');
  const asideAnswers = useRef(new Map<ConvoId, number>());

  const onAsideAnswered = useEffectEvent((thread: ConvoId) => {
    const aside = asidesOf(inbox).find((one) => one.thread === thread);

    act({ kind: 'asideAnswered', thread, nobody: aside != null && reachesNobody(aside) });
  });

  useEffect(() => {
    const timers = asideAnswers.current;
    const now = new Set(asidesWaiting === '' ? [] : (asidesWaiting.split(' ') as ConvoId[]));

    for (const [thread, timer] of timers)
      if (!now.has(thread)) {
        window.clearTimeout(timer);
        timers.delete(thread);
      }
    for (const thread of now)
      if (!timers.has(thread))
        timers.set(
          thread,
          window.setTimeout(() => {
            timers.delete(thread);
            onAsideAnswered(thread);
          }, ANSWER_MS),
        );
  }, [asidesWaiting]);

  useEffect(() => {
    const timers = asideAnswers.current;

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const retrying = inbox.outs.find((out) => out.notSent?.waiting === true)?.notSent;

  const onRetried = useEffectEvent(() => {
    if (retrying == null) return;

    act({ kind: 'answeredAgain' });
    if (retrying.again != null) {
      focus('try');
      return;
    }
    if (retrying.at == null) {
      focus('cancel');
      return;
    }
    focus('body');
    say(filled(MW.scheduledSaid, { date: dayWords(retrying.at.day), time: retrying.at.time }));
  });

  useEffect(() => {
    if (retrying == null) return;

    const timer = window.setTimeout(() => onRetried(), ANSWER_MS);

    return () => window.clearTimeout(timer);
  }, [retrying]);

  useEffect(() => {
    if (!sending) return;

    const timer = window.setTimeout(
      () => act({ kind: 'stage', from: 'sending', to: 'sent' }),
      SENDING_MS,
    );

    return () => window.clearTimeout(timer);
  }, [sending, act]);

  const arriving = state === 'replyArrived' && !inbox.present.includes('lucia');

  useEffect(() => {
    if (!arriving) return;

    const timer = window.setTimeout(() => {
      act({ kind: 'arrive', id: 'lucia' });
      tell(filled(MW.arrived, { name: GUESTS.lucia.name }));
    }, ARRIVES_MS);

    return () => window.clearTimeout(timer);
  }, [arriving, act, tell]);

  const writesAgain =
    state === 'answeredWritesAgain' && inbox.wroteAgain?.ines == null && answeredOf(inbox, 'ines');

  useEffect(() => {
    if (!writesAgain) return;

    const timer = window.setTimeout(() => {
      act({ kind: 'arrive', id: 'ines' });
      tell(filled(MW.arrived, { name: GUESTS.ines.name }));
    }, ARRIVES_MS);

    return () => window.clearTimeout(timer);
  }, [writesAgain, act, tell]);

  useEffect(() => {
    if (inbox.fresh == null) return;

    const timer = window.setTimeout(() => act({ kind: 'settle' }), WASH_MS);

    return () => window.clearTimeout(timer);
  }, [inbox.fresh, act]);

  const sendingAnswer = Object.entries(inbox.answers).find(([, answers]) =>
    answers.some((answer) => answer.stage === 'sending'),
  )?.[0];

  const onTold = useEffectEvent((id: GuestId) => {
    const answer = inbox.answers[id]?.find((one) => one.stage === 'sending');
    const guest = guestOf(inbox, id);

    act({ kind: 'told', id });
    if (answer != null) say(answerSaid({ ...answer, stage: 'told' }, guest.name, guest.toldBy));
  });

  useEffect(() => {
    if (sendingAnswer == null || !isGuest(sendingAnswer as ConvoId)) return;

    const timer = window.setTimeout(() => onTold(sendingAnswer as GuestId), TOLD_MS);

    return () => window.clearTimeout(timer);
  }, [sendingAnswer]);

  function leaveCard(id: ConvoId | null): void {
    setHeldOn(false);
    if (!autoOpen) return;
    setAutoOpen(false);
    if (auto == null) return;
    if (id == null) navigate(isHeldState(state) ? `${MESSAGES_AT}?state=${state}` : MESSAGES_AT);
    else if (isDraftState(state)) navigate(`${MESSAGES_AT}?c=${id}`);
    else navigate(state == null ? MESSAGES_AT : `${MESSAGES_AT}?state=${state}&c=${id}`);
  }

  /** What ‹ Messages comes back to: the list where it was, focus on what was opened (WCAG 2.2 SC 2.4.3). */
  function remember(key: string): void {
    opened.current = key;
    if (!open) listAt.current = list.current?.scrollTop ?? 0;
  }

  function backToList(): void {
    if (autoOpen || heldOn) leaveCard(null);
    else act({ kind: 'idle' });
    focus(opened.current);
  }

  function openRow(id: ConvoId, toHeading: boolean): void {
    remember(`row:${id}`);
    leaveCard(id);
    const drafting = isNew(id) && outsIn(inbox, id).length === 0 && asideOf(inbox, id) == null;

    if (drafting) {
      if (inbox.draft != null) act({ kind: 'compose', draft: inbox.draft });
    } else act({ kind: 'open', id });
    if (toHeading) focus(drafting ? 'subject' : (backTo(inbox, id) ?? 'heading'));
  }

  function markDone(id: ConvoId): void {
    const needs: ConvoId[] = sections.needs.map((row) => row.id).filter((one) => isGuest(one));
    const at = needs.indexOf(id);
    const rest = needs.filter((one) => one !== id);
    const next = rest[at] ?? rest[at - 1] ?? null;

    act({ kind: 'done', id, at: NOW });
    say(MW.doneSaid);
    focus(next == null ? 'title' : `row:${next}`);
  }

  function startNew(): void {
    if (closed != null || !to.manage) return;
    remember('new');
    leaveCard(null);
    if (inbox.pane.kind === 'compose') {
      focus('subject');
      return;
    }
    const waiting = latestWaitingNew(inbox);

    if (waiting != null) {
      act({ kind: 'open', id: waiting });
      focus('body');
      return;
    }
    act({
      kind: 'compose',
      draft: draftOf({ kind: 'all' }, 'write', false, freshId(inbox)),
    });
    focus('subject');
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (stack.length > 0 || event.defaultPrevented) return;

    const command = event.metaKey || event.ctrlKey;

    if (command && event.key.toLowerCase() === 'z') {
      if (counting != null) {
        event.preventDefault();
        act({ kind: 'hold' });
      }
      return;
    }
    if (command || event.altKey || !keys || inField(event.target)) return;
    if (document.querySelector('.mg-pop') != null) return;

    const key = event.key.toLowerCase();
    const inList = list.current?.contains(document.activeElement) === true;
    const inMessages = root.current?.contains(document.activeElement) === true;

    if ((key === 'j' || key === 'k') && inList) {
      event.preventDefault();
      const rows = rowsInOrder(sections);
      const here = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(
        '[data-row]',
      )?.dataset.row;
      const at = rows.findIndex((row) => row.id === here);
      const next = at < 0 ? rows[0] : rows[key === 'j' ? at + 1 : at - 1];

      if (next == null) return;
      if (!onePane) openRow(next.id, false);
      focus(`row:${next.id}`);
    } else if (key === 'e' && to.manage && (inList || inMessages) && lit != null) {
      const many = !isGuest(lit) && lit !== 'unknown';

      if (
        many &&
        (inbox.pane.kind !== 'convo' ||
          (!inbox.done.includes(lit) && rowOf(inbox, lit, groups).tag?.kind !== 'waiting'))
      )
        return;
      if (answeredOf(inbox, lit)) return;
      event.preventDefault();
      if (sortKey.current?.(lit) === true) return;
      if (inbox.done.includes(lit)) act({ kind: 'waiting', id: lit });
      else markDone(lit);
    } else if (
      key === 'r' &&
      !autoOpen &&
      closed == null &&
      to.manage &&
      inbox.pane.kind === 'convo' &&
      isGuest(inbox.pane.id)
    ) {
      event.preventDefault();
      focus('answer');
    } else if (key === 'c') {
      event.preventDefault();
      startNew();
    }
  });

  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);

    document.addEventListener('keydown', listen);

    return () => document.removeEventListener('keydown', listen);
  }, []);

  function turn(on: boolean): void {
    setSingleKeys(on);
    setKeys(on);
    setKeysSaid(on ? '' : MW.keysOff);
    focus(on ? 'keys-off' : 'keys-on');
  }

  const api: InboxApi = {
    inbox,
    act,
    going,
    sendAnswer,
    tell,
    say,
    focus,
    mesh,
    eventName,
    keys,
    whyOff: closed == null ? undefined : whyId,
    bell: {
      read: bellRead,
      markRead: () => setBellRead(true),
      takeFirst,
      state: isBellState(state)
        ? state
        : state === 'creditsWarningBellMuted'
          ? 'bellMuted'
          : 'bell',
    },
    to,
    onePane,
    remember,
  };
  /** Who it reached keeps its own way back to its message, as at a desk. */
  const oneTop = onePane && open && (autoOpen || heldOn || inbox.pane.kind !== 'reached');
  const empty = inbox.present.length === 0 && sections.top.length === 0;

  const panes = (
    <div
      ref={root}
      className={['mg', onePane && 'is-one', onePane && open && 'is-open']
        .filter(Boolean)
        .join(' ')}
    >
      <section className="mg-list" aria-labelledby={titleId}>
        <KeptHere />
        <div className="mg-list-top">
          <h1 id={titleId} className="mg-title" tabIndex={-1} data-focus="title">
            {MESSAGES_WORD}
          </h1>
          {to.manage && (
            <button
              type="button"
              className="mg-new"
              aria-keyshortcuts={keys && closed == null ? 'C' : undefined}
              aria-describedby={closed == null ? undefined : whyId}
              onClick={startNew}
              data-focus="new"
              {...offButton(closed != null)}
            >
              <Glyph name="plus" size={18} weight={2.4} />
              {MW.new}
            </button>
          )}
          {onePane && !open && <MessagesBell top />}
        </div>
        {closed != null && <WhyNot id={whyId} words={closed} />}
        {linkSaid && onePane && <Switched />}
        <div ref={list} className="mg-list-body">
          <AutomaticRow
            line={automatic.notLoaded === true ? null : entryLine(automatic)}
            href={automaticAt(linkState)}
            on={autoOpen}
            mesh={mesh}
            onOpen={() => {
              remember('row:automatic');
              setHeldOn(false);
              setAutoOpen(true);
              focus('automatic');
              if (auto == null) navigate(automaticAt(linkState));
            }}
          />
          {held.length > 0 && (
            <HeldRow
              list={held}
              on={heldOn}
              mesh={mesh}
              onOpen={() => {
                remember('row:held');
                leaveCard(null);
                setHeldOn(true);
                focus('heading');
              }}
            />
          )}
          {inbox.loading ? (
            <ListBones words={MW.loading} />
          ) : notLoaded ? (
            <NotLoaded
              focus="list-again"
              onAgain={() => {
                setNotLoaded(false);
                focus('title');
              }}
            />
          ) : empty ? (
            <div className="mg-empty">
              <h2>{MW.noneYet}</h2>
              <p>{MW.noneLine}</p>
            </div>
          ) : (
            <>
              {inbox.untold.length > 0 && to.manage && <UntoldBanner />}
              {sections.top.length > 0 && <Rows rows={sections.top} lit={lit} onOpen={openRow} />}
              <Section name={MW.needsYou} rows={sections.needs} lit={lit} onOpen={openRow} />
              <Section name={MW.scheduled} rows={sections.scheduled} lit={lit} onOpen={openRow} />
              <Section
                name={MW.done}
                rows={sections.done}
                lit={lit}
                onOpen={openRow}
                counted={false}
              />
            </>
          )}
        </div>
        <div className="mg-keys">
          {keys ? (
            <>
              <p className="mg-keys-list" aria-hidden="true">
                <span>
                  <kbd>J</kbd>
                  <kbd>K</kbd>
                  {MW.move}
                </span>
                {to.manage && (
                  <>
                    <span>
                      <kbd>E</kbd>
                      {MW.markAsDone}
                    </span>
                    <span>
                      <kbd>R</kbd>
                      {MW.reply}
                    </span>
                    <span>
                      <kbd>C</kbd>
                      {MW.new}
                    </span>
                  </>
                )}
              </p>
              <button
                type="button"
                className="desk-text mg-keys-turn"
                aria-label={MW.turnOffName}
                data-focus="keys-off"
                onClick={() => turn(false)}
              >
                {MW.turnOff}
              </button>
            </>
          ) : (
            <>
              <p className="mg-keys-list">{MW.keysOff}</p>
              <button
                type="button"
                className="desk-text mg-keys-turn"
                aria-label={MW.turnOnName}
                data-focus="keys-on"
                onClick={() => turn(true)}
              >
                {MW.turnOn}
              </button>
            </>
          )}
          <p className="desk-unseen" role="status">
            {keysSaid}
          </p>
        </div>
      </section>
      {oneTop && (
        <div className="mg-one-top">
          <button type="button" className="desk-back" data-focus="back" onClick={backToList}>
            <Glyph name="back" size={17} weight={2.4} />
            {MESSAGES_WORD}
          </button>
          <MessagesBell top />
        </div>
      )}
      {autoOpen ? (
        <section className="mg-pane">
          <AutomaticPane
            s={automatic}
            onChange={onAutomatic}
            manage={to.manage}
            whyOff={to.manage ? null : NO_SWITCH}
          />
        </section>
      ) : heldOn ? (
        <section className="mg-pane">
          <HeldPane list={held} state={state} />
        </section>
      ) : (
        <ConversationPane
          state={state}
          onDone={markDone}
          onSortKey={(fails) => {
            sortKey.current = fails;
          }}
        />
      )}
      <p className="desk-unseen" role="status" lang={said.lang}>
        {said.words}
      </p>
      <p className="desk-unseen" role="status">
        {sendingSaid(inbox, groups)}
      </p>
    </div>
  );

  const page =
    credits == null ? (
      panes
    ) : (
      <div className="cwn-page">
        <CreditsBanners />
        {panes}
      </div>
    );

  return (
    <InboxContext value={api}>
      <CreditsWarningContext value={credits}>
        {linked ? (
          <div className="mg-linked">
            {linkSaid && !onePane && (
              <div className="mg-linked-said">
                <Switched />
              </div>
            )}
            {page}
          </div>
        ) : (
          page
        )}
      </CreditsWarningContext>
    </InboxContext>
  );
}

/** What the ten seconds and the send say, once each (WCAG 2.2 SC 4.1.3): 10, 5, then queued, then the result. */
function sendingSaid(inbox: Inbox, groups: readonly Group[]): string {
  const out = inbox.outs.find((one) => one.stage === 'countdown') ?? inbox.outs.at(-1);

  if (out == null) return '';

  const reach = outReach(out, groups);

  switch (out.stage) {
    case 'countdown':
      return filled(MW.sendingIn, { count: out.left > 5 ? 10 : 5 });
    case 'sending':
      return out.invite == null ? many('queued', reach.count) : iw.many('queued', reach.count);
    case 'sent':
      return filled(MW.reached, { count: reach.reached, total: reach.count });
    default:
      return '';
  }
}

/** The way in to Automatic messages (sc-3974, #107681): pinned above every conversation, and there with none, or with the list failed. Not a conversation: no time, and J and K skip it. */
/** The card's own state for a Messages state it stands in, so the card's URL reloads to what was on screen. */
const CARD_FOR: Partial<Record<MessagesState, AutoStateName>> = {
  closedDraft: 'draft',
  closedDraftAnswer: 'draft',
  noManage: 'viewOnly',
};

/** The event as its card has it: a draft until Make live. */
function withLife(event: SampleEvent, live: boolean): SampleEvent {
  if (!live) return { ...event, status: 'draft' };

  return event.status === 'draft' ? { ...event, status: 'live' } : event;
}

const isDraftState = (state: MessagesState | null): boolean =>
  state != null && CARD_FOR[state] === 'draft';

function automaticAt(state: MessagesState | null): string {
  if (isHeldState(state) || isCreditsWarningState(state))
    return `${MESSAGES_AT}/automatic?state=${state}`;
  const card = state == null ? undefined : CARD_FOR[state];

  return card == null ? `${MESSAGES_AT}/automatic` : `${MESSAGES_AT}/automatic?state=${card}`;
}

function AutomaticRow({
  line,
  href,
  on,
  mesh,
  onOpen,
}: {
  line: string | null;
  href: string;
  on: boolean;
  mesh: SampleEvent['mesh'];
  onOpen: () => void;
}) {
  return (
    <ul className="mg-rows">
      <li>
        <a
          href={href}
          className={['mg-row', on && 'is-on'].filter(Boolean).join(' ')}
          aria-label={line == null ? AW.heading : `${AW.heading}, ${line}`}
          aria-current={on ? 'true' : undefined}
          data-focus="row:automatic"
          data-auto-row=""
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onOpen();
          }}
        >
          <span className={`mg-group today-cover is-${mesh} is-40`} aria-hidden="true">
            <Glyph name="clock" size={20} weight={2.1} />
          </span>
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className="desk-row-name">{AW.heading}</span>
            </span>
            {line != null && <span className="desk-row-line">{line}</span>}
          </span>
        </a>
      </li>
    </ul>
  );
}

function Section({
  name,
  rows,
  lit,
  onOpen,
  counted = true,
}: {
  name: string;
  rows: readonly Row[];
  lit: ConvoId | null;
  onOpen: (id: ConvoId, toHeading: boolean) => void;
  counted?: boolean;
}) {
  if (rows.length === 0) return null;

  return (
    <div className="mg-section">
      <h2 className="mg-section-head">
        {name}
        {counted && <span className="mg-section-count"> · {rows.length}</span>}
      </h2>
      <Rows rows={rows} lit={lit} onOpen={onOpen} />
    </div>
  );
}

function RowTagMark({ tag }: { tag: RowTag }) {
  return tag.kind !== 'notyet' ? (
    <Tag kind={tag.kind} word={tag.word} />
  ) : (
    <span className="desk-tag mg-tag">
      <span className="mg-tag-ring" aria-hidden="true" />
      {tag.word}
    </span>
  );
}

function Rows({
  rows,
  lit,
  onOpen,
}: {
  rows: readonly Row[];
  lit: ConvoId | null;
  onOpen: (id: ConvoId, toHeading: boolean) => void;
}) {
  return (
    <ul className="mg-rows">
      {rows.map((row) => {
        const on = row.id === lit;
        const name = [row.title, row.line, row.when, row.tag?.word]
          .filter((part) => part != null && part !== '')
          .join(', ');

        return (
          <li key={row.id}>
            <a
              href={`${MESSAGES_AT}?c=${row.id}`}
              className={['mg-row', on && 'is-on', row.fresh && 'is-fresh']
                .filter(Boolean)
                .join(' ')}
              aria-label={name}
              aria-current={on ? 'true' : undefined}
              data-row={row.id}
              data-focus={`row:${row.id}`}
              onClick={(event) => {
                event.preventDefault();
                onOpen(row.id, true);
              }}
            >
              <LeadMark lead={row.lead} />
              <span className="desk-row-words">
                <span className="desk-row-title">
                  <span className="desk-row-name">{row.title}</span>
                  {row.tag != null && <RowTagMark tag={row.tag} />}
                </span>
                <span className="desk-row-line">{row.line}</span>
              </span>
              {row.when !== '' && <span className="mg-when">{row.when}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
