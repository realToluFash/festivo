import type { MessageToken } from '@soirely/domain';
import {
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
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { fieldOfWire, fieldWire, inserted } from '../../kit/messageField.ts';
import { laterFirst } from '../../kit/scheduledMessages.ts';
import { useSideListWidth } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { AutomaticLayers, AutomaticPane } from '../automaticMessages/AutomaticPane.tsx';
import { AutomaticWords } from '../automaticMessages/AutomaticSpeech.tsx';
import { AutomaticSummary } from '../automaticMessages/AutomaticSummary.tsx';
import { useAutomaticPage } from '../automaticMessages/useAutomaticPage.ts';
import { EventsShell } from '../events/Route.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import {
  TOLD,
  type Told,
  VIEWER_LOOKING,
  shownSample,
} from '../overviewStages/overviewStagesSample.ts';
import { stacks } from '../overviewStages/overviewStagesFit.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { CheckSheet } from './WriteCheck.tsx';
import { Composer, type Openers } from './WriteComposer.tsx';
import { tokenNames } from './WriteField.tsx';
import { type Area, WriteFrame, useFoot, useGutter } from './WriteFrame.tsx';
import { GuestsTab } from './WriteGuestsTab.tsx';
import { InsertMenu } from './WriteInsert.tsx';
import { type BodyHandle, LayerBody, Over, type Spot, useSpot } from './WriteLayer.tsx';
import { type ListActs, MessagesList, StartCard } from './WriteList.tsx';
import { MessagePage } from './WriteMessage.tsx';
import { PreviewAs } from './WritePreview.tsx';
import { WaitingPage } from './WriteQueue.tsx';
import { SpeechProvider, useSpeech } from './WriteSpeech.tsx';
import { BackInTheBox } from './WriteToast.tsx';
import { ToPicker } from './WriteTo.tsx';
import { WhenSheet } from './WriteWhen.tsx';
import { automaticOf } from './writeAutomatic.ts';
import { type Act, type Flow, type Sheet, goesBack, opensAtEnd, reduce } from './writeFlow.ts';
import { laterDate, laterTime } from './writeLines.ts';
import type { EventFacts } from './writeSample.ts';
import { type Start, type StateKey, STARTS } from './writeStates.ts';
import type { Language } from './writeWords.ts';

const SECOND = 1000;
/** Past the end of any message: Insert goes last until the caret has been put somewhere. */
const AT_THE_END = Number.MAX_SAFE_INTEGER;
const OPENS_THE_BOX: readonly Act['do'][] = ['new', 'openDraft', 'cancel', 'change'];
const OPENED_BY: Record<Sheet, keyof Openers> = {
  to: 'chipRef',
  insert: 'insertRef',
  as: 'asRef',
  check: 'sendRef',
  when: 'sendRef',
};

const TITLE = 28;

/** An upright iPad's list is narrow, so its larger words stop short of the page's title. */
const NARROW = 0.72;

/** One event's own guests in the box, in place of the sample's: what is written goes back to whoever opened it. Back leaves for the page it was opened from, and Guests for the event's list. */
export interface About {
  told: Told;
  facts: EventFacts;
  ways: Readonly<Record<string, () => void>>;
  leave: () => void;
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
    <SpeechProvider language={language} event={about?.facts}>
      {!start.sends ? (
        <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
      ) : (
        <EventsShell>{page}</EventsShell>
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
  const sendRef = useRef<ViewInstance>(null);
  const asRef = useRef<ViewInstance>(null);
  const body = useRef<TextInputInstance>(null);
  const caretRef = useRef<{ at: number; next: number | null }>({ at: AT_THE_END, next: null });
  const title = useRef<TextHandle>(null);
  const newButton = useRef<ViewInstance>(null);
  const detailBody = useRef<BodyHandle>(null);
  const phone = layout === 'phone';
  const listWidth = useSideListWidth(layout === 'portrait' ? 318 : 330);
  const { fontScale } = useWindowDimensions();
  const listCap =
    titleSize(TITLE, fontScale) * (layout === 'portrait' && stacks(fontScale) ? NARROW : 1);
  /** The notice of a cancelled send stands where the keys would, so the caret waits for it to go. */
  const waits = phone && stacks(fontScale);
  const [box, setBox] = useState({
    opened: 0,
    typing: start.typing && (start.flow.cancelled > 0 ? !waits : phone),
  });
  const { page, sheet } = flow;
  const composing = page.kind === 'compose';
  const counting = flow.messages.some((one) => one.state === 'counting');
  const begun = start.conversations || flow.messages.length > 0;
  const listed = area === 'messages' && page.kind === 'list';
  const [schedule] = useState(() => automaticOf(start));
  const automatic = useAutomaticPage(schedule, {
    rests: about == null && !phone && begun,
    credits: flow.balance,
    away: !listed,
  });
  const timeline = listed && automatic.shown;
  const told = about?.told ?? TOLD[start.stage === 'draft' ? 'setup' : 'planning'];
  const onFlow = about?.onFlow;
  useEffect(() => onFlow?.(flow), [flow, onFlow]);
  const shown = useMemo(() => shownSample(told), [told]);
  const now = useMemo(() => new Date(told.now), [told]);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const onTold = useCallback(() => setToldOf(flow.cancelled), [flow.cancelled]);
  const go = (one: Act) => {
    if (OPENS_THE_BOX.includes(one.do)) {
      caretRef.current = { at: AT_THE_END, next: null };
      setBox(({ opened }) => ({
        opened: opened + 1,
        typing: (one.do === 'cancel' && !waits) || (one.do === 'new' && phone),
      }));
    }
    if (one.do === 'schedule' && !reduce(flow, one).refused)
      readOut(
        t('eventMessages.scheduledSaid', {
          date: laterDate(speech, one.goesAt),
          time: laterTime(speech, one.goesAt),
        }),
      );
    act(one);
  };
  const close = () => {
    if (about != null && goesBack(flow)) about.leave();
    else go({ do: 'close' });
  };
  const back = () => {
    if (sheet === 'when') go({ do: 'sheet', sheet: 'check' });
    else if (sheet === 'check') go({ do: 'edit' });
    else if (sheet != null) go({ do: 'sheet', sheet: null });
    else if (flow.previewing) go({ do: 'preview', on: false });
    else if (composing) close();
    else go({ do: 'list' });
  };

  useSystemBack(area === 'messages' && page.kind !== 'list', back);
  useEffect(() => {
    if (!counting) return undefined;
    const beat = setInterval(() => act({ do: 'tick' }), SECOND);

    return () => clearInterval(beat);
  }, [counting]);
  useReturns(
    flow,
    { chipRef, insertRef, sendRef, asRef },
    newButton,
    title,
    automatic.flow.screen === 'timeline',
  );
  useEffect(() => {
    if (flow.cancelled === 0 || (phone && composing)) return;
    readOut(t(composing ? 'eventMessages.cancelledBack' : 'eventMessages.cancelledSaid'));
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
  const leaveFor = (one: Act) => {
    toList();
    go(one);
  };
  const acts: ListActs = {
    onNew: () => leaveFor({ do: 'new' }),
    onDraft: (id) => leaveFor({ do: 'openDraft', id }),
    onMessage: (id) => leaveFor({ do: 'openMessage', id }),
    onWaiting: () => leaveFor({ do: 'waiting' }),
    onElse,
    onMakeLive: () => onElse(t('eventLive.makeLive')),
  };
  const last = about == null ? null : (flow.messages[0] ?? null);
  const selected =
    page.kind === 'message' ? page.id : page.kind === 'waiting' ? 'waiting' : flow.draft;
  const message =
    page.kind === 'message'
      ? (flow.messages.find((one) => one.id === page.id) ?? null)
      : phone && composing
        ? flow.scheduled
        : !phone && page.kind === 'list'
          ? last
          : null;
  const detail =
    message != null ? (
      <MessagePage
        message={message}
        flow={flow}
        act={go}
        sends={start.sends}
        onAsked={() => detailBody.current?.toEnd()}
        onElse={onElse}
      />
    ) : page.kind === 'waiting' ? (
      <WaitingPage flow={flow} />
    ) : null;
  const overList = phone && (detail != null || timeline);
  const composer = composing && (
    <Composer
      key={box.opened}
      flow={flow}
      act={go}
      typing={box.typing}
      chipRef={chipRef}
      toRef={toRef}
      insertRef={insertRef}
      sendRef={sendRef}
      asRef={asRef}
      bodyRef={body}
      caretRef={caretRef}
      titleRef={title}
      onClose={close}
    />
  );
  const covered = sheet != null || (phone && composing) || automatic.covered;

  return (
    <View ref={root} style={styles.fill} collapsable={false}>
      <View style={styles.fill} {...hiddenBehind(covered)}>
        <WriteFrame
          area={area}
          shown={shown}
          now={now}
          backToList={
            phone && timeline
              ? toList
              : phone && area === 'messages' && detail != null
                ? () => go({ do: 'list' })
                : null
          }
          leave={about?.leave}
          ways={about?.ways}
          onArea={(next) => {
            toList();
            if (composing) go({ do: 'close' });
            if (about != null && next === 'guests') about.toGuests();
            else setArea(next);
          }}
          onElse={onElse}
        >
          {area === 'guests' ? (
            <GuestsTab people={flow.people} stage={start.stage} titleRef={title} onElse={onElse} />
          ) : (
            <View style={styles.columns}>
              <View
                style={[
                  phone ? styles.fill : { width: listWidth },
                  layout === 'portrait' && styles.listUpright,
                  overList && styles.behind,
                ]}
                pointerEvents={overList ? 'none' : 'auto'}
                {...hiddenBehind(overList)}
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
                          onPress={() => {
                            automatic.act({ do: 'open' });
                            go({ do: 'list' });
                          }}
                        />
                      )
                    }
                    sends={start.sends}
                    scrolled={start.scrolled}
                    longer={start.scrolled}
                    selected={page.kind === 'list' ? (last?.id ?? null) : phone ? null : selected}
                    acts={acts}
                    titleRef={title}
                    newRef={newButton}
                  />
                </TitleCap.Provider>
              </View>
              {(!phone || overList) && (
                <View style={[styles.fill, !phone && styles.pane]}>
                  {timeline ? (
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
                          acts={acts}
                        />
                      </View>
                    </ScrollView>
                  ) : (
                    <Detail
                      key={page.kind === 'message' ? page.id : page.kind}
                      handle={detailBody}
                      startsAtEnd={message != null && opensAtEnd(message)}
                    >
                      {detail}
                    </Detail>
                  )}
                </View>
              )}
            </View>
          )}
        </WriteFrame>
      </View>
      {phone && composing && (
        <Over
          form="page"
          white
          covered={sheet != null}
          onClose={() => {
            putKeysAway();
            close();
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
          sentAt={event.now}
        />
      )}
      {sheet === 'when' && <WhenSheet flow={flow} act={go} opensAt={opensAt} />}
      <AutomaticLayers automatic={automatic} root={root} />
    </View>
  );
}

/** A page beside the list, or over it on a phone, at its own place each way up. */
function Detail({
  handle,
  startsAtEnd,
  children,
}: {
  handle: RefObject<BodyHandle | null>;
  startsAtEnd: boolean;
  children: ReactNode;
}) {
  const foot = useFoot();
  const { layout } = useShell();
  const gutter = useGutter();
  const side = layout === 'phone' ? gutter : layout === 'landscape' ? 38 : 20;
  const top = layout === 'phone' ? 7 : layout === 'landscape' ? 13 : 21;
  const [more, setMore] = useState(false);

  return (
    <>
      <LayerBody
        handle={handle}
        foot={foot}
        startsAtEnd={startsAtEnd}
        onMore={setMore}
        testID="demo.write.detail"
      >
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

/** The screen reader goes back to what opened a sheet, and to Write once the box has shut. The timeline takes it itself. */
function useReturns(
  flow: Flow,
  openers: Openers,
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
        return before.sheet === 'insert' ? null : openers[OPENED_BY[before.sheet]].current;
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
  columns: { flex: 1, flexDirection: 'row' },
  listUpright: { paddingTop: 8 },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  pane: { borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
  centred: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  startCard: { width: 400, maxWidth: '100%' },
});
