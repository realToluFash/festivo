import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { useShell } from '../../components/settingsShell.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { useSideListWidth } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { EventsShell } from '../events/Route.tsx';
import { TOLD, VIEWER_LOOKING, shownSample } from '../overviewStages/overviewStagesSample.ts';
import { EventLine } from '../writeToGuests/WriteEvent.tsx';
import { WriteFrame, useFoot } from '../writeToGuests/WriteFrame.tsx';
import { type ListActs, MessagesList } from '../writeToGuests/WriteList.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { STARTS as MESSAGES_STARTS } from '../writeToGuests/writeStates.ts';
import { inboxOf, peopleOf, tabOf } from './automaticInbox.ts';
import { LaterInbox } from './AutomaticInbox.tsx';
import { AutomaticLayers, AutomaticPane, FootFade } from './AutomaticPane.tsx';
import { AutomaticSpeech, useWords } from './AutomaticSpeech.tsx';
import { type Start, STARTS, type StateKey } from './automaticStates.ts';
import { AutomaticSummary } from './AutomaticSummary.tsx';
import { WhoReached } from './AutomaticWho.tsx';
import { whoPageOf } from './automaticWho.ts';
import type { Who } from './automaticWhoFlow.ts';
import { useWhoFoot } from './AutomaticWhoFoot.tsx';
import { type Language, type Say, story } from './automaticWords.ts';
import { useAutomaticPage } from './useAutomaticPage.ts';

const TITLE = 28;

export function AutomaticScreen({ state, language }: { state: StateKey; language: Language }) {
  const { fontScale } = useWindowDimensions();
  const [start] = useState(() => STARTS[state]());
  const looking = start.setup.may.manage ? {} : { looking: VIEWER_LOOKING };

  return (
    <AutomaticSpeech language={language} event={start.event}>
      <EventsShell uplifted {...looking}>
        <TitleCap.Provider value={titleSize(TITLE, fontScale)}>
          <Page start={start} />
        </TitleCap.Provider>
      </EventsShell>
    </AutomaticSpeech>
  );
}

function Page({ start }: { start: Start }) {
  const { t } = useWords();
  const { layout, tell } = useShell();
  const phone = layout === 'phone';
  const root = useRef<ViewInstance>(null);
  const listTitle = useRef<TextHandle>(null);
  const write = useRef<ViewInstance>(null);
  const automatic = useAutomaticPage(start, { rests: !phone });
  const { flow, act, hold, covered, shown: timeline, over } = automatic;
  const { setup } = flow.live;
  const foot = useFoot();
  const listWidth = useSideListWidth(layout === 'portrait' ? 320 : 330);
  const told = TOLD[setup.live ? 'planning' : 'setup'];
  const { name } = useSpeech().event;
  const shown = useMemo(
    () => shownSample({ ...told, event: { ...told.event, name } }),
    [told, name],
  );
  const now = useMemo(() => new Date(setup.now), [setup.now]);
  const list = useMemo(() => {
    const from = MESSAGES_STARTS[tabOf(setup)]();

    return { ...from, flow: { ...from.flow, people: peopleOf(setup) } };
  }, [setup]);
  const inbox = useMemo(() => inboxOf(setup), [setup]);
  const { who } = flow;
  const speech = useWords();
  const page = useMemo(
    () => (who == null ? null : whoPageOf(speech, setup, who.receipt, who.picked)),
    [speech, setup, who],
  );
  const { room, foot: standing } = useWhoFoot(who, page, act, hold);
  const placeRef = useRef(start.place);
  const listed = !phone || (!over && who == null);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const acts: ListActs = {
    onNew: () => onElse(t('eventMessages.new')),
    onDraft: () => undefined,
    onMessage: () => onElse(t('eventMessages.scheduled')),
    onTalk: () => onElse('A guest’s conversation'),
    onWaiting: () => undefined,
    onElse,
    onMakeLive: () => onElse(t('eventLive.makeLive')),
  };

  return (
    <View ref={root} style={styles.fill} collapsable={false}>
      <Behind covered={covered} style={styles.fill}>
        <WriteFrame
          area="messages"
          shown={shown}
          now={now}
          backToList={
            listed ? null : () => act({ do: who?.from === 'timeline' ? 'open' : 'messages' })
          }
          closes={automatic.closes}
          closesFirst={automatic.closesFirst}
          backWords={who == null ? undefined : backOf(t, who)}
          alone={who?.receipt === 'written'}
          over={standing}
          onArea={(area) =>
            area === 'messages' ? act({ do: 'messages' }) : onElse(t('eventNav.guests'))
          }
          onElse={onElse}
        >
          <View style={styles.columns}>
            <Behind
              covered={!listed}
              style={[
                phone ? styles.fill : { width: listWidth },
                layout === 'portrait' && styles.listUpright,
                !listed && styles.behind,
              ]}
              pointerEvents={listed ? 'auto' : 'none'}
            >
              <MessagesList
                flow={list.flow}
                stage={list.stage}
                conversations={list.conversations}
                sends={setup.may.manage}
                scrolled={false}
                selected={null}
                acts={acts}
                automatic={
                  <AutomaticSummary
                    ref={hold('summary')}
                    setup={setup}
                    loading={flow.loading}
                    open={!phone && who == null}
                    onPress={() => act({ do: 'open' })}
                  />
                }
                named={<EventLine />}
                inbox={
                  inbox && (
                    <LaterInbox
                      setup={setup}
                      inbox={inbox}
                      receipt={phone ? null : (who?.receipt ?? null)}
                      onReceipt={(receipt) =>
                        act({ do: 'who', act: { do: 'open', receipt, from: 'messages' } })
                      }
                      rowRef={(receipt) => hold(`inbox.${receipt}`)}
                      onElse={onElse}
                    />
                  )
                }
                titleRef={listTitle}
                newRef={write}
              />
              {!phone && <FootFade height={foot} />}
            </Behind>
            {(timeline || who != null) && (
              <View style={[styles.fill, !phone && styles.pane]}>
                {timeline && (
                  <Behind
                    covered={who != null}
                    style={[styles.fill, who != null && styles.behind]}
                    pointerEvents={who == null ? 'auto' : 'none'}
                  >
                    <AutomaticPane automatic={automatic} onElse={onElse} />
                  </Behind>
                )}
                {who != null && page != null && (
                  <WhoReached
                    automatic={automatic}
                    who={who}
                    page={page}
                    room={room}
                    over={standing}
                    placeRef={placeRef}
                    onElse={onElse}
                  />
                )}
              </View>
            )}
          </View>
        </WriteFrame>
      </Behind>
      <AutomaticLayers automatic={automatic} root={root} />
    </View>
  );
}

/** How the bar names the way back where it is not the list, or not to be read as it is written. */
function backOf(t: Say, { receipt, from }: Who): { name: string; said: string } | undefined {
  const name = t('frame.back');
  if (receipt === 'written') return { name, said: name };

  return from === 'messages'
    ? undefined
    : { name, said: story(t, 'backAloud', { destination: t('eventMessages.automatic.heading') }) };
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  columns: { flex: 1, flexDirection: 'row' },
  listUpright: { paddingTop: 14 },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  pane: { borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
});
