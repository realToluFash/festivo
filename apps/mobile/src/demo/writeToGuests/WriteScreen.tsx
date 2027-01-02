import type { MessageToken } from '@soirely/domain';
import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { fieldOfWire, fieldWire, inserted } from '../../kit/messageField.ts';
import { laterFirst } from '../../kit/scheduledMessages.ts';
import { useSideListWidth } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { AutomaticLayers, AutomaticPane } from '../automaticMessages/AutomaticPane.tsx';
import { countOf } from '../automaticMessages/automaticPaid.ts';
import { isOnItsWay } from '../automaticMessages/automaticReceipt.ts';
import { AutomaticWords, useWords } from '../automaticMessages/AutomaticSpeech.tsx';
import { AutomaticSummary } from '../automaticMessages/AutomaticSummary.tsx';
import { useAutomaticPage } from '../automaticMessages/useAutomaticPage.ts';
import { WhoReached } from '../automaticMessages/AutomaticWho.tsx';
import { whoPageOf } from '../automaticMessages/automaticWho.ts';
import { useWhoFoot } from '../automaticMessages/AutomaticWhoFoot.tsx';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import {
  TOLD,
  type Told,
  VIEWER_LOOKING,
  shownSample,
} from '../overviewStages/overviewStagesSample.ts';
import { stacks } from '../overviewStages/overviewStagesFit.ts';
import { Behind } from '../Behind.tsx';
import { CheckSheet } from './WriteCheck.tsx';
import { Composer } from './WriteComposer.tsx';
import { tokenNames } from './WriteField.tsx';
import { EventLine } from './WriteEvent.tsx';
import { FollowPreview } from './WriteFollowUp.tsx';
import { type Area, WriteFrame, useFoot, useFrameBar, useGutter } from './WriteFrame.tsx';
import { GuestsTab } from './WriteGuestsTab.tsx';
import { InsertMenu } from './WriteInsert.tsx';
import { LayerBody, Over, type Spot, useSpot } from './WriteLayer.tsx';
import { type ListActs, MessagesList, StartCard } from './WriteList.tsx';
import { MessagePage } from './WriteMessage.tsx';
import { PreviewAs } from './WritePreview.tsx';
import { CancelQuestion, LeaveQuestion } from './WriteQuestion.tsx';
import { WaitingPage } from './WriteQueue.tsx';
import { SpeechProvider, useSpeech } from './WriteSpeech.tsx';
import { TalkPage, talkName } from './WriteTalk.tsx';
import { BackInTheBox } from './WriteToast.tsx';
import { ToPicker } from './WriteTo.tsx';
import { WhenSheet } from './WriteWhen.tsx';
import { automaticOf } from './writeAutomatic.ts';
import {
  type Act,
  type Flow,
  type Guests,
  type Message,
  type Sheet,
  goesBack,
  looksOwed,
  maySend,
  openRow,
  reduce,
  sendOwed,
  threadOf,
  unsaved,
} from './writeFlow.ts';
import { laterDate, laterTime, titleOr } from './writeLines.ts';
import { reportOf } from './writeReport.ts';
import type { EventFacts } from './writeSample.ts';
import { foundSaid } from './scheduleAttempt.ts';
import { moveFocus } from './moveFocus.ts';
import { NoAccess } from './WriteNoAccess.tsx';
import { type Retry, useTriesAgain } from './useTriesAgain.ts';
import { type Start, type StateKey, STARTS } from './writeStates.ts';
import { type Waiting, isOnItsWay as answerIsOnItsWay, waitingIn } from './talks.ts';
import type { Language, Speech } from './writeWords.ts';

const SECOND = 1000;
/** How long the demo waits for a reply that does not come: time to close When it goes and look. */
export const REPLY_MS = 8000;
export const CHECK_MS = 2000;
/** How long an answer to a guest is on its way. */
export const ANSWER_MS = 2000;
/** How long the demo’s list takes to be read. */
export const LOAD_MS = { slow: 4000, again: 1500 } as const;
/** Past the end of any message: Insert goes last until the caret has been put somewhere. */
const AT_THE_END = Number.MAX_SAFE_INTEGER;
const OPENS_THE_BOX: readonly Act['do'][] = ['new', 'openDraft', 'cancel', 'change'];

const TITLE = 28;

/** An upright iPad's list is narrow, so its larger words stop short of the page's title. */
const NARROW = 0.72;

/** One event's own guests in the box, in place of the sample's: what is written goes back to whoever opened it. Back leaves for the page it was opened from, and Guests for the event's list. */
export interface About {
  told: Told;
  /** Its guests, once they have been read again with a message open. */
  counted: Guests | null;
  retry: Retry;
  facts: EventFacts;
  ways: Readonly<Record<string, () => void>>;
  leave: () => void;
  /** Opened as the event's Messages, whose way back is out of the event. */
  root?: boolean;
  toGuests: () => void;
  onFlow: (flow: Flow) => void;
}

export function WriteScreen({ state, language }: { state: StateKey; language: Language }) {
  return <WriteShell begin={STARTS[state]} language={language} about={null} />;
}

export function WriteShell({
  begin,
  language,
  about,
}: {
  begin: () => Start;
  language: Language;
  about: About | null;
}) {
  const { fontScale } = useWindowDimensions();
  const [start] = useState(begin);
  const page = (
    <TitleCap.Provider value={titleSize(TITLE, fontScale)}>
      <AutomaticWords language={language}>
        <Page start={start} about={about} />
      </AutomaticWords>
    </TitleCap.Provider>
  );

  return (
    <SpeechProvider language={language} event={about?.facts ?? start.event}>
      {!start.sends ? (
        <EventsShell uplifted looking={VIEWER_LOOKING}>
          {page}
        </EventsShell>
      ) : (
        <EventsShell uplifted>{page}</EventsShell>
      )}
    </SpeechProvider>
  );
}

function Page({ start, about }: { start: Start; about: About | null }) {
  const speech = useSpeech();
  const { t, event } = speech;
  const { layout, tell } = useShell();
  const [flow, act] = useReducer(reduce, start.flow);
  const [area, setArea] = useState<Area>(start.area);
  const [toldOf, setToldOf] = useState(0);
  const [opensAt] = useState(() =>
    start.flow.sheet === 'when' ? start.goesAt : laterFirst(event.endsAt, Date.parse(event.now)),
  );
  const root = useRef<ViewInstance>(null);
  const chipRef = useRef<ViewInstance>(null);
  const toRef = useRef<ViewInstance>(null);
  const insertRef = useRef<ViewInstance>(null);
  const whenRef = useRef<ViewInstance>(null);
  const sendRef = useRef<ViewInstance>(null);
  const cancelRef = useRef<ViewInstance>(null);
  const whoRef = useRef<ViewInstance>(null);
  const asRef = useRef<ViewInstance>(null);
  const body = useRef<TextInputInstance>(null);
  const caretRef = useRef<{ at: number; next: number | null }>({ at: AT_THE_END, next: null });
  const title = useRef<TextHandle>(null);
  const newButton = useRef<ViewInstance>(null);
  const phone = layout === 'phone';
  const listWidth = useSideListWidth(layout === 'portrait' ? 318 : 330);
  const { fontScale } = useWindowDimensions();
  const listCap =
    titleSize(TITLE, fontScale) * (layout === 'portrait' && stacks(fontScale) ? NARROW : 1);
  /** The notice of a cancelled send stands where the keys would, so the caret waits for it to go. */
  const waits = phone && stacks(fontScale);
  const [paneTall, setPaneTall] = useState<number | null>(null);
  const [box, setBox] = useState({
    opened: 0,
    typing:
      start.typing === 'anywhere' || (start.typing && (start.flow.cancelled > 0 ? !waits : phone)),
  });
  const { page, sheet } = flow;
  const composing = page.kind === 'compose';
  const counting = flow.messages.some((one) => one.state === 'counting' || one.sending != null);
  const begun = start.conversations || flow.messages.length + flow.talks.length > 0;
  const [load, setLoad] = useState<'held' | 'slow' | 'again' | 'failed' | null>(start.load ?? null);
  useEffect(() => {
    if (load !== 'slow' && load !== 'again') return undefined;
    const wait = setTimeout(() => setLoad(null), LOAD_MS[load]);

    return () => clearTimeout(wait);
  }, [load]);
  const listed = area === 'messages' && page.kind === 'list';
  const [schedule] = useState(() => automaticOf(start));
  const automatic = useAutomaticPage(schedule, {
    rests: about == null && !phone && begun,
    credits: flow.balance,
    away: !listed,
  });
  const timeline = listed && automatic.shown && load == null && !flow.denied;
  const { setup } = automatic.flow.live;
  const { who } = automatic.flow;
  const [reported, setReported] = useState<string | null>(null);
  const words = useWords();
  const report = useMemo(
    () => (who == null ? null : whoPageOf(words, setup, who.receipt, who.picked)),
    [words, setup, who],
  );
  const { room, foot: standing } = useWhoFoot(who, report, automatic.act, automatic.hold);
  const unplaced = useRef(undefined);
  // A press in the report still lands once its page is left, so this does not wait on it being open.
  useEffect(() => {
    if (reported == null) return;
    const { written, credits } = setup;
    act({
      do: 'heard',
      id: reported,
      outcome: written,
      reached: countOf(setup, written).reached,
      onItsWay: isOnItsWay(setup, written),
      credits,
    });
  }, [reported, setup]);
  const told = about?.told ?? TOLD[start.told ?? (start.stage === 'draft' ? 'setup' : 'planning')];
  const [lost, setLost] = useState(start.offlineAsOf ?? null);
  const asOf = told.offlineAsOf ?? lost;
  const fails = useRef(start.fails ?? 0);
  const sampled = useTriesAgain({
    finds: () => {
      fails.current -= 1;
      if (fails.current >= 0) return false;
      setLost(null);
      act({ do: 'counted', guests: { people: flow.people, added: flow.added, refusals: 0 } });

      return true;
    },
    language: speech.language,
  });
  const retry = about?.retry ?? sampled;
  const onFlow = about?.onFlow;
  useEffect(() => onFlow?.(flow), [flow, onFlow]);
  const counted = about?.counted;
  useEffect(() => {
    if (counted != null) act({ do: 'counted', guests: counted });
  }, [counted]);
  const named = start.event?.name;
  const ours = useMemo(
    () => (named == null ? told.event : { ...told.event, name: named }),
    [told, named],
  );
  const shown = useMemo(() => shownSample({ ...told, event: ours }), [told, ours]);
  const now = useMemo(() => new Date(told.now), [told]);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const onTold = useCallback(() => setToldOf(flow.cancelled), [flow.cancelled]);
  const go = (one: Act) => {
    if (one.do === 'follow') caretRef.current = { at: AT_THE_END, next: null };
    if (one.do === 'answer') readOut(t('eventMessages.sending'));
    if (OPENS_THE_BOX.includes(one.do)) {
      caretRef.current = { at: AT_THE_END, next: null };
      setBox(({ opened }) => ({
        opened: opened + 1,
        typing: (one.do === 'cancel' && !waits) || (one.do === 'new' && phone),
      }));
    }
    if (one.do === 'keep' && reduce(flow, one).page.kind === 'message')
      readOut(t('eventMessages.editSaved'));
    if (
      (one.do === 'move' && !reduce(flow, one).refused) ||
      (one.do === 'schedule' && reduce(flow, one).page.kind === 'message')
    )
      readOut(
        t('eventMessages.scheduledSaid', {
          date: laterDate(speech, one.goesAt),
          time: laterTime(speech, one.goesAt),
        }),
      );
    act(one);
  };
  const holds = unsaved(flow);
  const onward = useRef<(() => void) | null>(null);
  const ask = (way: () => void) => {
    if (!holds) {
      way();
      return;
    }
    putKeysAway();
    onward.current = way;
    go({ do: 'sheet', sheet: 'leaving' });
  };
  useEffect(() => {
    const way = onward.current;
    if (sheet === 'leaving' || way == null) return;
    onward.current = null;
    if (!composing) way();
  }, [sheet, composing]);
  const answering = flow.talks.some(answerIsOnItsWay);
  useEffect(() => {
    if (!answering) return undefined;
    const wait = setTimeout(() => {
      act({ do: 'arrive' });
      readOut(t('eventMessages.stateDelivered'));
    }, ANSWER_MS);

    return () => clearTimeout(wait);
  }, [answering, t]);
  const { scheduled } = flow;
  const { attempt } = flow;
  const replyOwed =
    !start.replyHeld &&
    [attempt, ...flow.drafts.map((one) => one.attempt)].some(
      (one) => one?.goesAt != null && one.state === 'waiting',
    );
  useEffect(() => {
    if (!replyOwed) return undefined;
    const wait = setTimeout(() => act({ do: 'unanswered' }), REPLY_MS);

    return () => clearTimeout(wait);
  }, [replyOwed]);
  const owed = sendOwed(flow);
  const owes = owed?.state ?? null;
  const owedFor = owed?.seconds ?? 0;
  useEffect(() => {
    if (owes == null) return undefined;
    const wait = setTimeout(() => act({ do: 'answered' }), owedFor * SECOND);

    return () => clearTimeout(wait);
  }, [owes, owedFor]);
  const shutBox = () =>
    go(scheduled == null ? { do: 'close' } : { do: 'openMessage', id: scheduled.id });
  const close = () => {
    if (about != null && goesBack(flow)) about.leave();
    else shutBox();
  };
  const back = () => {
    if (sheet === 'when' && scheduled == null) go({ do: 'sheet', sheet: 'check' });
    else if (sheet === 'check') go({ do: 'edit' });
    else if (sheet != null) go({ do: 'sheet', sheet: null });
    else if (flow.previewing) go({ do: 'preview', on: false });
    else if (composing) ask(close);
    else if (page.kind === 'waiting' && page.from != null) go({ do: 'openMessage', id: page.from });
    else go({ do: 'list' });
  };

  const closing = area === 'messages' && who == null && (page.kind !== 'list' || sheet != null);
  useEffect(() => {
    if (!counting) return undefined;
    const beat = setInterval(() => act({ do: 'tick' }), SECOND);

    return () => clearInterval(beat);
  }, [counting]);
  useReturns(
    flow,
    {
      to: chipRef,
      insert: null,
      as: asRef,
      check: sendRef,
      when: scheduled == null ? sendRef : whenRef,
      leaving: title,
      cancelling: cancelRef,
    },
    newButton,
    title,
    automatic.flow.screen === 'timeline',
  );
  useEffect(() => {
    if (flow.cancelled === 0 || (phone && composing)) return;
    readOut(
      t(
        composing || flow.under != null
          ? 'eventMessages.cancelledBack'
          : 'eventMessages.cancelledSaid',
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.cancelled]);

  useEffect(() => {
    const free = TextInput.State.currentlyFocusedInput() == null;
    if (toldOf > 0 && waits && composing && sheet == null && !flow.previewing && free)
      body.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toldOf]);

  const insert = (token: MessageToken) => {
    const names = tokenNames(t);
    const text = fieldOfWire(flow.written.wire, names);
    const at = Math.min(caretRef.current.at, text.length);
    const next = inserted(text, { start: at, end: at }, token, names);
    caretRef.current = { at: next.caret, next: next.caret };
    go({ do: 'write', part: { wire: fieldWire(next.text, names) } });
    go({ do: 'sheet', sheet: null });
    setTimeout(() => body.current?.focus(), SETTLED_MS);
  };
  const toList = () => automatic.act({ do: 'messages' });
  const leaveFor = (one: Act) =>
    ask(() => {
      toList();
      go(one);
    });
  const acts: ListActs = {
    onNew: () => leaveFor({ do: 'new' }),
    onDraft: (id) => leaveFor({ do: 'openDraft', id }),
    onMessage: (id) => leaveFor({ do: 'openMessage', id }),
    onTalk: (id) => leaveFor({ do: 'openTalk', id }),
    onWaiting: () => leaveFor({ do: 'waiting' }),
    onElse: (what) => ask(() => onElse(what)),
    onMakeLive: about?.ways[AREA_WORDS.overview] ?? onElse,
  };
  const found = useRef<TextHandle>(null);
  useFound(flow, attempt != null && attempt.state !== 'unsure', found);
  const resting = about != null && page.kind === 'list';
  const last = resting ? (flow.messages.find((one) => one.under == null) ?? null) : null;
  const first = resting && last == null ? (flow.talks[0] ?? null) : null;
  const selected =
    page.kind === 'message' || page.kind === 'guest'
      ? page.id
      : page.kind === 'waiting'
        ? 'waiting'
        : page.kind === 'list'
          ? ((last ?? first)?.id ?? null)
          : (scheduled?.id ?? openRow(flow));
  const message =
    page.kind === 'message'
      ? (flow.messages.find((one) => one.id === page.id) ?? null)
      : phone && composing
        ? scheduled
        : phone
          ? null
          : last;
  const talk =
    page.kind === 'guest'
      ? (flow.talks.find((one) => one.id === page.id) ?? null)
      : phone
        ? null
        : first;
  const typing = start.typing === 'anywhere' && page === start.flow.page;
  const openReport = (one: Message) => {
    const { language } = setup.event;
    const sent = reportOf(flow, one, event, language, titleOr(t, one.written.title));
    if (sent == null) return;
    setReported(one.id);
    automatic.act({ do: 'report', sent });
  };
  useReturnTo(whoRef, who != null, reported != null && newestOf(flow, message) === reported);
  const from =
    page.kind === 'waiting' ? flow.messages.find((one) => one.id === page.from) : undefined;
  const fromName = from == null ? null : titleOr(t, from.written.title);
  const detail =
    talk != null ? (
      <TalkOf
        key={talk.id}
        talk={talk}
        draft={flow.replies[talk.id] ?? ''}
        act={go}
        sends={start.sends}
        typing={typing}
        titleRef={found}
        onMore={() => onElse(t('eventMessages.moreActions', { name: talkName(t, talk) }))}
      />
    ) : message != null ? (
      flow.under != null && flow.previewing ? (
        <FollowPreview flow={flow} act={go} asRef={asRef} titleRef={title} />
      ) : (
        <MessagePage
          key={message.id}
          message={message}
          flow={flow}
          act={go}
          sends={start.sends}
          cancelRef={cancelRef}
          whoRef={whoRef}
          titleRef={found}
          onBack={() => go({ do: 'list' })}
          onWho={openReport}
          box={{ bodyRef: body, caretRef, insertRef, sendRef, typing }}
        />
      )
    ) : page.kind === 'waiting' ? (
      <Detail key={page.kind} startsAtEnd={false}>
        <WaitingPage flow={flow} backName={phone ? null : fromName} onBack={back} />
      </Detail>
    ) : null;
  const ownBar =
    phone && area === 'messages' && who == null && !composing && (talk ?? message) != null;
  const waiting = waitingIn(flow.talks);
  const badge =
    load != null || flow.denied || start.stage === 'draft' ? null : badgeOf(speech, waiting);
  /** The list keeps its height under a page: a taller one would lose its place. */
  const [listTall, setListTall] = useState(0);
  const overList = phone && (detail != null || timeline);
  const composer = composing && (
    <Composer
      key={box.opened}
      flow={flow}
      act={go}
      asOf={asOf}
      retry={retry}
      typing={box.typing}
      most={phone ? null : paneTall}
      chipRef={chipRef}
      toRef={toRef}
      insertRef={insertRef}
      whenRef={whenRef}
      sendRef={sendRef}
      asRef={asRef}
      bodyRef={body}
      caretRef={caretRef}
      titleRef={title}
      onClose={() => ask(close)}
    />
  );
  const covered = sheet != null || (phone && composing) || automatic.covered;

  return (
    <View ref={root} style={styles.fill} collapsable={false}>
      <Behind covered={covered} style={styles.fill}>
        <WriteFrame
          area={area}
          shown={shown}
          now={now}
          backToList={
            phone && (timeline || who != null)
              ? toList
              : phone && area === 'messages' && detail != null
                ? back
                : null
          }
          closes={closing ? back : automatic.closes}
          closesFirst={
            closing && (sheet != null || (phone && composing)) ? back : automatic.closesFirst
          }
          backWords={
            who != null
              ? { name: t('frame.back'), said: t('frame.back') }
              : fromName == null
                ? undefined
                : { name: fromName, said: t('outsideEvent.backTo', { name: fromName }) }
          }
          alone={who != null}
          ownBar={ownBar}
          badge={badge}
          assistantOpen={start.assistant === true}
          over={standing}
          leave={about?.root === true ? undefined : about?.leave}
          ways={about?.ways}
          offlineAsOf={asOf}
          onRetry={retry.again}
          busy={retry.busy}
          still={retry.still}
          watched={retry.watched}
          holds={holds}
          ask={ask}
          onArea={(next) => {
            toList();
            if (composing) shutBox();
            if (about != null && next === 'guests') about.toGuests();
            else setArea(next);
          }}
          onElse={onElse}
        >
          {area === 'guests' ? (
            <GuestsTab
              event={ours}
              people={flow.people}
              stage={start.stage}
              titleRef={title}
              onElse={onElse}
            />
          ) : flow.denied ? (
            <NoAccess />
          ) : (
            <View style={styles.columns}>
              <Behind
                covered={overList}
                style={[
                  phone ? styles.fill : { width: listWidth },
                  layout === 'portrait' && styles.listUpright,
                  overList && styles.behind,
                  overList && listTall > 0 && { bottom: undefined, height: listTall },
                ]}
                onLayout={({ nativeEvent }) => {
                  if (!overList) setListTall(nativeEvent.layout.height);
                }}
                pointerEvents={overList ? 'none' : 'auto'}
              >
                <TitleCap.Provider value={listCap}>
                  <MessagesList
                    flow={flow}
                    stage={start.stage}
                    conversations={start.conversations}
                    automatic={
                      about != null ? null : (
                        <AutomaticSummary
                          ref={automatic.hold('summary')}
                          setup={automatic.flow.live.setup}
                          loading={automatic.flow.loading}
                          open={!phone && timeline}
                          onPress={() =>
                            ask(() => {
                              automatic.act({ do: 'open' });
                              go({ do: 'list' });
                            })
                          }
                        />
                      )
                    }
                    sends={start.sends}
                    named={<EventLine />}
                    scrolled={start.scrolled}
                    load={load == null || load === 'failed' ? load : 'loading'}
                    onRetry={() => setLoad('again')}
                    blocked={start.blocked ?? NONE}
                    selected={phone ? null : selected}
                    acts={acts}
                    titleRef={title}
                    newRef={newButton}
                  />
                </TitleCap.Provider>
              </Behind>
              {(!phone || overList) && (
                <View
                  style={[styles.fill, !phone && styles.pane]}
                  testID="demo.write.pane"
                  onLayout={
                    Platform.OS === 'android'
                      ? ({ nativeEvent }) => setPaneTall(nativeEvent.layout.height)
                      : undefined
                  }
                >
                  {load != null ? null : timeline ? (
                    <AutomaticPane automatic={automatic} onElse={onElse} />
                  ) : !phone && composing ? (
                    composer
                  ) : !phone && !begun && page.kind === 'list' ? (
                    <ScrollView contentContainerStyle={styles.centred}>
                      <View style={styles.startCard}>
                        <StartCard
                          live={start.stage === 'planning'}
                          line={t('eventMessages.noneLine')}
                          button={t('eventMessages.new')}
                          glyph="plus"
                          sends={start.sends}
                          blocked={start.blocked ?? NONE}
                          acts={acts}
                        />
                      </View>
                    </ScrollView>
                  ) : (
                    <Behind
                      covered={who != null}
                      style={[styles.fill, who != null && styles.behind]}
                      pointerEvents={who == null ? 'auto' : 'none'}
                    >
                      {detail}
                    </Behind>
                  )}
                  {who != null && report != null && (
                    <WhoReached
                      automatic={automatic}
                      who={who}
                      page={report}
                      room={room}
                      over={standing}
                      placeRef={unplaced}
                      onMessage={toList}
                      onElse={onElse}
                    />
                  )}
                </View>
              )}
            </View>
          )}
        </WriteFrame>
      </Behind>
      {phone && composing && (
        <Over
          form="page"
          white
          covered={sheet != null}
          onClose={() => {
            putKeysAway();
            ask(close);
          }}
          testID="demo.write.sheet"
        >
          {composer}
          {flow.cancelled > toldOf && (
            <BackInTheBox
              key={`told-${flow.cancelled}`}
              words={t('eventMessages.cancelledBack')}
              onGone={onTold}
            />
          )}
        </Over>
      )}
      {sheet === 'to' && (
        <Anchored root={root} by={chipRef} under={toRef}>
          {(at) => <ToPicker flow={flow} act={go} at={at} choosing={start.choosing} />}
        </Anchored>
      )}
      {sheet === 'insert' && (
        <Anchored root={root} by={insertRef}>
          {(at) => (
            <InsertMenu
              at={at}
              onInsert={insert}
              onClose={() => go({ do: 'sheet', sheet: null })}
            />
          )}
        </Anchored>
      )}
      {sheet === 'as' && (
        <Anchored root={root} by={asRef}>
          {(at) => <PreviewAs flow={flow} act={go} at={at} />}
        </Anchored>
      )}
      {sheet === 'check' && (
        <CheckSheet
          flow={flow}
          act={go}
          billing={start.billing}
          covered={false}
          startsAtEnd={start.atEnd === true && flow === start.flow}
          sentAt={event.now}
        />
      )}
      {sheet === 'when' && (
        <WhenSheet
          flow={flow}
          act={go}
          opensAt={scheduled?.goesAt ?? attempt?.goesAt ?? flow.missed?.goesAt ?? opensAt}
        />
      )}
      {sheet === 'leaving' && scheduled != null && (
        <LeaveQuestion
          message={scheduled}
          ready={maySend(flow.written)}
          onSave={() => go({ do: 'keep' })}
          onDiscard={() => go({ do: 'close' })}
          onKeep={() => go({ do: 'sheet', sheet: null })}
        />
      )}
      {sheet === 'cancelling' && message != null && <CancelQuestion message={message} act={go} />}
      <AutomaticLayers automatic={automatic} root={root} />
      {looksOwed(flow).map((look) => (
        <Look key={look} takes={start.checkMs ?? CHECK_MS} act={act} />
      ))}
    </View>
  );
}

const NONE: readonly never[] = [];

function TalkOf(props: Omit<ComponentProps<typeof TalkPage>, 'bar'>) {
  const bar = useFrameBar();
  const phone = useShell().layout === 'phone';

  return <TalkPage {...props} bar={phone && <View style={styles.talkBar}>{bar}</View>} />;
}

const newestOf = (flow: Flow, message: Message | null): string | null =>
  message == null ? null : (threadOf(flow, message.id).at(-1)?.id ?? null);

/** One figure for both, and each of them in words. */
function badgeOf({ t }: Speech, { guests, unmatched }: Waiting) {
  const words = [
    guests > 0 ? t('eventMessages.waitingCount', { count: guests }) : null,
    unmatched > 0 ? t('eventMessages.notMatchedCount', { count: unmatched }) : null,
  ].filter((one) => one != null);

  return words.length === 0
    ? null
    : {
        count: guests + unmatched,
        name: [t('eventNav.messages'), ...words].join(', '),
        words: words.join(' · '),
      };
}

/** A check under way for a schedule, each on its own clock. */
function Look({ takes, act }: { takes: number; act: (one: Act) => void }) {
  useEffect(() => {
    const wait = setTimeout(() => act({ do: 'checked' }), takes);

    return () => clearTimeout(wait);
  }, [takes, act]);

  return null;
}

/** A page beside the list, or over it on a phone, at its own place each way up. */
function Detail({ startsAtEnd, children }: { startsAtEnd: boolean; children: ReactNode }) {
  const foot = useFoot();
  const { layout } = useShell();
  const gutter = useGutter();
  const side = layout === 'phone' ? gutter : layout === 'landscape' ? 38 : 20;
  const top = layout === 'phone' ? 7 : layout === 'landscape' ? 13 : 21;
  const [more, setMore] = useState(false);

  return (
    <>
      <LayerBody foot={foot} startsAtEnd={startsAtEnd} onMore={setMore} testID="demo.write.detail">
        <View style={{ paddingHorizontal: side, paddingTop: top }}>{children}</View>
      </LayerBody>
      <View
        style={[styles.fade, (layout === 'phone' || !more) && styles.gone]}
        pointerEvents="none"
      />
    </>
  );
}

function Anchored({
  root,
  by,
  under,
  children,
}: {
  root: RefObject<ViewInstance | null>;
  by: RefObject<ViewInstance | null>;
  under?: RefObject<ViewInstance | null>;
  children: (at: Spot | null) => ReactNode;
}) {
  return children(useSpot(root, by, under));
}

/** Says what became of an attempt, then goes to the title of the record it opened. Ten seconds to cancel say so themselves, and take the focus. */
function useFound(flow: Flow, looking: boolean, title: RefObject<TextHandle | null>): void {
  const speech = useSpeech();
  const was = useRef(looking);

  useEffect(() => {
    const before = was.current;
    was.current = looking;
    const { page } = flow;
    if (!before || looking || page.kind !== 'message') return undefined;
    const message = flow.messages.find((one) => one.id === page.id);

    return message == null || message.state === 'counting'
      ? undefined
      : sayThenMove(foundSaid(speech, message), () => moveFocus(title.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looking]);
}

/** The screen reader goes back to the way into a page once that has shut, where the page it was opened from is still there. */
function useReturnTo(way: RefObject<ViewInstance | null>, open: boolean, there: boolean): void {
  const was = useRef(open);

  useEffect(() => {
    const before = was.current;
    was.current = open;
    if (!before || open || !there) return undefined;
    const wait = setTimeout(() => {
      if (way.current != null) moveScreenReaderFocus(way.current);
    }, SETTLED_MS);

    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

/** The screen reader goes back to what opened a sheet, and to Write once the box has shut. The timeline takes it itself. */
function useReturns(
  flow: Flow,
  openers: Readonly<Record<Sheet, RefObject<ScreenReaderTarget | null> | null>>,
  newButton: RefObject<ViewInstance | null>,
  title: RefObject<TextHandle | null>,
  toTimeline: boolean,
): void {
  const { sheet, page } = flow;
  const was = useRef({ sheet, page: page.kind });

  useEffect(() => {
    const before = was.current;
    was.current = { sheet, page: page.kind };
    const target = (): ScreenReaderTarget | null => {
      if (before.sheet != null && sheet == null && page.kind === before.page)
        return openers[before.sheet]?.current ?? null;
      if (before.page === page.kind) return null;
      if (page.kind === 'list') return toTimeline ? null : (newButton.current ?? title.current);

      return page.kind === 'compose' ? title.current : null;
    };
    const wait = setTimeout(() => {
      const view = target();
      if (view != null) moveScreenReaderFocus(view);
    }, SETTLED_MS);

    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, page.kind]);
}

const styles = StyleSheet.create({
  gone: { display: 'none' },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 64,
    backgroundImage: LOOK.foot,
  },
  fill: { flex: 1, minWidth: 0 },
  talkBar: { paddingHorizontal: 20 },
  columns: { flex: 1, flexDirection: 'row' },
  listUpright: { paddingTop: 8 },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  pane: { borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
  centred: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  startCard: { width: 400, maxWidth: '100%' },
});
