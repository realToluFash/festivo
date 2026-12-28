import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { titleSize } from '../../layout/textSize.ts';
import { useSideListWidth } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { EventsShell } from '../events/Route.tsx';
import { hiddenBehind } from '../layerHooks.ts';
import { TOLD, VIEWER_LOOKING, shownSample } from '../overviewStages/overviewStagesSample.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { WriteFrame, useFoot, useGutter } from '../writeToGuests/WriteFrame.tsx';
import { type ListActs, MessagesList } from '../writeToGuests/WriteList.tsx';
import { STARTS as MESSAGES_STARTS } from '../writeToGuests/writeStates.ts';
import { ChannelsSheet } from './AutomaticChannels.tsx';
import type { Flow } from './automaticFlow.ts';
import { inboxOf, peopleOf } from './automaticInbox.ts';
import { LaterInbox } from './AutomaticInbox.tsx';
import { landedSaid } from './automaticLines.ts';
import { OffDialog } from './AutomaticOff.tsx';
import { questionOf } from './automaticPaid.ts';
import type { Hold, Way } from './AutomaticParts.tsx';
import { PreviewSheet } from './AutomaticPreview.tsx';
import { DeliveryRules } from './AutomaticRules.tsx';
import type { Switch } from './automaticRules.ts';
import { AutomaticSpeech, useWords } from './AutomaticSpeech.tsx';
import { STARTS, type StateKey } from './automaticStates.ts';
import { AutomaticSummary } from './AutomaticSummary.tsx';
import { type Scroller, Timeline } from './AutomaticTimeline.tsx';
import type { Language } from './automaticWords.ts';
import { useAutomatic } from './useAutomatic.ts';

const TITLE = 28;
/** Where the timeline stands beside the list, each way up. */
const PANE = { landscape: { top: 10, side: 38 }, portrait: { top: 20, side: 24 } };

export function AutomaticScreen({ state, language }: { state: StateKey; language: Language }) {
  const { fontScale } = useWindowDimensions();
  const [start] = useState(() => STARTS[state]());
  const looking = start.setup.may.manage ? {} : { looking: VIEWER_LOOKING };

  return (
    <AutomaticSpeech language={language}>
      <EventsShell {...looking}>
        <TitleCap.Provider value={titleSize(TITLE, fontScale)}>
          <Page start={start} />
        </TitleCap.Provider>
      </EventsShell>
    </AutomaticSpeech>
  );
}

/** Where a press's own switch, or the way into its sheet, stood as its save came back. */
interface Held {
  way: Way;
  view: ViewInstance;
  y: number;
}

function Page({ start }: { start: ReturnType<(typeof STARTS)[StateKey]> }) {
  const { t } = useWords();
  const { layout, tell } = useShell();
  const phone = layout === 'phone';
  const root = useRef<ViewInstance>(null);
  const title = useRef<TextHandle>(null);
  const listTitle = useRef<TextHandle>(null);
  const write = useRef<ViewInstance>(null);
  const rulesLink = useRef<ViewInstance>(null);
  const scroller = useRef<Scroller>(null);
  const ways = useRef(new Map<Way, ViewInstance>());
  const held = useRef<Held | null>(null);
  const hold = useCallback<Hold>(
    (way) => (view) => {
      if (way === 'rules') rulesLink.current = view;
      if (view == null) ways.current.delete(way);
      else ways.current.set(way, view);
    },
    [],
  );
  const beforeLanding = useCallback((key: Switch, land: () => void) => {
    const way = wayOf(key);
    const view = ways.current.get(way);
    if (view == null) land();
    else
      view.measureInWindow((_x, y) => {
        held.current = { way, view, y };
        land();
      });
  }, []);
  const { flow, act } = useAutomatic(start, beforeLanding);
  const { live, layer, screen, landed } = flow;
  const { setup } = live;
  const question = questionOf(live);
  const covered = layer != null || question != null;
  const foot = useFoot();
  const gutter = useGutter();
  const listWidth = useSideListWidth(layout === 'portrait' ? 320 : 330);
  const told = TOLD[setup.live ? 'planning' : 'setup'];
  const shown = useMemo(() => shownSample(told), [told]);
  const now = useMemo(() => new Date(setup.now), [setup.now]);
  const list = useMemo(() => {
    const from = MESSAGES_STARTS[setup.live ? 'scrolled' : 'draft-event']();

    return { ...from, flow: { ...from.flow, people: peopleOf(setup) } };
  }, [setup]);
  const inbox = useMemo(() => inboxOf(setup), [setup]);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const inList = phone && screen === 'timeline';

  useSystemBack(covered || inList, () => act({ do: 'back' }));
  useReturns(flow, ways, title);
  useLayoutEffect(() => {
    const was = held.current;
    held.current = null;
    if (landed == null) return;
    const view = was == null ? undefined : ways.current.get(was.way);
    if (was != null) view?.measureInWindow((_x, y) => scroller.current?.by(y - was.y));
    if (landed.trouble == null && view != null && view !== was?.view && !covered)
      setTimeout(() => moveScreenReaderFocus(view), SETTLED_MS);
    else readOut(landedSaid(t, landed.key, landed.on, landed.trouble));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  const acts: ListActs = {
    onNew: () => onElse(t('eventMessages.new')),
    onDraft: () => undefined,
    onMessage: () => onElse(t('eventMessages.scheduled')),
    onWaiting: () => undefined,
    onAutomatic: () => act({ do: 'open' }),
    onElse,
    onMakeLive: () => onElse(t('eventLive.makeLive')),
  };

  return (
    <View ref={root} style={styles.fill} collapsable={false}>
      <View style={styles.fill} {...hiddenBehind(covered)}>
        <WriteFrame
          area="messages"
          shown={shown}
          now={now}
          backToList={inList ? () => act({ do: 'messages' }) : null}
          onArea={(area) =>
            area === 'messages' ? act({ do: 'messages' }) : onElse(t('eventNav.guests'))
          }
          onElse={onElse}
        >
          <View style={styles.columns}>
            <View
              style={[
                phone ? styles.fill : { width: listWidth },
                layout === 'portrait' && styles.listUpright,
                inList && styles.behind,
              ]}
              pointerEvents={inList ? 'none' : 'auto'}
              {...hiddenBehind(inList)}
            >
              <MessagesList
                flow={list.flow}
                stage={list.stage}
                conversations={list.conversations}
                sends={setup.may.manage}
                scrolled={false}
                longer={false}
                selected={null}
                acts={acts}
                automatic={
                  <AutomaticSummary
                    ref={hold('summary')}
                    setup={setup}
                    loading={flow.loading}
                    open={!phone}
                    onPress={acts.onAutomatic}
                  />
                }
                inbox={inbox && <LaterInbox setup={setup} inbox={inbox} onElse={onElse} />}
                titleRef={listTitle}
                newRef={write}
              />
              {!phone && <FootFade height={foot} />}
            </View>
            {(!phone || inList) && (
              <View style={[styles.fill, !phone && styles.pane]}>
                <Timeline
                  flow={flow}
                  act={act}
                  hold={hold}
                  onElse={onElse}
                  titleRef={title}
                  scroller={scroller}
                  covered={covered}
                  size={phone ? TITLE : 26}
                  inset={{
                    foot,
                    ...(layout === 'phone' ? { top: 4, side: gutter } : PANE[layout]),
                  }}
                />
                {!phone && <FootFade height={foot} />}
              </View>
            )}
          </View>
        </WriteFrame>
      </View>
      {layer?.kind === 'rules' && <DeliveryRules root={root} by={rulesLink} act={act} />}
      {layer?.kind === 'preview' && <PreviewSheet layer={layer} flow={flow} act={act} />}
      {layer?.kind === 'channels' && <ChannelsSheet layer={layer} flow={flow} act={act} />}
      {question != null && <OffDialog question={question} act={act} />}
    </View>
  );
}

/** Over the room a column keeps under its last row, so it covers nothing once that row is in sight. */
function FootFade({ height }: { height: number }) {
  return <View style={[styles.fade, { height }]} pointerEvents="none" />;
}

const PAID_WAY = {
  remindersSms: 'reminders.channels',
  remindersWhatsApp: 'reminders.channels',
  beforeTexts: 'before.channels',
} as const;

const wayOf = (key: Switch): Way =>
  key === 'reminders' || key === 'before' ? `${key}.switch` : PAID_WAY[key];

function topOf({ live, layer, screen }: Flow): Way | Flow['screen'] {
  if (live.asking != null) return `${live.asking}.switch`;
  if (layer == null) return screen;

  return layer.kind === 'rules' ? 'rules' : `${layer.message}.${layer.kind}`;
}

const isScreen = (top: string): top is Flow['screen'] => top === 'messages' || top === 'timeline';

/** The screen reader goes back to what opened a layer, to the timeline's title as it opens, and to the way in as it closes. */
function useReturns(
  flow: Flow,
  ways: RefObject<ReadonlyMap<Way, ViewInstance>>,
  title: RefObject<TextHandle | null>,
): void {
  const top = topOf(flow);
  const was = useRef(top);

  useEffect(() => {
    const before = was.current;
    was.current = top;
    if (before === top || !isScreen(top)) return undefined;
    const target = (): ScreenReaderTarget | null => {
      if (top === 'messages') return ways.current.get('summary') ?? null;
      if (isScreen(before)) return title.current;
      const message = before.split('.')[0];

      return (
        ways.current.get(before) ?? ways.current.get(`${message}.preview` as Way) ?? title.current
      );
    };
    const wait = setTimeout(() => moveScreenReaderFocus(target()), SETTLED_MS);

    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top]);
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  columns: { flex: 1, flexDirection: 'row' },
  listUpright: { paddingTop: 14 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundImage: BOARD.footFade },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  pane: { borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
});
