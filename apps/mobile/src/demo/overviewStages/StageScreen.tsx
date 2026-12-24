import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReadOut } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { PageToast } from '../../components/Summary.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { EventsShell } from '../events/Route.tsx';
import {
  ComingUpCard,
  FiguresCard,
  JewelButton,
  NeedsCard,
  type Open,
  PlainCard,
  RunCard,
  ServiceCard,
  SetUpCard,
  ThanksCard,
  WentCard,
} from './StageCards.tsx';
import { StageCover } from './StageCover.tsx';
import { DoorsCard, PeopleCard } from './StageDoors.tsx';
import { StageFrame } from './StageFrame.tsx';
import { Grown, JewelDisc, Words } from './StageMarks.tsx';
import {
  type Door,
  LARGER_TEXT,
  SECTIONS,
  type Section,
  type StageState,
  doorHref,
  doorsOf,
  hrefOf,
} from './overviewStagesRules.ts';
import { SAMPLES, type StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';

export function OverviewStagesScreen({ state, atEnd }: { state: StageState; atEnd: boolean }) {
  return (
    <EventsShell key={state}>
      <Page state={state} atEnd={atEnd} />
    </EventsShell>
  );
}

function show(state: StageState) {
  router.setParams({ state, at: undefined });
}

function Page({ state, atEnd }: { state: StageState; atEnd: boolean }) {
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState(state === 'dayCovered');
  const event = SAMPLES[state];
  const now = useMemo(() => new Date(event.now), [event.now]);
  const shown = useMemo(() => {
    const wedding = sampleEvent('evt-wed-4');
    if (wedding == null) throw new Error('The sample wedding has gone from the demo’s events.');

    return shownEvent(
      { ...wedding, name: event.name, status: event.stage === 'setup' ? 'draft' : 'live' },
      now,
    );
  }, [event, now]);
  const phone = layout === 'phone';
  const loaded = state !== 'loading' && state !== 'failed';
  const open: Open = (to) => router.push(hrefOf(to, event.wedding) as Href);
  const onRetry = () => show(event.stage === 'day' ? 'day' : 'planning');

  return (
    <Grown.Provider value={state === 'longName' ? LARGER_TEXT : 1}>
      <StageFrame
        event={event}
        shown={shown}
        now={now}
        atEnd={atEnd}
        loading={!loaded}
        covered={loaded}
        onRetry={onRetry}
        open={open}
        toast={
          toast && (
            <PageToast
              words="Ifeoma Nduka is on Bar."
              action={{ label: 'Undo', onPress: () => show('day') }}
              onClose={() => setToast(false)}
              bottom={
                phone
                  ? tabBarFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceLg
                  : Math.max(insets.bottom, tokens.spaceLg)
              }
            />
          )
        }
      >
        {state === 'loading' ? (
          <Loading />
        ) : state === 'failed' ? (
          <Failed onRetry={onRetry} />
        ) : (
          <Loaded event={event} open={open} onRetry={onRetry} />
        )}
      </StageFrame>
    </Grown.Provider>
  );
}

function Loaded({ event, open, onRetry }: { event: StageSample; open: Open; onRetry: () => void }) {
  const { layout } = useShell();
  const phone = layout === 'phone';
  const across = layout === 'landscape';
  const { stage } = event;
  const openDoor = (door: Door) => router.push(doorHref(door, stage) as Href);
  const order = SECTIONS[stage];

  const section = (key: Section) => {
    switch (key) {
      case 'setUp':
        return event.setUp != null && <SetUpCard key={key} rows={event.setUp} open={open} />;
      case 'needs':
        return (
          <NeedsCard key={key} stage={stage} needs={event.needs} open={open} onRetry={onRetry} />
        );
      case 'thanks':
        return <ThanksCard key={key} open={open} />;
      case 'run':
        return (
          event.run != null && (
            <RunCard
              key={key}
              run={event.run}
              clock={event.clock}
              offlineAsOf={event.offlineAsOf}
              open={open}
            />
          )
        );
      case 'service':
        return event.service && <ServiceCard key={key} open={open} />;
      case 'went':
        return <WentCard key={key} open={open} />;
      case 'coming':
        return <ComingUpCard key={key} event={event} open={open} />;
      case 'people':
        return <PeopleCard key={key} event={event} open={openDoor} />;
    }
  };

  return (
    <View style={styles.cards}>
      <View style={styles.top}>
        <StageCover event={event} layout={layout} />
        {event.figures.length > 0 && (
          <FiguresCard figures={event.figures} phone={phone} open={open} />
        )}
      </View>
      {phone ? (
        order.phone.map(section)
      ) : (
        <View style={[styles.columns, across && styles.columnsAcross]}>
          <View style={[styles.column, across && styles.wide]}>{order.left.map(section)}</View>
          <View style={[styles.column, across && styles.narrow]}>{order.right.map(section)}</View>
        </View>
      )}
      <DoorsCard doors={doorsOf(stage)} event={event} across={across} open={openDoor} />
    </View>
  );
}

const SHAPE_ROWS = [
  [
    [62, 44],
    [70, 36],
    [48, 30],
  ],
  [
    [56, 40],
    [66, 34],
  ],
] as const;

function Loading() {
  return (
    <ReadOut words="Loading the event…">
      <View style={styles.cards} accessible accessibilityLabel="Loading the event…">
        <View style={[styles.shape, styles.shapeCover]} />
        <View style={[styles.shape, styles.shapeFigures]} />
        {SHAPE_ROWS.map((rows, index) => (
          <View key={index} style={styles.shapeCard}>
            <View style={[styles.shape, styles.shapeTitle]} />
            {rows.map(([title, line]) => (
              <View key={title} style={styles.shapeRow}>
                <View style={[styles.shape, styles.shapeDisc]} />
                <View style={styles.shapeLines}>
                  <View style={[styles.shape, styles.shapeWords, { width: `${title}%` }]} />
                  <View style={[styles.shape, styles.shapeLine, { width: `${line}%` }]} />
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>
    </ReadOut>
  );
}

const FAILED = 'The event did not load. Check your connection and try again.';

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <ReadOut words={FAILED} style={styles.failedAt}>
      <PlainCard testID="demo.overviewStages.failed">
        <View style={styles.failed}>
          <JewelDisc jewel="ruby" glyph="failed" size={48} glyphSize={24} />
          <Words size={17} line={1.4} weight="semibold" accessible style={styles.centred}>
            {FAILED}
          </Words>
          <View style={styles.failedButton}>
            <JewelButton label="Try again" glyph="refresh" onPress={onRetry} />
          </View>
        </View>
      </PlainCard>
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  cards: { gap: BOARD.gapCards },
  top: { gap: BOARD.gapTop },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXxl },
  columnsAcross: { gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0, gap: BOARD.gapCards },
  wide: { flex: 495 },
  narrow: { flex: 359 },
  shape: { backgroundColor: BOARD.colorHairline },
  shapeCover: { height: 145, borderRadius: BOARD.radiusCover },
  shapeFigures: { height: 78, borderRadius: BOARD.radiusCard },
  shapeCard: {
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceSm,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
  },
  shapeTitle: { width: '38%', height: 16, borderRadius: 8 },
  shapeRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  shapeDisc: { width: 28, height: 28, borderRadius: 14 },
  shapeLines: { flex: 1, gap: 7 },
  shapeWords: { height: 12, borderRadius: 6 },
  shapeLine: { height: 10, borderRadius: 5 },
  failedAt: { marginTop: 96 },
  failed: {
    alignItems: 'center',
    gap: tokens.spacePillEnd,
    paddingTop: tokens.space4xl,
    paddingHorizontal: 22,
    paddingBottom: 22,
  },
  failedButton: { alignSelf: 'stretch' },
  centred: { textAlign: 'center' },
});
